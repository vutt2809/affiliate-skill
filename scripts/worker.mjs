// Local Skill Worker Daemon for Telegram VPS Bot (@vukayaffbot).
// Zero external dependencies: uses only Node.js built-ins + scripts/lib/skill-runner.mjs.
//
//   node scripts/worker.mjs [--url https://aff.vukay.cloud] [--ssh-tunnel] [--fallback-ssh] [--once]
//
// Polls VPS Bot for queued Telegram jobs, executes skills locally via Claude Code CLI
// (`buildSkillCommand` / `formatStreamLine`), streams heartbeats & stages, uploads review images,
// and keeps `.cache/worker-status.json` + VPS schedule snapshots up to date.
import {execFile, spawn} from 'node:child_process';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import net from 'node:net';
import {hostname} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {PRESENTER_IDS, REVIEW_FORMAT_IDS} from './lib/creative-catalog.mjs';
import {museAccounts} from './lib/muse.mjs';
import {
  buildSkillCommand,
  findSkillCli,
  formatStreamLine,
  jobsCacheFileOf,
} from './lib/skill-runner.mjs';
import {parseArgs, readJson, ROOT, sleep, withFileLockSync, writeJson} from './lib/util.mjs';

const execFileAsync = promisify(execFile);

const MAX_SNAPSHOT_BYTES = 48 * 1024; // Strictly under 50 KB
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB safety limit per preview image
const MAX_RECENT_LOGS = 60;
const MAX_DASHBOARD_JOBS = 50;
const DEFAULT_HEARTBEAT_MS = 25_000;
const DEFAULT_CLAIM_WAIT_MS = 25_000;
const IDLE_SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;

export const workerStatusFileOf = (rootDir = ROOT) => path.join(rootDir, '.cache', 'worker-status.json');

// ---------------------------------------------------------------------------
// Config & CLI resolution
// ---------------------------------------------------------------------------

export function loadEnvIfPresent(rootDir = ROOT) {
  const envFile = path.join(rootDir, '.env');
  if (existsSync(envFile) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envFile);
    } catch {
      // Ignore malformed .env lines so caller can handle missing vars cleanly
    }
  }
}

export function resolveWorkerConfig({argv = [], env = process.env} = {}) {
  const {flags} = parseArgs(argv, [
    'url',
    'ssh-host',
    'local-port',
    'remote-port',
    'worker-id',
    'wait-ms',
    'channel',
    'concurrency',
  ]);

  const rawUrl = String(flags.url ?? env.VPS_BOT_URL ?? '').trim();
  const localPort = Number(flags['local-port'] ?? env.VPS_TUNNEL_LOCAL_PORT ?? 4174) || 4174;
  const remotePort = Number(flags['remote-port'] ?? env.VPS_TUNNEL_REMOTE_PORT ?? 4174) || 4174;
  let sshHost = String(flags['ssh-host'] ?? env.VPS_SSH_HOST ?? 'vps-edu').trim() || 'vps-edu';

  const forceSsh = Boolean(flags['ssh-tunnel']);
  const fallbackSsh = Boolean(flags['fallback-ssh']);
  const once = Boolean(flags.once);
  const help = Boolean(flags.help || flags.h);
  const waitMs = Math.max(1000, Number(flags['wait-ms'] ?? DEFAULT_CLAIM_WAIT_MS) || DEFAULT_CLAIM_WAIT_MS);
  const secret = String(env.WORKER_SHARED_SECRET ?? '').trim();
  const workerId = String(flags['worker-id'] ?? env.WORKER_ID ?? `local-${hostname()}`).trim();
  const defaultChannel = String(flags.channel ?? env.DEFAULT_CHANNEL ?? 'vukaykhampha').trim();
  const rawConcurrency = String(flags.concurrency ?? env.WORKER_CONCURRENCY ?? '1').trim().toLowerCase();
  const concurrency = rawConcurrency === 'auto'
    ? Math.max(1, Math.min(8, museAccounts().length || 1))
    : Math.max(1, Math.min(8, Number.parseInt(rawConcurrency, 10) || 1));

  let mode = 'direct';
  let effectiveUrl = rawUrl.replace(/\/+$/, '');
  let useSshTunnel = forceSsh;

  if (forceSsh) {
    mode = 'ssh-tunnel';
    effectiveUrl = `http://127.0.0.1:${localPort}`;
  } else if (!rawUrl || rawUrl.startsWith('ssh://')) {
    useSshTunnel = true;
    mode = 'ssh-tunnel';
    if (rawUrl.startsWith('ssh://')) {
      const hostPart = rawUrl.slice('ssh://'.length).replace(/\/.*$/, '').trim();
      if (hostPart) sshHost = hostPart;
    }
    effectiveUrl = `http://127.0.0.1:${localPort}`;
  }

  return {
    help,
    once,
    waitMs,
    secret,
    workerId,
    defaultChannel,
    concurrency,
    vpsUrl: rawUrl || `ssh://${sshHost}`,
    effectiveUrl,
    mode,
    useSshTunnel,
    fallbackSsh,
    sshHost,
    localPort,
    remotePort,
  };
}

// ---------------------------------------------------------------------------
// Pure parsers: PIPELINE_RESULT & log stage inference
// ---------------------------------------------------------------------------

function extractBalancedJsonObject(str, startIdx) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return str.slice(startIdx, i + 1);
    }
  }
  return null;
}

/**
 * Extracts the last valid JSON object following `PIPELINE_RESULT:` from CLI output.
 * Handles 1-line JSON, multi-line JSON, markdown code fences (```json ... ```), and noisy logs.
 */
export function parsePipelineResult(output) {
  const text = Array.isArray(output) ? output.join('\n') : String(output ?? '');
  if (!text) return null;

  const markerRe = /PIPELINE_RESULT(?:\*\*|__)?\s*:/gi;
  const matches = [...text.matchAll(markerRe)];
  if (!matches.length) return null;

  // Scan from last occurrence backwards so final result beats any example/prompt echo.
  for (let m = matches.length - 1; m >= 0; m--) {
    const afterIdx = matches[m].index + matches[m][0].length;
    const tail = text.slice(afterIdx);
    // Skip whitespace, optional markdown fence (` ```json ` / ` ``` `) or inline backticks/bold markers
    const leadMatch = tail.match(/^(?:[\s*]*```[a-zA-Z0-9_-]*[\s*]*|[\s`*]*)/);
    const offset = leadMatch ? leadMatch[0].length : 0;
    if (tail[offset] !== '{') continue;

    const jsonStr = extractBalancedJsonObject(tail, offset);
    if (!jsonStr) continue;
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // Try earlier occurrence if this one was malformed (e.g., template `{...}`)
    }
  }

  return null;
}

const STAGE_LABELS = {
  starting: 'Đang khởi chạy pipeline',
  'them-link': 'Đang tải & phân tích sản phẩm (them-link)',
  'lam-video-aff': 'Đang viết kịch bản & kiểm duyệt (lam-video-aff)',
  muse: 'Đang tạo clip bằng Muse',
  flow: 'Đang tạo clip bằng Google Flow',
  make: 'Đang ghép video, lồng tiếng & soát thoại',
  'dang-video': 'Đang tải lên Zernio & lên lịch đăng (dang-video)',
};

export function stageLabel(stage) {
  return STAGE_LABELS[stage] ?? `Đang xử lý (${stage || 'pipeline'})`;
}

function inferStageFromLine(line) {
  const s = String(line ?? '').trim();
  if (!s) return null;

  // Priority 1: Explicit script / slash-skill references
  if (/scripts\/publish\.mjs|\bpublish\.mjs\b|\/dang-video\b/i.test(s)) return 'dang-video';
  if (/scripts\/muse\.mjs|\bmuse\.mjs\b|muse\.ai/i.test(s)) return 'muse';
  if (/scripts\/flow\.mjs|\bflow\.mjs\b|flow\.google\.com/i.test(s)) return 'flow';
  if (/scripts\/(?:make|assemble|voice|dialogue)\.mjs|\b(?:make|assemble|voice|dialogue)\.mjs\b|transcribe\.py/i.test(s)) {
    return /\bmuse\b/i.test(s) ? 'muse' : 'make';
  }
  if (/scripts\/(?:new-video|lint|outfit)\.mjs|\b(?:new-video|lint|outfit)\.mjs\b|\/lam-video-aff\b/i.test(s)) {
    return 'lam-video-aff';
  }
  if (/scripts\/links\.mjs|\blinks\.mjs\b|\/them-link\b/i.test(s)) return 'them-link';

  // Skip auto-pipeline invocation banners so CLI flags don't misclassify stage
  if (/\/auto-pipeline\b|auto-pipeline\/SKILL\.md/i.test(s)) return null;

  // Priority 2: Skill names & descriptive Vietnamese / tool log phrases
  if (/\bdang-video\b|zernio|lên lịch đăng|tải video lên zernio/i.test(s)) return 'dang-video';
  if (/\bmuse\b.*(?:clip|tạo|render|video|sinh)|(?:clip|tạo|render|sinh).*\bmuse\b|^\s*\[?muse\]?\b/i.test(s)) return 'muse';
  if (/\blam-video-aff\b|viết kịch bản|tạo kịch bản|script\.json/i.test(s)) return 'lam-video-aff';
  if (/\bthem-link\b|research\.md|lấy thông tin sản phẩm|phân tích sản phẩm|tải ảnh sản phẩm/i.test(s)) return 'them-link';
  if (/ghép video|lồng tiếng|soát thoại|ffmpeg|saydivoice/i.test(s)) return 'make';
  if (/\bmuse\b/i.test(s)) return 'muse';
  if (/google flow|veo\s*3\.1|veo-fast|veo-lite|khung hình đầu/i.test(s)) return 'flow';

  return null;
}

/**
 * Detects the pipeline stage (`them-link`, `lam-video-aff`, `muse`, `flow`, `make`, `dang-video`)
 * from a single log line or multi-line output block. Scans bottom-up so the latest stage wins.
 */
export function inferStageFromLog(text, currentStage = null) {
  const lines = String(text ?? '').split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const found = inferStageFromLine(lines[i]);
    if (found) return found;
  }
  return currentStage;
}

// ---------------------------------------------------------------------------
// Snapshot builder (< 50 KB)
// ---------------------------------------------------------------------------

function compactSlots(slots, {keepEmptyDays = null} = {}) {
  if (!Array.isArray(slots)) return [];
  const keptEmptyDays = new Set();
  const out = [];
  for (const sl of slots) {
    if (!sl) continue;
    if (sl.state === 'empty') {
      if (keepEmptyDays === 0) continue;
      if (keepEmptyDays != null) {
        if (!keptEmptyDays.has(sl.day)) {
          if (keptEmptyDays.size >= keepEmptyDays) continue;
          keptEmptyDays.add(sl.day);
        }
      }
      out.push({slot: sl.slot, day: sl.day, time: sl.time, state: 'empty'});
    } else {
      out.push({
        slot: sl.slot,
        day: sl.day,
        time: sl.time,
        state: sl.state,
        status: sl.status,
        slug: sl.slug ?? null,
        title: sl.title ?? null,
        product: sl.product ?? null,
        productName: sl.productName ?? null,
        cartAttached: Boolean(sl.cartAttached),
        url: sl.url ?? null,
        draft: Boolean(sl.draft),
      });
    }
  }
  return out;
}

function compactPosts(posts, {limit = 40, captionMax = 120} = {}) {
  if (!Array.isArray(posts)) return [];
  // Prioritize active/needsCart posts plus most recent posts
  const important = [];
  const rest = [];
  for (const p of posts) {
    const isActive = ['scheduled', 'publishing', 'pending', 'failed', 'partial'].includes(p.status);
    const needsCart = p.status === 'published' && !p.cartAttached;
    if (isActive || needsCart) important.push(p);
    else rest.push(p);
  }
  const combined = [...important, ...rest].slice(0, limit);
  return combined.map((p) => ({
    slug: p.slug,
    title: p.title,
    product: p.product,
    productName: p.productName,
    channel: p.channel,
    slot: p.slot,
    status: p.status,
    awaitingDraft: Boolean(p.awaitingDraft),
    cartAttached: Boolean(p.cartAttached),
    ...(captionMax > 0 && p.caption ? {caption: String(p.caption).slice(0, captionMax)} : {}),
    platforms: (p.platforms ?? []).map((pl) => ({
      platform: pl.platform,
      status: pl.status,
      ...(pl.url ? {url: pl.url} : {}),
      ...(pl.draft ? {draft: true} : {}),
      ...(pl.error ? {error: String(pl.error).slice(0, 120)} : {}),
    })),
  }));
}

const WEEKDAY_SHORT_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function formatShortDayLabel(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day ?? ''))) return String(day ?? '');
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return `${WEEKDAY_SHORT_VI[dow]} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

function buildScheduleSummaryViews(raw, productsIndex = {}) {
  const ch = raw?.channels?.[0];
  if (!ch) return {days: [], nextFreeSlot: null, upcoming: [], needsCart: []};

  const totalPerDay = Number(ch.videosPerDay ?? ch.postTimes?.length ?? 10) || 10;
  const byDay = new Map();
  let nextFreeSlot = null;

  for (const sl of ch.slots ?? []) {
    if (!sl?.day) continue;
    let bucket = byDay.get(sl.day);
    if (!bucket) {
      bucket = {date: sl.day, label: formatShortDayLabel(sl.day), used: 0, total: totalPerDay, posts: []};
      byDay.set(sl.day, bucket);
    }
    if (sl.state === 'empty') {
      if (!nextFreeSlot || sl.slot < nextFreeSlot) nextFreeSlot = sl.slot;
    } else if (
      sl.state === 'occupied' ||
      ['scheduled', 'published', 'draft', 'publishing'].includes(sl.state) ||
      ['scheduled', 'published', 'draft', 'publishing'].includes(sl.status)
    ) {
      bucket.used++;
      bucket.posts.push({
        slot: sl.slot,
        time: sl.time,
        state: sl.status || sl.state,
        status: sl.status,
        videoSlug: sl.slug ?? null,
        title: sl.title ?? null,
        productName: sl.productName ?? null,
      });
    }
  }

  const days = [...byDay.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 7);

  const upcoming = days.slice(0, 2).flatMap((d) => d.posts).slice(0, 12);

  const needsCart = [];
  for (const c of raw.channels ?? []) {
    for (const p of c.posts ?? []) {
      if (p.status !== 'published' || p.cartAttached) continue;
      const tiktokPlat = (p.platforms ?? []).find((pl) => pl.platform === 'tiktok');
      if (!tiktokPlat) continue;
      const prod = productsIndex[p.product] ?? null;
      needsCart.push({
        videoSlug: p.slug,
        slug: p.slug,
        title: p.title,
        product: p.product,
        productName: p.productName,
        channel: p.channel ?? c.id,
        slot: p.slot,
        tiktokUrl: tiktokPlat.url ?? null,
        productLink: prod?.affiliateUrl ?? prod?.url ?? null,
      });
    }
  }

  return {days, nextFreeSlot, upcoming, needsCart: needsCart.slice(0, 20)};
}

function compactSchedule(raw, level = 0, productsIndex = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const keepEmptyDays = level === 0 ? null : level === 1 ? 3 : 0;
  const postLimit = level === 0 ? 40 : level === 1 ? 25 : level === 2 ? 15 : 8;
  const captionMax = level === 0 ? 120 : 0;
  const rotLimit = level === 0 ? 30 : level === 1 ? 15 : 0;
  const views = buildScheduleSummaryViews(raw, productsIndex);

  return {
    generatedAt: raw.generatedAt ?? new Date().toISOString(),
    timezone: raw.timezone ?? 'Asia/Ho_Chi_Minh',
    daysAhead: raw.daysAhead ?? 14,
    slotsPerDay: raw.channels?.[0]?.videosPerDay ?? 10,
    days: views.days,
    nextFreeSlot: views.nextFreeSlot,
    upcoming: views.upcoming,
    needsCart: views.needsCart,
    channels: (raw.channels ?? []).map((ch) => ({
      id: ch.id,
      name: ch.name,
      enabled: ch.enabled !== false,
      platforms: ch.platforms ?? [],
      videosPerDay: ch.videosPerDay,
      postTimes: ch.postTimes ?? [],
      draft: Boolean(ch.draft),
      productGapDays: ch.productGapDays,
      slots: compactSlots(ch.slots, {keepEmptyDays}),
      posts: compactPosts(ch.posts, {limit: postLimit, captionMax}),
      ...(rotLimit > 0
        ? {
            rotation: (ch.rotation ?? []).slice(0, rotLimit).map((r) => ({
              product: r.product,
              productName: r.productName,
              postedCount: r.postedCount,
              nextScheduledSlot: r.nextScheduledSlot ?? null,
              allowedFrom: r.allowedFrom,
              eligibleToday: Boolean(r.eligibleToday),
              readyVideoCount: r.readyVideoCount ?? 0,
            })),
          }
        : {}),
    })),
    readyVideos: (raw.readyVideos ?? []).slice(0, level >= 2 ? 10 : 25).map((v) => ({
      slug: v.slug,
      title: v.title,
      product: v.product,
      productName: v.productName,
      style: v.style ?? null,
      provider: v.provider ?? null,
      seconds: v.seconds ?? null,
      dialogueOk: v.dialogueOk !== false,
    })),
  };
}

function summarizeProducts(rootDir) {
  const data = readJson(path.join(rootDir, 'products.json'), {products: {}}) ?? {products: {}};
  const entries = Object.entries(data.products ?? {});
  const byStatus = {};
  for (const [, p] of entries) {
    const st = p?.status ?? 'new';
    byStatus[st] = (byStatus[st] ?? 0) + 1;
  }
  const recent = entries
    .map(([slug, p]) => ({
      slug,
      name: p?.shortName || p?.title || slug,
      status: p?.status ?? 'new',
      rating: p?.rating ?? null,
      price: p?.price ?? null,
      updatedAt: p?.updatedAt ?? p?.addedAt ?? '',
    }))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    .slice(0, 8)
    .map(({updatedAt, ...rest}) => rest);

  return {
    total: entries.length,
    researched: byStatus.researched ?? 0,
    rejected: byStatus.rejected ?? 0,
    pending: (byStatus.new ?? 0) + (byStatus.fetched ?? 0),
    error: (byStatus.error ?? 0) + (byStatus.captcha ?? 0),
    byStatus,
    recent,
  };
}

function summarizeFlowAccounts(rootDir) {
  const cache = readJson(path.join(rootDir, '.cache', 'flow-accounts.json'), {}) ?? {};
  const accounts = [];
  let totalCredits = 0;
  let activeAccounts = 0;
  for (const [label, info] of Object.entries(cache)) {
    if (label === '_meta' || !info || typeof info !== 'object') continue;
    const credits = typeof info.credits === 'number' ? info.credits : null;
    if (info.status === 'active') {
      activeAccounts++;
      if (credits != null) totalCredits += credits;
    }
    accounts.push({
      label,
      status: info.status ?? 'unknown',
      credits,
      cooldownUntil: info.cooldownUntil ?? null,
    });
  }
  return {
    totalAccounts: accounts.length,
    activeAccounts,
    totalCredits,
    lastGenerationAt: cache._meta?.lastGenerationAt ?? null,
    accounts: accounts.slice(0, 15),
  };
}

/**
 * Builds a compact snapshot payload (< 50 KB) combining `publish.mjs json --days 14`,
 * `products.json` stats, and `.cache/flow-accounts.json` stats.
 */
export async function buildSnapshotPayload({
  rootDir = ROOT,
  days = 14,
  env = process.env,
  maxBytes = MAX_SNAPSHOT_BYTES,
  execPublishJson = null,
  syncZernio = false,
} = {}) {
  const generatedAt = new Date().toISOString();
  let rawSchedule = null;
  let scheduleError = null;

  try {
    if (typeof execPublishJson === 'function') {
      rawSchedule = await execPublishJson({rootDir, days, env});
    } else {
      const publishScript = path.join(rootDir, 'scripts', 'publish.mjs');
      if (existsSync(publishScript)) {
        const args = [publishScript, 'json', '--days', String(days), ...(syncZernio ? ['--sync'] : [])];
        const {stdout} = await execFileAsync(
          process.execPath,
          args,
          {cwd: rootDir, env, timeout: syncZernio ? 25_000 : 15_000, maxBuffer: 4 * 1024 * 1024},
        );
        rawSchedule = JSON.parse(stdout);
      }
    }
  } catch (err) {
    scheduleError = err.message || 'Không chạy được publish.mjs json';
  }

  const productsIndex = (readJson(path.join(rootDir, 'products.json'), {products: {}}) ?? {products: {}}).products ?? {};
  const productsSummary = summarizeProducts(rootDir);
  const flowSummary = summarizeFlowAccounts(rootDir);

  let payload = {
    schedule: compactSchedule(rawSchedule, 0, productsIndex),
    productsSummary,
    flowSummary,
    generatedAt,
    ...(scheduleError ? {scheduleError} : {}),
  };

  for (let level = 1; level <= 3; level++) {
    if (Buffer.byteLength(JSON.stringify(payload), 'utf8') <= maxBytes) break;
    payload = {
      ...payload,
      schedule: compactSchedule(rawSchedule, level, productsIndex),
    };
  }

  // Final safety cap if schedule is still over maxBytes
  if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > maxBytes && payload.schedule?.channels) {
    for (const ch of payload.schedule.channels) {
      ch.slots = (ch.slots ?? []).filter((s) => s.state !== 'empty').slice(0, 15);
      ch.posts = (ch.posts ?? []).slice(0, 5);
    }
    payload.schedule.readyVideos = (payload.schedule.readyVideos ?? []).slice(0, 5);
  }

  return payload;
}

// ---------------------------------------------------------------------------
// VPS Bot HTTP Client
// ---------------------------------------------------------------------------

export function createWorkerClient({
  baseUrl,
  secret = '',
  workerId = `local-${hostname()}`,
  fetchImpl = globalThis.fetch,
  defaultTimeoutMs = 15_000,
} = {}) {
  const normalizedBase = String(baseUrl ?? '').replace(/\/+$/, '');
  if (!normalizedBase) {
    throw new Error('createWorkerClient cần baseUrl hợp lệ');
  }

  async function request(method, endpoint, body, {timeoutMs = defaultTimeoutMs, signal = null} = {}) {
    const headers = {Accept: 'application/json'};
    if (secret) headers.Authorization = `Bearer ${secret}`;
    const init = {method, headers};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    init.signal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

    const url = `${normalizedBase}${endpoint}`;
    const res = await fetchImpl(url, init);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = {raw: text};
    }
    if (!res.ok) {
      const err = new Error(data?.error || `HTTP ${res.status} từ ${endpoint}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  return {
    baseUrl: normalizedBase,
    workerId,
    claim({waitMs = DEFAULT_CLAIM_WAIT_MS, signal = null} = {}) {
      return request(
        'POST',
        '/api/worker/claim',
        {workerId, waitMs},
        {timeoutMs: Math.max(defaultTimeoutMs, waitMs + 15_000), signal},
      );
    },
    heartbeat({jobId, stage, message}) {
      return request(
        'POST',
        '/api/worker/heartbeat',
        {jobId, workerId, stage, message},
        {timeoutMs: 10_000},
      );
    },
    report({jobId, status, result = null, error = null, images = undefined}) {
      const payload = {jobId, workerId, status, result, error};
      if (images && (images.checkBase64 || images.thumbBase64)) {
        payload.images = images;
      }
      return request('POST', '/api/worker/report', payload, {
        timeoutMs: Math.max(defaultTimeoutMs, 30_000),
      });
    },
    snapshot({schedule, summary, products = undefined, credits = undefined, cart = undefined}) {
      const body = {workerId, schedule, summary};
      if (products !== undefined) body.products = products;
      if (credits !== undefined) body.credits = credits;
      if (cart !== undefined) body.cart = cart;
      return request('POST', '/api/worker/snapshot', body, {
        timeoutMs: Math.max(defaultTimeoutMs, 15_000),
      });
    },
    getState({timeoutMs = 5_000, signal = null} = {}) {
      return request('GET', '/api/worker/state', undefined, {timeoutMs, signal});
    },
  };
}

// ---------------------------------------------------------------------------
// Job helpers: payload parsing, image encoding, fallback workspace inspection
// ---------------------------------------------------------------------------

function parseJobPayload(job) {
  if (!job) return {};
  const raw = job.payload_json ?? job.payload;
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function formatCreateVideoArgs(job) {
  const payload = parseJobPayload(job);
  const url = String(job.resolved_url || job.raw_url || payload.url || '').trim();
  const parts = [];
  if (url) parts.push(url);
  const character = job.character_hint ?? payload.character_hint ?? payload.character;
  if (character && String(character).trim()) {
    parts.push(`--character ${String(character).trim()}`);
  }
  const provider = String(payload.provider ?? '').trim().toLowerCase();
  if (provider === 'muse' || provider === 'flow') {
    parts.push(`--provider ${provider}`);
    if (provider === 'flow') {
      const model = String(payload.flowModel ?? payload.model ?? '').trim().toLowerCase();
      if (model) parts.push(`--model ${model}`);
      const mode = String(payload.flowMode ?? payload.mode ?? '').trim().toLowerCase();
      if (mode) parts.push(`--mode ${mode}`);
    }
  }
  const duration = Number(payload.duration);
  if (Number.isInteger(duration) && duration > 0) {
    parts.push(`--duration ${duration}`);
  }
  // Ai xuất hiện / cách review chỉ định bằng hashtag Telegram: chỉ nhận id nằm trong danh mục (không chèn chuỗi lạ vào lệnh).
  const presenter = String(payload.presenterHint ?? '').trim().toLowerCase();
  if (PRESENTER_IDS.includes(presenter)) parts.push(`--presenter ${presenter}`);
  const format = String(payload.formatHint ?? '').trim().toLowerCase();
  if (REVIEW_FORMAT_IDS.includes(format)) parts.push(`--format ${format}`);
  const forceQuality = Boolean(job.force_quality ?? payload.force_quality);
  if (forceQuality) {
    parts.push('--force-quality');
  }
  return parts.join(' ').trim();
}

function readImageAsBase64(candidatePath, rootDir) {
  if (!candidatePath || typeof candidatePath !== 'string') return null;
  const resolved = path.isAbsolute(candidatePath)
    ? candidatePath
    : path.resolve(rootDir, candidatePath);
  if (!existsSync(resolved)) return null;
  try {
    const st = statSync(resolved);
    if (!st.isFile() || st.size === 0 || st.size > MAX_IMAGE_BYTES) return null;
    return readFileSync(resolved).toString('base64');
  } catch {
    return null;
  }
}

function collectResultImages(result, rootDir) {
  if (!result || typeof result !== 'object') return undefined;
  const slug = result.videoSlug || result.video || result.slug || null;
  const checkCandidates = [
    result.checkImage,
    result.checkPath,
    result.check_image,
    slug ? path.join('.cache', 'telegram-previews', `${slug}-check.jpg`) : null,
    slug ? path.join('videos', slug, 'check.jpg') : null,
  ].filter(Boolean);
  const thumbCandidates = [
    result.thumbnail,
    result.thumbPath,
    result.thumbnailPath,
    result.thumbImage,
    slug ? path.join('.cache', 'telegram-previews', `${slug}-thumb.jpg`) : null,
    slug ? path.join('videos', slug, 'thumbnail.jpg') : null,
    slug ? path.join('videos', slug, 'thumbnail.png') : null,
  ].filter(Boolean);

  let checkBase64 = null;
  for (const p of checkCandidates) {
    checkBase64 = readImageAsBase64(p, rootDir);
    if (checkBase64) break;
  }
  let thumbBase64 = null;
  for (const p of thumbCandidates) {
    thumbBase64 = readImageAsBase64(p, rootDir);
    if (thumbBase64) break;
  }

  if (!checkBase64 && !thumbBase64) return undefined;
  return {
    ...(checkBase64 ? {checkBase64} : {}),
    ...(thumbBase64 ? {thumbBase64} : {}),
  };
}

function fallbackInspectWorkspace(rootDir, {startedAtMs, productId = null}) {
  const threshold = startedAtMs - 5_000;
  const productsIdx = readJson(path.join(rootDir, 'products.json'), null);
  const wantedProductSlugs = new Set();
  if (productId && productsIdx?.products) {
    for (const [slug, prod] of Object.entries(productsIdx.products)) {
      if (String(prod?.productId ?? '') === String(productId)) wantedProductSlugs.add(slug);
    }
  }
  const matchesProduct = (prodSlug, vidSlug = '') => {
    if (!wantedProductSlugs.size) return !productId;
    if (prodSlug && wantedProductSlugs.has(prodSlug)) return true;
    for (const ps of wantedProductSlugs) {
      if (vidSlug && vidSlug.includes(ps)) return true;
    }
    return false;
  };

  // 1. Check lich-dang.json for a freshly scheduled post
  const ledger = readJson(path.join(rootDir, 'lich-dang.json'), null);
  if (ledger?.videos) {
    let newest = null;
    for (const [slug, entry] of Object.entries(ledger.videos)) {
      if (!matchesProduct(entry?.product, slug)) continue;
      for (const post of entry?.posts ?? []) {
        const ts = Date.parse(post?.createdAt ?? '');
        if (Number.isFinite(ts) && ts >= threshold && (!newest || ts > newest.ts)) {
          newest = {ts, slug, entry, post};
        }
      }
    }
    if (newest) {
      return {
        status: 'done',
        videoSlug: newest.slug,
        title: newest.entry?.title ?? newest.slug,
        product: newest.entry?.product ?? null,
        channel: newest.post?.channel ?? null,
        slot: newest.post?.slot ?? null,
        checkImage: existsSync(path.join(rootDir, 'videos', newest.slug, 'check.jpg'))
          ? `videos/${newest.slug}/check.jpg`
          : null,
        thumbnail: existsSync(path.join(rootDir, 'videos', newest.slug, 'thumbnail.jpg'))
          ? `videos/${newest.slug}/thumbnail.jpg`
          : null,
        fallback: true,
      };
    }
  }

  // 2. Check videos/ for a freshly rendered video
  const videosDir = path.join(rootDir, 'videos');
  if (existsSync(videosDir)) {
    let newestVid = null;
    for (const ent of readdirSync(videosDir, {withFileTypes: true})) {
      if (!ent.isDirectory()) continue;
      const renderFile = path.join(videosDir, ent.name, 'render.json');
      if (!existsSync(renderFile)) continue;
      const script = readJson(path.join(videosDir, ent.name, 'script.json'), {}) ?? {};
      if (!matchesProduct(script.product, ent.name)) continue;
      const st = statSync(renderFile);
      if (st.mtimeMs >= threshold && (!newestVid || st.mtimeMs > newestVid.mtimeMs)) {
        newestVid = {mtimeMs: st.mtimeMs, slug: ent.name, dir: path.join(videosDir, ent.name)};
      }
    }
    if (newestVid) {
      const render = readJson(path.join(newestVid.dir, 'render.json'), {}) ?? {};
      const script = readJson(path.join(newestVid.dir, 'script.json'), {}) ?? {};
      const dialogueBad = render?.dialogue?.ok === false;
      return {
        status: dialogueBad ? 'needs_review' : 'done',
        videoSlug: newestVid.slug,
        title: script.title ?? newestVid.slug,
        product: script.product ?? null,
        dialogueIssues: dialogueBad ? (render.dialogue.issues ?? ['Có lỗi lời thoại']) : [],
        checkImage: existsSync(path.join(newestVid.dir, 'check.jpg')) ? `videos/${newestVid.slug}/check.jpg` : null,
        thumbnail: existsSync(path.join(newestVid.dir, 'thumbnail.jpg')) ? `videos/${newestVid.slug}/thumbnail.jpg` : null,
        fallback: true,
      };
    }
  }

  // 3. Check products.json for a freshly rejected product
  if (productsIdx?.products) {
    for (const [slug, prod] of Object.entries(productsIdx.products)) {
      if (!matchesProduct(slug, slug)) continue;
      const ts = Date.parse(prod?.updatedAt ?? prod?.addedAt ?? '');
      if (Number.isFinite(ts) && ts >= threshold && prod?.status === 'rejected') {
        return {
          status: 'rejected',
          product: slug,
          productName: prod.shortName || prod.title || slug,
          rating: prod.rating ?? null,
          reason: prod.qualityNote || 'Sản phẩm không đạt chuẩn chất lượng',
          fallback: true,
        };
      }
    }
  }

  return null;
}

function summarizeFailureOutput(output, exitCode, signal) {
  const lines = String(output ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const errLine = lines.findLast((l) => /✖|error|lỗi|failed|từ chối/i.test(l));
  if (errLine) return errLine.slice(0, 400);
  if (signal) return `Tiến trình bị dừng bởi tín hiệu ${signal}`;
  if (exitCode != null && exitCode !== 0) return `Tiến trình kết thúc với mã lỗi ${exitCode}`;
  return 'Skill hoàn tất nhưng không trả về PIPELINE_RESULT và không tìm thấy video mới';
}

function recordWorkerJobInDashboardCache(rootDir, jobRecord) {
  try {
    const file = jobsCacheFileOf(rootDir);
    withFileLockSync('dashboard-jobs', () => {
      const existing = readJson(file, []);
      const list = Array.isArray(existing) ? existing.filter((j) => j && j.id !== jobRecord.id) : [];
      list.unshift(jobRecord);
      writeJson(file, list.slice(0, MAX_DASHBOARD_JOBS));
    }, {dir: path.dirname(file)});
  } catch {
    // Non-fatal: dashboard cache is best-effort
  }
}

async function defaultRunNodeScript(scriptArgs, {rootDir = ROOT, env = process.env, timeoutMs = 120_000} = {}) {
  try {
    const {stdout, stderr} = await execFileAsync(process.execPath, scriptArgs, {
      cwd: rootDir,
      env,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    });
    return {exitCode: 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '')};
  } catch (err) {
    return {
      exitCode: typeof err.code === 'number' ? err.code : 1,
      stdout: String(err.stdout ?? ''),
      stderr: String(err.stderr ?? err.message ?? ''),
    };
  }
}

// ---------------------------------------------------------------------------
// Core job executor (exported for daemon & integration tests)
// ---------------------------------------------------------------------------

export async function executeJob(job, options = {}) {
  const {
    client,
    rootDir = ROOT,
    env = process.env,
    cli = undefined,
    heartbeatIntervalMs = DEFAULT_HEARTBEAT_MS,
    defaultChannel = 'vukaykhampha',
    onStatusUpdate = null,
    onLog = null,
    pushSnapshot = null,
    runNodeScript = defaultRunNodeScript,
    recordDashboardCache = true,
    lane = null,
    museAccount = null,
  } = options;

  const jobId = job.id;
  const startedAt = new Date().toISOString();
  const startedAtMs = Date.now();
  const payload = parseJobPayload(job);
  const jobEnv = museAccount ? {...env, MUSE_ACCOUNT: museAccount} : env;

  const safeHeartbeat = async (stage, message) => {
    if (!client?.heartbeat) return;
    try {
      await client.heartbeat({jobId, stage, message});
    } catch {
      // Transient heartbeat failures must not abort job execution
    }
  };

  const emitStatus = (patch) => {
    if (typeof onStatusUpdate === 'function') {
      try {
        onStatusUpdate(patch);
      } catch {
        // Ignore
      }
    }
  };

  const doPushSnapshot = async () => {
    try {
      if (typeof pushSnapshot === 'function') {
        await pushSnapshot();
      } else if (client?.snapshot) {
        const snap = await buildSnapshotPayload({rootDir, env});
        await client.snapshot({
          schedule: snap.schedule,
          products: snap.productsSummary,
          credits: snap.flowSummary,
          cart: {needsCart: snap.schedule?.needsCart ?? [], generatedAt: snap.generatedAt},
          summary: {
            products: snap.productsSummary,
            flow: snap.flowSummary,
            productsSummary: snap.productsSummary,
            flowSummary: snap.flowSummary,
            generatedAt: snap.generatedAt,
          },
        });
      }
    } catch {
      // Snapshot push failure is non-fatal once job is reported
    }
  };

  // ---- 1. create_video (via Skill `auto-pipeline`) ----
  if (job.type === 'create_video') {
    const args = formatCreateVideoArgs(job);
    const resolvedCli = cli ?? findSkillCli(env);

    if (!resolvedCli?.found) {
      const error = 'Không tìm thấy Agent CLI (claude / agy / codex). Kiểm tra cài đặt CLI hoặc SKILL_CLI trong .env.';
      emitStatus({activeJob: null, lastError: error});
      if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
      return {status: 'failed', result: null, error};
    }

    const cmd = buildSkillCommand('auto-pipeline', args, {cli: resolvedCli, rootDir, env: jobEnv});
    const dashJobId = `tg-${jobId}-${Date.now().toString(36)}`;
    let currentStage = 'them-link';
    let currentMessage = stageLabel(currentStage);
    const recentLogs = [];
    const outputChunks = [];
    let lastStatusFlush = 0;

    const pushLogEntry = (entry) => {
      const item = {
        ts: new Date().toISOString(),
        stream: entry.stream ?? 'stdout',
        kind: entry.kind ?? 'text',
        text: String(entry.text ?? ''),
      };
      recentLogs.push(item);
      if (recentLogs.length > MAX_RECENT_LOGS) recentLogs.shift();
      outputChunks.push(item.text);
      if (typeof onLog === 'function') onLog(item);
    };

    const flushActiveJob = (force = false) => {
      const now = Date.now();
      if (!force && now - lastStatusFlush < 1000) return;
      lastStatusFlush = now;
      emitStatus({
        activeJob: {
          id: jobId,
          type: job.type,
          url: job.resolved_url || job.raw_url || payload.url || null,
          stage: currentStage,
          message: currentMessage,
          ...(lane != null ? {lane} : {}),
          ...(museAccount ? {museAccount} : {}),
          startedAt,
          recentLogs: recentLogs.slice(-20).map((l) => l.text),
        },
      });
    };

    pushLogEntry({stream: 'stdout', kind: 'system', text: `▶ [TG #${jobId}] ${cmd.slashCall}`});
    flushActiveJob(true);
    if (recordDashboardCache) {
      recordWorkerJobInDashboardCache(rootDir, {
        id: dashJobId,
        skill: 'auto-pipeline',
        args,
        command: `${cmd.bin} ${cmd.cliArgs.slice(0, -1).join(' ')}`,
        displayCommand: `[TG #${jobId}] ${cmd.displayCommand}`,
        status: 'running',
        exitCode: null,
        pid: null,
        startedAt,
        endedAt: null,
        logs: [...recentLogs],
      });
    }

    await safeHeartbeat(currentStage, currentMessage);

    let heartbeatTimer = null;
    if (heartbeatIntervalMs > 0) {
      heartbeatTimer = setInterval(() => {
        safeHeartbeat(currentStage, currentMessage);
      }, heartbeatIntervalMs);
      heartbeatTimer.unref();
    }

    let exitCode = null;
    let exitSignal = null;
    let spawnError = null;

    try {
      const result = await new Promise((resolve) => {
        const child = spawn(cmd.bin, cmd.cliArgs, {
          cwd: cmd.cwd,
          env: cmd.env,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        const handleLine = (rawLine, streamName) => {
          const trimmed = String(rawLine ?? '').trim();
          if (!trimmed) return;

          // Capture raw `result` text from Claude / Antigravity (`agy`) stream-json in case PIPELINE_RESULT is inside it
          if (streamName === 'stdout' && trimmed.startsWith('{') && trimmed.endsWith('}')) {
            try {
              const obj = JSON.parse(trimmed);
              if (obj?.type === 'result' && typeof obj.result === 'string' && obj.result.trim()) {
                outputChunks.push(obj.result);
              } else if (obj?.event === 'result' && typeof obj.result?.response === 'string' && obj.result.response.trim()) {
                outputChunks.push(obj.result.response);
              }
            } catch {
              // Ignore
            }
          }

          const entries = formatStreamLine(rawLine, streamName);
          for (const entry of entries) {
            pushLogEntry(entry);
            const nextStage = inferStageFromLog(entry.text, currentStage);
            if (nextStage && nextStage !== currentStage) {
              currentStage = nextStage;
              currentMessage = stageLabel(nextStage);
              flushActiveJob(true);
              safeHeartbeat(currentStage, currentMessage);
            }
          }
          flushActiveJob(false);
        };

        const attachReader = (readable, streamName) => {
          if (!readable) return;
          let buf = '';
          readable.setEncoding('utf8');
          readable.on('data', (chunk) => {
            buf += chunk;
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() ?? '';
            for (const line of lines) handleLine(line, streamName);
          });
          readable.on('end', () => {
            if (buf.trim()) handleLine(buf, streamName);
            buf = '';
          });
        };

        attachReader(child.stdout, 'stdout');
        attachReader(child.stderr, 'stderr');

        child.on('error', (err) => {
          spawnError = err;
          pushLogEntry({stream: 'stderr', kind: 'error', text: `✖ Không thể khởi chạy CLI: ${err.message}`});
          resolve({code: -1, signal: null});
        });

        child.on('close', (code, signal) => {
          resolve({code, signal});
        });
      });

      exitCode = result.code;
      exitSignal = result.signal;
    } finally {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
    }

    const fullOutput = outputChunks.join('\n');
    let parsed = parsePipelineResult(fullOutput);

    if (!parsed && !spawnError) {
      parsed = fallbackInspectWorkspace(rootDir, {
        startedAtMs,
        productId: job.product_id || payload.productId || null,
      });
    }

    // Normalize parsed fields so VPS Telegram Bot (`videoSlug`, `productSlug`, `productUrl`, `productId`)
    // and auto-pipeline (`video`, `slug`) always match, and always attach the product link for TikTok Showcase.
    if (parsed && typeof parsed === 'object') {
      if (!parsed.videoSlug && parsed.video) parsed.videoSlug = parsed.video;
      if (!parsed.productSlug && (parsed.product || parsed.slug)) {
        parsed.productSlug = parsed.product || parsed.slug;
      }
      const productsIdx = readJson(path.join(rootDir, 'products.json'), null)?.products ?? {};
      const wantedPid = String(parsed.productId ?? job.product_id ?? payload.productId ?? '').trim();
      const prodEntry =
        (parsed.productSlug && productsIdx[parsed.productSlug]) ||
        (wantedPid && Object.values(productsIdx).find((p) => String(p?.productId ?? '') === wantedPid)) ||
        null;
      const rawShortUrl = String(job.raw_url ?? payload.rawUrl ?? '').trim();
      const prodLinkCandidate =
        parsed.productUrl ||
        parsed.productLink ||
        (/^https?:\/\/(vt|vm)\.tiktok\.com\//i.test(rawShortUrl) ? rawShortUrl : '') ||
        prodEntry?.affiliateUrl ||
        prodEntry?.url ||
        rawShortUrl ||
        String(payload.url ?? '').trim() ||
        null;
      const resolvedProductId =
        String(parsed.productId ?? prodEntry?.productId ?? job.product_id ?? payload.productId ?? '').trim() || null;
      if (prodLinkCandidate) {
        parsed.productUrl = prodLinkCandidate;
        parsed.productLink = prodLinkCandidate;
      }
      if (resolvedProductId) parsed.productId = resolvedProductId;

      const rawSt = String(parsed.status ?? '').trim().toLowerCase();
      if (prodLinkCandidate && ['done', 'ready', 'scheduled', 'needs_review'].includes(rawSt)) {
        const existingMsg = String(parsed.message ?? '').trim();
        if (!existingMsg.includes(prodLinkCandidate)) {
          const linkNote = `🔗 Link SP (thêm trưng bày): ${prodLinkCandidate}${resolvedProductId ? `\n🆔 Mã SP: ${resolvedProductId}` : ''}`;
          parsed.message = existingMsg ? `${existingMsg}\n${linkNote}` : linkNote;
        }
      }
    }

    const VALID_REPORT_STATUSES = new Set(['done', 'rejected', 'needs_review', 'failed', 'cancelled']);
    let finalStatus;
    let finalError = null;
    if (spawnError) {
      finalStatus = 'failed';
      finalError = `Không thể khởi chạy Agent CLI: ${spawnError.message}`;
    } else if (parsed) {
      const rawStatus = String(parsed.status ?? '').trim().toLowerCase();
      if (rawStatus === 'error' || rawStatus === 'failed') {
        finalStatus = 'failed';
        finalError = parsed.error || parsed.reason || parsed.message || summarizeFailureOutput(fullOutput, exitCode, exitSignal);
      } else if (rawStatus === 'ready' || rawStatus === 'scheduled') {
        finalStatus = 'done';
      } else if (VALID_REPORT_STATUSES.has(rawStatus)) {
        finalStatus = rawStatus;
        if (rawStatus === 'needs_review' || rawStatus === 'rejected') {
          finalError = parsed.reason || parsed.error || null;
        }
      } else {
        finalStatus = exitCode === 0 ? 'done' : 'failed';
        if (finalStatus === 'failed') finalError = summarizeFailureOutput(fullOutput, exitCode, exitSignal);
      }
    } else {
      finalStatus = 'failed';
      finalError = summarizeFailureOutput(fullOutput, exitCode, exitSignal);
    }

    const images = collectResultImages(parsed, rootDir);

    if (recordDashboardCache) {
      recordWorkerJobInDashboardCache(rootDir, {
        id: dashJobId,
        skill: 'auto-pipeline',
        args,
        command: `${cmd.bin} ${cmd.cliArgs.slice(0, -1).join(' ')}`,
        displayCommand: `[TG #${jobId}] ${cmd.displayCommand}`,
        status: finalStatus === 'failed' ? 'error' : 'done',
        exitCode,
        pid: null,
        startedAt,
        endedAt: new Date().toISOString(),
        logs: recentLogs,
      });
    }

    emitStatus({activeJob: null, lastError: finalError});

    if (client?.report) {
      await client.report({
        jobId,
        status: finalStatus,
        result: parsed,
        error: finalError,
        images,
      });
    }

    await doPushSnapshot();
    return {status: finalStatus, result: parsed, error: finalError, images};
  }

  // ---- 2. cancel_schedule ----
  if (job.type === 'cancel_schedule') {
    const video = String(payload.video ?? payload.videoSlug ?? payload.slug ?? '').trim();
    const channel = String(payload.channel || defaultChannel).trim();
    if (!video) {
      const error = 'Thiếu tên video cần hủy lịch (payload_json.video)';
      if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
      return {status: 'failed', result: null, error};
    }

    emitStatus({
      activeJob: {id: jobId, type: job.type, stage: 'dang-video', message: `Đang hủy lịch ${video}`, startedAt},
    });
    await safeHeartbeat('dang-video', `Đang hủy lịch ${video} trên kênh ${channel}`);

    const scriptPath = path.join(rootDir, 'scripts', 'publish.mjs');
    const res = await runNodeScript([scriptPath, 'cancel', video, '--channel', channel], {rootDir, env});
    emitStatus({activeJob: null});

    if (res.exitCode !== 0) {
      const error = (res.stderr || res.stdout || `publish.mjs cancel thất bại (exit ${res.exitCode})`).trim().slice(0, 500);
      if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
      return {status: 'failed', result: null, error};
    }

    const result = {
      action: 'cancel_schedule',
      video,
      videoSlug: video,
      channel,
      message: `Đã hủy lịch ${video} trên kênh ${channel}`,
      output: res.stdout.trim(),
    };
    if (client?.report) await client.report({jobId, status: 'done', result, error: null});
    await doPushSnapshot();
    return {status: 'done', result, error: null};
  }

  // ---- 3. approve_schedule ----
  if (job.type === 'approve_schedule') {
    const video = String(payload.video ?? payload.videoSlug ?? payload.slug ?? '').trim();
    const channel = String(payload.channel || defaultChannel).trim();
    if (!video) {
      const error = 'Thiếu tên video cần duyệt đăng (payload_json.video)';
      if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
      return {status: 'failed', result: null, error};
    }

    emitStatus({
      activeJob: {id: jobId, type: job.type, stage: 'dang-video', message: `Đang lên lịch ${video}`, startedAt},
    });
    await safeHeartbeat('dang-video', `Đang lên lịch ${video} lên kênh ${channel}`);

    const scriptPath = path.join(rootDir, 'scripts', 'publish.mjs');
    // Use `--max-days=30` so publish.mjs parses it safely regardless of valued-flag list
    const scriptArgs = [
      scriptPath,
      'schedule',
      video,
      '--channel',
      channel,
      '--max-days=30',
      '--allow-dialogue-issues',
    ];
    if (payload.at) scriptArgs.push('--at', String(payload.at));
    if (payload.allowSameProduct) scriptArgs.push('--allow-same-product');

    const res = await runNodeScript(scriptArgs, {rootDir, env});
    emitStatus({activeJob: null});

    if (res.exitCode !== 0) {
      const error = (res.stderr || res.stdout || `publish.mjs schedule thất bại (exit ${res.exitCode})`).trim().slice(0, 500);
      if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
      return {status: 'failed', result: null, error};
    }

    const slotMatch = res.stdout.match(/lúc\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})/);
    const slot = slotMatch?.[1] ?? null;
    const result = {
      action: 'approve_schedule',
      video,
      videoSlug: video,
      channel,
      slot,
      message: slot ? `Đã lên lịch ${video} vào ${slot} (${channel})` : `Đã lên lịch ${video} (${channel})`,
      output: res.stdout.trim(),
    };
    if (client?.report) await client.report({jobId, status: 'done', result, error: null});
    await doPushSnapshot();
    return {status: 'done', result, error: null};
  }

  // ---- 4. mark_cart ----
  if (job.type === 'mark_cart') {
    const video = String(payload.video ?? payload.videoSlug ?? payload.slug ?? '').trim();
    const channel = String(payload.channel || defaultChannel).trim();
    const undo = Boolean(payload.undo);
    if (!video) {
      const error = 'Thiếu tên video cần đánh dấu giỏ hàng (payload_json.video)';
      if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
      return {status: 'failed', result: null, error};
    }

    emitStatus({
      activeJob: {id: jobId, type: job.type, stage: 'dang-video', message: `Cập nhật giỏ hàng ${video}`, startedAt},
    });
    await safeHeartbeat('dang-video', `Đang ${undo ? 'bỏ đánh dấu' : 'đánh dấu'} giỏ hàng cho ${video}`);

    const scriptPath = path.join(rootDir, 'scripts', 'publish.mjs');
    const scriptArgs = [scriptPath, 'cart', video, '--channel', channel, ...(undo ? ['--undo'] : [])];
    const res = await runNodeScript(scriptArgs, {rootDir, env});
    emitStatus({activeJob: null});

    if (res.exitCode !== 0) {
      const error = (res.stderr || res.stdout || `publish.mjs cart thất bại (exit ${res.exitCode})`).trim().slice(0, 500);
      if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
      return {status: 'failed', result: null, error};
    }

    const result = {
      action: 'mark_cart',
      video,
      videoSlug: video,
      channel,
      undo,
      message: undo ? `Đã bỏ đánh dấu giỏ hàng ${video}` : `Đã đánh dấu gắn giỏ hàng ${video}`,
      output: res.stdout.trim(),
    };
    if (client?.report) await client.report({jobId, status: 'done', result, error: null});
    await doPushSnapshot();
    return {status: 'done', result, error: null};
  }

  // ---- 5. sync_status ----
  if (job.type === 'sync_status') {
    emitStatus({
      activeJob: {id: jobId, type: job.type, stage: 'dang-video', message: 'Đang đồng bộ trạng thái Zernio', startedAt},
    });
    await safeHeartbeat('dang-video', 'Đang đồng bộ trạng thái bài đăng từ Zernio');

    const scriptPath = path.join(rootDir, 'scripts', 'publish.mjs');
    const scriptArgs = [scriptPath, 'status'];
    if (payload.channel) scriptArgs.push('--channel', String(payload.channel));
    if (payload.days) scriptArgs.push('--days', String(payload.days));

    const res = await runNodeScript(scriptArgs, {rootDir, env});
    emitStatus({activeJob: null});

    if (res.exitCode !== 0) {
      const error = (res.stderr || res.stdout || `publish.mjs status thất bại (exit ${res.exitCode})`).trim().slice(0, 500);
      if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
      return {status: 'failed', result: null, error};
    }

    // Push snapshot BEFORE reporting done so VPS has fresh schedule immediately
    await doPushSnapshot();
    const result = {
      action: 'sync_status',
      message: 'Đã đồng bộ trạng thái Zernio và cập nhật lịch đăng mới nhất',
      output: res.stdout.trim(),
    };
    if (client?.report) await client.report({jobId, status: 'done', result, error: null});
    return {status: 'done', result, error: null};
  }

  // ---- Unknown job type ----
  const error = `Loại job không được hỗ trợ: "${job.type}"`;
  if (client?.report) await client.report({jobId, status: 'failed', result: null, error});
  return {status: 'failed', result: null, error};
}

// ---------------------------------------------------------------------------
// SSH Tunnel Manager (auto-reconnect)
// ---------------------------------------------------------------------------

function waitForTcpPort(port, host = '127.0.0.1', timeoutMs = 8_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const attempt = () => {
      const socket = net.createConnection({host, port});
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() >= deadline) return resolve(false);
        setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

export function startSshTunnel({sshHost = 'vps-edu', localPort = 4174, remotePort = 4174, log = console.log} = {}) {
  let child = null;
  let stopped = false;
  let reconnectTimer = null;
  let attempt = 0;

  const args = [
    '-o', 'ServerAliveInterval=15',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'ExitOnForwardFailure=yes',
    '-N',
    '-L', `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`,
    sshHost,
  ];

  const launch = () => {
    if (stopped) return;
    log(`🔐 Mở SSH tunnel: 127.0.0.1:${localPort} → ${sshHost}:127.0.0.1:${remotePort}`);
    child = spawn('ssh', args, {stdio: ['ignore', 'pipe', 'pipe']});

    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk) => {
      const msg = chunk.trim();
      if (msg) console.error(`[ssh-tunnel] ${msg}`);
    });

    child.on('error', (err) => {
      console.error(`✖ [ssh-tunnel] Lỗi chạy ssh: ${err.message}`);
    });

    child.on('close', (code, signal) => {
      child = null;
      if (stopped) return;
      attempt++;
      const delayMs = Math.min(30_000, 2_000 * Math.pow(2, Math.min(attempt - 1, 4)));
      console.warn(`⚠ [ssh-tunnel] Đóng kết nối (code=${code}, signal=${signal}). Thử kết nối lại sau ${Math.round(delayMs / 1000)}s…`);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        launch();
      }, delayMs);
      reconnectTimer.unref();
    });
  };

  launch();

  return {
    async waitReady(timeoutMs = 8_000) {
      const ok = await waitForTcpPort(localPort, '127.0.0.1', timeoutMs);
      if (ok) attempt = 0;
      return ok;
    },
    stop() {
      stopped = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (child && !child.killed) {
        const proc = child;
        try {
          proc.kill('SIGTERM');
        } catch {
          // Ignore
        }
        const killer = setTimeout(() => {
          try {
            if (!proc.killed) proc.kill('SIGKILL');
          } catch {
            // Ignore
          }
        }, 2_000);
        killer.unref();
      }
    },
  };
}

async function probeDirectUrl(url, secret) {
  try {
    const headers = {Accept: 'application/json'};
    if (secret) headers.Authorization = `Bearer ${secret}`;
    const res = await fetch(`${url}/api/worker/state`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(4_000),
    });
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      return {ok: false, reason: `HTTP ${res.status}`};
    }
    return {ok: true, status: res.status};
  } catch (err) {
    return {ok: false, reason: err.cause?.code || err.message || 'network error'};
  }
}

// ---------------------------------------------------------------------------
// CLI Daemon Loop
// ---------------------------------------------------------------------------

function printHelp() {
  console.log([
    'Local Skill Worker Daemon cho Telegram VPS Bot (@vukayaffbot)',
    '',
    'Cách dùng:',
    '  node scripts/worker.mjs [cờ]',
    '',
    'Cờ hỗ trợ:',
    '  --url <url>          Ghi đè VPS_BOT_URL (vd: https://aff.vukay.cloud)',
    '  --concurrency <N|auto> Số luồng chạy song song (mặc định 1; "auto" = số tài khoản Muse)',
    '  --ssh-tunnel         Mở và giữ sống SSH tunnel tới VPS (auto-reconnect)',
    '  --fallback-ssh       Nếu HTTPS chưa sẵn sàng thì tự rơi về SSH tunnel',
    '  --once               Chạy tối đa 1 job (hoặc kiểm tra 1 lượt) rồi thoát',
    '  --ssh-host <host>    Host SSH (mặc định: VPS_SSH_HOST hoặc vps-edu)',
    '  --local-port <port>  Cổng local tunnel (mặc định: 4174)',
    '  --remote-port <port> Cổng remote VPS (mặc định: 4174)',
    '',
    'Biến môi trường (.env):',
    '  VPS_BOT_URL, WORKER_SHARED_SECRET, WORKER_CONCURRENCY, VPS_SSH_HOST,',
    '  VPS_TUNNEL_LOCAL_PORT, VPS_TUNNEL_REMOTE_PORT, WORKER_ID',
  ].join('\n'));
}

async function runWorkerCli() {
  loadEnvIfPresent(ROOT);
  const cfg = resolveWorkerConfig({argv: process.argv.slice(2), env: process.env});
  if (cfg.help) {
    printHelp();
    return;
  }

  if (!cfg.secret) {
    console.error('✖ Thiếu WORKER_SHARED_SECRET trong .env — không thể xác thực với VPS Bot.');
    process.exit(1);
  }

  let effectiveUrl = cfg.effectiveUrl;
  let mode = cfg.mode;
  let tunnel = null;

  if (cfg.useSshTunnel) {
    tunnel = startSshTunnel({
      sshHost: cfg.sshHost,
      localPort: cfg.localPort,
      remotePort: cfg.remotePort,
    });
    const ready = await tunnel.waitReady(8_000);
    if (!ready) {
      console.warn(`⚠ Chưa thấy cổng 127.0.0.1:${cfg.localPort} mở sau 8s — worker vẫn sẽ thử kết nối lại.`);
    }
  } else if (cfg.fallbackSsh) {
    const probe = await probeDirectUrl(effectiveUrl, cfg.secret);
    if (!probe.ok) {
      console.warn(`⚠ Không kết nối được ${effectiveUrl} (${probe.reason}). Rơi về SSH tunnel qua ${cfg.sshHost}…`);
      tunnel = startSshTunnel({
        sshHost: cfg.sshHost,
        localPort: cfg.localPort,
        remotePort: cfg.remotePort,
      });
      await tunnel.waitReady(8_000);
      effectiveUrl = `http://127.0.0.1:${cfg.localPort}`;
      mode = 'ssh-tunnel-fallback';
    }
  }

  const client = createWorkerClient({
    baseUrl: effectiveUrl,
    secret: cfg.secret,
    workerId: cfg.workerId,
  });

  const statusFile = workerStatusFileOf(ROOT);
  const activeJobsByLane = new Map();
  const status = {
    pid: process.pid,
    workerId: cfg.workerId,
    concurrency: cfg.concurrency,
    online: true,
    startedAt: new Date().toISOString(),
    lastPollAt: null,
    updatedAt: new Date().toISOString(),
    vpsUrl: cfg.vpsUrl,
    effectiveUrl,
    mode,
    activeJob: null,
    activeJobs: [],
    paused: false,
    lastError: null,
  };

  const persistStatus = (patch = {}) => {
    const activeJobs = [...activeJobsByLane.values()];
    Object.assign(status, patch, {
      activeJobs,
      activeJob: activeJobs[0] ?? null,
      updatedAt: new Date().toISOString(),
    });
    try {
      writeJson(statusFile, status);
    } catch {
      // Non-fatal
    }
  };

  persistStatus();

  let stopping = false;
  const pollAborts = new Set();

  const shutdown = (sig) => {
    if (stopping) return;
    stopping = true;
    console.log(`\n⏹ Nhận ${sig} — đang dừng Local Worker…`);
    for (const ac of pollAborts) ac.abort();
    activeJobsByLane.clear();
    persistStatus({online: false, stoppedAt: new Date().toISOString()});
    tunnel?.stop();
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  let snapshotInFlight = null;
  let lastSnapshotAt = 0;
  const pushSnapshot = async ({syncZernio = true} = {}) => {
    if (snapshotInFlight) return snapshotInFlight;
    snapshotInFlight = (async () => {
      try {
        const snap = await buildSnapshotPayload({rootDir: ROOT, env: process.env, syncZernio});
        await client.snapshot({
          schedule: snap.schedule,
          products: snap.productsSummary,
          credits: snap.flowSummary,
          cart: {needsCart: snap.schedule?.needsCart ?? [], generatedAt: snap.generatedAt},
          summary: {
            products: snap.productsSummary,
            flow: snap.flowSummary,
            productsSummary: snap.productsSummary,
            flowSummary: snap.flowSummary,
            generatedAt: snap.generatedAt,
          },
        });
        lastSnapshotAt = Date.now();
      } finally {
        snapshotInFlight = null;
      }
    })();
    return snapshotInFlight;
  };

  const museList = museAccounts();
  const laneCount = cfg.once ? 1 : cfg.concurrency;
  const envMuseAccount = process.env.MUSE_ACCOUNT?.trim() || null;
  const laneMuse = (laneIdx) =>
    laneCount === 1 && envMuseAccount
      ? envMuseAccount
      : museList.length
        ? museList[laneIdx % museList.length].label
        : null;

  const cliInfo = findSkillCli(process.env);
  console.log(`🤖 Affiliate Local Worker (${cfg.workerId}) đã khởi động`);
  console.log(`   • Kết nối : ${effectiveUrl} (chế độ: ${mode})`);
  console.log(`   • Luồng   : ${laneCount} ${laneCount > 1 ? `song song (${Array.from({length: laneCount}, (_, i) => laneMuse(i) ?? `lane-${i + 1}`).join(', ')})` : 'tuần tự'}`);
  console.log(`   • Agent   : ${cliInfo.found ? `${cliInfo.bin} (${cliInfo.path})` : 'CHƯA TÌM THẤY CLI!'}`);
  console.log(`   • Trạng thái lưu tại: ${path.relative(ROOT, statusFile)}`);

  // Initial snapshot push (best effort)
  try {
    await pushSnapshot();
    console.log('   ✔ Đã đồng bộ snapshot lịch đăng lên VPS.');
  } catch (err) {
    console.warn(`   ⚠ Chưa đẩy được snapshot ban đầu: ${err.message}`);
    persistStatus({lastError: err.message});
  }

  const runLane = async (laneIdx) => {
    const laneNo = laneIdx + 1;
    const assignedMuse = laneMuse(laneIdx);
    const lanePrefix = laneCount > 1 ? `[L${laneNo}${assignedMuse ? `/${assignedMuse}` : ''}] ` : '';
    let errorStreak = 0;

    if (laneIdx > 0) await sleep(laneIdx * 400);

    while (!stopping) {
      const pollAbort = new AbortController();
      pollAborts.add(pollAbort);
      persistStatus({lastPollAt: new Date().toISOString()});

      try {
        const data = await client.claim({waitMs: cfg.waitMs, signal: pollAbort.signal});
        pollAborts.delete(pollAbort);
        errorStreak = 0;
        persistStatus({paused: Boolean(data?.paused), lastError: null});

        if (data?.job) {
          const job = data.job;
          console.log(`\n📥 ${lanePrefix}Nhận job #${job.id} (${job.type})${job.raw_url ? ` · ${job.raw_url}` : ''}`);
          const outcome = await executeJob(job, {
            client,
            rootDir: ROOT,
            env: process.env,
            defaultChannel: cfg.defaultChannel,
            lane: laneNo,
            museAccount: assignedMuse,
            pushSnapshot: () => pushSnapshot(),
            onStatusUpdate: (patch) => {
              if ('activeJob' in patch) {
                if (patch.activeJob) activeJobsByLane.set(laneNo, patch.activeJob);
                else activeJobsByLane.delete(laneNo);
              }
              const {activeJob: _ignored, ...rest} = patch;
              persistStatus(rest);
            },
            onLog: (entry) => {
              const streamTag = entry.stream === 'stderr' ? '[err]' : '';
              console.log(`  ${lanePrefix}${streamTag}${entry.text}`);
            },
          });
          activeJobsByLane.delete(laneNo);
          persistStatus();
          console.log(`✔ ${lanePrefix}Hoàn tất job #${job.id}: status=${outcome.status}${outcome.error ? ` (${outcome.error})` : ''}`);
          if (cfg.once) break;
        } else {
          if (cfg.once) {
            console.log('ℹ Không có job nào đang chờ (--once). Thoát.');
            break;
          }
          if (laneIdx === 0 && Date.now() - lastSnapshotAt >= IDLE_SNAPSHOT_INTERVAL_MS) {
            try {
              await pushSnapshot();
            } catch {
              // Non-fatal
            }
          }
          if (data?.paused) {
            await sleep(3_000);
          } else {
            await sleep(300);
          }
        }
      } catch (err) {
        pollAborts.delete(pollAbort);
        if (stopping || err?.name === 'AbortError') break;
        errorStreak++;
        const backoffMs = Math.min(30_000, 2_000 * Math.pow(2, Math.min(errorStreak - 1, 4)));
        console.warn(`⚠ ${lanePrefix}Lỗi poll VPS (${err.message}). Thử lại sau ${Math.round(backoffMs / 1000)}s…`);
        persistStatus({lastError: err.message});
        if (cfg.once) {
          process.exitCode = 1;
          break;
        }
        await sleep(backoffMs);
      }
    }
  };

  await Promise.all(Array.from({length: laneCount}, (_, i) => runLane(i)));

  activeJobsByLane.clear();
  persistStatus({online: false, stoppedAt: new Date().toISOString()});
  tunnel?.stop();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runWorkerCli().catch((err) => {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  });
}
