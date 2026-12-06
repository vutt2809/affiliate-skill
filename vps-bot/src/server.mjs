// HTTP API server for VPS Telegram Bot & Laptop Worker long-poll queue.
// Zero external dependencies (node:http + node:crypto).
import {createHash, timingSafeEqual} from 'node:crypto';
import http from 'node:http';

const DEFAULT_MAX_BODY_BYTES = 25 * 1024 * 1024; // 25 MB (matches Nginx client_max_body_size)
const DEFAULT_WORKER_ONLINE_TTL_MS = 90_000;
const MAX_CLAIM_WAIT_MS = 30_000;
const DEFAULT_CLAIM_WAIT_MS = 25_000;

function timingSafeMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const da = createHash('sha256').update(a).digest();
  const db = createHash('sha256').update(b).digest();
  return timingSafeEqual(da, db);
}

function sendJson(res, statusCode, payload) {
  if (res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (statusCode, message) => {
      if (settled) return;
      settled = true;
      const err = new Error(message);
      err.statusCode = statusCode;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        fail(413, 'Payload too large');
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (total === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return '';
  const m = header.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

/**
 * Creates the VPS Bot & Worker HTTP server.
 *
 * @param {{
 *   db: import('./db.mjs').QueueDB,
 *   telegram?: import('./telegram.mjs').TelegramBot | null,
 *   workerSecret: string,
 *   webhookSecret?: string,
 *   onWake?: (reason: string) => void,
 *   workerOnlineTtlMs?: number,
 *   maxBodyBytes?: number,
 *   now?: () => number,
 *   logger?: Pick<Console, 'log' | 'warn' | 'error'>
 * }} options
 */
export function createBotServer(options = {}) {
  const {
    db,
    telegram = null,
    workerSecret = '',
    webhookSecret = '',
    onWake = null,
    workerOnlineTtlMs = DEFAULT_WORKER_ONLINE_TTL_MS,
    maxBodyBytes = DEFAULT_MAX_BODY_BYTES,
    now = () => Date.now(),
    logger = console,
  } = options;

  if (!db) throw new Error('createBotServer requires db');

  let lastWorkerSeen = null;
  let lastWorkerId = null;
  let activeLongPolls = 0;

  /** @type {Set<(reason: string) => void>} */
  const waiters = new Set();

  function touchWorker(workerId) {
    lastWorkerSeen = now();
    if (workerId) lastWorkerId = String(workerId);
  }

  function getWorkerStatus() {
    const online =
      activeLongPolls > 0 ||
      (lastWorkerSeen != null && now() - lastWorkerSeen <= workerOnlineTtlMs);
    return {
      online,
      lastSeen: lastWorkerSeen,
      lastSeenIso: lastWorkerSeen != null ? new Date(lastWorkerSeen).toISOString() : null,
      workerId: lastWorkerId,
      activeLongPolls,
    };
  }

  function wakeWorker(reason = 'event') {
    if (typeof onWake === 'function') {
      try {
        onWake(reason);
      } catch (err) {
        logger.warn('[server] onWake callback error:', err.message);
      }
    }
    const pending = [...waiters];
    for (const wake of pending) {
      try {
        wake(reason);
      } catch {
        // Ignore waiter callback errors
      }
    }
  }

  // Wire TelegramBot <-> Server automatically so /run, forwarded links, and status cards stay in sync
  if (telegram) {
    if (typeof telegram.setWakeHandler === 'function') {
      telegram.setWakeHandler((reason) => wakeWorker(reason));
    }
    if (typeof telegram.setWorkerStatusProvider === 'function') {
      telegram.setWorkerStatusProvider(() => getWorkerStatus());
    }
  }

  function requireWorkerAuth(req, res) {
    if (!workerSecret) {
      sendJson(res, 503, {ok: false, error: 'Worker secret not configured'});
      return false;
    }
    const token = extractBearerToken(req);
    if (!timingSafeMatch(token, workerSecret)) {
      sendJson(res, 401, {ok: false, error: 'Unauthorized'});
      return false;
    }
    return true;
  }

  function waitForClaim(res, workerId, leaseMs, waitMs) {
    return new Promise((resolve) => {
      let settled = false;
      activeLongPolls++;

      const finish = (job, woken = false) => {
        if (settled) return;
        settled = true;
        activeLongPolls = Math.max(0, activeLongPolls - 1);
        clearTimeout(timer);
        waiters.delete(onSignal);
        res.off('close', onClose);
        resolve({job, woken});
      };

      const onSignal = (reason) => {
        if (settled) return;
        if (reason === 'shutdown') {
          finish(null, true);
          return;
        }
        try {
          const job = db.claimNextJob(workerId, leaseMs);
          if (job) {
            finish(job, true);
            return;
          }
          if (reason === 'manual_run') {
            finish(null, true);
          }
        } catch (err) {
          logger.error('[server] claim on wake error:', err.message);
          finish(null, true);
        }
      };

      const onClose = () => {
        if (!res.writableEnded) {
          finish(null, false);
        }
      };

      const timer = setTimeout(() => {
        try {
          const job = db.claimNextJob(workerId, leaseMs);
          finish(job, false);
        } catch {
          finish(null, false);
        }
      }, waitMs);
      if (typeof timer.unref === 'function') timer.unref();

      waiters.add(onSignal);
      res.on('close', onClose);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pathname = url.pathname;
      const method = (req.method ?? 'GET').toUpperCase();

      // 1. GET /health
      if (method === 'GET' && pathname === '/health') {
        const summary = db.getStateSummary();
        const worker = getWorkerStatus();
        sendJson(res, 200, {
          ok: true,
          workerOnline: worker.online,
          lastWorkerSeen: worker.lastSeenIso,
          queue: {
            queued: summary.queued,
            running: summary.running,
            needsReview: summary.needsReview,
          },
          paused: summary.paused,
          ai: summary.ai,
        });
        return;
      }

      // 2. POST /telegram/webhook/:secret
      if (method === 'POST' && pathname.startsWith('/telegram/webhook/')) {
        const pathSecret = decodeURIComponent(pathname.slice('/telegram/webhook/'.length));
        const headerSecret = String(req.headers['x-telegram-bot-api-secret-token'] ?? '');
        const validPath = Boolean(webhookSecret) && timingSafeMatch(pathSecret, webhookSecret);
        const validHeader = !headerSecret || timingSafeMatch(headerSecret, webhookSecret);

        if (!validPath || !validHeader) {
          sendJson(res, 403, {ok: false, error: 'Forbidden'});
          return;
        }
        const body = await readJsonBody(req, maxBodyBytes);
        if (telegram && typeof telegram.handleUpdate === 'function') {
          try {
            await telegram.handleUpdate(body);
          } catch (err) {
            logger.error('[server] webhook handleUpdate error:', err.message);
          }
        }
        sendJson(res, 200, {ok: true});
        return;
      }

      // All /api/worker/* routes require Bearer authentication
      if (pathname.startsWith('/api/worker/')) {
        if (!requireWorkerAuth(req, res)) return;

        // 3. POST /api/worker/claim
        if (method === 'POST' && pathname === '/api/worker/claim') {
          const body = await readJsonBody(req, maxBodyBytes);
          const workerId = String(body.workerId ?? 'laptop-worker').trim() || 'laptop-worker';
          const leaseMs = Number(body.leaseMs ?? 600_000) || 600_000;
          const requestedWait = body.waitMs === undefined ? DEFAULT_CLAIM_WAIT_MS : Number(body.waitMs);
          const waitMs = Math.max(0, Math.min(Number.isFinite(requestedWait) ? requestedWait : 0, MAX_CLAIM_WAIT_MS));

          touchWorker(workerId);

          const immediateJob = db.claimNextJob(workerId, leaseMs);
          if (immediateJob || waitMs <= 0) {
            sendJson(res, 200, {
              ok: true,
              job: immediateJob,
              paused: db.isPaused(),
            });
            return;
          }

          const {job} = await waitForClaim(res, workerId, leaseMs, waitMs);
          touchWorker(workerId);
          sendJson(res, 200, {
            ok: true,
            job,
            paused: db.isPaused(),
          });
          return;
        }

        // 4. POST /api/worker/heartbeat
        if (method === 'POST' && pathname === '/api/worker/heartbeat') {
          const body = await readJsonBody(req, maxBodyBytes);
          const jobId = Number(body.jobId);
          if (!Number.isFinite(jobId) || jobId <= 0) {
            sendJson(res, 400, {ok: false, error: 'Invalid jobId'});
            return;
          }
          const workerId = String(body.workerId ?? '').trim() || null;
          touchWorker(workerId);

          const hb = db.heartbeatJob(
            jobId,
            workerId,
            {stage: body.stage, message: body.message},
            body.leaseMs,
          );
          if (!hb.ok) {
            sendJson(res, 409, {ok: false, error: hb.reason});
            return;
          }

          let progress = {skipped: true};
          if (telegram && typeof telegram.notifyProgress === 'function') {
            progress = await telegram.notifyProgress(hb.job, {
              stage: body.stage,
              message: body.message,
            });
          }

          sendJson(res, 200, {
            ok: true,
            job: hb.job,
            leaseUntil: hb.job.lease_until,
            progress,
          });
          return;
        }

        // 5. POST /api/worker/report
        if (method === 'POST' && pathname === '/api/worker/report') {
          const body = await readJsonBody(req, maxBodyBytes);
          const jobId = Number(body.jobId);
          if (!Number.isFinite(jobId) || jobId <= 0) {
            sendJson(res, 400, {ok: false, error: 'Invalid jobId'});
            return;
          }
          const status = String(body.status ?? '').trim();
          if (!['done', 'rejected', 'needs_review', 'failed', 'cancelled'].includes(status)) {
            sendJson(res, 400, {ok: false, error: `Invalid report status: ${status}`});
            return;
          }

          touchWorker(body.workerId);
          const job = db.completeJob(jobId, {
            status,
            result: body.result,
            error: body.error,
          });
          if (!job) {
            sendJson(res, 404, {ok: false, error: 'Job not found'});
            return;
          }

          let notified = false;
          if (telegram && typeof telegram.notifyReport === 'function') {
            try {
              const out = await telegram.notifyReport(job, {
                status,
                result: body.result,
                error: body.error,
                images: body.images,
              });
              notified = Boolean(out?.sent);
            } catch (err) {
              logger.error(`[server] notifyReport failed for job #${job.id}:`, err.message);
            }
          }

          sendJson(res, 200, {ok: true, job, notified});
          return;
        }

        // 6. POST /api/worker/snapshot
        if (method === 'POST' && pathname === '/api/worker/snapshot') {
          const body = await readJsonBody(req, maxBodyBytes);
          touchWorker(body.workerId);

          const savedKeys = [];
          let updatedAt = null;

          if (typeof body.key === 'string' && body.key.trim()) {
            const payload = body.payload !== undefined ? body.payload : body.data;
            const saved = db.saveSnapshot(body.key.trim(), payload ?? {});
            savedKeys.push(saved.key);
            updatedAt = saved.updatedAt;
          } else if (body.snapshots && typeof body.snapshots === 'object' && !Array.isArray(body.snapshots)) {
            for (const [k, v] of Object.entries(body.snapshots)) {
              const saved = db.saveSnapshot(k, v);
              savedKeys.push(saved.key);
              updatedAt = saved.updatedAt;
            }
          } else {
            const knownKeys = ['schedule', 'summary', 'products', 'credits', 'cart', 'channels', 'system'];
            let matched = false;
            for (const k of knownKeys) {
              if (body[k] !== undefined) {
                const saved = db.saveSnapshot(k, body[k]);
                savedKeys.push(saved.key);
                updatedAt = saved.updatedAt;
                matched = true;
              }
            }
            if (!matched && (body.days || body.channels || body.needsCart)) {
              const saved = db.saveSnapshot('schedule', body);
              savedKeys.push(saved.key);
              updatedAt = saved.updatedAt;
            }
          }

          if (!savedKeys.length) {
            sendJson(res, 400, {ok: false, error: 'Snapshot payload requires key+payload or snapshots map'});
            return;
          }

          sendJson(res, 200, {ok: true, savedKeys, updatedAt});
          return;
        }

        // 7. GET /api/worker/state
        if (method === 'GET' && pathname === '/api/worker/state') {
          const summary = db.getStateSummary();
          const worker = getWorkerStatus();
          sendJson(res, 200, {
            ok: true,
            worker: {
              online: worker.online,
              lastSeen: worker.lastSeenIso,
              workerId: worker.workerId,
              activeLongPolls: worker.activeLongPolls,
            },
            paused: summary.paused,
            ai: summary.ai,
            queue: summary.counts,
            activeJob: summary.activeJob,
            activeJobs: summary.activeJobs,
            upcomingJobs: summary.upcomingJobs,
            reviewJobs: summary.reviewJobs,
            recentJobs: summary.recentJobs,
            snapshots: db.listSnapshots(),
          });
          return;
        }

        sendJson(res, 404, {ok: false, error: 'Not found'});
        return;
      }

      sendJson(res, 404, {ok: false, error: 'Not found'});
    } catch (err) {
      const code = Number(err.statusCode) || 500;
      if (code >= 500) {
        logger.error('[server] unhandled error:', err.message);
      }
      sendJson(res, code, {ok: false, error: code >= 500 ? 'Internal server error' : err.message});
    }
  });

  function listen(port = 4174, host = '127.0.0.1') {
    return new Promise((resolve, reject) => {
      const onErr = (err) => reject(err);
      server.once('error', onErr);
      server.listen(port, host, () => {
        server.off('error', onErr);
        const addr = server.address();
        resolve({
          port: typeof addr === 'object' && addr ? addr.port : port,
          host: typeof addr === 'object' && addr ? addr.address : host,
        });
      });
    });
  }

  function close() {
    wakeWorker('shutdown');
    return new Promise((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    });
  }

  return {
    server,
    listen,
    close,
    wakeWorker,
    getWorkerStatus,
    get lastWorkerSeen() {
      return lastWorkerSeen;
    },
  };
}
