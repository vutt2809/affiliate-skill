// Pure-fetch Telegram Bot API client, whitelist/pairing security, commands, callbacks,
// progress throttling, photo reporting, and Long Polling / Webhook handler.
import {createHash, timingSafeEqual} from 'node:crypto';
import {formatAiLabel, formatAiShortBadge, normalizeAiConfig, parseAiCommandArgs} from './db.mjs';
import {extractTikTokItems, resolveTikTokLink} from './parser.mjs';

const PRESENTER_LABELS = {
  character: 'nhân vật kênh',
  guest: 'người lạ',
  faceless: 'không lộ mặt',
  hands: 'chỉ đôi tay',
  product: 'chỉ sản phẩm',
};
const FACELESS_PRESENTER_IDS = ['faceless', 'hands', 'product'];
const presenterLabel = (id) => PRESENTER_LABELS[id] ?? id;

const DEFAULT_API_BASE = 'https://api.telegram.org';
const TELEGRAM_MAX_TEXT = 4000;
const TELEGRAM_MAX_CAPTION = 1000;
const DEFAULT_HEARTBEAT_THROTTLE_MS = 4000;

export const BOT_COMMANDS = [
  {command: 'start', description: 'Mở bảng điều khiển & trạng thái Laptop'},
  {command: 'run', description: 'Chạy ngay hàng đợi & đánh thức Laptop'},
  {command: 'chay', description: 'Chạy ngay hàng đợi (như /run)'},
  {command: 'pause', description: 'Tạm dừng xử lý tạo video'},
  {command: 'resume', description: 'Tiếp tục xử lý hàng đợi'},
  {command: 'lich', description: 'Xem lịch đăng 5–7 ngày tới'},
  {command: 'queue', description: 'Xem hàng đợi & video cần duyệt'},
  {command: 'giohang', description: 'Xem bài đã đăng chưa gắn giỏ hàng'},
  {command: 'ai', description: 'Xem / chọn AI tạo video (Muse / Flow Veo)'},
  {command: 'set_ai', description: 'Đổi AI tạo video (/set_ai flow|muse|veo-lite)'},
  {command: 'cancel', description: 'Hủy 1 job đang chờ (/cancel <id>)'},
];

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const da = createHash('sha256').update(a).digest();
  const db = createHash('sha256').update(b).digest();
  return timingSafeEqual(da, db);
}

function truncateText(text, max = TELEGRAM_MAX_TEXT) {
  const s = String(text ?? '');
  if (s.length <= max) return s;
  return `${s.slice(0, max - 12)}\n…(rút gọn)`;
}

function parseBase64Image(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let mime = 'image/jpeg';
  let b64 = raw.trim();
  const m = b64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (m) {
    mime = m[1].toLowerCase();
    b64 = m[2];
  }
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length) return null;
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  return {buffer: buf, mime, ext};
}

function formatAgeVi(isoOrMs, nowMs) {
  if (!isoOrMs) return 'chưa rõ';
  const ts = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ts)) return 'chưa rõ';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return `${diffSec} giây trước`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 48) return `${diffHr} giờ trước`;
  return `${Math.floor(diffHr / 24)} ngày trước`;
}

function formatClockVn(isoOrMs) {
  if (!isoOrMs) return '';
  const dt = new Date(isoOrMs);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt);
  } catch {
    return dt.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function jobLabel(job) {
  return (
    job.title_hint ||
    job.result?.title ||
    job.result?.productName ||
    job.payload?.titleHint ||
    job.payload?.videoSlug ||
    (job.product_id ? `SP #${job.product_id}` : null) ||
    job.raw_url ||
    `Job #${job.id}`
  );
}

function jobTypeBadge(type) {
  switch (type) {
    case 'create_video':
      return '🎬 Tạo video';
    case 'cancel_schedule':
      return '🗑️ Hủy lịch';
    case 'approve_schedule':
      return '📅 Duyệt lên lịch';
    case 'mark_cart':
      return '🛒 Đánh dấu giỏ';
    case 'sync_status':
      return '🔄 Đồng bộ';
    default:
      return type;
  }
}

function statusBadge(status) {
  switch (status) {
    case 'queued':
      return '⏳ Chờ xử lý';
    case 'running':
      return '⚙️ Đang chạy';
    case 'needs_review':
      return '⚠️ Cần duyệt';
    case 'done':
      return '✅ Hoàn thành';
    case 'rejected':
      return '🚫 Từ chối';
    case 'failed':
      return '❌ Lỗi';
    case 'cancelled':
      return '🛑 Đã hủy';
    default:
      return status;
  }
}

function mainMenuKeyboard(paused = false, aiConfig = null) {
  const ai = normalizeAiConfig(aiConfig);
  const isMuse = ai.provider === 'muse';
  const isFlow = ai.provider === 'flow';
  return {
    inline_keyboard: [
      [
        {text: '▶ Chạy ngay', callback_data: 'cmd:run'},
        {text: paused ? '▶ Tiếp tục' : '⏸ Tạm dừng', callback_data: paused ? 'cmd:run' : 'cmd:pause'},
      ],
      [
        {text: '📅 Xem lịch', callback_data: 'cmd:lich'},
        {text: '📦 Hàng đợi', callback_data: 'cmd:queue'},
      ],
      [
        {text: isMuse ? '✅ 🤖 Muse' : '🤖 Muse', callback_data: 'set_ai:muse:20'},
        {text: isFlow ? '✅ 🌊 Flow Veo' : '🌊 Flow Veo', callback_data: 'set_ai:veo-fast:24'},
      ],
      [
        {text: '🧠 Đổi AI chi tiết', callback_data: 'cmd:ai'},
        {text: '🛒 Chưa gắn giỏ', callback_data: 'cmd:giohang'},
      ],
    ],
  };
}

function aiMenuKeyboard(aiConfig = null) {
  const ai = normalizeAiConfig(aiConfig);
  const mark = (cond, label) => (cond ? `✅ ${label}` : label);
  return {
    inline_keyboard: [
      [
        {text: mark(ai.provider === 'muse' && ai.duration === 20, '🤖 Muse 20s'), callback_data: 'set_ai:muse:20'},
        {text: mark(ai.provider === 'muse' && ai.duration === 30, '🤖 Muse 30s'), callback_data: 'set_ai:muse:30'},
      ],
      [
        {
          text: mark(ai.provider === 'flow' && ai.model === 'veo-fast' && ai.duration === 24, '🌊 Veo 3.1 Fast · 24s'),
          callback_data: 'set_ai:veo-fast:24',
        },
        {
          text: mark(ai.provider === 'flow' && ai.model === 'veo-fast' && ai.duration === 16, '🌊 Veo 3.1 Fast · 16s'),
          callback_data: 'set_ai:veo-fast:16',
        },
      ],
      [
        {
          text: mark(ai.provider === 'flow' && ai.model === 'veo-lite' && ai.duration === 24, '⚡ Veo 3.1 Lite · 24s'),
          callback_data: 'set_ai:veo-lite:24',
        },
        {
          text: mark(ai.provider === 'flow' && ai.model === 'veo-lite' && ai.duration === 16, '⚡ Veo 3.1 Lite · 16s'),
          callback_data: 'set_ai:veo-lite:16',
        },
      ],
      [
        {
          text: mark(ai.provider === 'flow' && ai.model === 'omni', '✨ Flow Omni · 15s'),
          callback_data: 'set_ai:omni:15',
        },
      ],
    ],
  };
}

/**
 * Formats schedule snapshot (supports both buildScheduleGrid output and simplified summary snapshot).
 */
export function formatScheduleSnapshot(snapshot, nowMs = Date.now()) {
  if (!snapshot?.data) {
    return (
      '📅 <b>Lịch đăng 5–7 ngày tới</b>\n\n' +
      'Chưa có snapshot lịch từ Laptop Worker.\n' +
      'Khi Laptop online, lịch sẽ được đồng bộ tự động để xem 24/7.'
    );
  }

  const data = snapshot.data;
  const schedule = data.schedule ?? data;
  const updatedLabel = snapshot.updatedAt
    ? `${formatClockVn(snapshot.updatedAt)} (${formatAgeVi(snapshot.updatedAt, nowMs)})`
    : 'không rõ';

  // Format A: buildScheduleGrid() output ({ today, nowClock, days, channels: [{ channel, rows, offSlotDays }] })
  if (Array.isArray(schedule.channels) && schedule.channels.length > 0 && Array.isArray(schedule.channels[0].rows)) {
    const chGrid = schedule.channels[0];
    const chMeta = chGrid.channel ?? {};
    const slotsPerDay = Number(chMeta.videosPerDay ?? chGrid.times?.length ?? 10);
    const today = schedule.today ?? new Date(nowMs).toISOString().slice(0, 10);
    const nowClock = schedule.nowClock ?? `${today} 00:00`;

    const allDays = (chGrid.days ?? schedule.days ?? []).filter((d) => !d.isPast && d.date >= today);
    const upcomingDays = allDays.slice(0, 7);

    const dayStats = new Map();
    for (const d of upcomingDays) {
      dayStats.set(d.date, {
        meta: d,
        used: 0,
        published: 0,
        scheduled: 0,
        proposed: 0,
        posts: [],
      });
    }

    let nextFreeSlot = null;
    for (const row of chGrid.rows ?? []) {
      for (const cell of row.cells ?? []) {
        const st = dayStats.get(cell.day);
        if (!st) continue;
        if (cell.state === 'empty') {
          if (!nextFreeSlot || cell.slot < nextFreeSlot) {
            if (cell.slot >= nowClock) nextFreeSlot = cell.slot;
          }
          continue;
        }
        if (cell.state === 'past_empty') continue;
        if (['scheduled', 'published', 'draft', 'publishing'].includes(cell.state)) {
          st.used++;
          if (cell.state === 'published') st.published++;
          else st.scheduled++;
          st.posts.push(cell);
        } else if (cell.state === 'proposed') {
          st.proposed++;
          st.posts.push(cell);
        }
      }
    }

    for (const off of chGrid.offSlotDays ?? []) {
      const st = dayStats.get(off.day);
      if (!st) continue;
      for (const item of off.items ?? []) {
        if (['scheduled', 'published', 'draft', 'publishing'].includes(item.state)) {
          st.used++;
          st.posts.push(item);
        }
      }
    }

    const lines = [
      `📅 <b>Lịch đăng — ${escapeHtml(chMeta.name ?? chMeta.id ?? 'Kênh TikTok')}</b>`,
      `🕒 Cập nhật: <i>${escapeHtml(updatedLabel)}</i>`,
      '',
    ];

    for (const d of upcomingDays) {
      const st = dayStats.get(d.date);
      const tag = d.isToday ? ' (Hôm nay)' : '';
      const bar = st.used >= slotsPerDay ? '🟢' : st.used > 0 ? '🟡' : '⚪';
      const propNote = st.proposed > 0 ? ` (+${st.proposed} đề xuất)` : '';
      lines.push(
        `${bar} <b>${escapeHtml(d.label ?? d.date)}${tag}</b>: <b>${st.used}/${slotsPerDay}</b> slot${propNote}`,
      );
    }

    lines.push('');
    lines.push(
      nextFreeSlot
        ? `✨ Slot trống gần nhất: <code>${escapeHtml(nextFreeSlot)}</code>`
        : '✨ Các khung giờ trong 7 ngày tới đã kín.',
    );

    // List today & tomorrow posts
    const highlightDays = upcomingDays.slice(0, 2);
    for (const d of highlightDays) {
      const st = dayStats.get(d.date);
      if (!st || !st.posts.length) continue;
      const sorted = [...st.posts].sort((a, b) => String(a.time ?? '').localeCompare(String(b.time ?? '')));
      lines.push('');
      lines.push(`📌 <b>${escapeHtml(d.label ?? d.date)}${d.isToday ? ' (Hôm nay)' : ' (Ngày mai)'}:</b>`);
      for (const p of sorted.slice(0, 10)) {
        const icon =
          p.state === 'published'
            ? '✅'
            : p.state === 'proposed'
              ? '📝'
              : p.state === 'failed'
                ? '❌'
                : '⏰';
        const title = p.productName || p.title || p.videoSlug || 'Video';
        lines.push(`  ${icon} <code>${escapeHtml(p.time ?? '')}</code> — ${escapeHtml(title.slice(0, 55))}`);
      }
    }

    return truncateText(lines.join('\n'));
  }

  // Format B: Simplified snapshot ({ days: [{ date, label, used, total, posts }], nextFreeSlot, upcoming })
  const days = Array.isArray(schedule.days) ? schedule.days.slice(0, 7) : [];
  const defaultSlots = Number(schedule.slotsPerDay ?? 10);
  const lines = [
    `📅 <b>Lịch đăng ${days.length || 7} ngày tới</b>`,
    `🕒 Cập nhật: <i>${escapeHtml(updatedLabel)}</i>`,
    '',
  ];

  if (!days.length) {
    lines.push('Chưa có dữ liệu từng ngày trong snapshot lịch.');
  } else {
    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      const used = Number(d.used ?? d.scheduled ?? d.count ?? (Array.isArray(d.posts) ? d.posts.length : 0));
      const total = Number(d.total ?? d.capacity ?? defaultSlots);
      const label = d.label ?? d.date ?? `Ngày ${i + 1}`;
      const bar = used >= total ? '🟢' : used > 0 ? '🟡' : '⚪';
      lines.push(`${bar} <b>${escapeHtml(label)}</b>: <b>${used}/${total}</b> slot`);
    }
  }

  if (schedule.nextFreeSlot) {
    lines.push('');
    lines.push(`✨ Slot trống gần nhất: <code>${escapeHtml(schedule.nextFreeSlot)}</code>`);
  }

  const upcoming = Array.isArray(schedule.upcoming)
    ? schedule.upcoming
    : days.slice(0, 2).flatMap((d) =>
        (d.posts ?? []).map((p) => ({
          ...p,
          slot: p.slot ?? `${d.date ?? ''} ${p.time ?? ''}`.trim(),
        })),
      );

  if (upcoming.length) {
    lines.push('');
    lines.push('📌 <b>Bài sắp lên (hôm nay & ngày mai):</b>');
    for (const p of upcoming.slice(0, 12)) {
      const icon = p.status === 'published' || p.state === 'published' ? '✅' : '⏰';
      const title = p.productName || p.title || p.videoSlug || 'Video';
      lines.push(`  ${icon} <code>${escapeHtml(p.slot ?? p.time ?? '')}</code> — ${escapeHtml(String(title).slice(0, 55))}`);
    }
  }

  return truncateText(lines.join('\n'));
}

export class TelegramBot {
  /**
   * @param {{
   *   token: string,
   *   db: import('./db.mjs').QueueDB,
   *   allowedUserIds?: string[] | string,
   *   pairCode?: string,
   *   apiBase?: string,
   *   fetchImpl?: typeof fetch,
   *   resolveLinkImpl?: typeof resolveTikTokLink,
   *   onWake?: (reason: string) => void,
   *   getWorkerStatus?: () => {online: boolean, lastSeen: number|null, workerId: string|null},
   *   heartbeatThrottleMs?: number,
   *   now?: () => number,
   *   logger?: Pick<Console, 'log' | 'warn' | 'error'>
   * }} options
   */
  constructor(options = {}) {
    this.token = String(options.token ?? '').trim();
    this.db = options.db;
    this.apiBase = String(options.apiBase ?? DEFAULT_API_BASE).replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.resolveLinkImpl = options.resolveLinkImpl ?? resolveTikTokLink;
    this.onWake = typeof options.onWake === 'function' ? options.onWake : () => {};
    this.getWorkerStatus =
      typeof options.getWorkerStatus === 'function'
        ? options.getWorkerStatus
        : () => ({online: false, lastSeen: null, workerId: null});
    this.heartbeatThrottleMs = Number(options.heartbeatThrottleMs ?? DEFAULT_HEARTBEAT_THROTTLE_MS);
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.logger = options.logger ?? console;

    const rawAllowed = options.allowedUserIds ?? [];
    const parsedAllowed = Array.isArray(rawAllowed)
      ? rawAllowed
      : String(rawAllowed)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    this.envAllowedUserIds = new Set(parsedAllowed.map((id) => String(id).trim()).filter(Boolean));
    this.pairCode = String(options.pairCode ?? '').trim();

    this._lastProgressEditAt = new Map();
    this._polling = false;
    this._pollAbort = null;
    this._pollOffset = 0;
  }

  setWakeHandler(fn) {
    if (typeof fn === 'function') this.onWake = fn;
  }

  setWorkerStatusProvider(fn) {
    if (typeof fn === 'function') this.getWorkerStatus = fn;
  }

  // -------------------------------------------------------------------------
  // Security: Whitelist + One-time Pairing Auto-Claim
  // -------------------------------------------------------------------------

  isAuthorized(userId) {
    if (userId == null || userId === '') return false;
    const uid = String(userId).trim();
    if (this.envAllowedUserIds.size > 0) {
      return this.envAllowedUserIds.has(uid);
    }
    const dbIds = this.db.getAllowedUserIds();
    return dbIds.includes(uid);
  }

  canPairNow() {
    if (this.envAllowedUserIds.size > 0) return false;
    if (!this.pairCode) return false;
    return this.db.getAllowedUserIds().length === 0;
  }

  // -------------------------------------------------------------------------
  // Low-level Telegram Bot API (pure fetch)
  // -------------------------------------------------------------------------

  async api(method, body = {}, {signal} = {}) {
    if (!this.token) {
      throw new Error('TELEGRAM_BOT_TOKEN chưa được cấu hình');
    }
    const url = `${this.apiBase}/bot${this.token}/${method}`;
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body ?? {}),
      signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }

    if (!res.ok || !json?.ok) {
      const desc = json?.description ?? `HTTP ${res.status}`;
      const err = new Error(`Telegram ${method} failed: ${desc}`);
      err.status = res.status;
      err.errorCode = json?.error_code ?? res.status;
      err.description = desc;
      err.retryAfter = json?.parameters?.retry_after ?? null;
      throw err;
    }
    return json.result;
  }

  async sendMessage(chatId, text, options = {}) {
    return this.api('sendMessage', {
      chat_id: String(chatId),
      text: truncateText(text, TELEGRAM_MAX_TEXT),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...options,
    });
  }

  async editMessageText(chatId, messageId, text, options = {}) {
    try {
      return await this.api('editMessageText', {
        chat_id: String(chatId),
        message_id: Number(messageId),
        text: truncateText(text, TELEGRAM_MAX_TEXT),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...options,
      });
    } catch (err) {
      if (String(err.description ?? err.message).toLowerCase().includes('message is not modified')) {
        return null;
      }
      throw err;
    }
  }

  async sendPhoto(chatId, photo, options = {}) {
    if (!this.token) {
      throw new Error('TELEGRAM_BOT_TOKEN chưa được cấu hình');
    }

    // String URL or Telegram file_id -> JSON API
    if (typeof photo === 'string') {
      return this.api('sendPhoto', {
        chat_id: String(chatId),
        photo,
        caption: options.caption ? truncateText(options.caption, TELEGRAM_MAX_CAPTION) : undefined,
        parse_mode: options.parse_mode ?? 'HTML',
        reply_markup: options.reply_markup,
      });
    }

    // Buffer / Uint8Array -> multipart/form-data with built-in FormData + Blob
    const form = new FormData();
    form.append('chat_id', String(chatId));
    const mime = options.mimeType ?? 'image/jpeg';
    const filename = options.filename ?? 'check.jpg';
    const blob = new Blob([photo], {type: mime});
    form.append('photo', blob, filename);

    if (options.caption) {
      form.append('caption', truncateText(options.caption, TELEGRAM_MAX_CAPTION));
      form.append('parse_mode', options.parse_mode ?? 'HTML');
    }
    if (options.reply_markup) {
      form.append('reply_markup', JSON.stringify(options.reply_markup));
    }

    const url = `${this.apiBase}/bot${this.token}/sendPhoto`;
    const res = await this.fetchImpl(url, {
      method: 'POST',
      body: form,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    if (!res.ok || !json?.ok) {
      const desc = json?.description ?? `HTTP ${res.status}`;
      const err = new Error(`Telegram sendPhoto failed: ${desc}`);
      err.status = res.status;
      err.description = desc;
      throw err;
    }
    return json.result;
  }

  async answerCallbackQuery(callbackQueryId, options = {}) {
    return this.api('answerCallbackQuery', {
      callback_query_id: String(callbackQueryId),
      ...options,
    });
  }

  async setMyCommands(commands = BOT_COMMANDS) {
    return this.api('setMyCommands', {commands});
  }

  async getUpdates({offset = 0, timeout = 25, allowed_updates = ['message', 'callback_query'], signal} = {}) {
    return this.api(
      'getUpdates',
      {
        offset,
        timeout,
        allowed_updates,
      },
      {signal},
    );
  }

  async setWebhook(url, options = {}) {
    return this.api('setWebhook', {
      url,
      allowed_updates: ['message', 'callback_query'],
      ...options,
    });
  }

  async deleteWebhook(options = {}) {
    return this.api('deleteWebhook', {drop_pending_updates: false, ...options});
  }

  // -------------------------------------------------------------------------
  // Callback data helpers (respect Telegram 64-byte callback_data limit)
  // -------------------------------------------------------------------------

  _encodeCartCallback(videoSlug, channel = '') {
    const direct = `mark_cart:${videoSlug}`;
    if (Buffer.byteLength(direct, 'utf8') <= 64) {
      return direct;
    }
    const shortId = createHash('sha256').update(String(videoSlug)).digest('hex').slice(0, 12);
    this.db.setSetting(`cart_ref:${shortId}`, JSON.stringify({videoSlug, channel}));
    return `mark_cart:~${shortId}`;
  }

  _decodeCartCallback(rawSlug) {
    if (rawSlug.startsWith('~')) {
      const raw = this.db.getSetting(`cart_ref:${rawSlug.slice(1)}`, '');
      if (raw) {
        try {
          return JSON.parse(raw);
        } catch {
          return {videoSlug: rawSlug, channel: null};
        }
      }
    }
    return {videoSlug: rawSlug, channel: null};
  }

  // -------------------------------------------------------------------------
  // Update router (Webhook & Long Polling)
  // -------------------------------------------------------------------------

  async handleUpdate(update) {
    if (!update || typeof update !== 'object') return {handled: false};

    if (update.callback_query) {
      return this._handleCallbackQuery(update.callback_query);
    }
    if (update.message) {
      return this._handleMessage(update.message);
    }
    return {handled: false};
  }

  async _handleMessage(msg) {
    const chatId = msg.chat?.id;
    const userId = msg.from?.id;
    if (chatId == null || userId == null) return {handled: false};

    const text = String(msg.text ?? '');
    const caption = String(msg.caption ?? '');
    const trimmed = text.trim();

    // Check one-time /start <PAIR_CODE> pairing before rejecting unauthorized user
    const startMatch = trimmed.match(/^\/start(?:@\w+)?(?:\s+(\S+))?$/i);
    if (!this.isAuthorized(userId)) {
      if (startMatch && startMatch[1] && this.canPairNow() && safeEqualString(startMatch[1], this.pairCode)) {
        this.db.addAllowedUserId(String(userId));
        this.db.setOwnerChatId(String(chatId));
        await this.sendMessage(
          chatId,
          `🔐 <b>Đã ghép nối thành công!</b>\nTài khoản Telegram ID <code>${escapeHtml(String(userId))}</code> đã trở thành chủ sở hữu bot.`,
        );
        await this._sendControlPanel(chatId);
        return {handled: true, paired: true};
      }

      await this.sendMessage(chatId, '⛔ Bạn không có quyền sử dụng bot này.');
      return {handled: true, authorized: false};
    }

    // Record owner chat ID on first authorized message if not yet set
    if (!this.db.getOwnerChatId()) {
      this.db.setOwnerChatId(String(chatId));
    }

    // Slash commands
    if (startMatch) {
      await this._sendControlPanel(chatId);
      return {handled: true, command: 'start'};
    }
    if (/^\/(run|chay)(?:@\w+)?\b/i.test(trimmed)) {
      await this._cmdRun(chatId);
      return {handled: true, command: 'run'};
    }
    if (/^\/pause(?:@\w+)?\b/i.test(trimmed)) {
      await this._cmdPause(chatId);
      return {handled: true, command: 'pause'};
    }
    if (/^\/resume(?:@\w+)?\b/i.test(trimmed)) {
      await this._cmdRun(chatId);
      return {handled: true, command: 'resume'};
    }
    if (/^\/lich(?:@\w+)?\b/i.test(trimmed)) {
      await this._cmdLich(chatId);
      return {handled: true, command: 'lich'};
    }
    if (/^\/queue(?:@\w+)?\b/i.test(trimmed)) {
      await this._cmdQueue(chatId);
      return {handled: true, command: 'queue'};
    }
    if (/^\/giohang(?:@\w+)?\b/i.test(trimmed)) {
      await this._cmdGioHang(chatId);
      return {handled: true, command: 'giohang'};
    }
    const aiMatch = trimmed.match(/^\/(?:set[-_]?ai|ai)(?:@\w+)?(?:\s+([\s\S]+))?$/i);
    if (aiMatch) {
      await this._cmdAi(chatId, aiMatch[1] ?? '');
      return {handled: true, command: 'set_ai'};
    }
    const cancelMatch = trimmed.match(/^\/cancel(?:@\w+)?(?:\s+(\d+))?$/i);
    if (cancelMatch) {
      await this._cmdCancel(chatId, cancelMatch[1]);
      return {handled: true, command: 'cancel'};
    }

    // Extract TikTok / TikTok Shop links from forwarded or direct messages
    const items = extractTikTokItems(text, caption);
    if (!items.length) {
      if (trimmed.startsWith('/')) {
        await this.sendMessage(
          chatId,
          '❓ Lệnh không hợp lệ. Gõ /start để mở bảng điều khiển hoặc chuyển tiếp link TikTok Shop.',
        );
      } else {
        await this.sendMessage(
          chatId,
          '📎 Không thấy link TikTok Shop trong tin nhắn này.\nHãy chuyển tiếp (forward) tin nhắn chứa link TikTok hoặc gõ /start.',
        );
      }
      return {handled: true, items: 0};
    }

    const createdJobs = [];
    const duplicates = [];
    const paused = this.db.isPaused();
    const defaultAi = this.db.getAiConfig();

    for (const item of items) {
      let resolved = {rawUrl: item.rawUrl, finalUrl: item.rawUrl, productId: item.productId, ogTitle: null};
      try {
        resolved = await this.resolveLinkImpl(item.rawUrl);
      } catch {
        // Keep raw link if redirect resolution fails
      }

      const overrideParsed = item.aiOverride ? parseAiCommandArgs(item.aiOverride) : null;
      const jobAi = overrideParsed?.ok ? overrideParsed.config : defaultAi;
      // #tay / #khongmat / #sanpham: không ai nói trong clip (lồng giọng), chỉ chạy được trên Google Flow, chưa chạy trên Muse.
      let presenterHint = item.presenterHint ?? null;
      let presenterNote = '';
      if (presenterHint && FACELESS_PRESENTER_IDS.includes(presenterHint) && jobAi.provider === 'muse') {
        presenterNote = `Muse chưa hỗ trợ kiểu "${presenterLabel(presenterHint)}": bỏ qua hashtag này (thêm #veo hoặc #flow nếu muốn kiểu này).`;
        presenterHint = null;
      }
      const titleHint = item.titleHint || resolved.ogTitle || '';
      const res = this.db.enqueueJob({
        type: 'create_video',
        raw_url: item.rawUrl,
        resolved_url: resolved.finalUrl,
        product_id: resolved.productId ?? item.productId,
        title_hint: titleHint || null,
        character_hint: item.characterHint,
        priority: item.priority,
        force_quality: item.forceQuality ? 1 : 0,
        chat_id: String(chatId),
        source_message_id: msg.message_id ?? null,
        payload: {
          rawUrl: item.rawUrl,
          resolvedUrl: resolved.finalUrl,
          productId: resolved.productId ?? item.productId,
          titleHint,
          characterHint: item.characterHint,
          priority: item.priority,
          forceQuality: item.forceQuality,
          provider: jobAi.provider,
          flowModel: jobAi.model,
          flowMode: jobAi.mode,
          duration: jobAi.duration,
          ...(item.aiOverride ? {aiOverride: item.aiOverride} : {}),
          ...(presenterHint ? {presenterHint} : {}),
          ...(item.formatHint ? {formatHint: item.formatHint} : {}),
        },
      });

      if (res.duplicate) {
        duplicates.push(res.existing);
        const dup = res.existing;
        await this.sendMessage(
          chatId,
          `⚠️ <b>Sản phẩm đã có trong hệ thống</b> (Job <code>#${dup.id}</code> — ${statusBadge(dup.status)})\n` +
            `🛍️ ${escapeHtml(titleHint || jobLabel(dup))}\n` +
            (dup.product_id ? `🆔 <code>${escapeHtml(dup.product_id)}</code>\n` : '') +
            `Bấm nút dưới nếu bạn vẫn muốn tạo video mới:`,
          {
            reply_markup: {
              inline_keyboard: [[{text: '⚠️ Vẫn tạo lại', callback_data: `force_dup:${dup.id}`}]],
            },
          },
        );
        continue;
      }

      const job = res.job;
      createdJobs.push(job);
      const sent = await this.sendMessage(chatId, this._formatJobCard(job, paused, presenterNote));
      if (sent?.message_id) {
        this.db.updateJob(job.id, {status_message_id: sent.message_id});
      }
    }

    if (createdJobs.length > 0 && !paused) {
      this.onWake('new_job');
    }

    return {handled: true, created: createdJobs.length, duplicates: duplicates.length};
  }

  async _handleCallbackQuery(cb) {
    const userId = cb.from?.id;
    const chatId = cb.message?.chat?.id ?? this.db.getOwnerChatId();

    if (!this.isAuthorized(userId)) {
      await this.answerCallbackQuery(cb.id, {text: '⛔ Không có quyền truy cập.', show_alert: true}).catch(() => {});
      return {handled: true, authorized: false};
    }

    const data = String(cb.data ?? '');

    try {
      if (data === 'cmd:run') {
        await this.answerCallbackQuery(cb.id, {text: '🚀 Đang kích hoạt hàng đợi...'});
        await this._cmdRun(chatId);
        return {handled: true, callback: data};
      }
      if (data === 'cmd:pause') {
        await this.answerCallbackQuery(cb.id, {text: '⏸ Đã tạm dừng hàng đợi'});
        await this._cmdPause(chatId);
        return {handled: true, callback: data};
      }
      if (data === 'cmd:lich') {
        await this.answerCallbackQuery(cb.id, {text: '📅 Đang tải lịch...'});
        await this._cmdLich(chatId);
        return {handled: true, callback: data};
      }
      if (data === 'cmd:queue') {
        await this.answerCallbackQuery(cb.id, {text: '📦 Đang tải hàng đợi...'});
        await this._cmdQueue(chatId);
        return {handled: true, callback: data};
      }
      if (data === 'cmd:giohang') {
        await this.answerCallbackQuery(cb.id, {text: '🛒 Đang kiểm tra bài chưa gắn giỏ...'});
        await this._cmdGioHang(chatId);
        return {handled: true, callback: data};
      }
      if (data === 'cmd:ai') {
        await this.answerCallbackQuery(cb.id, {text: '🧠 Đang mở bảng chọn AI...'});
        await this._cmdAi(chatId, '');
        return {handled: true, callback: data};
      }

      const setAiMatch = data.match(/^set_ai:([a-z0-9-]+)(?::(\d+))?(?::(frames|ingredients))?$/);
      if (setAiMatch) {
        const argParts = [setAiMatch[1], setAiMatch[2], setAiMatch[3]].filter(Boolean).join(' ');
        const parsed = parseAiCommandArgs(argParts);
        if (!parsed.ok) {
          await this.answerCallbackQuery(cb.id, {text: parsed.error, show_alert: true});
          return {handled: true, callback: data};
        }
        const saved = this.db.setAiConfig(parsed.config);
        await this.answerCallbackQuery(cb.id, {text: `✅ Đã chuyển sang ${formatAiShortBadge(saved)}`});
        await this.sendMessage(
          chatId,
          `✅ <b>Đã đổi AI tạo video mặc định</b>\n\n` +
            `🧠 Đang dùng: <b>${escapeHtml(formatAiLabel(saved))}</b>\n` +
            `Mọi link TikTok Shop bạn chuyển tiếp (forward) từ bây giờ sẽ tự động chạy bằng AI này.`,
          {reply_markup: aiMenuKeyboard(saved)},
        );
        return {handled: true, callback: data, ai: saved};
      }

      const forceDupMatch = data.match(/^force_dup:(\d+)$/);
      if (forceDupMatch) {
        const refJob = this.db.getJob(Number(forceDupMatch[1]));
        if (!refJob) {
          await this.answerCallbackQuery(cb.id, {text: 'Không tìm thấy job gốc.', show_alert: true});
          return {handled: true, callback: data};
        }
        const currentAi = this.db.getAiConfig();
        const {job} = this.db.enqueueJob({
          type: 'create_video',
          raw_url: refJob.raw_url,
          resolved_url: refJob.resolved_url,
          product_id: refJob.product_id,
          title_hint: refJob.title_hint,
          character_hint: refJob.character_hint,
          priority: refJob.priority,
          force_quality: refJob.force_quality,
          force_duplicate: true,
          chat_id: String(chatId),
          payload: {
            ...(refJob.payload ?? {}),
            provider: currentAi.provider,
            flowModel: currentAi.model,
            flowMode: currentAi.mode,
            duration: currentAi.duration,
            forcedDuplicateOf: refJob.id,
          },
        });
        await this.answerCallbackQuery(cb.id, {text: `✅ Đã tạo lại Job #${job.id}`});
        const sent = await this.sendMessage(chatId, this._formatJobCard(job, this.db.isPaused()));
        if (sent?.message_id) this.db.updateJob(job.id, {status_message_id: sent.message_id});
        if (!this.db.isPaused()) this.onWake('force_dup');
        return {handled: true, callback: data, jobId: job.id};
      }

      const forceQualityMatch = data.match(/^force_quality:(\d+)$/);
      if (forceQualityMatch) {
        const jobId = Number(forceQualityMatch[1]);
        const updated = this.db.requeueJob(jobId, {force_quality: 1, stage: 'forced_quality'});
        if (!updated) {
          await this.answerCallbackQuery(cb.id, {text: 'Không tìm thấy job.', show_alert: true});
          return {handled: true, callback: data};
        }
        await this.answerCallbackQuery(cb.id, {text: `⚠️ Đã ép chạy lại Job #${jobId}`});
        const sent = await this.sendMessage(
          chatId,
          `⚠️ <b>Đã ép làm Job #${updated.id}</b> (bỏ qua chặn sao thấp)\n🛍️ ${escapeHtml(jobLabel(updated))}\nTrạng thái: ⏳ Chờ Laptop Worker nhận việc`,
        );
        if (sent?.message_id) this.db.updateJob(updated.id, {status_message_id: sent.message_id});
        if (!this.db.isPaused()) this.onWake('force_quality');
        return {handled: true, callback: data, jobId};
      }

      const approveMatch = data.match(/^approve_schedule:(\d+)$/);
      if (approveMatch) {
        const srcId = Number(approveMatch[1]);
        const srcJob = this.db.getJob(srcId);
        if (!srcJob) {
          await this.answerCallbackQuery(cb.id, {text: 'Không tìm thấy job cần duyệt.', show_alert: true});
          return {handled: true, callback: data};
        }
        const {job} = this.db.enqueueJob({
          type: 'approve_schedule',
          priority: 10,
          chat_id: String(chatId),
          product_id: srcJob.product_id,
          title_hint: srcJob.title_hint,
          raw_url: srcJob.raw_url,
          payload: {
            sourceJobId: srcJob.id,
            videoSlug: srcJob.result?.videoSlug ?? srcJob.payload?.videoSlug ?? null,
            channel: srcJob.result?.channel ?? null,
            productSlug: srcJob.result?.productSlug ?? null,
          },
        });
        await this.answerCallbackQuery(cb.id, {text: `✅ Đã tạo lệnh lên lịch (#${job.id})`});
        await this.sendMessage(
          chatId,
          `✅ <b>Đã duyệt lên lịch Zernio</b> cho Job <code>#${srcJob.id}</code> (lệnh <code>#${job.id}</code>)\n🛍️ ${escapeHtml(jobLabel(srcJob))}`,
        );
        this.onWake('approve_schedule');
        return {handled: true, callback: data, jobId: job.id};
      }

      const retryMatch = data.match(/^retry_job:(\d+)$/);
      if (retryMatch) {
        const jobId = Number(retryMatch[1]);
        const updated = this.db.requeueJob(jobId, {stage: 'retry_requested'});
        if (!updated) {
          await this.answerCallbackQuery(cb.id, {text: 'Không tìm thấy job.', show_alert: true});
          return {handled: true, callback: data};
        }
        await this.answerCallbackQuery(cb.id, {text: `🔄 Đã đưa Job #${jobId} vào hàng đợi`});
        const sent = await this.sendMessage(
          chatId,
          `🔄 <b>Đã yêu cầu render lại Job #${updated.id}</b>\n🛍️ ${escapeHtml(jobLabel(updated))}`,
        );
        if (sent?.message_id) this.db.updateJob(updated.id, {status_message_id: sent.message_id});
        if (!this.db.isPaused()) this.onWake('retry_job');
        return {handled: true, callback: data, jobId};
      }

      const cancelSchedMatch = data.match(/^cancel_schedule:(\d+)$/);
      if (cancelSchedMatch) {
        const srcId = Number(cancelSchedMatch[1]);
        const srcJob = this.db.getJob(srcId);
        if (!srcJob) {
          await this.answerCallbackQuery(cb.id, {text: 'Không tìm thấy job.', show_alert: true});
          return {handled: true, callback: data};
        }
        const {job} = this.db.enqueueJob({
          type: 'cancel_schedule',
          priority: 10,
          chat_id: String(chatId),
          product_id: srcJob.product_id,
          title_hint: srcJob.title_hint,
          payload: {
            sourceJobId: srcJob.id,
            videoSlug: srcJob.result?.videoSlug ?? null,
            postId: srcJob.result?.postId ?? null,
            postIds: srcJob.result?.postIds ?? null,
            channel: srcJob.result?.channel ?? null,
            slot: srcJob.result?.slot ?? null,
          },
        });
        await this.answerCallbackQuery(cb.id, {text: `🗑️ Đã tạo lệnh hủy lịch (#${job.id})`});
        await this.sendMessage(
          chatId,
          `🗑️ <b>Đã gửi lệnh hủy lịch Zernio</b> cho Job <code>#${srcJob.id}</code> (lệnh <code>#${job.id}</code>)\n🛍️ ${escapeHtml(jobLabel(srcJob))}`,
        );
        this.onWake('cancel_schedule');
        return {handled: true, callback: data, jobId: job.id};
      }

      const markCartMatch = data.match(/^mark_cart:(.+)$/);
      if (markCartMatch) {
        const {videoSlug, channel} = this._decodeCartCallback(markCartMatch[1]);
        const {job} = this.db.enqueueJob({
          type: 'mark_cart',
          priority: 10,
          chat_id: String(chatId),
          title_hint: videoSlug,
          payload: {videoSlug, channel},
        });
        await this.answerCallbackQuery(cb.id, {text: '🛒 Đã ghi nhận đánh dấu gắn giỏ!'});
        await this.sendMessage(
          chatId,
          `✅ <b>Đã tạo lệnh đánh dấu gắn giỏ</b> (<code>#${job.id}</code>)\n🎬 <code>${escapeHtml(videoSlug)}</code>`,
        );
        this.onWake('mark_cart');
        return {handled: true, callback: data, jobId: job.id};
      }

      await this.answerCallbackQuery(cb.id, {text: 'Thao tác không hỗ trợ.'});
      return {handled: true, callback: data};
    } catch (err) {
      this.logger.error('[telegram] callback error:', err.message);
      await this.answerCallbackQuery(cb.id, {text: `Lỗi: ${err.message.slice(0, 120)}`, show_alert: true}).catch(
        () => {},
      );
      return {handled: true, error: err.message};
    }
  }

  // -------------------------------------------------------------------------
  // Command implementations
  // -------------------------------------------------------------------------

  async _sendControlPanel(chatId) {
    const summary = this.db.getStateSummary();
    const worker = this.getWorkerStatus();
    const workerBadge = worker.online
      ? '🟢 Online'
      : `🔴 Offline${worker.lastSeen ? ` (lần cuối ${formatAgeVi(worker.lastSeen, this.now())})` : ''}`;
    const modeLine = summary.paused ? '⏸ Đang tạm dừng tạo video' : '▶ Đang chạy tự động';
    const aiLine = formatAiLabel(summary.ai);

    const lines = [
      '🤖 <b>Điều khiển Affiliate Skill — Vũ Kay Khám Phá</b>',
      '',
      `💻 Laptop Worker: <b>${workerBadge}</b>`,
      `🧠 AI tạo video: <b>${escapeHtml(aiLine)}</b>`,
      `⚙️ Hàng đợi: <b>${modeLine}</b>`,
      `📦 Chờ: <b>${summary.queued}</b> | Đang chạy: <b>${summary.running}</b> | Cần duyệt: <b>${summary.needsReview}</b> | Xong: <b>${summary.done}</b>`,
      '',
      'Forward tin nhắn từ <i>Nhóm săn sản phẩm win</i> vào đây để tự động xếp hàng tạo video.',
      '💡 Đổi nhanh AI: <code>/set-ai flow</code> · <code>/set-ai muse</code> · <code>/set-ai veo-lite</code>',
    ];

    return this.sendMessage(chatId, lines.join('\n'), {
      reply_markup: mainMenuKeyboard(summary.paused, summary.ai),
    });
  }

  async _cmdAi(chatId, rawArgs = '') {
    const args = String(rawArgs ?? '').trim();
    if (!args) {
      const current = this.db.getAiConfig();
      const lines = [
        '🧠 <b>Cài đặt AI tạo video mặc định</b>',
        '',
        `Đang chọn: <b>${escapeHtml(formatAiLabel(current))}</b>`,
        '',
        'Mọi link TikTok Shop bạn forward sau đó sẽ tự chạy bằng AI đang chọn.',
        'Bạn có thể bấm nút bên dưới hoặc gõ lệnh:',
        '• <code>/set-ai muse</code> (Muse AI · 20s · miễn phí)',
        '• <code>/set-ai flow</code> hoặc <code>/set-ai veo</code> (Veo 3.1 - Fast · Khung hình · 9:16 · 24s)',
        '• <code>/set-ai flow 16</code> (Veo 3.1 - Fast · 16s = 2 clip × 8s)',
        '• <code>/set-ai veo-lite</code> (Veo 3.1 - Lite · Khung hình · 24s · 10 credit/clip)',
        '• <code>/set-ai omni</code> (Omni 1.2 Flash · Thành phần · 15s)',
        '',
        '💡 Muốn ghi đè riêng 1 link khi forward: gắn <code>#muse</code>, <code>#flow</code>, <code>#veo</code> hoặc <code>#veo-lite</code> cạnh link.',
        '',
        '🎭 Chọn ai xuất hiện cho 1 link (bỏ trống = máy tự đổi cho khác các video gần đây): <code>#nhanvat</code> (Vũ Kay / Bé Heo), <code>#khach</code> (người lạ), <code>#khongmat</code> (không lộ mặt), <code>#tay</code> (chỉ đôi tay), <code>#sanpham</code> (chỉ sản phẩm). Ba kiểu sau lồng giọng và chỉ chạy được với Flow (<code>#veo</code>), chưa chạy với Muse.',
        '🎬 Chọn cách review: <code>#fmt-san_deal</code>, <code>#fmt-mo_hop</code>, <code>#fmt-cu_vs_moi</code>, <code>#fmt-mot_ngay_dung</code>, <code>#fmt-ke_chuyen</code>, <code>#fmt-asmr</code>…',
      ];
      return this.sendMessage(chatId, lines.join('\n'), {
        reply_markup: aiMenuKeyboard(current),
      });
    }

    const parsed = parseAiCommandArgs(args);
    if (!parsed.ok) {
      return this.sendMessage(
        chatId,
        `⚠️ ${escapeHtml(parsed.error)}\n\n` +
          'Ví dụ hợp lệ:\n' +
          '• <code>/set-ai flow</code> (Veo 3.1 - Fast · Khung hình · 24s)\n' +
          '• <code>/set-ai flow 16</code> (Veo 3.1 - Fast · 16s)\n' +
          '• <code>/set-ai veo-lite</code> (Veo 3.1 - Lite · 24s · 10 credit/clip)\n' +
          '• <code>/set-ai muse</code> (Muse AI · 20s)\n' +
          '• <code>/set-ai omni</code> (Omni 1.2 Flash · 15s)',
        {reply_markup: aiMenuKeyboard(this.db.getAiConfig())},
      );
    }

    const saved = this.db.setAiConfig(parsed.config);
    return this.sendMessage(
      chatId,
      `✅ <b>Đã cập nhật AI tạo video mặc định</b>\n\n` +
        `🧠 Đang dùng: <b>${escapeHtml(formatAiLabel(saved))}</b>\n` +
        `Mọi link bạn chuyển tiếp (forward) từ giờ trở đi sẽ tự động chạy bằng AI này.`,
      {reply_markup: aiMenuKeyboard(saved)},
    );
  }

  async _cmdRun(chatId) {
    this.db.setPaused(false);
    this.onWake('manual_run');

    const summary = this.db.getStateSummary();
    const worker = this.getWorkerStatus();
    const workerStatus = worker.online
      ? '🟢 Online (đã đánh thức ngay)'
      : '🔴 Offline (sẽ tự chạy ngay khi mở Laptop)';

    return this.sendMessage(
      chatId,
      `🚀 <b>Đã kích hoạt hàng đợi</b> (${summary.queued} job chờ) — Laptop đang <b>${workerStatus}</b>`,
      {reply_markup: mainMenuKeyboard(false, summary.ai)},
    );
  }

  async _cmdPause(chatId) {
    this.db.setPaused(true);
    const summary = this.db.getStateSummary();
    return this.sendMessage(
      chatId,
      `⏸ <b>Đã tạm dừng tạo video</b> (${summary.queued} job đang giữ trong hàng đợi).\n` +
        'Các lệnh nhẹ như hủy lịch / đánh dấu giỏ vẫn chạy bình thường. Gõ /run hoặc bấm ▶ Chạy ngay để chạy lại.',
      {reply_markup: mainMenuKeyboard(true, summary.ai)},
    );
  }

  async _cmdLich(chatId) {
    const snap = this.db.getSnapshot('schedule');
    const text = formatScheduleSnapshot(snap, this.now());
    return this.sendMessage(chatId, text);
  }

  async _cmdQueue(chatId) {
    const summary = this.db.getStateSummary();
    const lines = [
      `📦 <b>Hàng đợi hiện tại</b> (${summary.paused ? '⏸ Đang tạm dừng' : '▶ Đang hoạt động'})`,
      `🧠 AI mặc định: <b>${escapeHtml(formatAiShortBadge(summary.ai))}</b>`,
      '',
    ];

    if (summary.activeJobs.length) {
      lines.push('⚙️ <b>Đang chạy:</b>');
      for (const j of summary.activeJobs) {
        lines.push(
          `  • <code>#${j.id}</code> ${jobTypeBadge(j.type)} — ${escapeHtml(jobLabel(j).slice(0, 60))} [<i>${escapeHtml(j.stage ?? 'running')}</i>]`,
        );
      }
      lines.push('');
    }

    const queued = summary.upcomingJobs.slice(0, 10);
    if (queued.length) {
      lines.push(`⏳ <b>Tiếp theo (${summary.queued} chờ):</b>`);
      for (const j of queued) {
        const aiBadge = j.payload?.provider ? formatAiShortBadge(j.payload) : '';
        const flags = [
          aiBadge,
          j.priority > 0 ? '🔥Gấp' : '',
          j.character_hint ? `👤${j.character_hint}` : '',
          j.force_quality ? '⚠️Ép' : '',
        ]
          .filter(Boolean)
          .join(' ');
        lines.push(
          `  • <code>#${j.id}</code> ${flags ? `[${escapeHtml(flags)}] ` : ''}${escapeHtml(jobLabel(j).slice(0, 60))}`,
        );
      }
    } else {
      lines.push('⏳ Không có job nào đang chờ.');
    }

    if (summary.reviewJobs.length) {
      lines.push('');
      lines.push(`⚠️ <b>Cần duyệt (${summary.needsReview}):</b>`);
      for (const j of summary.reviewJobs.slice(0, 5)) {
        const reason = j.error_message || j.result?.reason || 'Kiểm tra chất lượng/lời thoại';
        lines.push(`  • <code>#${j.id}</code> ${escapeHtml(jobLabel(j).slice(0, 50))} — <i>${escapeHtml(String(reason).slice(0, 60))}</i>`);
      }
    }

    lines.push('');
    lines.push('💡 Hủy job chờ: <code>/cancel &lt;id&gt;</code> · Đổi AI: <code>/set-ai flow</code> / <code>/set-ai muse</code>');

    return this.sendMessage(chatId, lines.join('\n'), {
      reply_markup: mainMenuKeyboard(summary.paused, summary.ai),
    });
  }

  async _cmdGioHang(chatId) {
    const schedSnap = this.db.getSnapshot('schedule');
    const cartSnap = this.db.getSnapshot('cart');
    const items =
      schedSnap?.data?.needsCart ??
      schedSnap?.data?.schedule?.needsCart ??
      cartSnap?.data?.needsCart ??
      cartSnap?.data?.items ??
      [];

    if (!Array.isArray(items) || items.length === 0) {
      const note = !schedSnap && !cartSnap ? '\n<i>(Chưa có snapshot từ Laptop Worker)</i>' : '';
      return this.sendMessage(chatId, `🛒 <b>Không có bài nào chưa gắn giỏ hàng.</b>${note}`);
    }

    const shown = items.slice(0, 8);
    await this.sendMessage(
      chatId,
      `🛒 <b>Có ${items.length} bài đã đăng chưa gắn giỏ hàng</b> (hiển thị ${shown.length} bài mới nhất):`,
    );

    for (const item of shown) {
      const slug = item.videoSlug ?? item.slug ?? '';
      const name = item.productName || item.title || slug;
      const tiktokUrl = item.tiktokUrl || item.url || '';
      const productUrl = item.productLink || item.affiliateUrl || item.productUrl || '';
      const slot = item.slot || '';

      const lines = [
        `🛍️ <b>${escapeHtml(name)}</b>`,
        slot ? `🕒 Đăng lúc: <code>${escapeHtml(slot)}</code>` : '',
        tiktokUrl ? `📱 TikTok: ${escapeHtml(tiktokUrl)}` : '',
        productUrl ? `🔗 Link SP: ${escapeHtml(productUrl)}` : '',
      ].filter(Boolean);

      const cbData = slug ? this._encodeCartCallback(slug, item.channel ?? '') : null;
      await this.sendMessage(chatId, lines.join('\n'), {
        reply_markup: cbData
          ? {inline_keyboard: [[{text: '✅ Đã gắn giỏ', callback_data: cbData}]]}
          : undefined,
      });
    }
    return {count: shown.length};
  }

  async _cmdCancel(chatId, idArg) {
    if (!idArg) {
      return this.sendMessage(chatId, '⚠️ Cú pháp: <code>/cancel &lt;id&gt;</code> (ví dụ: <code>/cancel 12</code>)');
    }
    const res = this.db.cancelJob(Number(idArg));
    if (!res.ok) {
      return this.sendMessage(chatId, `❌ Không thể hủy Job <code>#${escapeHtml(idArg)}</code>: ${escapeHtml(res.reason)}`);
    }
    return this.sendMessage(
      chatId,
      `🛑 <b>Đã hủy Job #${res.job.id}</b>\n🛍️ ${escapeHtml(jobLabel(res.job))}`,
    );
  }

  // -------------------------------------------------------------------------
  // Job status cards, heartbeat throttle & completion report notifications
  // -------------------------------------------------------------------------

  _formatJobCard(job, paused = false, extraMessage = '') {
    const aiBadge = job.payload?.provider ? formatAiShortBadge(job.payload) : '';
    const flags = [
      aiBadge,
      job.priority > 0 ? '🔥 Ưu tiên' : '',
      job.character_hint ? `👤 ${job.character_hint}` : '',
      job.payload?.presenterHint ? `🎭 ${presenterLabel(job.payload.presenterHint)}` : '',
      job.payload?.formatHint ? `🎬 ${job.payload.formatHint}` : '',
      job.force_quality ? '⚠️ Ép làm' : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const lines = [
      `📥 <b>Job #${job.id}</b> — ${statusBadge(job.status)}`,
      `🛍️ ${escapeHtml(jobLabel(job))}`,
      job.product_id ? `🆔 SP: <code>${escapeHtml(job.product_id)}</code>` : '',
      flags ? `🏷️ ${escapeHtml(flags)}` : '',
      job.stage && job.stage !== job.status ? `📍 Bước: <i>${escapeHtml(job.stage)}</i>` : '',
      extraMessage ? `💬 ${escapeHtml(extraMessage)}` : '',
      paused && job.status === 'queued' ? '⏸ <i>Hàng đợi đang tạm dừng — bấm /run để chạy.</i>' : '',
    ].filter(Boolean);

    return lines.join('\n');
  }

  async notifyProgress(job, {stage, message} = {}) {
    if (!job?.chat_id || !job?.status_message_id) return {skipped: true, reason: 'no_message_id'};

    const nowMs = this.now();
    const lastAt = this._lastProgressEditAt.get(job.id) ?? 0;
    if (this.heartbeatThrottleMs > 0 && nowMs - lastAt < this.heartbeatThrottleMs) {
      return {skipped: true, reason: 'throttled'};
    }
    this._lastProgressEditAt.set(job.id, nowMs);

    const text = this._formatJobCard({...job, stage: stage ?? job.stage}, false, message ?? '');
    try {
      await this.editMessageText(job.chat_id, job.status_message_id, text);
      return {skipped: false, edited: true};
    } catch (err) {
      this.logger.warn(`[telegram] heartbeat edit failed for job #${job.id}: ${err.message}`);
      return {skipped: false, edited: false, error: err.message};
    }
  }

  async notifyReport(job, {status, result, error, images} = {}) {
    const chatId = job?.chat_id || this.db.getOwnerChatId();
    if (!chatId) return {sent: false, reason: 'no_chat_id'};

    this._lastProgressEditAt.delete(job.id);
    const resObj = result ?? job.result ?? {};
    const errText = error ?? job.error_message ?? resObj?.reason ?? '';

    // Lightweight control jobs get concise confirmation
    if (job.type !== 'create_video') {
      const ok = status === 'done';
      const title = jobLabel(job);
      const text = ok
        ? `✅ <b>Hoàn tất ${jobTypeBadge(job.type)}</b> (<code>#${job.id}</code>)\n` +
          `📌 ${escapeHtml(title)}` +
          (resObj?.message ? `\n💬 ${escapeHtml(resObj.message)}` : '')
        : `❌ <b>Lỗi ${jobTypeBadge(job.type)}</b> (<code>#${job.id}</code>)\n` +
          `📌 ${escapeHtml(title)}\n` +
          `❗ ${escapeHtml(errText || 'Không rõ nguyên nhân')}`;
      await this.sendMessage(chatId, text);
      return {sent: true, photo: false};
    }

    // Build create_video report text + interactive inline keyboard
    let header = '';
    let keyboard = null;
    const detailLines = [];
    const productUrl = String(resObj.productUrl || resObj.productLink || resObj.affiliateUrl || job.raw_url || '').trim();
    const productId = String(resObj.productId || job.product_id || job.payload?.productId || '').trim();
    const openProductRow = /^https?:\/\//i.test(productUrl)
      ? [{text: '🛍️ Mở link sản phẩm', url: productUrl}]
      : null;
    const cleanMessage = (() => {
      const msg = String(resObj.message ?? '').trim();
      if (!msg) return '';
      if (productUrl && msg.includes(productUrl)) {
        return msg
          .split(/\r?\n/)
          .filter((l) => !l.includes(productUrl) && !(productId && /^\s*🆔\s*Mã SP:/i.test(l)))
          .join('\n')
          .trim();
      }
      return msg;
    })();

    if (status === 'done') {
      header = `✅ <b>Hoàn thành video — Job #${job.id}</b>`;
      if (resObj.slot) detailLines.push(`📅 Lịch đăng: <code>${escapeHtml(resObj.slot)}</code>`);
      if (resObj.channel) detailLines.push(`📺 Kênh: <b>${escapeHtml(resObj.channel)}</b>`);
      if (resObj.videoSlug) detailLines.push(`🎬 Video: <code>${escapeHtml(resObj.videoSlug)}</code>`);
      if (resObj.style) detailLines.push(`🎨 Style: ${escapeHtml(resObj.style)}`);
      if (productUrl) detailLines.push(`🔗 Link SP: ${escapeHtml(productUrl)}`);
      if (productId) detailLines.push(`🆔 Mã SP: <code>${escapeHtml(productId)}</code>`);
      if (cleanMessage) detailLines.push(`💬 ${escapeHtml(cleanMessage)}`);
      keyboard = {
        inline_keyboard: [
          ...(openProductRow ? [openProductRow] : []),
          [{text: '🗑️ Hủy lịch', callback_data: `cancel_schedule:${job.id}`}],
        ],
      };
    } else if (status === 'needs_review') {
      header = `⚠️ <b>Video cần duyệt — Job #${job.id}</b>`;
      if (resObj.videoSlug) detailLines.push(`🎬 Video: <code>${escapeHtml(resObj.videoSlug)}</code>`);
      if (productUrl) detailLines.push(`🔗 Link SP: ${escapeHtml(productUrl)}`);
      if (productId) detailLines.push(`🆔 Mã SP: <code>${escapeHtml(productId)}</code>`);
      if (errText) detailLines.push(`🔎 Lý do: ${escapeHtml(errText)}`);
      if (Array.isArray(resObj.dialogueIssues) && resObj.dialogueIssues.length) {
        detailLines.push(`🗣️ Lỗi thoại: ${escapeHtml(resObj.dialogueIssues.slice(0, 3).join('; '))}`);
      }
      keyboard = {
        inline_keyboard: [
          ...(openProductRow ? [openProductRow] : []),
          [
            {text: '🔄 Render lại', callback_data: `retry_job:${job.id}`},
            {text: '✅ Vẫn lên lịch', callback_data: `approve_schedule:${job.id}`},
          ],
        ],
      };
    } else if (status === 'rejected') {
      header = `🚫 <b>Từ chối sản phẩm — Job #${job.id}</b>`;
      if (resObj.rating != null || resObj.soldCount != null) {
        detailLines.push(
          `⭐ Đánh giá: ${escapeHtml(String(resObj.rating ?? '?'))}★ | 💬 ${escapeHtml(String(resObj.reviewCount ?? '?'))} review | 🛒 ${escapeHtml(String(resObj.soldCount ?? '?'))} bán`,
        );
      }
      if (errText) detailLines.push(`🔎 Lý do: ${escapeHtml(errText)}`);
      keyboard = {
        inline_keyboard: [[{text: '⚠️ Vẫn ép làm', callback_data: `force_quality:${job.id}`}]],
      };
    } else {
      header = `❌ <b>Lỗi tạo video — Job #${job.id}</b>`;
      if (errText) detailLines.push(`❗ ${escapeHtml(errText)}`);
      keyboard = {
        inline_keyboard: [[{text: '🔄 Render lại', callback_data: `retry_job:${job.id}`}]],
      };
    }

    const bodyLines = [
      header,
      `🛍️ ${escapeHtml(resObj.title || resObj.productName || jobLabel(job))}`,
      ...detailLines,
    ];
    const messageText = bodyLines.join('\n');

    // Update original progress card best-effort
    if (job.chat_id && job.status_message_id) {
      this.editMessageText(
        job.chat_id,
        job.status_message_id,
        this._formatJobCard({...job, status, stage: status}, false, errText ? String(errText).slice(0, 140) : ''),
      ).catch(() => {});
    }

    const checkImg = parseBase64Image(images?.checkBase64);
    const thumbImg = parseBase64Image(images?.thumbBase64);
    const primaryImg = checkImg ?? thumbImg;

    if (primaryImg) {
      await this.sendPhoto(chatId, primaryImg.buffer, {
        caption: messageText,
        filename: checkImg ? `check.${primaryImg.ext}` : `thumbnail.${primaryImg.ext}`,
        mimeType: primaryImg.mime,
        reply_markup: keyboard ?? undefined,
      });
      // If both check.jpg and thumbnail.jpg are supplied, send thumbnail right after
      if (checkImg && thumbImg) {
        await this.sendPhoto(chatId, thumbImg.buffer, {
          caption: `🖼️ Ảnh bìa — Job #${job.id}`,
          filename: `thumbnail.${thumbImg.ext}`,
          mimeType: thumbImg.mime,
        }).catch(() => {});
      }
      return {sent: true, photo: true};
    }

    await this.sendMessage(chatId, messageText, {
      reply_markup: keyboard ?? undefined,
    });
    return {sent: true, photo: false};
  }

  // -------------------------------------------------------------------------
  // Long Polling loop
  // -------------------------------------------------------------------------

  async startPolling({timeoutSec = 25, retryDelayMs = 2000} = {}) {
    if (this._polling) return;
    this._polling = true;

    try {
      await this.deleteWebhook({drop_pending_updates: false});
    } catch (err) {
      this.logger.warn('[telegram] deleteWebhook warning:', err.message);
    }

    try {
      await this.setMyCommands(BOT_COMMANDS);
    } catch (err) {
      this.logger.warn('[telegram] setMyCommands warning:', err.message);
    }

    this._pollLoop(timeoutSec, retryDelayMs).catch((err) => {
      this.logger.error('[telegram] poll loop crashed:', err.message);
    });
  }

  async _pollLoop(timeoutSec, retryDelayMs) {
    let backoff = retryDelayMs;
    while (this._polling) {
      const controller = new AbortController();
      this._pollAbort = controller;
      try {
        const updates = await this.getUpdates({
          offset: this._pollOffset,
          timeout: timeoutSec,
          signal: controller.signal,
        });
        backoff = retryDelayMs;
        if (Array.isArray(updates)) {
          for (const upd of updates) {
            if (typeof upd.update_id === 'number') {
              this._pollOffset = Math.max(this._pollOffset, upd.update_id + 1);
            }
            try {
              await this.handleUpdate(upd);
            } catch (err) {
              this.logger.error('[telegram] update error:', err.message);
            }
          }
        }
      } catch (err) {
        if (!this._polling || err.name === 'AbortError') break;
        const waitMs = err.retryAfter ? Number(err.retryAfter) * 1000 : backoff;
        this.logger.warn(`[telegram] getUpdates error: ${err.message} (retry in ${waitMs}ms)`);
        await new Promise((r) => setTimeout(r, waitMs));
        backoff = Math.min(backoff * 2, 30_000);
      } finally {
        this._pollAbort = null;
      }
    }
  }

  stopPolling() {
    this._polling = false;
    if (this._pollAbort) {
      try {
        this._pollAbort.abort();
      } catch {
        // Ignore abort errors
      }
      this._pollAbort = null;
    }
  }
}
