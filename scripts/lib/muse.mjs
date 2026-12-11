// Muse (https://muse.ai, Meta's personal AI agent) as a clip source, next to Google Flow.
// Muse has no API: it is a chat. Each clip is one new side chat (https://muse.ai/thread/new) in the
// shared Chrome profile (config.muse.profile, 'auto'): attach the pictures, send the prompt, wait for the
// video message, download the blob it plays. Sign-in is yours (node scripts/muse.mjs login): the
// script never types a password or a code.
//
// Measured 01/12/2026: 720x1280 (9:16) 10 s with Vietnamese speech and lip movement when the message asks for
// "DỌC đúng tỉ lệ 9:16" (a vaguer message once gave 832x1040), about 45 s per clip, no watermark.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import config from '../../affiliate.config.mjs';
import {isChromeLockedByOther, openBrowser} from './browser.mjs';
import {museAttachments} from './muse-prompt.mjs';
import {P, isLockHeldByOther, readJson, sleep, withFileLock, withFileLockSync, writeJson} from './util.mjs';
import {clipSecondsOf} from './video.mjs';
import {detectVpnExtension, ensureProfileVpn} from './vpn.mjs';

export class MuseError extends Error {
  /** kind: needs_login | refused | limit | stuck | timeout | bad_format | error */
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

const cfg = () => ({
  url: 'https://muse.ai',
  profile: 'auto',
  accounts: [],
  browserMode: 'headless',
  timeoutMinutes: 6,
  restSecondsBetweenJobs: 15,
  maxAttempts: 3,
  maxFollowUps: 2,
  limitCooldownMinutes: 180,
  cooldownMinutes: 15,
  ...config.muse,
});
export const newChatUrl = () => cfg().newChatUrl ?? `${cfg().url.replace(/\/+$/, '')}/thread/new`;

const PROFILES_DIR = () => path.join(os.homedir(), '.affiliate-skill', 'profiles');
const STATE_FILE = () => path.join(P.cache, 'muse-accounts.json');
const todayKey = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Ho_Chi_Minh'}).format(new Date());

/** Maps user input ("2", "muse-2", "phu", "auto") to {label, profile}. */
export function normalizeMuseTarget(input) {
  const defaultProfile = cfg().profile ?? 'auto';
  const raw = String(input ?? '').trim();
  if (!raw || raw === '1' || raw === 'muse-1' || raw === defaultProfile) {
    return {label: 'muse-1', profile: defaultProfile};
  }
  const clean = raw.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!clean) return {label: 'muse-1', profile: defaultProfile};
  const profile = /^\d+$/.test(clean) ? `muse-${clean}` : clean.startsWith('muse-') ? clean : `muse-${clean}`;
  return {label: profile, profile};
}

/**
 * Resolves all enabled Muse accounts: explicit `config.muse.accounts` when set, otherwise the default
 * profile (`muse-1` → `auto`) plus any extra `muse-*` Chrome profiles discovered in ~/.affiliate-skill/profiles/.
 */
export function museAccounts({configured = cfg().accounts, profilesDir = PROFILES_DIR(), defaultProfile = cfg().profile ?? 'auto'} = {}) {
  if (Array.isArray(configured) && configured.length) {
    return configured
      .filter((a) => a && a.enabled !== false)
      .map((a, i) => ({
        label: a.label ?? (i === 0 ? 'muse-1' : `muse-${i + 1}`),
        profile: a.profile ?? (i === 0 ? defaultProfile : `muse-${i + 1}`),
        enabled: true,
      }));
  }
  const list = [{label: 'muse-1', profile: defaultProfile, enabled: true}];
  if (existsSync(profilesDir)) {
    const extras = readdirSync(profilesDir, {withFileTypes: true})
      .filter((d) => d.isDirectory() && /^muse-[a-z0-9_-]+$/i.test(d.name) && d.name !== defaultProfile)
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
    for (const name of extras) list.push({label: name, profile: name, enabled: true});
  }
  return list;
}

const loadState = (file = STATE_FILE()) => readJson(file, {});
const saveState = (state, file = STATE_FILE()) => writeJson(file, state);
const stateLockName = (file = STATE_FILE()) => (file === STATE_FILE() ? 'muse-accounts-state' : `muse-state-${path.basename(file)}`);

/** True when another live process is actively rendering on this Muse account or Chrome profile. */
export function isMuseAccountBusy(account, {cacheDir = P.cache} = {}) {
  if (!account) return false;
  return (
    isLockHeldByOther(`muse-account-${account.label}`, {dir: cacheDir}) ||
    isChromeLockedByOther(account.profile, {cacheDir})
  );
}

export function museAccountsStatus({accounts = museAccounts(), state = loadState(), now = Date.now(), cacheDir = P.cache, profilesRoot} = {}) {
  const day = todayKey();
  return accounts.map((a) => {
    const s = state[a.label] ?? {};
    const usedToday = s.day === day ? Number(s.usedToday ?? 0) : 0;
    const cooldownUntil = s.cooldownUntil && s.cooldownUntil > now ? s.cooldownUntil : null;
    const status = s.status === 'needs_login' ? 'needs_login' : cooldownUntil ? (s.status || 'cooldown') : 'ready';
    const busy = isMuseAccountBusy(a, {cacheDir});
    const vpn = Boolean(detectVpnExtension(a.profile, {profilesRoot}));
    return {
      ...a,
      usedToday,
      lastUsedAt: s.lastUsedAt ?? 0,
      cooldownUntil,
      status,
      busy,
      vpn,
      reason: status === 'ready' ? '' : s.reason ?? '',
    };
  });
}

/**
 * Picks the next ready Muse account (preferring free/unlocked accounts first, then least-used today,
 * then oldest lastUsedAt), excluding `excludeLabels`. `preferredLabel` acts as a soft preference
 * unless `strictPreferred: true` is passed.
 */
export function pickMuseAccount(excludeLabels = [], opts = {}) {
  const {preferredLabel = null, strictPreferred = false, preferFree = true, ...statusOpts} = opts;
  const skip = new Set(excludeLabels);
  const ready = museAccountsStatus(statusOpts).filter((a) => !skip.has(a.label) && a.status === 'ready');
  if (!ready.length) return null;

  if (preferredLabel) {
    const target = ready.find((a) => a.label === preferredLabel || a.profile === preferredLabel);
    if (target) {
      if (strictPreferred || !preferFree || !target.busy || ready.every((a) => a.busy)) {
        return target;
      }
    } else if (strictPreferred) {
      return null;
    }
  }

  const free = preferFree ? ready.filter((a) => !a.busy) : ready;
  const pool = free.length ? free : ready;
  pool.sort((a, b) => a.usedToday - b.usedToday || a.lastUsedAt - b.lastUsedAt);
  return pool[0] ?? null;
}

export function markMuseUsed(label, file = STATE_FILE()) {
  const dir = file === STATE_FILE() ? P.cache : path.dirname(file);
  withFileLockSync(stateLockName(file), () => {
    const state = loadState(file);
    const day = todayKey();
    const prev = state[label] ?? {};
    state[label] = {
      ...prev,
      day,
      usedToday: (prev.day === day ? Number(prev.usedToday ?? 0) : 0) + 1,
      lastUsedAt: Date.now(),
      status: 'ready',
      cooldownUntil: null,
      reason: '',
    };
    saveState(state, file);
  }, {dir});
}

export function markMuseProblem(label, kind, reason = '', file = STATE_FILE()) {
  const dir = file === STATE_FILE() ? P.cache : path.dirname(file);
  withFileLockSync(stateLockName(file), () => {
    const state = loadState(file);
    const prev = state[label] ?? {};
    const mins = kind === 'limit' ? cfg().limitCooldownMinutes : cfg().cooldownMinutes;
    state[label] = {
      ...prev,
      lastUsedAt: Date.now(),
      status: kind === 'needs_login' ? 'needs_login' : kind === 'limit' ? 'limit' : 'cooldown',
      cooldownUntil: kind === 'needs_login' ? null : Date.now() + mins * 60_000,
      reason: String(reason ?? '').slice(0, 200),
    };
    saveState(state, file);
  }, {dir});
}

export function resetMuseState(label = null, file = STATE_FILE()) {
  const dir = file === STATE_FILE() ? P.cache : path.dirname(file);
  withFileLockSync(stateLockName(file), () => {
    const state = loadState(file);
    if (label) delete state[label];
    else for (const k of Object.keys(state)) delete state[k];
    saveState(state, file);
  }, {dir});
}

const LOGIN_RE = /Log in or create an account|Mobile number or email|Log into Muse|Use another account/i;
export const PROGRESS_RE = /Creating video|Generating\s*video|Generating|making something|Working on|Đang tạo video|🎬/i;
const LIMIT_RE = /giới hạn|hết lượt|quá nhiều|đạt giới hạn|rate limit|limit reached|quota|too many|try again later|thử lại sau/i;
const REFUSE_RE = /không thể (tạo|thực hiện|giúp)|xin lỗi|rất tiếc|vi phạm|chính sách|can.?t (create|generate|help)|cannot|unable to|sorry|policy/i;
export const FOLLOW_UP = 'Tạo video ngay theo đúng mô tả ở trên, giữ đúng các yêu cầu cứng, không cần hỏi thêm.';

/**
 * Extracts Muse's text after `anchor` (the tail of our last sent message), stripping our own `You:`
 * echoes and UI chrome, and detects whether Muse is actively generating a video (e.g. `🎬 | Generating…`).
 */
export function inspectMuseTurn(pageText, anchor, busy = false) {
  const at = anchor ? pageText.lastIndexOf(anchor) : -1;
  const after = at >= 0 ? pageText.slice(at + anchor.length) : '';
  if (busy || PROGRESS_RE.test(after)) return {generating: true, reply: ''};
  const reply = after
    .replace(/\|\s*You:\s*\|[^|]*/gi, ' ')
    .replace(/\|\s*(👍|👎|Message|Muse|Copy|Share|Regenerate)\s*/gi, ' ')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {generating: false, reply};
}

const browsers = new Map();
const vpnReadyProfiles = new Set();
const browserFor = (profile, mode) => {
  const key = `${profile}::${mode}`;
  if (!browsers.has(key)) {
    browsers.set(
      key,
      (async () => {
        const b = await openBrowser(profile, {mode});
        // If this Chrome profile has a VPN extension installed (e.g. VeePN on muse-3), turn it ON
        // before opening Muse so Muse detects the US region cleanly; profiles without VPN skip this.
        const vpn = await ensureProfileVpn(b, profile);
        if (vpn.hasVpn && vpn.connected) vpnReadyProfiles.add(key);
        return b;
      })(),
    );
  }
  return browsers.get(key);
};

export async function closeMuseBrowser(profile, mode = cfg().browserMode) {
  const key = `${profile}::${mode}`;
  const promise = browsers.get(key);
  vpnReadyProfiles.delete(key);
  if (!promise) return;
  browsers.delete(key);
  try {
    const b = await promise;
    await b.close();
  } catch {}
}

export async function closeAllMuseBrowsers() {
  const entries = [...browsers.entries()];
  browsers.clear();
  vpnReadyProfiles.clear();
  for (const [, promise] of entries) {
    try {
      const b = await promise;
      await b.close();
    } catch {}
  }
}

const REGION_BLOCK_RE = /not available in your (country|region)|unavailable in your (country|region)|không khả dụng ở khu vực/i;
const SOMETHING_WRONG_RE = /something went wrong/i;

async function dismissVpnPagePromo(page) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      const txt = (el.innerText || '').trim();
      if (/^no,\s*thanks$/i.test(txt) && /higher speeds|trial|premium/i.test(el.parentElement?.innerText || '')) {
        el.click();
        return true;
      }
    }
    return false;
  }).catch(() => false);
}

async function recoverMuseErrorPage(page) {
  const clicked = await page.evaluate(() => {
    for (const b of document.querySelectorAll('button, [role="button"]')) {
      if (/try again|thử lại/i.test((b.innerText || '').trim())) {
        b.click();
        return true;
      }
    }
    return false;
  }).catch(() => false);
  if (!clicked) {
    await page.reload({waitUntil: 'domcontentloaded', timeout: 60_000}).catch(() => {});
  }
}

/** Opens a fresh side chat; recovers automatically from transient "Something went wrong" / region screens on VPN. */
async function openChat(page, profile = cfg().profile, {needUpload = false, log = () => {}} = {}) {
  for (let k = 0; ; k++) {
    try {
      await page.goto(newChatUrl(), {waitUntil: 'domcontentloaded', timeout: 60_000});
      break;
    } catch (err) {
      if (k >= 2) throw new MuseError('error', `Không mở được ${newChatUrl()}: ${err.message.split('\n')[0]}`);
      await sleep(4000);
    }
  }
  let retries = 0;
  for (let t = 0; t < 80; t++) {
    await dismissVpnPagePromo(page);
    const text = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '');
    if (LOGIN_RE.test(text)) {
      const cmd = profile === (cfg().profile ?? 'auto') ? 'node scripts/muse.mjs login' : `node scripts/muse.mjs login ${profile}`;
      throw new MuseError('needs_login', `Muse chưa đăng nhập trong profile "${profile}": chạy ${cmd} (tự đăng nhập, rồi đóng cửa sổ)`);
    }
    if ((SOMETHING_WRONG_RE.test(text) || REGION_BLOCK_RE.test(text)) && retries < 3) {
      retries++;
      log(`    · Muse báo "${REGION_BLOCK_RE.test(text) ? 'sai khu vực' : 'Something went wrong'}", tự tải lại (${retries}/3)…`);
      await sleep(2500);
      await recoverMuseErrorPage(page);
      await sleep(2000);
      continue;
    }
    const hasBox = (await page.locator('textarea').count()) > 0;
    const hasUpload = !needUpload || (await page.locator('input[type=file]').count()) > 0;
    if (hasBox && hasUpload && !SOMETHING_WRONG_RE.test(text)) {
      // Confirm React hydration didn't immediately flip to "Something went wrong" on slow VPN.
      await sleep(700);
      const after = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '');
      if (!SOMETHING_WRONG_RE.test(after) && (await page.locator('textarea').count()) > 0) return;
    }
    await sleep(500);
  }
  const finalText = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '');
  if (SOMETHING_WRONG_RE.test(finalText)) {
    throw new MuseError('error', 'Muse liên tục báo "Something went wrong" (thường do VPN free chập chờn hoặc IP bị giới hạn)');
  }
  throw new MuseError('error', 'Không thấy khung chat của Muse (giao diện đổi, hoặc mạng chậm)');
}

const attachmentCount = (page) => page.getByRole('button', {name: 'Remove attachment'}).count();

/** Attaches the pictures; each shows as a thumbnail with a "Remove attachment" button. One retry (Muse sometimes ignores the first). */
async function attach(page, files) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    await page.locator('input[type=file]').first().setInputFiles(files);
    for (let t = 0; t < 40 && (await attachmentCount(page)) < files.length; t++) await sleep(500);
    if ((await attachmentCount(page)) >= files.length) return;
    await sleep(1500);
  }
  throw new MuseError('error', `Muse chỉ nhận ${await attachmentCount(page)}/${files.length} ảnh đính kèm`);
}

/** The composer is empty once Muse actually took the message (never rely on body text alone, which can match sidebar/prompt text). */
const sent = async (page, box) => {
  const val = (await box.inputValue().catch(() => null));
  if (val === null) return false;
  return val.trim() === '';
};

/**
 * Sends the message: tries the Send (↑) button directly (and Enter as fallback), verifying the
 * composer actually empties so we never sit 6 minutes waiting on an unsent draft.
 */
async function submit(page, box) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    await dismissVpnPagePromo(page);
    if (attempt === 1) {
      await box.focus().catch(() => {});
      await box.press('Enter').catch(() => {});
    } else {
      const clicked = await page.evaluate(() => {
        const ta = document.querySelector('textarea');
        if (!ta) return false;
        let root = ta;
        for (let i = 0; i < 8 && root.parentElement; i++) {
          root = root.parentElement;
          if (root.querySelectorAll('button').length >= 3) break;
        }
        const skip = /attach|dictate|voice|mic|remove|đính kèm|xoá|xóa/i;
        const btns = [...root.querySelectorAll('button')].filter((b) => {
          if (b.disabled) return false;
          const label = `${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('title') ?? ''} ${b.innerText ?? ''}`;
          return !skip.test(label);
        });
        const send = btns.find((b) => /send|submit|gửi/i.test(b.getAttribute('aria-label') ?? '')) ?? btns.at(-1);
        if (!send) return false;
        send.click();
        return true;
      });
      if (!clicked) await box.press('Enter').catch(() => {});
    }
    for (let t = 0; t < 12; t++) {
      await sleep(500);
      if (await sent(page, box)) return;
    }
  }
  throw new MuseError('error', 'Muse không nhận tin nhắn (prompt vẫn còn trong ô nhập sau khi bấm gửi)');
}

const ANIMATED_VIDEO_CARD_SELECTOR = '[aria-label^="Open animated video"]';

const snapshot = (page) =>
  page.evaluate((cardSel) => ({
    text: document.body.innerText.replace(/\n+/g, ' | '),
    busy: Boolean(document.querySelector('[role="progressbar"], [aria-busy="true"]')),
    videos: [...document.querySelectorAll('video')].map((v, i) => ({i, w: v.videoWidth, h: v.videoHeight, d: v.duration || 0, src: v.currentSrc})),
    cards: document.querySelectorAll(cardSel).length,
  }), ANIMATED_VIDEO_CARD_SELECTOR);

/**
 * Finds an already-mounted generated `<video>`, or clicks Muse's newer thumbnail card
 * (`Open animated video ...`) to mount the lightbox `<video>` player and returns its index.
 */
async function resolveGeneratedVideo(page, s, initialCards) {
  const inline = s.videos.find((v) => v.d >= 3 && Math.max(v.w, v.h) >= 640);
  if (inline) return inline;
  if (s.busy || s.cards <= initialCards) return null;
  const card = page.locator(ANIMATED_VIDEO_CARD_SELECTOR).nth(s.cards - 1);
  if (!(await card.count().catch(() => 0))) return null;
  await card.click({force: true}).catch(() => {});
  for (let t = 0; t < 24; t++) {
    await sleep(500);
    const cur = await snapshot(page);
    const ready = cur.videos.find((v) => v.d >= 3 && Math.max(v.w, v.h) >= 640);
    if (ready) return ready;
  }
  await page.keyboard.press('Escape').catch(() => {});
  return null;
}

/** The page's own video blob → Buffer (chunked: a clip is a few MB). */
async function downloadBlob(page, index) {
  const b64 = await page.evaluate(async (i) => {
    const el = document.querySelectorAll('video')[i];
    const bytes = new Uint8Array(await (await fetch(el.currentSrc)).arrayBuffer());
    let s = '';
    for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
    return btoa(s);
  }, index);
  return Buffer.from(b64, 'base64');
}

/** The last frame of a clip → jpg: picks the sharpest frame near the end so joins avoid blinks/blur. */
export function extractLastFrame(clipFile, outFile) {
  rmSync(outFile, {force: true});
  const {seconds} = probeVideo(clipFile);
  if (seconds >= 1) {
    try {
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-sseof', '-0.35', '-i', clipFile, '-vf', 'thumbnail=10', '-frames:v', '1', '-q:v', '2', outFile]);
    } catch {}
  }
  if (!existsSync(outFile) || statSync(outFile).size === 0) {
    rmSync(outFile, {force: true});
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-sseof', '-0.12', '-i', clipFile, '-frames:v', '1', '-q:v', '2', outFile]);
  }
  if (!existsSync(outFile) || statSync(outFile).size === 0) throw new MuseError('error', `Không lấy được khung hình cuối của ${path.basename(clipFile)}`);
  return outFile;
}

export function probeVideo(file) {
  try {
    const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file], {encoding: 'utf8'});
    const j = JSON.parse(out);
    return {width: j.streams?.[0]?.width ?? 0, height: j.streams?.[0]?.height ?? 0, seconds: Number(j.format?.duration ?? 0)};
  } catch {
    return {width: 0, height: 0, seconds: 0};
  }
}

/**
 * One clip: new side chat → attach images → send prompt → wait for the video → outFile.
 * images: {portrait, product, outfit} file paths (absent ones are skipped). Throws MuseError.
 * Returns {seconds, width, height, followUps, tookSeconds}.
 */
export async function renderMuseClip({prompt, images = {}, outFile, order = 1, mode, profile = cfg().profile, log = console.log, debugDir}) {
  const page = await (await browserFor(profile, mode ?? cfg().browserMode)).newPage();
  const started = Date.now();
  try {
    const files = museAttachments(images).map((a) => a.file);
    for (const f of files) if (!existsSync(f)) throw new MuseError('error', `Không thấy ảnh đính kèm ${f}`);
    await openChat(page, profile, {needUpload: files.length > 0, log});
    if (files.length) await attach(page, files);
    const box = page.locator('textarea').first();
    await box.fill(prompt);
    const typed = (await box.inputValue().catch(() => '')) || prompt;
    const initialCards = await page.locator(ANIMATED_VIDEO_CARD_SELECTOR).count().catch(() => 0);
    await submit(page, box);
    let anchor = typed.split('\n').at(-1).slice(-35); // marks where our latest message ends in the page text
    log(`    · đã gửi cho Muse (${files.length} ảnh đính kèm)`);

    const timeoutMs = cfg().timeoutMinutes * 60_000;
    let followUps = 0;
    let errorRecoveries = 0;
    let waitingSince = Date.now();
    let told = false;
    for (;;) {
      if (Date.now() - started > timeoutMs) throw new MuseError('timeout', `Quá ${cfg().timeoutMinutes} phút Muse chưa trả video`);
      await sleep(4000);
      await dismissVpnPagePromo(page);
      const s = await snapshot(page);
      // Recover if Muse temporarily crashes to "Something went wrong" mid-generation (e.g. free VPN hiccup).
      if (SOMETHING_WRONG_RE.test(s.text) && errorRecoveries < 4) {
        errorRecoveries++;
        log(`    · Muse gặp lỗi "Something went wrong" giữa chừng, tự bấm Try again (${errorRecoveries}/4)…`);
        await recoverMuseErrorPage(page);
        waitingSince = Date.now();
        await sleep(3000);
        continue;
      }
      // The page also plays Muse's 480x480 avatar loop: a generated clip is at least 640 px on its long side.
      const ready = await resolveGeneratedVideo(page, s, initialCards);
      if (ready) {
        writeFileSync(outFile, await downloadBlob(page, ready.i));
        const info = probeVideo(outFile);
        if (info.seconds < 2) throw new MuseError('error', `File tải về không phải video hợp lệ (${info.seconds}s)`);
        return {...info, followUps, tookSeconds: Math.round((Date.now() - started) / 1000)};
      }
      const turn = inspectMuseTurn(s.text, anchor, s.busy);
      if (turn.generating) {
        waitingSince = Date.now();
        if (!told) {
          log('    · Muse đang tạo video…');
          told = true;
        }
        continue;
      }
      const {reply} = turn;
      if (reply.length < 15 || Date.now() - waitingSince < 22_000) continue; // still replying / starting
      if (LIMIT_RE.test(reply)) throw new MuseError('limit', `Muse báo giới hạn: ${reply.slice(0, 160)}`);
      if (REFUSE_RE.test(reply)) throw new MuseError('refused', `Muse từ chối hoặc không làm được: ${reply.slice(0, 200)}`);
      // Muse asked a question instead of making the video: answer "make it now" (a few times at most).
      if (followUps >= cfg().maxFollowUps) throw new MuseError('stuck', `Muse cứ hỏi lại thay vì tạo video: ${reply.slice(0, 200)}`);
      followUps++;
      log(`    · Muse hỏi lại, trả lời "tạo ngay" (${followUps}/${cfg().maxFollowUps})`);
      await box.fill(FOLLOW_UP);
      await submit(page, box);
      anchor = FOLLOW_UP.slice(-35);
      waitingSince = Date.now();
    }
  } catch (err) {
    if (debugDir) await page.screenshot({path: path.join(debugDir, `muse-${order}-${Date.now()}.png`)}).catch(() => {});
    throw err instanceof MuseError ? err : new MuseError('error', err.message);
  } finally {
    await page.close().catch(() => {});
  }
}

/** Signed in? Opens a fresh chat (nothing is sent). */
export async function checkMuse(mode, {profile = cfg().profile} = {}) {
  const page = await (await browserFor(profile, mode ?? cfg().browserMode)).newPage();
  try {
    await openChat(page, profile);
    return {ok: true, profile};
  } catch (err) {
    return {ok: false, profile, kind: err.kind, reason: err.message};
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * The missing clips of a video through Muse (called by flow.mjs renderVideo when script.json provider is
 * "muse"). Supports multiple Muse Chrome profiles with parallel busy-account avoidance, sticky per-video
 * account affinity (so 2 videos run simultaneously on muse-1 and muse-2), and automatic failover on limit.
 */
export async function renderVideoMuse(video, prompts, {clip, force = false, visible = false, account: preferredLabel = null, strictAccount = false} = {}) {
  const clipsDir = path.join(video.dir, 'clips');
  mkdirSync(clipsDir, {recursive: true});
  const logFile = path.join(video.dir, 'muse.json');
  const museLog = readJson(logFile, {clips: {}});
  const mode = visible ? 'visible' : cfg().browserMode;
  const images = {portrait: video.character?.portrait ?? null, product: video.productImage, outfit: video.outfitImage};
  const want = clipSecondsOf(video.spec);
  const allAccounts = museAccounts();
  const envPreferred = process.env.MUSE_ACCOUNT?.trim() || null;
  const preferred = preferredLabel ?? envPreferred;
  const strict = Boolean(strictAccount || (preferredLabel && !envPreferred) || process.env.MUSE_ACCOUNT_STRICT === '1');
  const lastEndByLabel = new Map();
  let stickyAccount = null;

  const pickForVideo = (exclude = []) => {
    if (stickyAccount && !exclude.includes(stickyAccount.label)) {
      const stillReady = pickMuseAccount(exclude, {preferredLabel: stickyAccount.label, strictPreferred: true});
      if (stillReady) return stillReady;
      stickyAccount = null;
    }
    return pickMuseAccount(exclude, {preferredLabel: preferred, strictPreferred: strict, preferFree: true});
  };

  try {
    for (const [i, prompt] of prompts.entries()) {
      const n = i + 1;
      if (clip && Number(clip) !== n) continue;
      const outFile = path.join(clipsDir, `clip-${n}.mp4`);
      if (existsSync(outFile) && !force) {
        console.log(`• clip ${n}: đã có, bỏ qua (--force để tạo lại)`);
        continue;
      }
      // Clip 2, 3…: the last frame of the clip before is attached, so the new clip carries on from it.
      let clipImages = images;
      if (n > 1) {
        const before = path.join(clipsDir, `clip-${n - 1}.mp4`);
        if (!existsSync(before)) throw new Error(`Clip ${n} nối tiếp clip ${n - 1}: tạo clip ${n - 1} trước (thiếu ${path.relative(video.dir, before)})`);
        clipImages = {...images, previous: extractLastFrame(before, path.join(clipsDir, `last-frame-${n - 1}.jpg`))};
      }
      const tried = [];
      let done = false;
      const maxTries = cfg().maxAttempts + Math.max(0, allAccounts.length - 1);
      for (let attempt = 1; attempt <= maxTries && !done; attempt++) {
        const acct = pickForVideo(tried);
        if (!acct) {
          throw new Error('Hết tài khoản Muse sẵn sàng (tất cả đang chạm giới hạn / đang nghỉ / chưa đăng nhập). Xem: node scripts/muse.mjs accounts');
        }
        const tag = allAccounts.length > 1 ? ` [${acct.label}]` : '';
        try {
          await withFileLock(`muse-account-${acct.label}`, async () => {
            const prevEnd = lastEndByLabel.get(acct.label) ?? 0;
            const rest = cfg().restSecondsBetweenJobs * 1000 - (Date.now() - prevEnd);
            if (prevEnd && rest > 0) await sleep(rest);
            console.log(`→ clip ${n}/${prompts.length}: Muse${tag}${attempt > 1 ? ` (lần ${attempt})` : ''}`);
            const r = await renderMuseClip({prompt, images: clipImages, outFile, order: n, mode, profile: acct.profile, debugDir: video.dir});
            lastEndByLabel.set(acct.label, Date.now());
            markMuseUsed(acct.label);
            stickyAccount = acct;
            const vertical = r.height / r.width >= 1.5;
            if (!vertical && attempt < maxTries) {
              console.log(`  ✖ clip ra ${r.width}x${r.height}, không phải dọc 9:16: tạo lại`);
              return;
            }
            museLog.clips[n] = {account: acct.label, profile: acct.profile, at: new Date().toISOString(), seconds: r.seconds, width: r.width, height: r.height, followUps: r.followUps, tookSeconds: r.tookSeconds, attempts: attempt};
            writeJson(logFile, museLog);
            console.log(`  ✔ clip ${n}: ${r.seconds.toFixed(1)}s ${r.width}x${r.height} (${r.tookSeconds}s)${tag} → clips/clip-${n}.mp4${vertical ? '' : ' ⚠ không phải 9:16, bước ghép sẽ cắt giữa khung'}${Math.abs(r.seconds - want) > 2 ? ` ⚠ dài ${r.seconds.toFixed(1)}s, kịch bản tính ${want}s` : ''}`);
            done = true;
          }, {pollMs: 1000, log: (msg) => console.log(`  ${msg}`)});
        } catch (err) {
          lastEndByLabel.set(acct.label, Date.now());
          console.log(`  ✖ Muse${tag}: [${err.kind ?? 'error'}] ${err.message}`);
          if (err.kind === 'refused') throw new Error(`Muse từ chối prompt clip ${n}: sửa nội dung cảnh trong script.json (prompts/clip-${n}.txt) rồi chạy lại`);
          if (stickyAccount?.label === acct.label) stickyAccount = null;
          await closeMuseBrowser(acct.profile, mode);
          if (err.kind === 'needs_login' || err.kind === 'limit') {
            markMuseProblem(acct.label, err.kind, err.message);
            tried.push(acct.label);
            if (strict || !pickMuseAccount(tried)) throw new Error(`${err.message}`);
            console.log(`  ↻ tự động chuyển sang tài khoản Muse khác…`);
            continue;
          }
          if (allAccounts.length > 1) {
            markMuseProblem(acct.label, 'cooldown', err.message);
            tried.push(acct.label);
          }
          if (attempt === maxTries) throw new Error(`Không tạo được clip ${n} bằng Muse sau ${attempt} lần (xem ảnh muse-${n}-*.png trong thư mục video)`);
          await sleep(8_000);
        }
      }
    }
    return prompts.every((_, i) => existsSync(path.join(clipsDir, `clip-${i + 1}.mp4`)));
  } finally {
    // Release Chrome profile lock immediately so parallel/queued videos can use this Muse account
    // while Whisper dialogue check + ffmpeg assembly run for this video.
    await closeAllMuseBrowsers();
  }
}
