// Google Flow: tài khoản, credit và tạo clip (tự xoay tài khoản theo credit còn lại).
//
//   node scripts/flow.mjs accounts
//       bảng tài khoản từ bộ nhớ (KHÔNG mở Flow): credit còn, ~số clip, giờ reset, trạng thái
//   node scripts/flow.mjs credits
//       mở Flow từng tài khoản (/u/0/, /u/1/… trong Chrome của bạn), đọc lại email + credit + giờ reset
//       và lưu; in dòng cấu hình cho tài khoản chưa có trong affiliate.config.mjs
//   node scripts/flow.mjs render <video> [--clip N] [--force] [--visible]
//       soát kịch bản (lint) rồi tạo các clip còn thiếu vào clips/clip-N.mp4; mỗi clip chọn tài khoản
//       còn nhiều credit nhất, hết credit / lỗi thì sang tài khoản khác. Tài khoản đã biết hết credit
//       thì không mở lại cho tới giờ reset.
//   node scripts/flow.mjs durations [label] [--visible]
//       các độ dài clip Flow cho chọn (thanh "Độ dài") và giá credit từng mức; không tạo clip, không tốn credit
//   node scripts/flow.mjs reset <label>
//       xoá trạng thái lỗi của tài khoản (sau khi nạp credit / đăng nhập lại)
//   node scripts/flow.mjs login [label]
//       auto-profile: mở cửa sổ Chrome của profile riêng để bạn đăng nhập (thêm) các tài khoản Google,
//       đóng cửa sổ là lưu. profiles: đăng nhập profile của tài khoản <label>.
//   node scripts/flow.mjs check <label>          (chỉ khi browser: 'profiles')
//
// browser: 'auto-profile' (khuyên dùng) chạy Flow trong một Chrome profile riêng chứa mọi tài khoản
// (/u/0/, /u/1/…), script tự mở và tự tắt, chạy nền, KHÔNG có popup "Allow remote debugging".
// browser: 'user-chrome' dùng Chrome bạn đang mở (Chrome hỏi Allow mỗi lần script kết nối).
// Thêm tài khoản: `flow.mjs login` (auto-profile) hoặc đăng nhập trong Chrome (user-chrome), rồi
// `flow.mjs credits`, dán dòng nó in ra vào flow.accounts của affiliate.config.mjs.
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import {accountsStatus, autoProfile, clipCost, creditsPerClip, flowBrowser, learnCostBySeconds, markProblem, markUsed, noteGenerationEnded, pickAccount, profileOf, recordPanel, resetAccount, waitBetweenGenerations} from './lib/flow-accounts.mjs';
import {checkAccount, generateImage, listDurations, renderClip, scanUserChrome, sharedBrowserMode, userChromeMode} from './lib/flow.mjs';
import {main, parseArgs, readJson, sleep, writeJson} from './lib/util.mjs';
import {extractLastFrame, renderVideoMuse} from './lib/muse.mjs';
import {buildStartFramePrompt, clipSecondsOf, flowInputModeOf, flowModelOf, providerOf, styleOption} from './lib/video.mjs';
import {lintAndWritePrompts} from './lint.mjs';
import {login} from './login.mjs';

const ICON = {active: '✔', cooldown: '⏳', out_of_credit: '💳', needs_login: '🔑', limit: '⛔', disabled: '·'};
const fmt = (iso) =>
  iso ? new Intl.DateTimeFormat('vi-VN', {timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit'}).format(new Date(iso)) : '?';
const ago = (iso) => {
  if (!iso) return 'chưa đọc';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`;
};

export function printAccounts() {
  const cost = creditsPerClip();
  console.log(`(~${cost} credit/clip)`);
  for (const a of accountsStatus()) {
    const credits = a.credits != null ? `${String(a.credits).padStart(5)} credit ≈ ${String(a.clipsLeft).padStart(3)} clip` : '    ? credit (đọc lại khi dùng)';
    const where = sharedBrowserMode() ? `/u/${a.authuser}` : profileOf(a.label);
    console.log(`${ICON[a.status] ?? '?'} ${a.label.padEnd(13)} ${where.padEnd(5)} ${credits} · reset ${fmt(a.resetAt)} · đọc ${ago(a.creditsAt)}${a.status !== 'active' ? ` · ${a.status}${a.detail ? `: ${a.detail}` : ''}` : ''}`);
  }
  const total = accountsStatus().filter((a) => a.status === 'active').reduce((s, a) => s + (a.clipsLeft ?? 0), 0);
  console.log(`Tổng còn khoảng ${total} clip trên các tài khoản đang dùng được (không tính tài khoản chưa biết credit).`);
}

/** Re-reads every account; fixes /u/ indexes that moved; prints config lines for new accounts. */
async function refreshCredits() {
  if (!sharedBrowserMode()) {
    for (const a of config.flow.accounts.filter((x) => x.enabled !== false)) {
      const r = await checkAccount(a, config.flow.browserMode);
      if (!r.ok) markProblem(a.label, 'needs_login', r.reason);
    }
    return printAccounts();
  }
  const found = await scanUserChrome();
  const known = new Map(config.flow.accounts.map((a) => [a.email?.toLowerCase(), a]));
  const extra = [];
  for (const f of found) {
    const a = known.get(f.email);
    if (a) {
      resetAccount(a.label);
      recordPanel(a.label, f);
    }
    else extra.push(f);
  }
  printAccounts();
  if (extra.length) {
    console.log('\nTài khoản có trong Chrome nhưng chưa có trong flow.accounts (dán vào affiliate.config.mjs nếu muốn dùng):');
    for (const f of extra) console.log(`  {label: '${f.email.split('@')[0].replace(/[^a-z0-9]/gi, '').slice(0, 14)}', email: '${f.email}', authuser: ${f.authuser}, enabled: true}, // ${f.credits ?? '?'} credit, reset ${fmt(f.resetAt)}`);
  }
  const missing = config.flow.accounts.filter((a) => a.email && !found.some((f) => f.email === a.email.toLowerCase()));
  for (const a of missing) {
    markProblem(a.label, 'needs_login', 'không thấy tài khoản này trong Chrome');
    console.log(`🔑 ${a.label} (${a.email}): không còn đăng nhập trong Chrome${userChromeMode() ? '' : ' (chạy: node scripts/flow.mjs login)'}`);
  }
}

/**
 * Renders the missing clips of a video. Returns true when every clip exists.
 * Each clip: pick an account → render → on credit/limit/login trouble mark the account and try the next.
 */
export async function renderVideo(arg, {clip, force = false, visible = false} = {}) {
  const lint = await lintAndWritePrompts(arg, {quiet: true});
  if (!lint.ok) throw new Error('Kịch bản chưa qua lint: không gửi lên Google Flow');
  const {video, prompts} = lint;
  const clipsDir = path.join(video.dir, 'clips');
  mkdirSync(clipsDir, {recursive: true});
  const logFile = path.join(video.dir, 'flow.json');
  const flowLog = readJson(logFile, {clips: {}});
  const mode = visible ? 'visible' : config.flow.browserMode;
  // Product-only styles have no character: only the product image is attached.
  // Styles with outfitRef (chot_don) send the approved clean outfit picture (outfit.mjs) with every
  // clip, so the clothes keep their colours from clip to clip; other styles send it when there is one.
  if (styleOption(video.spec, 'outfitRef', false) && !video.outfitImage) {
    throw new Error(`Chưa có ảnh bộ trang phục đã duyệt: node scripts/outfit.mjs ${video.slug}, xem ảnh rồi --ok (không tốn credit)`);
  }
  // Muse (script.json provider: "muse"): same lint, same clips/ folder, a different clip source.
  if (providerOf(video.spec) === 'muse') return renderVideoMuse(video, prompts, {clip, force, visible});
  const images = {portrait: video.character?.portrait ?? null, product: video.productImage, outfit: video.outfitImage};
  const flowModel = flowModelOf(video.spec);
  const inputMode = flowInputModeOf(video.spec);
  // A TVC source clip or Veo 3.1 clip (8s = 10–20 credits) is cheaper than an Omni 15s clip (60 credits).
  const seconds = clipSecondsOf(video.spec);
  const costEstimate = clipCost(seconds, flowModel);
  const pick =
    flowModel === 'omni' && seconds === config.clipSeconds
      ? {}
      : {cost: costEstimate, smallestFirst: config.flow.shortClipsUseLeftovers ?? false};
  const lastUse = new Map();
  let rescanned = false;

  // Frames mode ("Khung hình", used by Veo 3.1 Fast / Lite):
  // Clip 1 needs a single 9:16 Start Frame image combining character + outfit + product (generated once at 0 credits
  // via Nano Banana), and Clip 2+ chains directly from the previous clip's last frame for seamless continuity.
  async function ensureStartFrameForClip(n) {
    if (n === 1) {
      const startFile = path.join(clipsDir, 'start-1.jpg');
      if (existsSync(startFile) && !force) return startFile;
      const refs = [images.outfit, images.portrait, images.product].filter(Boolean);
      const triedSf = [];
      for (let attempt = 1; attempt <= config.flow.maxAttempts + config.flow.accounts.length; attempt++) {
        const account = pickAccount(triedSf, {cost: 0});
        if (!account) {
          printAccounts();
          throw new Error('Hết tài khoản Google Flow để tạo khung hình đầu (Start Frame, 0 credit).');
        }
        await waitBetweenGenerations();
        console.log(`→ khung hình đầu (Khung hình / 0 credit): ${account.label}${sharedBrowserMode() ? ` (/u/${account.authuser})` : ''}`);
        try {
          await generateImage({
            account,
            images: refs,
            outFile: startFile,
            prompt: buildStartFramePrompt(video),
            aspect: config.aspect,
            keepAspect: true,
            mode,
            debugDir: video.dir,
          }).finally(noteGenerationEnded);
          console.log('  ✔ khung hình đầu 9:16 → clips/start-1.jpg');
          return startFile;
        } catch (err) {
          console.log(`  ✖ ${account.label} (start-1.jpg): [${err.kind ?? 'error'}] ${err.message}`);
          if (err.kind === 'refused') throw new Error(`Google Flow từ chối tạo khung hình đầu: kiểm tra ảnh/mô tả cảnh clip 1`);
          triedSf.push(account.label);
          if (err.kind === 'needs_login' || err.kind === 'needs_user' || err.kind === 'wrong_account') markProblem(account.label, 'needs_login', err.message);
          else markProblem(account.label, 'cooldown', err.message);
        }
      }
      throw new Error('Không tạo được khung hình đầu clips/start-1.jpg cho chế độ Khung hình');
    }
    const prevClip = path.join(clipsDir, `clip-${n - 1}.mp4`);
    if (existsSync(prevClip)) {
      const lastFrame = path.join(clipsDir, `last-frame-${n - 1}.jpg`);
      extractLastFrame(prevClip, lastFrame);
      console.log(`  · nối khung hình cuối clip ${n - 1} → clips/last-frame-${n - 1}.jpg (Start Frame clip ${n})`);
      return lastFrame;
    }
    const fallbackStart = path.join(clipsDir, 'start-1.jpg');
    if (existsSync(fallbackStart)) return fallbackStart;
    throw new Error(`Chưa có clips/clip-${n - 1}.mp4 để trích khung hình đầu cho clip ${n} (chế độ Khung hình)`);
  }

  for (const [i, prompt] of prompts.entries()) {
    const n = i + 1;
    if (clip && Number(clip) !== n) continue;
    const outFile = path.join(clipsDir, `clip-${n}.mp4`);
    if (existsSync(outFile) && !force) {
      console.log(`• clip ${n}: đã có, bỏ qua (--force để tạo lại)`);
      continue;
    }
    const clipImages = inputMode === 'frames' ? {startFrame: await ensureStartFrameForClip(n)} : images;
    const tried = [];
    let done = false;
    for (let attempt = 1; attempt <= config.flow.maxAttempts + config.flow.accounts.length && !done; attempt++) {
      const account = pickAccount(tried, pick);
      if (!account) {
        printAccounts();
        throw new Error('Hết tài khoản Google Flow dùng được (hết credit tới giờ reset / đang nghỉ / cần đăng nhập).');
      }
      const rest = config.flow.restSecondsBetweenJobs * 1000 - (Date.now() - (lastUse.get(account.label) ?? 0));
      if (rest > 0) await sleep(rest);
      await waitBetweenGenerations();
      console.log(`→ clip ${n}/${prompts.length} [${flowModel} · ${inputMode === 'frames' ? 'Khung hình' : 'Thành phần'} · ${seconds}s]: ${account.label}${sharedBrowserMode() ? ` (/u/${account.authuser})` : ''}${account.credits != null ? `, ${account.credits} credit` : ''}`);
      try {
        const r = await renderClip({
          account,
          prompt,
          images: clipImages,
          outFile,
          title: video.product?.title,
          order: n,
          mode,
          debugDir: video.dir,
          seconds,
          model: flowModel,
          inputMode,
        }).finally(noteGenerationEnded);
        markUsed(account.label);
        flowLog.clips[n] = {
          account: account.label,
          email: account.email,
          model: r.model ?? flowModel,
          inputMode: r.inputMode ?? inputMode,
          at: new Date().toISOString(),
          seconds: r.seconds,
          quality: r.quality,
          creditsBefore: r.creditsBefore,
          creditsAfter: r.creditsAfter,
          attempts: attempt,
        };
        writeJson(logFile, flowLog);
        console.log(`  ✔ clip ${n}: ${r.seconds.toFixed(1)}s ${r.quality} → clips/clip-${n}.mp4${r.creditsAfter != null ? ` · ${account.label} còn ${r.creditsAfter} credit` : ''}`);
        done = true;
      } catch (err) {
        lastUse.set(account.label, Date.now());
        console.log(`  ✖ ${account.label}: [${err.kind ?? 'error'}] ${err.message}`);
        if (err.kind === 'refused') throw new Error(`Google Flow từ chối prompt clip ${n}: sửa nội dung cảnh trong script.json (prompts/clip-${n}.txt) rồi chạy lại`);
        if (err.kind === 'wrong_account' && !rescanned) {
          rescanned = true;
          console.log('  ↻ thứ tự tài khoản trong Chrome đã đổi: dò lại /u/…');
          await refreshCredits();
          continue;
        }
        tried.push(account.label);
        if (err.kind === 'out_of_credit') markProblem(account.label, 'out_of_credit', err.message);
        else if (err.kind === 'needs_login' || err.kind === 'needs_user' || err.kind === 'wrong_account') markProblem(account.label, 'needs_login', err.message);
        else markProblem(account.label, 'cooldown', err.message);
      }
    }
    if (!done) throw new Error(`Không tạo được clip ${n} (xem ảnh flow-${n}-*.png trong thư mục video)`);
  }
  return prompts.every((_, i) => existsSync(path.join(clipsDir, `clip-${i + 1}.mp4`)));
}

/** Account by label, with the /u/ index learned from scans. */
const accountByLabel = (label) => {
  const a = accountsStatus().find((x) => x.label === label);
  if (!a) throw new Error(`Chưa có tài khoản "${label}" trong flow.accounts của affiliate.config.mjs`);
  return a;
};

const commands = {
  accounts: () => printAccounts(),
  credits: () => refreshCredits(),
  async render([arg], flags) {
    const ok = await renderVideo(arg, {clip: flags.clip, force: Boolean(flags.force), visible: Boolean(flags.visible)});
    if (ok) console.log('✔ Đủ clip. Tiếp theo: node scripts/make.mjs <video> --skip-flow (giọng + ghép)');
  },
  async durations([label], flags) {
    const account = label ? accountByLabel(label) : pickAccount([]) ?? accountsStatus()[0];
    if (!account) throw new Error('Chưa có tài khoản Google Flow nào trong affiliate.config.mjs');
    const r = await listDurations(account, flags.visible ? 'visible' : config.flow.browserMode);
    console.log(`${account.label}: ${r.label}`);
    if (!r.stops.length) return console.log('Không đọc được thanh độ dài (Flow đổi giao diện?).');
    for (const s of r.stops) console.log(`  ${String(s.seconds).padStart(2)} giây: ${s.cost ?? '?'} credit`);
    learnCostBySeconds(Object.fromEntries(r.stops.filter((s) => s.cost != null).map((s) => [s.seconds, s.cost])));
  },
  reset([label]) {
    accountByLabel(label);
    resetAccount(label);
    console.log(`✔ ${label}: đã đặt lại trạng thái`);
  },
  async login([label]) {
    if (userChromeMode()) {
      console.log('Chế độ user-chrome: đăng nhập tài khoản Google ngay trong Chrome của bạn (ảnh đại diện → Thêm tài khoản), rồi chạy: node scripts/flow.mjs credits');
      return;
    }
    if (flowBrowser() === 'auto-profile') {
      const want = config.flow.accounts.filter((a) => a.enabled !== false && a.email).map((a) => a.email);
      console.log(`Đăng nhập lần lượt các tài khoản Google (sau mỗi tài khoản: ảnh đại diện → Thêm tài khoản):\n  ${want.join('\n  ')}`);
      await login(autoProfile(), `https://accounts.google.com/AddSession?continue=${encodeURIComponent(config.flow.url)}`);
      console.log('Đang đọc lại tài khoản và credit…');
      return refreshCredits();
    }
    accountByLabel(label);
    await login(profileOf(label), config.flow.url);
    resetAccount(label);
  },
  async check([label], flags) {
    const r = await checkAccount(accountByLabel(label), flags.visible ? 'visible' : config.flow.browserMode);
    if (!r.ok) {
      markProblem(label, 'needs_login', r.reason);
      throw new Error(`${label}: ${r.reason}`);
    }
    console.log(`✔ ${label}: ${r.email} · ${r.credits ?? '?'} credit · reset ${fmt(r.resetAt)}`);
  },
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const [command, ...rest] = process.argv.slice(2);
  const {flags, positional} = parseArgs(rest, ['clip']);
  if (!commands[command]) {
    const header = readFileSync(new URL(import.meta.url), 'utf8').split('\n');
    console.log(header.slice(0, header.findIndex((l) => !l.startsWith('//'))).map((l) => l.slice(3)).join('\n'));
    process.exit(command ? 1 : 0);
  }
  main(() => commands[command](positional, flags));
}
