// Durable SQLite job queue, snapshot cache, and bot settings using Node 22+ built-in node:sqlite.
// Zero external dependencies.
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

export const JOB_TYPES = Object.freeze([
  'create_video',
  'cancel_schedule',
  'approve_schedule',
  'mark_cart',
  'sync_status',
]);

export const LIGHTWEIGHT_JOB_TYPES = Object.freeze([
  'cancel_schedule',
  'mark_cart',
  'sync_status',
  'approve_schedule',
]);

export const JOB_STATUSES = Object.freeze([
  'queued',
  'running',
  'needs_review',
  'done',
  'rejected',
  'failed',
  'cancelled',
]);

const TERMINAL_REPORT_STATUSES = new Set([
  'done',
  'rejected',
  'needs_review',
  'failed',
  'cancelled',
]);

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_LEASE_MS = 600_000;

export const AI_PRESETS = Object.freeze({
  muse: Object.freeze({
    key: 'muse',
    provider: 'muse',
    model: null,
    mode: null,
    duration: 20,
    durations: [10, 20, 30],
    creditsPerClip: 0,
    clipSeconds: 10,
    label: 'Muse AI',
  }),
  'veo-fast': Object.freeze({
    key: 'veo-fast',
    provider: 'flow',
    model: 'veo-fast',
    mode: 'frames',
    duration: 24,
    durations: [8, 16, 24],
    creditsPerClip: 20,
    clipSeconds: 8,
    label: 'Google Flow · Veo 3.1 - Fast',
  }),
  'veo-lite': Object.freeze({
    key: 'veo-lite',
    provider: 'flow',
    model: 'veo-lite',
    mode: 'frames',
    duration: 24,
    durations: [8, 16, 24],
    creditsPerClip: 10,
    clipSeconds: 8,
    label: 'Google Flow · Veo 3.1 - Lite',
  }),
  omni: Object.freeze({
    key: 'omni',
    provider: 'flow',
    model: 'omni',
    mode: 'ingredients',
    duration: 15,
    durations: [15, 30],
    creditsPerClip: 60,
    clipSeconds: 15,
    label: 'Google Flow · Omni 1.2 Flash',
  }),
});

export const DEFAULT_AI_CONFIG = Object.freeze({
  provider: 'muse',
  model: null,
  mode: null,
  duration: 20,
});

function presetForInput(input) {
  if (!input || typeof input !== 'object') return AI_PRESETS.muse;
  const prov = String(input.provider ?? '').trim().toLowerCase();
  const mod = String(input.model ?? input.flowModel ?? '').trim().toLowerCase();
  if (prov === 'muse') return AI_PRESETS.muse;
  if (prov === 'flow' || prov === 'veo') {
    if (mod === 'veo-lite' || mod === 'lite') return AI_PRESETS['veo-lite'];
    if (mod === 'omni') return AI_PRESETS.omni;
    return AI_PRESETS['veo-fast'];
  }
  return AI_PRESETS.muse;
}

export function normalizeAiConfig(input = null) {
  if (!input || typeof input !== 'object') return {...DEFAULT_AI_CONFIG};
  const preset = presetForInput(input);
  const rawMode = String(input.mode ?? input.flowMode ?? '').trim().toLowerCase();
  const mode =
    preset.provider === 'flow'
      ? ['frames', 'frame', 'khung-hinh', 'khung_hinh'].includes(rawMode)
        ? 'frames'
        : ['ingredients', 'ingredient', 'thanh-phan', 'thanh_phan'].includes(rawMode)
          ? 'ingredients'
          : preset.mode
      : null;
  const reqDuration = Number(input.duration);
  const duration = preset.durations.includes(reqDuration) ? reqDuration : preset.duration;
  return {
    provider: preset.provider,
    model: preset.model,
    mode,
    duration,
  };
}

/**
 * Parses `/set-ai <args>` tokens like:
 *   "muse", "muse 30", "flow", "flow 16", "veo", "veo 24", "veo-fast", "veo-lite 16",
 *   "flow lite", "flow omni 30", "veo ingredients".
 * Returns `{ ok: true, config }` or `{ ok: false, error }`.
 */
export function parseAiCommandArgs(rawArgs = '') {
  const tokens = String(rawArgs ?? '')
    .trim()
    .toLowerCase()
    .split(/[\s,|:]+/)
    .filter(Boolean);
  if (!tokens.length) return {ok: false, error: 'Thiếu tên AI'};

  let presetKey = null;
  let duration = null;
  let mode = null;

  for (const tok of tokens) {
    if (/^\d+s?$/.test(tok)) {
      duration = Number(tok.replace(/s$/, ''));
      continue;
    }
    if (['frames', 'frame', 'khung-hinh', 'khunghinh', 'khung_hinh'].includes(tok)) {
      mode = 'frames';
      continue;
    }
    if (['ingredients', 'ingredient', 'thanh-phan', 'thanhphan', 'thanh_phan'].includes(tok)) {
      mode = 'ingredients';
      continue;
    }
    if (['muse', 'museai', 'muse-ai'].includes(tok)) {
      presetKey = 'muse';
      continue;
    }
    if (['veo-lite', 'veolite', 'lite', 'flow-lite', 'veo3-lite', 'veo-3.1-lite'].includes(tok)) {
      presetKey = 'veo-lite';
      continue;
    }
    if (['omni', 'flow-omni', 'omni-1.2', 'omni-flash'].includes(tok)) {
      presetKey = 'omni';
      continue;
    }
    if (['flow', 'google-flow', 'googleflow', 'veo', 'veo3', 'veo3.1', 'veo-3.1', 'veo-fast', 'veofast', 'fast', 'flow-veo', 'veo-3.1-fast'].includes(tok)) {
      // Allow "flow lite" / "flow omni" where "flow" came first and "lite"/"omni" overrides later
      if (!presetKey) presetKey = 'veo-fast';
      continue;
    }
    return {ok: false, error: `Không nhận diện được tham số "${tok}"`};
  }

  if (!presetKey) {
    return {ok: false, error: 'Cần chọn AI: muse, flow (veo-fast), veo-lite hoặc omni'};
  }

  const preset = AI_PRESETS[presetKey];
  if (duration != null && !preset.durations.includes(duration)) {
    return {
      ok: false,
      error: `Thời lượng ${duration}s không hợp lệ cho ${preset.label} (chọn: ${preset.durations.map((d) => `${d}s`).join(', ')})`,
    };
  }

  return {
    ok: true,
    config: normalizeAiConfig({
      provider: preset.provider,
      model: preset.model,
      mode: preset.provider === 'flow' ? mode ?? preset.mode : null,
      duration: duration ?? preset.duration,
    }),
  };
}

export function formatAiLabel(aiConfig) {
  const cfg = normalizeAiConfig(aiConfig);
  if (cfg.provider === 'muse') return `🤖 Muse AI (${cfg.duration}s)`;
  const preset = presetForInput(cfg);
  const modeVi = cfg.mode === 'frames' ? 'Khung hình' : 'Thành phần';
  const clips = Math.max(1, Math.round(cfg.duration / preset.clipSeconds));
  const estCredits = preset.creditsPerClip * clips;
  return `🌊 ${preset.label} · ${modeVi} · ${cfg.duration}s (~${estCredits} credit)`;
}

export function formatAiShortBadge(aiConfig) {
  const cfg = normalizeAiConfig(aiConfig);
  if (cfg.provider === 'muse') return `🤖 Muse ${cfg.duration}s`;
  if (cfg.model === 'veo-lite') return `⚡ Veo Lite ${cfg.duration}s`;
  if (cfg.model === 'omni') return `✨ Omni ${cfg.duration}s`;
  return `🌊 Veo Fast ${cfg.duration}s`;
}

function safeJsonParse(raw, fallback = null) {
  if (raw == null || raw === '') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function serializeJson(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function hydrateJob(row) {
  if (!row) return null;
  return {
    ...row,
    priority: Number(row.priority ?? 0),
    force_quality: Number(row.force_quality ?? 0),
    attempts: Number(row.attempts ?? 0),
    lease_until: row.lease_until == null ? null : Number(row.lease_until),
    payload: safeJsonParse(row.payload_json, null),
    result: safeJsonParse(row.result_json, null),
  };
}

export class QueueDB {
  /**
   * @param {string} dbPath Path to SQLite file or ':memory:'
   * @param {{now?: () => number}} [options]
   */
  constructor(dbPath = ':memory:', options = {}) {
    this.dbPath = dbPath;
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();

    if (dbPath && dbPath !== ':memory:') {
      mkdirSync(path.dirname(path.resolve(dbPath)), {recursive: true});
    }

    this.db = new DatabaseSync(dbPath);
    this._initPragmasAndSchema();
  }

  _initPragmasAndSchema() {
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL DEFAULT 'create_video',
        status TEXT NOT NULL DEFAULT 'queued',
        stage TEXT,
        priority INTEGER DEFAULT 0,
        chat_id TEXT,
        source_message_id INTEGER,
        status_message_id INTEGER,
        raw_url TEXT,
        resolved_url TEXT,
        product_id TEXT,
        title_hint TEXT,
        character_hint TEXT,
        force_quality INTEGER DEFAULT 0,
        payload_json TEXT,
        result_json TEXT,
        error_message TEXT,
        worker_id TEXT,
        lease_until INTEGER,
        attempts INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_jobs_claim ON jobs(status, priority DESC, id ASC);
      CREATE INDEX IF NOT EXISTS idx_jobs_product ON jobs(product_id, status, updated_at);
      CREATE INDEX IF NOT EXISTS idx_jobs_raw_url ON jobs(raw_url, status, updated_at);

      CREATE TABLE IF NOT EXISTS snapshots (
        key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    const nowIso = new Date(this.now()).toISOString();
    this.db
      .prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
      .run('paused', '0', nowIso);
  }

  _nowMs() {
    return this.now();
  }

  _nowIso() {
    return new Date(this._nowMs()).toISOString();
  }

  _inTransaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure if transaction already aborted
      }
      throw err;
    }
  }

  // -------------------------------------------------------------------------
  // Settings
  // -------------------------------------------------------------------------

  getSetting(key, defaultValue = null) {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(String(key));
    return row ? row.value : defaultValue;
  }

  setSetting(key, value) {
    const nowIso = this._nowIso();
    this.db
      .prepare(
        `INSERT INTO settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(String(key), String(value), nowIso);
  }

  isPaused() {
    return this.getSetting('paused', '0') === '1';
  }

  setPaused(paused) {
    this.setSetting('paused', paused ? '1' : '0');
    return this.isPaused();
  }

  getAiConfig() {
    const raw = this.getSetting('ai_config', '');
    if (!raw) return {...DEFAULT_AI_CONFIG};
    const parsed = safeJsonParse(raw, null);
    return normalizeAiConfig(parsed);
  }

  setAiConfig(input) {
    const normalized = normalizeAiConfig(input);
    this.setSetting('ai_config', JSON.stringify(normalized));
    return normalized;
  }

  getOwnerChatId() {
    const val = this.getSetting('owner_chat_id', '');
    return val ? String(val) : null;
  }

  setOwnerChatId(chatId) {
    if (chatId == null || chatId === '') return;
    this.setSetting('owner_chat_id', String(chatId));
  }

  getAllowedUserIds() {
    const raw = this.getSetting('allowed_user_ids', '');
    if (!raw) return [];
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  addAllowedUserId(userId) {
    const id = String(userId).trim();
    if (!id) return this.getAllowedUserIds();
    const list = new Set(this.getAllowedUserIds());
    list.add(id);
    const arr = [...list];
    this.setSetting('allowed_user_ids', arr.join(','));
    return arr;
  }

  // -------------------------------------------------------------------------
  // Jobs
  // -------------------------------------------------------------------------

  getJob(jobId) {
    const row = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(Number(jobId));
    return hydrateJob(row);
  }

  findDuplicateCreateVideo({productId = null, rawUrl = null} = {}) {
    const pid = productId ? String(productId).trim() : null;
    const url = rawUrl ? String(rawUrl).trim() : null;
    if (!pid && !url) return null;

    const cutoffIso = new Date(this._nowMs() - SEVEN_DAYS_MS).toISOString();
    const matchClauses = [];
    const params = [];

    if (pid) {
      matchClauses.push('product_id = ?');
      params.push(pid);
    }
    if (url) {
      matchClauses.push('raw_url = ?');
      params.push(url);
    }

    const sql = `
      SELECT * FROM jobs
      WHERE type = 'create_video'
        AND (${matchClauses.join(' OR ')})
        AND (
          status IN ('queued', 'running', 'needs_review')
          OR (status = 'done' AND updated_at >= ?)
        )
      ORDER BY id DESC
      LIMIT 1
    `;
    params.push(cutoffIso);
    const row = this.db.prepare(sql).get(...params);
    return hydrateJob(row);
  }

  enqueueJob(input = {}) {
    const type = String(input.type ?? 'create_video');
    if (!JOB_TYPES.includes(type)) {
      throw new Error(`Unsupported job type: ${type}`);
    }

    const rawUrl = input.raw_url ?? input.rawUrl ?? null;
    const resolvedUrl = input.resolved_url ?? input.resolvedUrl ?? null;
    const productId = input.product_id ?? input.productId ?? null;
    const titleHint = input.title_hint ?? input.titleHint ?? null;
    const characterHint = input.character_hint ?? input.characterHint ?? null;
    const forceQuality = Number(Boolean(input.force_quality ?? input.forceQuality));
    const forceDuplicate = Boolean(input.force_duplicate ?? input.forceDuplicate);
    const priority = Number.isFinite(Number(input.priority)) ? Number(input.priority) : 0;
    const chatId = (input.chat_id ?? input.chatId) != null ? String(input.chat_id ?? input.chatId) : null;
    const sourceMessageId =
      (input.source_message_id ?? input.sourceMessageId) != null
        ? Number(input.source_message_id ?? input.sourceMessageId)
        : null;
    const statusMessageId =
      (input.status_message_id ?? input.statusMessageId) != null
        ? Number(input.status_message_id ?? input.statusMessageId)
        : null;
    const stage = input.stage ?? 'queued';
    const payloadJson = serializeJson(input.payload_json ?? input.payload ?? null);

    return this._inTransaction(() => {
      if (type === 'create_video' && !forceDuplicate) {
        const existing = this.findDuplicateCreateVideo({productId, rawUrl});
        if (existing) {
          return {duplicate: true, existing, job: null};
        }
      }

      const nowIso = this._nowIso();
      const stmt = this.db.prepare(`
        INSERT INTO jobs (
          type, status, stage, priority,
          chat_id, source_message_id, status_message_id,
          raw_url, resolved_url, product_id, title_hint, character_hint,
          force_quality, payload_json, result_json, error_message,
          worker_id, lease_until, attempts, created_at, updated_at
        ) VALUES (
          ?, 'queued', ?, ?,
          ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, NULL, NULL,
          NULL, NULL, 0, ?, ?
        )
      `);

      const info = stmt.run(
        type,
        stage,
        priority,
        chatId,
        sourceMessageId,
        statusMessageId,
        rawUrl ? String(rawUrl).trim() : null,
        resolvedUrl ? String(resolvedUrl).trim() : null,
        productId ? String(productId).trim() : null,
        titleHint ? String(titleHint).trim() : null,
        characterHint ? String(characterHint).trim() : null,
        forceQuality,
        payloadJson,
        nowIso,
        nowIso,
      );

      const job = this.getJob(Number(info.lastInsertRowid));
      return {duplicate: false, existing: null, job};
    });
  }

  _reclaimExpiredLeasesInTx(nowMs, nowIso) {
    const expired = this.db
      .prepare(
        `SELECT * FROM jobs
         WHERE status = 'running'
           AND lease_until IS NOT NULL
           AND lease_until < ?
         ORDER BY id ASC`,
      )
      .all(nowMs);

    const changes = [];
    for (const row of expired) {
      const attempts = Number(row.attempts ?? 0);
      if (attempts < 2) {
        this.db
          .prepare(
            `UPDATE jobs
             SET status = 'queued',
                 stage = 'requeued_timeout',
                 worker_id = NULL,
                 lease_until = NULL,
                 updated_at = ?
             WHERE id = ?`,
          )
          .run(nowIso, row.id);
        changes.push({id: row.id, action: 'requeued', job: this.getJob(row.id)});
      } else {
        this.db
          .prepare(
            `UPDATE jobs
             SET status = 'failed',
                 stage = 'worker_timeout',
                 error_message = ?,
                 lease_until = NULL,
                 updated_at = ?
             WHERE id = ?`,
          )
          .run('Mất kết nối worker (hết hạn lease sau nhiều lần thử)', nowIso, row.id);
        changes.push({id: row.id, action: 'failed', job: this.getJob(row.id)});
      }
    }
    return changes;
  }

  reclaimExpiredLeases() {
    return this._inTransaction(() => {
      return this._reclaimExpiredLeasesInTx(this._nowMs(), this._nowIso());
    });
  }

  claimNextJob(workerId, leaseMs = DEFAULT_LEASE_MS) {
    const wid = String(workerId ?? '').trim();
    if (!wid) throw new Error('workerId is required');
    const safeLeaseMs = Math.max(1000, Number(leaseMs) || DEFAULT_LEASE_MS);

    return this._inTransaction(() => {
      const nowMs = this._nowMs();
      const nowIso = new Date(nowMs).toISOString();

      this._reclaimExpiredLeasesInTx(nowMs, nowIso);

      const paused = this.isPaused();
      let candidate;
      if (paused) {
        const placeholders = LIGHTWEIGHT_JOB_TYPES.map(() => '?').join(', ');
        candidate = this.db
          .prepare(
            `SELECT * FROM jobs
             WHERE status = 'queued'
               AND type IN (${placeholders})
             ORDER BY priority DESC, id ASC
             LIMIT 1`,
          )
          .get(...LIGHTWEIGHT_JOB_TYPES);
      } else {
        candidate = this.db
          .prepare(
            `SELECT * FROM jobs
             WHERE status = 'queued'
             ORDER BY priority DESC, id ASC
             LIMIT 1`,
          )
          .get();
      }

      if (!candidate) return null;

      const leaseUntil = nowMs + safeLeaseMs;
      this.db
        .prepare(
          `UPDATE jobs
           SET status = 'running',
               worker_id = ?,
               lease_until = ?,
               attempts = attempts + 1,
               stage = CASE WHEN stage IS NULL OR stage = 'queued' OR stage = 'requeued_timeout' THEN 'claimed' ELSE stage END,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(wid, leaseUntil, nowIso, candidate.id);

      return this.getJob(candidate.id);
    });
  }

  heartbeatJob(jobId, workerId, info = {}, leaseMs = DEFAULT_LEASE_MS) {
    const id = Number(jobId);
    const wid = workerId ? String(workerId) : null;
    const safeLeaseMs = Math.max(1000, Number(leaseMs) || DEFAULT_LEASE_MS);

    return this._inTransaction(() => {
      const existing = this.getJob(id);
      if (!existing) return {ok: false, reason: 'Job not found', job: null};
      if (existing.status !== 'running') {
        return {ok: false, reason: `Job is not running (status=${existing.status})`, job: existing};
      }
      if (wid && existing.worker_id && existing.worker_id !== wid) {
        return {ok: false, reason: `Job owned by another worker (${existing.worker_id})`, job: existing};
      }

      const nowMs = this._nowMs();
      const nowIso = new Date(nowMs).toISOString();
      const leaseUntil = nowMs + safeLeaseMs;
      const nextStage = info?.stage != null && info.stage !== '' ? String(info.stage) : existing.stage;

      this.db
        .prepare(
          `UPDATE jobs
           SET lease_until = ?,
               stage = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(leaseUntil, nextStage, nowIso, id);

      return {ok: true, job: this.getJob(id), message: info?.message ?? null};
    });
  }

  completeJob(jobId, {status, result, error} = {}) {
    const id = Number(jobId);
    const nextStatus = String(status ?? '').trim();
    if (!TERMINAL_REPORT_STATUSES.has(nextStatus)) {
      throw new Error(`Invalid completion status: ${nextStatus}`);
    }

    return this._inTransaction(() => {
      const existing = this.getJob(id);
      if (!existing) return null;

      const nowIso = this._nowIso();
      const resultJson = result !== undefined ? serializeJson(result) : existing.result_json;
      const errorMessage = error !== undefined ? (error == null ? null : String(error)) : null;

      this.db
        .prepare(
          `UPDATE jobs
           SET status = ?,
               stage = ?,
               result_json = ?,
               error_message = ?,
               lease_until = NULL,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(nextStatus, nextStatus, resultJson, errorMessage, nowIso, id);

      return this.getJob(id);
    });
  }

  cancelJob(jobId) {
    const id = Number(jobId);
    return this._inTransaction(() => {
      const existing = this.getJob(id);
      if (!existing) return {ok: false, reason: 'Không tìm thấy job', job: null};
      if (existing.status !== 'queued') {
        return {
          ok: false,
          reason: `Chỉ hủy được job đang chờ (queued), trạng thái hiện tại: ${existing.status}`,
          job: existing,
        };
      }

      const nowIso = this._nowIso();
      this.db
        .prepare(
          `UPDATE jobs
           SET status = 'cancelled',
               stage = 'cancelled',
               lease_until = NULL,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(nowIso, id);

      return {ok: true, job: this.getJob(id)};
    });
  }

  requeueJob(jobId, patch = {}) {
    const id = Number(jobId);
    return this._inTransaction(() => {
      const existing = this.getJob(id);
      if (!existing) return null;

      const nowIso = this._nowIso();
      const forceQuality =
        patch.force_quality !== undefined || patch.forceQuality !== undefined
          ? Number(Boolean(patch.force_quality ?? patch.forceQuality))
          : existing.force_quality;
      const priority =
        patch.priority !== undefined && Number.isFinite(Number(patch.priority))
          ? Number(patch.priority)
          : existing.priority;
      const characterHint =
        patch.character_hint !== undefined || patch.characterHint !== undefined
          ? (patch.character_hint ?? patch.characterHint)
          : existing.character_hint;
      const stage = patch.stage != null ? String(patch.stage) : 'requeued';
      const statusMessageId =
        patch.status_message_id !== undefined || patch.statusMessageId !== undefined
          ? Number(patch.status_message_id ?? patch.statusMessageId)
          : existing.status_message_id;
      const payloadJson =
        patch.payload !== undefined || patch.payload_json !== undefined
          ? serializeJson(patch.payload_json ?? patch.payload)
          : existing.payload_json;

      this.db
        .prepare(
          `UPDATE jobs
           SET status = 'queued',
               stage = ?,
               priority = ?,
               character_hint = ?,
               force_quality = ?,
               status_message_id = ?,
               payload_json = ?,
               error_message = NULL,
               worker_id = NULL,
               lease_until = NULL,
               attempts = 0,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(stage, priority, characterHint, forceQuality, statusMessageId, payloadJson, nowIso, id);

      return this.getJob(id);
    });
  }

  updateJob(jobId, patch = {}) {
    const id = Number(jobId);
    return this._inTransaction(() => {
      const existing = this.getJob(id);
      if (!existing) return null;

      const sets = [];
      const params = [];
      const allowMap = {
        stage: 'stage',
        status_message_id: 'status_message_id',
        statusMessageId: 'status_message_id',
        resolved_url: 'resolved_url',
        resolvedUrl: 'resolved_url',
        product_id: 'product_id',
        productId: 'product_id',
        title_hint: 'title_hint',
        titleHint: 'title_hint',
        character_hint: 'character_hint',
        characterHint: 'character_hint',
        priority: 'priority',
        force_quality: 'force_quality',
        forceQuality: 'force_quality',
      };

      for (const [k, col] of Object.entries(allowMap)) {
        if (patch[k] !== undefined) {
          sets.push(`${col} = ?`);
          params.push(col === 'force_quality' ? Number(Boolean(patch[k])) : patch[k]);
        }
      }
      if (patch.payload !== undefined || patch.payload_json !== undefined) {
        sets.push('payload_json = ?');
        params.push(serializeJson(patch.payload_json ?? patch.payload));
      }
      if (!sets.length) return existing;

      sets.push('updated_at = ?');
      params.push(this._nowIso());
      params.push(id);

      this.db.prepare(`UPDATE jobs SET ${sets.join(', ')} WHERE id = ?`).run(...params);
      return this.getJob(id);
    });
  }

  listJobs({status = null, statuses = null, type = null, limit = 50, order = 'desc'} = {}) {
    const where = [];
    const params = [];
    if (status) {
      where.push('status = ?');
      params.push(status);
    }
    if (Array.isArray(statuses) && statuses.length) {
      where.push(`status IN (${statuses.map(() => '?').join(', ')})`);
      params.push(...statuses);
    }
    if (type) {
      where.push('type = ?');
      params.push(type);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderSql =
      order === 'queue'
        ? 'ORDER BY priority DESC, id ASC'
        : order === 'asc'
          ? 'ORDER BY id ASC'
          : 'ORDER BY id DESC';
    const lim = Math.max(1, Math.min(Number(limit) || 50, 200));
    params.push(lim);
    const rows = this.db.prepare(`SELECT * FROM jobs ${whereSql} ${orderSql} LIMIT ?`).all(...params);
    return rows.map(hydrateJob);
  }

  getStateSummary() {
    const rows = this.db.prepare('SELECT status, COUNT(*) AS cnt FROM jobs GROUP BY status').all();
    const counts = {
      queued: 0,
      running: 0,
      needs_review: 0,
      done: 0,
      rejected: 0,
      failed: 0,
      cancelled: 0,
      total: 0,
    };
    for (const r of rows) {
      const c = Number(r.cnt ?? 0);
      if (r.status in counts) counts[r.status] = c;
      counts.total += c;
    }

    const activeJobs = this.listJobs({status: 'running', limit: 5, order: 'asc'});
    const upcomingJobs = this.listJobs({status: 'queued', limit: 15, order: 'queue'});
    const reviewJobs = this.listJobs({status: 'needs_review', limit: 15, order: 'desc'});
    const recentJobs = this.listJobs({limit: 20, order: 'desc'});

    return {
      counts,
      queued: counts.queued,
      running: counts.running,
      needsReview: counts.needs_review,
      done: counts.done,
      rejected: counts.rejected,
      failed: counts.failed,
      cancelled: counts.cancelled,
      paused: this.isPaused(),
      ai: this.getAiConfig(),
      activeJob: activeJobs[0] ?? null,
      activeJobs,
      upcomingJobs,
      reviewJobs,
      recentJobs,
    };
  }

  // -------------------------------------------------------------------------
  // Snapshots
  // -------------------------------------------------------------------------

  saveSnapshot(key, payload) {
    const k = String(key ?? '').trim();
    if (!k) throw new Error('snapshot key is required');
    const nowIso = this._nowIso();
    const payloadJson = serializeJson(payload ?? {});
    this.db
      .prepare(
        `INSERT INTO snapshots (key, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
      )
      .run(k, payloadJson, nowIso);
    return {key: k, data: safeJsonParse(payloadJson, {}), updatedAt: nowIso};
  }

  getSnapshot(key) {
    const row = this.db
      .prepare('SELECT key, payload_json, updated_at FROM snapshots WHERE key = ?')
      .get(String(key ?? '').trim());
    if (!row) return null;
    return {
      key: row.key,
      data: safeJsonParse(row.payload_json, null),
      updatedAt: row.updated_at,
    };
  }

  listSnapshots() {
    const rows = this.db.prepare('SELECT key, updated_at FROM snapshots ORDER BY key ASC').all();
    const out = {};
    for (const r of rows) {
      out[r.key] = {updatedAt: r.updated_at};
    }
    return out;
  }

  close() {
    if (this.db) {
      this.db.close();
    }
  }
}
