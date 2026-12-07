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

export function museAccountsStatus({accounts = museAccounts(), state = loadState(), now = Date.now(), cacheDir = P.cache} = {}) {
  const day = todayKey();
  return accounts.map((a) => {
    const s = state[a.label] ?? {};
    const usedToday = s.day === day ? Number(s.usedToday ?? 0) : 0;
    const cooldownUntil = s.cooldownUntil && s.cooldownUntil > now ? s.cooldownUntil : null;
    const status = s.status === 'needs_login' ? 'needs_login' : cooldownUntil ? (s.status || 'cooldown') : 'ready';
    const busy = isMuseAccountBusy(a, {cacheDir});
    return {
      ...a,
      usedToday,
      lastUsedAt: s.lastUsedAt ?? 0,
      cooldownUntil,
      status,
      busy,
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

const LOGIN_RE = /Log in or create an account|Mobile number or email/i;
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
const browserFor = (profile, mode) => {
  const key = `${profile}::${mode}`;
  if (!browsers.has(key)) browsers.set(key, openBrowser(profile, {mode}));
  return browsers.get(key);
};

export async function closeMuseBrowser(profile, mode = cfg().browserMode) {
  const key = `${profile}::${mode}`;
  const promise = browsers.get(key);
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
  for (const [, promise] of entries) {
    try {
      const b = await promise;
      await b.close();
    } catch {}
  }
}

/** Opens a fresh side chat; throws needs_login when Muse shows its sign-in page. */
async function openChat(page, profile = cfg().profile) {
  for (let k = 0; ; k++) {
    try {
      await page.goto(newChatUrl(), {waitUntil: 'domcontentloaded', timeout: 60_000});
      break;
    } catch (err) {
      if (k >= 2) throw new MuseError('error', `Không mở được ${newChatUrl()}: ${err.message.split('\n')[0]}`);
      await sleep(4000);
    }
  }
  for (let t = 0; t < 60; t++) {
    const text = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '');
    if (LOGIN_RE.test(text)) {
      const cmd = profile === (cfg().profile ?? 'auto') ? 'node scripts/muse.mjs login' : `node scripts/muse.mjs login ${profile}`;
      throw new MuseError('needs_login', `Muse chưa đăng nhập trong profile "${profile}": chạy ${cmd} (tự đăng nhập, rồi đóng cửa sổ)`);
    }
    if (await page.locator('textarea').count()) return;
    await sleep(500);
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

/** The composer is empty once Muse took the message. */
const sent = async (page, box) => (await box.inputValue().catch(() => '')).trim() === '' || PROGRESS_RE.test(await page.evaluate(() => document.body.innerText).catch(() => ''));

/**
 * Sends the message: Enter, and when the text is still in the box a few seconds later (Enter was swallowed with a
 * long message plus pictures), a click on the send arrow (the composer button that is not attach / dictate / remove).
 */
async function submit(page, box) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt === 1) await box.press('Enter');
    else {
      const clicked = await page.evaluate(() => {
        let root = document.querySelector('textarea');
        for (let i = 0; i < 6 && root.parentElement; i++) {
          root = root.parentElement;
          if (root.querySelectorAll('button').length >= 3) break;
        }
        const skip = /attach|dictate|remove|đính kèm/i;
        const send = [...root.querySelectorAll('button')].filter((b) => !skip.test(b.getAttribute('aria-label') ?? '')).at(-1);
        send?.click();
        return Boolean(send);
      });
      if (!clicked) await box.press('Enter');
    }
    for (let t = 0; t < 10; t++) {
      await sleep(500);
      if (await sent(page, box)) return;
    }
  }
  throw new MuseError('error', 'Muse không nhận tin nhắn (nút gửi không phản hồi)');
}

const snapshot = (page) =>
  page.evaluate(() => ({
    text: document.body.innerText.replace(/\n+/g, ' | '),
    busy: Boolean(document.querySelector('[role="progressbar"], [aria-busy="true"]')),
    videos: [...document.querySelectorAll('video')].map((v, i) => ({i, w: v.videoWidth, h: v.videoHeight, d: v.duration || 0, src: v.currentSrc})),
  }));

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
    await openChat(page, profile);
    const files = museAttachments(images).map((a) => a.file);
    for (const f of files) if (!existsSync(f)) throw new MuseError('error', `Không thấy ảnh đính kèm ${f}`);
    if (files.length) await attach(page, files);
    const box = page.locator('textarea').first();
    await box.fill(prompt);
    const typed = (await box.inputValue().catch(() => '')) || prompt;
    await submit(page, box);
    let anchor = typed.split('\n').at(-1).slice(-35); // marks where our latest message ends in the page text
    log(`    · đã gửi cho Muse (${files.length} ảnh đính kèm)`);

    const timeoutMs = cfg().timeoutMinutes * 60_000;
    let followUps = 0;
    let waitingSince = Date.now();
    let told = false;
    for (;;) {
      if (Date.now() - started > timeoutMs) throw new MuseError('timeout', `Quá ${cfg().timeoutMinutes} phút Muse chưa trả video`);
      await sleep(4000);
      const s = await snapshot(page);
      // The page also plays Muse's 480x480 avatar loop: a generated clip is at least 640 px on its long side.
      const ready = s.videos.find((v) => v.d >= 3 && Math.max(v.w, v.h) >= 640);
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
