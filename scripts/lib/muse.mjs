// Muse (https://muse.ai, Meta's personal AI agent) as a clip source, next to Google Flow.
// Muse has no API: it is a chat. Each clip is one new side chat (https://muse.ai/thread/new) in the
// shared Chrome profile (config.muse.profile, 'auto'): attach the pictures, send the prompt, wait for the
// video message, download the blob it plays. Sign-in is yours (node scripts/muse.mjs login): the
// script never types a password or a code.
//
// Measured 01/12/2026: 720x1280 (9:16) 10 s with Vietnamese speech and lip movement when the message asks for
// "DỌC đúng tỉ lệ 9:16" (a vaguer message once gave 832x1040), about 45 s per clip, no watermark.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import config from '../../affiliate.config.mjs';
import {openBrowser} from './browser.mjs';
import {museAttachments} from './muse-prompt.mjs';
import {readJson, sleep, writeJson} from './util.mjs';
import {clipSecondsOf} from './video.mjs';

export class MuseError extends Error {
  /** kind: needs_login | refused | limit | stuck | timeout | bad_format | error */
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

const cfg = () => ({url: 'https://muse.ai', profile: 'auto', browserMode: 'headless', timeoutMinutes: 6, restSecondsBetweenJobs: 15, maxAttempts: 3, maxFollowUps: 2, ...config.muse});
export const newChatUrl = () => cfg().newChatUrl ?? `${cfg().url.replace(/\/+$/, '')}/thread/new`;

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

let browserPromise = null;
const browser = (mode) => (browserPromise ??= openBrowser(cfg().profile, {mode}));

/** Opens a fresh side chat; throws needs_login when Muse shows its sign-in page. */
async function openChat(page) {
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
    if (LOGIN_RE.test(text)) throw new MuseError('needs_login', 'Muse chưa đăng nhập trong Chrome profile: chạy node scripts/muse.mjs login (tự đăng nhập, rồi đóng cửa sổ)');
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
export async function renderMuseClip({prompt, images = {}, outFile, order = 1, mode, log = console.log, debugDir}) {
  const page = await (await browser(mode ?? cfg().browserMode)).newPage();
  const started = Date.now();
  try {
    await openChat(page);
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
export async function checkMuse(mode) {
  const page = await (await browser(mode ?? cfg().browserMode)).newPage();
  try {
    await openChat(page);
    return {ok: true};
  } catch (err) {
    return {ok: false, kind: err.kind, reason: err.message};
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * The missing clips of a video through Muse (called by flow.mjs renderVideo when script.json provider is
 * "muse"). Returns true when every clip exists. Same layout as Flow: clips/clip-N.mp4, plus muse.json.
 */
export async function renderVideoMuse(video, prompts, {clip, force = false, visible = false} = {}) {
  const clipsDir = path.join(video.dir, 'clips');
  mkdirSync(clipsDir, {recursive: true});
  const logFile = path.join(video.dir, 'muse.json');
  const museLog = readJson(logFile, {clips: {}});
  const mode = visible ? 'visible' : cfg().browserMode;
  const images = {portrait: video.character?.portrait ?? null, product: video.productImage, outfit: video.outfitImage};
  const want = clipSecondsOf(video.spec);
  let lastEnd = 0;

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
    const rest = cfg().restSecondsBetweenJobs * 1000 - (Date.now() - lastEnd);
    if (lastEnd && rest > 0) await sleep(rest);
    let done = false;
    for (let attempt = 1; attempt <= cfg().maxAttempts && !done; attempt++) {
      console.log(`→ clip ${n}/${prompts.length}: Muse${attempt > 1 ? ` (lần ${attempt})` : ''}`);
      try {
        const r = await renderMuseClip({prompt, images: clipImages, outFile, order: n, mode, debugDir: video.dir});
        lastEnd = Date.now();
        const vertical = r.height / r.width >= 1.5;
        if (!vertical && attempt < cfg().maxAttempts) {
          console.log(`  ✖ clip ra ${r.width}x${r.height}, không phải dọc 9:16: tạo lại`);
          continue;
        }
        museLog.clips[n] = {at: new Date().toISOString(), seconds: r.seconds, width: r.width, height: r.height, followUps: r.followUps, tookSeconds: r.tookSeconds, attempts: attempt};
        writeJson(logFile, museLog);
        console.log(`  ✔ clip ${n}: ${r.seconds.toFixed(1)}s ${r.width}x${r.height} (${r.tookSeconds}s) → clips/clip-${n}.mp4${vertical ? '' : ' ⚠ không phải 9:16, bước ghép sẽ cắt giữa khung'}${Math.abs(r.seconds - want) > 2 ? ` ⚠ dài ${r.seconds.toFixed(1)}s, kịch bản tính ${want}s` : ''}`);
        done = true;
      } catch (err) {
        lastEnd = Date.now();
        console.log(`  ✖ Muse: [${err.kind ?? 'error'}] ${err.message}`);
        if (err.kind === 'needs_login' || err.kind === 'limit') throw new Error(`${err.message}`);
        if (err.kind === 'refused') throw new Error(`Muse từ chối prompt clip ${n}: sửa nội dung cảnh trong script.json (prompts/clip-${n}.txt) rồi chạy lại`);
        if (attempt === cfg().maxAttempts) throw new Error(`Không tạo được clip ${n} bằng Muse sau ${attempt} lần (xem ảnh muse-${n}-*.png trong thư mục video)`);
        await sleep(10_000);
      }
    }
  }
  return prompts.every((_, i) => existsSync(path.join(clipsDir, `clip-${i + 1}.mp4`)));
}
