// Drives Google Flow to render one clip, in one Chrome holding every account as /u/N/ (our own
// auto profile, or the Chrome you are using) or in a per-account profile. The page logic is the proven content script of the old extension
// (scripts/flow-page/*.js), injected through a small chrome.runtime shim answered here in Node.
import {execFileSync} from 'node:child_process';
import {copyFileSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import config from '../../affiliate.config.mjs';
import {openBrowser, openUserChrome} from './browser.mjs';
import {autoProfile, clipCost, creditsPerClip, learnClipCost, learnCostBySeconds, learnModelCost, profileOf, recordPanel, sharedBrowserMode, userChromeMode} from './flow-accounts.mjs';
import {ROOT, runDir, sleep} from './util.mjs';

const PAGE_DIR = path.join(ROOT, 'scripts', 'flow-page');
const read = (f) => readFileSync(path.join(PAGE_DIR, f), 'utf8');
export {sharedBrowserMode, userChromeMode};
const BASE = () => config.flow.url.replace(/\/+$/, '');

export class FlowError extends Error {
  /** kind: out_of_credit | refused | needs_login | needs_user | wrong_account | timeout | error */
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

function classify(message) {
  // Checked first: the "no video after N minutes" message also says "Có thể hết credit", which used to
  // park a working account as out of credit until its reset day.
  if (/không trả về video sau/i.test(message)) return 'timeout';
  if (/hết tín dụng|credit|quota|limit/i.test(message)) return 'out_of_credit';
  if (/từ chối prompt|refus|vi phạm|policy|guideline/i.test(message)) return 'refused';
  if (/đăng nhập|sign in|log in/i.test(message)) return 'needs_login';
  if (/captcha|xác minh|điều khoản|terms/i.test(message)) return 'needs_user';
  if (/không trả về video sau/i.test(message)) return 'timeout';
  return 'error';
}

// Runs in every document before page scripts: the blob hook (flow-main.js), then the shim and
// the content scripts wrapped so `chrome` resolves to the shim instead of the page's window.chrome.
export function initScript() {
  return `
${read('flow-main.js')}
;(() => {
  if (window.top !== window || window.__aaShimInstalled) return;
  window.__aaShimInstalled = true;
  window.__aaListeners = [];
  const shim = {runtime: {id: 'playwright', sendMessage: (msg) => window.__aaBridge(msg), onMessage: {addListener: (fn) => window.__aaListeners.push(fn)}}};
  (function (chrome, module) {
${read('common.js')}
${read('flow.js')}
  })(shim, undefined);
})();`;
}

const MIME = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'};

function videoSeconds(file) {
  try {
    return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {encoding: 'utf8'}).trim());
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Account panel: email, credits, reset time
// ---------------------------------------------------------------------------

const AVATAR = 'a[aria-label^="Tài khoản Google"], a[aria-label^="Google Account"]';
const MONTHS = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};

/** "233 tín dụng Google Flow" / "1.050 tín dụng" / "233 Google Flow credits" → 233 */
export function parseCredits(text) {
  const m = text.match(/([\d][\d.,]*)\s*tín dụng/i) ?? text.match(/([\d][\d.,]*)\s*(?:Google Flow\s*)?credits?/i);
  return m ? Number(m[1].replace(/[.,]/g, '')) : null;
}

/** "Đặt lại lúc 16:17 vào 10 thg 11" / "Resets at 4:17 PM on Nov 10" → ISO (local time, next occurrence). */
export function parseReset(text, now = new Date()) {
  let h;
  let min;
  let day;
  let month;
  let m = text.match(/Đặt lại lúc (\d{1,2}):(\d{2}) vào (\d{1,2}) thg (\d{1,2})/i);
  if (m) [h, min, day, month] = m.slice(1).map(Number);
  else {
    m = text.match(/Resets?\s+(?:at\s+)?(\d{1,2}):(\d{2})\s*(AM|PM)?\s+on\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})/i);
    if (!m) return null;
    h = Number(m[1]) % 12 + (/pm/i.test(m[3] ?? '') ? 12 : 0);
    if (!m[3]) h = Number(m[1]);
    min = Number(m[2]);
    month = MONTHS[m[4].toLowerCase()];
    day = Number(m[5]);
  }
  let d = new Date(now.getFullYear(), month - 1, day, h, min);
  if (d.getTime() < now.getTime() - 2 * 86400_000) d = new Date(now.getFullYear() + 1, month - 1, day, h, min);
  return d.toISOString();
}

/** Opens the Google account panel on a Flow page and reads {email, credits, resetAt}; closes it again. */
export async function readAccountPanel(page) {
  const email = await page
    .evaluate((sel) => document.querySelector(sel)?.getAttribute('aria-label')?.match(/\(([^()\s]+@[^()\s]+)\)/)?.[1] ?? null, AVATAR)
    .catch(() => null);
  if (!email) return {email: null, credits: null, resetAt: null};
  await page.evaluate((sel) => document.querySelector(sel)?.click(), AVATAR);
  let text = '';
  for (let t = 0; t < 16; t++) {
    await sleep(500);
    text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')).catch(() => '');
    if (/tín dụng|credits?/i.test(text) && parseCredits(text) != null) break;
  }
  const panel = text.match(/[\d][\d.,]*\s*(?:tín dụng Google Flow|Google Flow credits).{0,80}/i)?.[0] ?? '';
  // Close the panel without touching anything else.
  await page
    .evaluate(() => {
      const b = [...document.querySelectorAll('button, [role=button]')].find((x) => /đóng bảng điều khiển tài khoản|close account panel/i.test(x.getAttribute('aria-label') ?? ''));
      if (b) b.click();
    })
    .catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
  return {email: email.toLowerCase(), credits: panel ? parseCredits(panel) : null, resetAt: panel ? parseReset(panel) : null};
}

// ---------------------------------------------------------------------------
// Browser per account
// ---------------------------------------------------------------------------

/** One Chrome per profile per run, reused across clips; user-chrome mode shares one connection. */
const browsers = new Map();
async function browserFor(account, mode) {
  if (userChromeMode()) return openUserChrome({dataDir: config.flow.userChromeDataDir});
  const profile = sharedBrowserMode() ? autoProfile() : profileOf(account.label);
  if (!browsers.has(profile)) browsers.set(profile, await openBrowser(profile, {mode}));
  return browsers.get(profile);
}

export const accountUrl = (account) => (sharedBrowserMode() ? `${BASE()}/u/${account.authuser ?? 0}/` : `${BASE()}/`);

/** Opens Flow for the account, checks sign-in and identity, records credits. Returns the panel info. */
async function openAccount(page, account) {
  await page.goto(accountUrl(account), {waitUntil: 'domcontentloaded', timeout: 90_000});
  await sleep(4000);
  if (/accounts\.google\.com|signin/i.test(page.url())) throw new FlowError('needs_login', `${account.label} chưa đăng nhập Google (bị chuyển tới trang đăng nhập)`);
  const panel = await readAccountPanel(page);
  if (!panel.email) throw new FlowError('needs_login', `${account.label}: trang Flow không có tài khoản Google đăng nhập`);
  if (account.email && panel.email !== account.email.toLowerCase()) {
    throw new FlowError('wrong_account', `/u/${account.authuser} đang là ${panel.email}, không phải ${account.email} (thứ tự tài khoản trong Chrome đã đổi)`);
  }
  recordPanel(account.label, {...panel, authuser: account.authuser});
  return panel;
}

/** Opens the first project of the account (from the Flow home page), so the generation bar exists. */
async function openFirstProject(page) {
  if (/\/project\//.test(page.url())) return;
  const href = await page.evaluate(() => document.querySelector('a[href*="/project/"]')?.getAttribute('href'));
  if (href) {
    await page.goto(new URL(href, page.url()).toString(), {waitUntil: 'domcontentloaded', timeout: 90_000});
    await sleep(4000);
  }
}

const settingsLabel = (page) =>
  page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.innerText.replace(/\s+/g, ' ')).find((t) => /^Video ·|^Video\s/.test(t) && /\d+\s*(giây|s)\b/.test(t)) ?? '');

/**
 * A browser that never used Flow (e.g. a fresh auto profile) starts the generation bar on images
 * ("🍌 Nano Banana 2.1 · 16:9 · x2"). Opens that bar's panel and picks the "Video" radio.
 */
async function switchToVideo(page) {
  const opened = await page.evaluate(() => {
    const trigger =
      document.querySelector('button[aria-label="Settings trigger"], button[aria-label="Cài đặt tạo"]') ??
      (() => {
        const send = [...document.querySelectorAll('button')].find((b) => /^arrow_forward$/.test(b.innerText.trim()) || /Bắt đầu tạo|Start creating|Start generation|Create|Generate/i.test(b.getAttribute('aria-label') ?? ''));
        const bar = send?.previousElementSibling?.matches?.('button') ? send.previousElementSibling : null;
        return bar ?? [...document.querySelectorAll('button')].find((b) => /Video\s*·|Nano Banana|crop_\w+.*x\d\s*$/i.test(b.innerText.replace(/\s+/g, ' ').trim()));
      })();
    trigger?.click();
    return Boolean(trigger);
  });
  if (!opened) return;
  await sleep(1000);
  const video = page.getByRole('radio').filter({hasText: /^\s*(videocam\s*)?Video\s*$/i}).first();
  if ((await video.count()) && (await video.getAttribute('aria-checked')) !== 'true') {
    await video.click().catch(() => {});
    await sleep(1000);
  }
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(500);
}

const FLOW_MODEL_MATCHERS = {
  'veo-fast': {primary: /Veo\s*3\.1\s*-\s*Fast/i, fallback: /Veo\s*3\.1\s*-\s*Lite/i, fallbackKey: 'veo-lite'},
  'veo-lite': {primary: /Veo\s*3\.1\s*-\s*Lite/i},
  'veo-quality': {primary: /Veo\s*3\.1\s*-\s*Quality/i, fallback: /Veo\s*3\.1\s*-\s*Lite/i, fallbackKey: 'veo-lite'},
  omni: {primary: /Omni\s*1\.2/i, fallback: /omni/i, fallbackKey: 'omni'},
};

/**
 * Generation bar (Flow 11–12/2026): button "Video · 720p · 8s / 15 giây …" opens a panel with
 * Video/Image toggle, Frames ("Khung hình") / Ingredients ("Thành phần") mode, aspect radios,
 * model menu ("Veo 3.1 - Fast", "Veo 3.1 - Lite", "Omni 1.2 Flash"), optional duration slider
 * ("Độ dài"/"Length" for Omni; Veo 3.1 is fixed 8s) and x1..x4 count.
 * Returns {ok, label, cost, model, inputMode, fallbackNote}.
 */
export async function configureGeneration(page, {seconds, model = 'omni', inputMode} = {}) {
  const want = new RegExp(`\\b${seconds}\\s*(giây|s)\\b`);
  const wantMode = inputMode ?? (String(model).startsWith('veo') ? 'frames' : 'ingredients');
  // With "Tác nhân" (Agent) switched on, Flow hides the "Video · 720p · …" bar behind a tune icon
  // (seen on accounts that never turned Agent off). Switch it off so the bar shows. The chip renders a few
  // seconds after the project page loads, so wait for either the chip or the bar before deciding.
  // Newer accounts (seen 23/11/2026 on a PRO account) open the project with the agent docked as a right
  // side panel and the toggle is an icon button ("spark" / "spark_off") named only by aria-label
  // "Tác nhân Flow". Dock the panel back into the bottom prompt bar first so the toggle shows.
  const sidePanelClose = page.locator('button').filter({hasText: /^\s*right_panel_close\s*$/}).first();
  for (let i = 0; i < 20 && !(await sidePanelClose.count()) && !(await settingsLabel(page)); i++) await sleep(500);
  if (await sidePanelClose.count()) {
    await sidePanelClose.click().catch(() => {});
    await sleep(1500);
  }
  const agentName = /^\s*(Tác nhân|Agent)(\s+Flow)?\s*$/;
  const agentChip = page.getByRole('button').filter({hasText: agentName}).or(page.locator('button[aria-label^="Tác nhân"], button[aria-label^="Agent"], button[aria-label*="Flow Agent" i]')).first();
  for (let i = 0; i < 20 && !(await agentChip.count()) && !(await settingsLabel(page)); i++) await sleep(500);
  const agentOn = page
    .locator('button[aria-pressed="true"]')
    .filter({hasText: agentName})
    .or(page.locator('button[aria-pressed="true"][aria-label^="Tác nhân"], button[aria-pressed="true"][aria-label^="Agent"], button[aria-pressed="true"][aria-label*="Flow Agent" i]'))
    .first();
  if (await agentOn.count()) {
    await agentOn.click().catch(() => {});
    await sleep(1000);
  }
  let label = await settingsLabel(page);
  if (!label) await switchToVideo(page);
  label = await settingsLabel(page);
  if (!label) return {ok: false, label: 'không thấy thanh cài đặt video', cost: null, model, inputMode: wantMode};
  const openSettingsPanel = async () => {
    const overlayRadios = page.locator('.cdk-overlay-container [role=radio]');
    for (let attempt = 0; attempt < 3; attempt++) {
      if (await overlayRadios.count()) return true;
      await page.evaluate(() => {
        const trigger =
          document.querySelector('button[aria-label="Settings trigger"], button[aria-label="Cài đặt tạo"]') ??
          [...document.querySelectorAll('button')].find((b) => /^Video\s*·/i.test(b.innerText.replace(/\s+/g, ' ')));
        trigger?.click();
      });
      for (let w = 0; w < 10; w++) {
        await sleep(250);
        if (await overlayRadios.count()) return true;
      }
    }
    return Boolean(await overlayRadios.count());
  };
  await openSettingsPanel();
  await sleep(400);

  let actualModel = model;
  let fallbackNote = null;
  const matcher = FLOW_MODEL_MATCHERS[model];
  if (matcher) {
    const modelBtn = page.locator('button[aria-label="Chọn nhóm mô hình"], button[aria-label="Select model family"], button[aria-label="Choose model family"]').first();
    if ((await modelBtn.count()) && !matcher.primary.test(await modelBtn.innerText())) {
      await modelBtn.click();
      await sleep(700);
      const primaryItem = page.getByRole('menuitem').filter({hasText: matcher.primary}).first();
      if (await primaryItem.count()) {
        await primaryItem.click();
        await sleep(800);
      } else if (matcher.fallback) {
        const fbItem = page.getByRole('menuitem').filter({hasText: matcher.fallback}).first();
        if (await fbItem.count()) {
          await fbItem.click();
          await sleep(800);
          actualModel = matcher.fallbackKey ?? model;
          if (actualModel !== model) fallbackNote = `${model} không còn trên menu Flow → tự chuyển sang ${actualModel}`;
        } else {
          await page.keyboard.press('Escape').catch(() => {});
          await sleep(400);
        }
      } else {
        await page.keyboard.press('Escape').catch(() => {});
        await sleep(400);
      }
    }
  }

  // Reference input mode: 'frames' ("Khung hình": Start/End frame slots, used by Veo 3.1) or
  // 'ingredients' ("Thành phần": multi-image "+" button, used by Omni 1.2 Flash).
  const modeRadio = page.locator('.cdk-overlay-container [role=radio]').filter({hasText: wantMode === 'frames' ? /Khung hình|Frames/i : /Thành phần|Ingredients/i}).first();
  for (let w = 0; w < 12 && !(await modeRadio.count()); w++) await sleep(250);
  if ((await modeRadio.count()) && (await modeRadio.getAttribute('aria-checked')) !== 'true') {
    await modeRadio.click().catch(() => {});
    await sleep(800);
  }
  const aspect = page.getByRole('radio').filter({hasText: config.aspect}).first();
  if ((await aspect.count()) && (await aspect.getAttribute('aria-checked')) !== 'true') await aspect.click().catch(() => {});
  // One output per prompt (a fresh profile defaults to x2 = twice the credit).
  const single = page.getByRole('radio').filter({hasText: /^\s*x1\s*$/}).first();
  if ((await single.count()) && (await single.getAttribute('aria-checked')) !== 'true') await single.click().catch(() => {});
  const slider = page.locator('input[type=range][aria-label="Độ dài"], input[type=range][aria-label="Duration"], input[type=range][aria-label="Length"]').first();
  label = await settingsLabel(page);
  if (await slider.count()) {
    await slider.focus();
    for (let i = 0; i < 30 && !want.test(label); i++) {
      const n = Number(label.match(/(\d+)\s*(giây|s)\b/)?.[1] ?? 0);
      await page.keyboard.press(n > seconds ? 'ArrowLeft' : 'ArrowRight');
      await sleep(200);
      label = await settingsLabel(page);
    }
  }
  const cost = await page.evaluate(() => Number(document.body.innerText.match(/(?:use|tốn)\s*(\d+)\s*(?:credits?|tín dụng)/i)?.[1] ?? NaN));
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(500);
  label = await settingsLabel(page);
  return {ok: want.test(label), label, cost: Number.isFinite(cost) ? cost : null, model: actualModel, inputMode: wantMode, fallbackNote};
}

/**
 * Closes Flow's "what's new" announcement dialogs (e.g. 11/2026 "A faster, easier-to-reach Flow
 * Agent"): a modal with a blurred backdrop that swallows every click until dismissed. Tries Escape,
 * then the dialog's finishing button ("Bắt đầu"/"Got it"…), else its next-page arrow. Only touches
 * dialogs, never the media picker. Returns how many steps it took (0 = nothing was open).
 */
export async function dismissDialogs(page, {maxSteps = 10} = {}) {
  const open = () =>
    page.evaluate(() => Boolean(document.querySelector('.cdk-overlay-container mat-dialog-container, .cdk-overlay-container [role="dialog"]')));
  let steps = 0;
  while (steps < maxSteps && (await open())) {
    steps++;
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(700);
    if (!(await open())) break;
    const clicked = await page.evaluate(() => {
      const dlg = document.querySelector('.cdk-overlay-container mat-dialog-container, .cdk-overlay-container [role="dialog"]');
      const buttons = [...dlg.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetParent);
      const label = (b) => `${b.innerText} ${b.getAttribute('aria-label') ?? ''}`.replace(/\s+/g, ' ').trim();
      const finish = buttons.find((b) => /^(Bắt đầu|Get started|Đã hiểu|Got it|Đóng|Close|Xong|Done|OK)$/i.test(label(b)));
      const next = buttons.find((b) => /arrow_forward|Tiếp|Next/i.test(label(b)));
      const target = finish ?? next;
      target?.click();
      return Boolean(target);
    });
    await sleep(700);
    if (!clicked) break;
  }
  return steps;
}

/**
 * Attaches a local image to the prompt through Flow's own picker (Flow 11/2026): "+" on the prompt
 * bar → "Tải nội dung nghe nhìn lên" (a real file chooser, so it needs a real click) → wait for the
 * upload → select that file in the list → "Thêm vào câu lệnh". Returns {ok} or {error}.
 * The first upload on an account shows a rights-consent dialog only the user may accept.
 */
export async function attachImageViaPicker(page, file) {
  const name = path.basename(file);
  const chips = () => page.locator('flow-ingredient-chip').count();
  try {
    await dismissDialogs(page);
    const before = await chips();
    await page.locator("button[aria-label='Thêm thành phần vào ô nhập câu lệnh'], button[aria-label*='prompt' i][aria-label*='add' i]").first().click({timeout: 10_000});
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', {timeout: 15_000}),
      // Scoped to the picker overlay: with an English Flow UI a bare /Upload/ also matches the sidebar's
      // "Uploads" item behind the picker's backdrop, which can never be clicked.
      page.locator('.cdk-overlay-container').getByRole('button', {name: /Tải nội dung nghe nhìn lên|Upload media/i}).first().click({timeout: 10_000}),
    ]);
    await chooser.setFiles(file);
    const option = page.locator('.cdk-overlay-container button[role=option]').filter({hasText: name}).first();
    let ready = false;
    for (let t = 0; t < 90 && !ready; t++) {
      await sleep(1000);
      if (await page.getByText(/Quyền sử dụng hình ảnh này|rights to use this image/i).first().isVisible().catch(() => false)) {
        await page.getByRole('button', {name: /^(Huỷ|Hủy|Cancel)$/i}).first().click().catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
        return {error: 'Google Flow hỏi "Quyền sử dụng hình ảnh này": cần bạn tự đồng ý một lần cho tài khoản này (mở Flow, tải một ảnh lên, bấm "Tôi đồng ý")', consent: true};
      }
      const text = ((await option.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
      // While uploading it reads "Đang tải lên <name> Hình ảnh"; once done, "image <name> Hình ảnh"
      // (placeholder icon name until the thumbnail loads, which can take minutes) or "<name> Hình ảnh".
      ready = !/^(Đang tải lên|Uploading)\b/i.test(text) && text.replace(/^image\s+/i, '').startsWith(name);
    }
    if (!ready) throw new Error(`ảnh ${name} tải lên chưa xong sau 90 giây`);
    await option.click();
    await sleep(500);
    await page.getByRole('button', {name: /Thêm vào câu lệnh|Add to prompt/i}).first().click({timeout: 10_000});
    for (let t = 0; t < 20; t++) {
      await sleep(500);
      if ((await chips()) > before) return {ok: true};
    }
    throw new Error(`ảnh ${name} không xuất hiện trong ô prompt`);
  } catch (err) {
    await page.keyboard.press('Escape').catch(() => {});
    return {error: err.message};
  }
}

/**
 * Attaches a Start Frame image in Flow's "Khung hình" (Frames) mode: clicks the "Start"/"Bắt đầu"
 * frame button on the prompt bar → "Upload media"/"Tải nội dung nghe nhìn lên" → waits for upload
 * (auto-assigned or selected from the picker) → confirms the Start slot displays the thumbnail.
 */
export async function attachStartFrameViaPicker(page, file) {
  const unique = path.join(runDir(), `frame-${Date.now()}-${path.basename(file)}`);
  copyFileSync(file, unique);
  const name = path.basename(unique);
  const promptImgs = () =>
    page.evaluate(() => {
      const box = document.querySelector('.base-prompt-box') || document.querySelector('[role=textbox]')?.closest('div')?.parentElement?.parentElement;
      if (!box) return 0;
      return [...box.querySelectorAll('img')].filter((i) => !i.closest('.cdk-overlay-container, [role=dialog]')).length;
    });
  const startBtnLocator = () =>
    page.locator('.base-prompt-box .frame-trigger button, .base-prompt-box button, button').filter({hasText: /^\s*(?:add\s*)?(Start|Bắt đầu|Khung đầu)\s*$/i});
  const hasStartLabel = () => startBtnLocator().count();
  try {
    await dismissDialogs(page);
    const beforeImgs = await promptImgs();
    const startBtn = startBtnLocator().first();
    for (let w = 0; w < 12 && !(await startBtn.count()); w++) await sleep(250);
    if (!(await startBtn.count())) throw new Error('không thấy nút chọn khung hình đầu (Start / Bắt đầu) trên thanh prompt');
    await startBtn.click({timeout: 10_000});
    await sleep(600);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', {timeout: 15_000}),
      page.locator('.cdk-overlay-container').getByRole('button', {name: /Tải nội dung nghe nhìn lên|Upload media/i}).first().click({timeout: 10_000}),
    ]);
    await chooser.setFiles(unique);

    const option = page.locator('.cdk-overlay-container [role=option], .cdk-overlay-container button[role=option]').filter({hasText: name}).first();
    let attached = false;
    let readyOption = false;
    for (let t = 0; t < 90; t++) {
      await sleep(1000);
      if (await page.getByText(/Quyền sử dụng hình ảnh này|rights to use this image/i).first().isVisible().catch(() => false)) {
        await page.getByRole('button', {name: /^(Huỷ|Hủy|Cancel)$/i}).first().click().catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
        return {error: 'Google Flow hỏi "Quyền sử dụng hình ảnh này": cần bạn tự đồng ý một lần cho tài khoản này (mở Flow, tải một ảnh lên, bấm "Tôi đồng ý")', consent: true};
      }
      if ((await promptImgs()) > beforeImgs || (await hasStartLabel()) === 0) {
        attached = true;
        break;
      }
      if (await option.count()) {
        const text = ((await option.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
        if (!/^(Đang tải lên|Uploading)\b/i.test(text) && text.replace(/^image\s+/i, '').startsWith(name)) {
          readyOption = true;
          break;
        }
      }
    }

    if (!attached) {
      if (!readyOption) throw new Error(`khung hình đầu ${name} tải lên chưa xong sau 90 giây`);
      await option.click();
      await sleep(600);
      const confirmBtn = page.locator('.cdk-overlay-container').getByRole('button', {name: /Thêm vào câu lệnh|Add to prompt|Chọn|Select|Dùng khung hình/i}).first();
      if (await confirmBtn.count()) {
        await confirmBtn.click({timeout: 10_000}).catch(() => {});
      }
      for (let t = 0; t < 20; t++) {
        await sleep(500);
        if ((await promptImgs()) > beforeImgs || (await hasStartLabel()) === 0) {
          attached = true;
          break;
        }
      }
    }
    if (!attached) throw new Error(`khung hình đầu ${name} không xuất hiện trong ô Start`);
    return {ok: true};
  } catch (err) {
    await page.keyboard.press('Escape').catch(() => {});
    return {error: err.message};
  } finally {
    rmSync(unique, {force: true});
  }
}

/**
 * Downloads the newest video of the project page again as Flow's upscaled 1080p ("Tải xuống" →
 * "1080p Đã tăng độ phân giải", costs credits: 5 per clip in 11/2026) and overwrites outFile.
 * Flow builds the file as a Blob and clicks an <a download>; flow-main.js posts every large Blob
 * the page creates, which we keep and read back. Returns {ok, width, height} or {error}.
 */
export async function downloadUpscaled(page, outFile, {quality = '1080p', timeoutMs = 6 * 60_000} = {}) {
  const want = new RegExp(`^${quality}\\b`, 'i');
  try {
    await page.evaluate(() => {
      window.__aaLastBlob = null;
      if (window.__aaBlobKeeper) return;
      window.__aaBlobKeeper = true;
      window.addEventListener('message', (e) => {
        if (e.data?.__aa === 'flow-blob' && e.data.blob) window.__aaLastBlob = e.data.blob;
      });
    });
    // Newest video card (Flow lists newest first); image tiles (uploaded references) have no play icon.
    const center = await page.evaluate(() => {
      const icon = [...document.querySelectorAll('mat-icon')].find((i) => /^play_circle$/.test(i.textContent.trim()) && i.getBoundingClientRect().width > 0);
      const r = icon?.getBoundingClientRect();
      return r ? {x: r.x + 60, y: r.y + 100} : null;
    });
    if (!center) throw new Error('không thấy thẻ video trên trang dự án');
    await page.mouse.move(center.x, center.y);
    await sleep(1200);
    // The card's own "more" button shows on hover, top-right of the card (the project title has one too, at the very top).
    const more = await page.evaluate(({x, y}) => {
      const btns = [...document.querySelectorAll('mat-icon')].filter((i) => i.textContent.trim() === 'more_vert' && i.getBoundingClientRect().width > 0 && i.getBoundingClientRect().y > 70);
      const near = btns.sort((a, b) => Math.hypot(a.getBoundingClientRect().x - x, a.getBoundingClientRect().y - y) - Math.hypot(b.getBoundingClientRect().x - x, b.getBoundingClientRect().y - y))[0];
      const r = near?.getBoundingClientRect();
      return r ? {x: r.x + r.width / 2, y: r.y + r.height / 2} : null;
    }, center);
    if (!more) throw new Error('không thấy nút menu của thẻ video');
    await page.mouse.click(more.x, more.y);
    await sleep(1000);
    const dl = page.getByRole('menuitem').filter({hasText: /Tải xuống|Download/i}).first();
    await dl.hover();
    await sleep(500);
    await dl.click();
    await sleep(1200);
    const option = page.locator('.cdk-overlay-container button, .cdk-overlay-container [role=menuitem]').filter({hasText: want}).first();
    if (!(await option.count())) throw new Error(`menu tải xuống không có ${quality}`);
    if (await option.isDisabled().catch(() => false)) throw new Error(`${quality} đang bị khoá (cần nâng cấp gói?)`);
    await option.click();
    const end = Date.now() + timeoutMs;
    let b64 = null;
    while (!b64 && Date.now() < end) {
      await sleep(2000);
      b64 = await page.evaluate(async () => {
        const blob = window.__aaLastBlob;
        if (!blob) return null;
        const buf = new Uint8Array(await blob.arrayBuffer());
        let s = '';
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return btoa(s);
      });
    }
    await page.keyboard.press('Escape').catch(() => {});
    if (!b64) throw new Error(`chưa nhận được file ${quality} sau ${Math.round(timeoutMs / 60_000)} phút`);
    const tmp = `${outFile}.${quality}.mp4`;
    writeFileSync(tmp, Buffer.from(b64, 'base64'));
    const dims = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', tmp], {encoding: 'utf8'}).trim();
    const [width, height] = dims.split(',').map(Number);
    if (!(videoSeconds(tmp) > 2) || Math.max(width, height) < 1000) {
      rmSync(tmp, {force: true});
      throw new Error(`file tải về không phải video ${quality} (${dims || 'lỗi'})`);
    }
    renameSync(tmp, outFile);
    return {ok: true, width, height};
  } catch (err) {
    await page.keyboard.press('Escape').catch(() => {});
    return {error: err.message};
  }
}

/**
 * Renders one clip on Google Flow with `account` and writes it to outFile.
 * images:
 *   - ingredients mode: {portrait, product, outfit} local file paths
 *   - frames mode ("Khung hình", Veo 3.1): {startFrame} local file path
 * Throws FlowError.
 */
export async function renderClip({account, prompt, images = {}, outFile, title, order, mode, log = console.log, debugDir, seconds = config.clipSeconds, model = config.flow.model ?? 'omni', inputMode}) {
  const resolvedModel = model ?? config.flow.model ?? 'omni';
  const resolvedInputMode = inputMode ?? (String(resolvedModel).startsWith('veo') ? 'frames' : 'ingredients');
  const usual = resolvedModel === 'omni' && seconds === config.clipSeconds; // only usual Omni clips teach the Omni average
  const browser = await browserFor(account, mode);
  const interactive = mode === 'visible' || userChromeMode();
  const page = await browser.newPage();
  const timeoutMs = config.flow.timeoutMinutes * 60_000;
  const state = {};
  let captured = null;
  let settle;
  const result = new Promise((resolve, reject) => (settle = {resolve, reject}));
  const files = {
    'local:portrait': images.portrait,
    'local:product': images.product,
    'local:outfit': images.outfit,
    'local:startFrame': images.startFrame,
  };

  page.on('response', (res) => {
    const url = res.url();
    const type = res.headers()['content-type'] ?? '';
    if (/^video\//.test(type) || /flow-content\.google\/video\//.test(url)) captured = {url, time: Date.now()};
  });

  await page.exposeBinding('__aaBridge', async (_source, msg) => {
    switch (msg?.type) {
      case 'say':
        if (msg.status === 'needs_user') {
          if (interactive) {
            log(`  ⚠ CẦN BẠN (cửa sổ Chrome đang chạy Flow): ${msg.message}`);
            return {};
          }
          settle.reject(new FlowError(classify(msg.message) === 'needs_login' ? 'needs_login' : 'needs_user', msg.message));
          return {cancelled: true};
        }
        if (msg.message) log(`    · ${msg.message}`);
        return {};
      case 'focusTab':
        // Never steal focus (your Chrome, or the auto profile running in the background); only
        // bring the window up in per-account profile mode.
        if (!sharedBrowserMode()) await page.bringToFront().catch(() => {});
        return {};
      case 'state':
        if (msg.set) Object.assign(state, msg.set);
        return {state};
      case 'getImageData': {
        const file = files[msg.url];
        if (!file) return {error: `không có ảnh ${msg.url}`};
        return {b64: readFileSync(file).toString('base64'), mime: MIME[path.extname(file).toLowerCase()] ?? 'image/png'};
      }
      case 'attachImage': {
        const file = files[msg.url];
        if (!file) return {handled: true, error: `không có ảnh ${msg.url}`};
        const attached = msg.url === 'local:startFrame' || resolvedInputMode === 'frames'
          ? await attachStartFrameViaPicker(page, file)
          : await attachImageViaPicker(page, file);
        return {handled: true, ...attached};
      }
      case 'clearCapturedVideo':
        captured = null;
        return {};
      case 'getCapturedVideo':
        return {url: captured && captured.time >= (msg.since ?? 0) ? captured.url : null};
      case 'upload':
        writeFileSync(outFile, Buffer.from(msg.b64, 'base64'));
        return {assetId: outFile};
      case 'fetchUpload': {
        const res = await page.context().request.get(msg.url, {timeout: 120_000});
        if (!res.ok()) return {error: `tải video thất bại (${res.status()})`};
        writeFileSync(outFile, await res.body());
        return {assetId: outFile};
      }
      case 'done':
        settle.resolve(msg.result);
        return {};
      case 'fail':
        settle.reject(new FlowError(classify(msg.error ?? ''), msg.error ?? 'Google Flow lỗi'));
        return {};
      default:
        return {};
    }
  });
  await page.addInitScript(initScript());

  try {
    const before = await openAccount(page, account);
    const cost = clipCost(seconds, resolvedModel);
    if (before.credits != null && before.credits < cost) {
      throw new FlowError('out_of_credit', `${account.label} còn ${before.credits} credit (cần ~${cost}/clip)`);
    }
    log(`    · ${before.email}: ${before.credits ?? '?'} credit`);

    // Model + inputMode ("Khung hình"/"Thành phần") + clip length are set here in Node;
    // the page script then only verifies them (ensureDuration) and stops instead of spending credit on a wrong length.
    await openFirstProject(page);
    await dismissDialogs(page);
    const gen = await configureGeneration(page, {seconds, model: resolvedModel, inputMode: resolvedInputMode});
    if (gen.fallbackNote) log(`    ⚠ ${gen.fallbackNote}`);
    log(`    · cài đặt: ${gen.label} [${gen.model} · ${gen.inputMode === 'frames' ? 'Khung hình' : 'Thành phần'}]${gen.cost ? ` · ${gen.cost} credit/clip` : ''}`);
    if (gen.cost) {
      if (before.credits != null && before.credits < gen.cost) throw new FlowError('out_of_credit', `${account.label} còn ${before.credits} credit, clip cần ${gen.cost}`);
      if (usual) learnClipCost(gen.cost);
      if (resolvedModel === 'omni') learnCostBySeconds({[seconds]: gen.cost});
      else learnModelCost(gen.model ?? resolvedModel, seconds, gen.cost);
    }

    const job = {
      id: `${Date.now()}-${order}`,
      kind: 'google_flow_video',
      payload: {
        prompt,
        aspect: config.aspect,
        characterImageUrl: resolvedInputMode === 'frames' ? null : images.portrait ? 'local:portrait' : null,
        productImageUrl: resolvedInputMode === 'frames' ? null : images.product ? 'local:product' : null,
        // Frames mode: single Start Frame; Ingredients mode: clean outfit picture first, then portrait + product.
        referenceImages:
          resolvedInputMode === 'frames'
            ? images.startFrame
              ? ['local:startFrame']
              : []
            : images.outfit
              ? ['local:outfit']
              : [],
        productTitle: title,
        waitMinutes: config.flow.timeoutMinutes,
        sceneOrder: order,
        strictReferences: true, // a reference image that cannot be attached stops the clip before any credit is spent
        autoConfigure: false,
        ensureDuration: config.flow.ensureDuration,
        durationSec: seconds,
      },
    };
    const started = await page.evaluate((j) => {
      if (!window.__aaListeners?.length) return false;
      for (const l of window.__aaListeners) l({type: 'run', job: j}, {}, () => {});
      return true;
    }, job);
    if (!started) throw new FlowError('error', 'Script Flow chưa được nạp vào trang (trang không phải Google Flow?)');

    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new FlowError('timeout', `Quá ${config.flow.timeoutMinutes} phút chưa có video`)), timeoutMs + 120_000);
    });
    try {
      await Promise.race([result, timeout]);
    } finally {
      clearTimeout(timer);
    }
    const secs = videoSeconds(outFile);
    if (secs < 2) throw new FlowError('error', `File tải về không phải video hợp lệ (${secs}s)`);

    // Credits after the clip: keeps the cache fresh and learns the real cost per clip.
    const after = await readAccountPanel(page).catch(() => ({}));
    if (after.credits != null) {
      recordPanel(account.label, {...after, authuser: account.authuser});
      if (before.credits != null) {
        const spent = before.credits - after.credits;
        if (usual) learnClipCost(spent);
        else if (resolvedModel !== 'omni') learnModelCost(gen.model ?? resolvedModel, seconds, spent);
      }
    }
    // Upscaled copy after the credit reading, so its cost is not learned as part of a clip.
    let quality = '720p';
    const want = config.flow.downloadQuality ?? '720p';
    if (want !== '720p') {
      log(`    · Đang tải bản ${want} (Flow tăng độ phân giải, tốn thêm credit)…`);
      const up = await downloadUpscaled(page, outFile, {quality: want});
      if (up.ok) quality = `${up.width}x${up.height}`;
      else log(`    ⚠ Không tải được bản ${want}: ${up.error}. Giữ bản 720p.`);
    }
    return {seconds: secs, quality, creditsBefore: before.credits, creditsAfter: after.credits ?? null, model: gen.model ?? resolvedModel, inputMode: gen.inputMode ?? resolvedInputMode};
  } catch (err) {
    if (debugDir) await page.screenshot({path: path.join(debugDir, `flow-${order}-${Date.now()}.png`)}).catch(() => {});
    throw err instanceof FlowError ? err : new FlowError(classify(err.message), err.message);
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * user-chrome / auto-profile: walks /u/0/, /u/1/, … and reads each signed-in account's email,
 * credits and reset time. Returns [{authuser, email, credits, resetAt}].
 */
export async function scanUserChrome({max = 10} = {}) {
  const browser = await browserFor({label: '_scan'}, config.flow.browserMode);
  const page = await browser.newPage();
  const found = [];
  try {
    for (let u = 0; u < max; u++) {
      await page.goto(`${BASE()}/u/${u}/`, {waitUntil: 'domcontentloaded', timeout: 90_000});
      await sleep(3500);
      const panel = await readAccountPanel(page);
      if (!panel.email || found.some((f) => f.email === panel.email)) break;
      found.push({authuser: u, ...panel});
    }
  } finally {
    await page.close().catch(() => {});
  }
  return found;
}

/**
 * Clip lengths Flow offers for the configured model and what each costs: walks the duration slider
 * from its shortest stop and reads the bar label and the "tốn N tín dụng" note at every stop.
 * Nothing is generated, so no credit is spent. Returns {label, stops: [{seconds, cost}]}.
 */
export async function listDurations(account, mode) {
  const browser = await browserFor(account, mode);
  const page = await browser.newPage();
  const model = config.flow.model ?? 'omni';
  try {
    await openAccount(page, account);
    await openFirstProject(page);
    await dismissDialogs(page);
    const base = await configureGeneration(page, {seconds: config.clipSeconds, model});
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^Video ·/.test(b.innerText.replace(/\s+/g, ' ')))?.click());
    await sleep(1000);
    const slider = page.locator('input[type=range][aria-label="Độ dài"], input[type=range][aria-label="Duration"]').first();
    const stops = [];
    if (await slider.count()) {
      await slider.focus();
      await page.keyboard.press('Home');
      await sleep(400);
      for (let i = 0; i < 40; i++) {
        const label = await settingsLabel(page);
        const seconds = Number(label.match(/(\d+)\s*(giây|s)\b/)?.[1] ?? NaN);
        const cost = await page.evaluate(() => Number(document.body.innerText.match(/(?:use|tốn)\s*(\d+)\s*(?:credits?|tín dụng)/i)?.[1] ?? NaN));
        if (!Number.isFinite(seconds) || stops.at(-1)?.seconds === seconds) break;
        stops.push({seconds, cost: Number.isFinite(cost) ? cost : null});
        await page.keyboard.press('ArrowRight');
        await sleep(400);
      }
    }
    await page.keyboard.press('Escape').catch(() => {});
    // Leave the account on the usual clip length.
    await configureGeneration(page, {seconds: config.clipSeconds, model}).catch(() => {});
    return {label: base.label, stops};
  } finally {
    await page.close().catch(() => {});
  }
}

/** profiles mode: opens Flow on the account's profile and reports sign-in + credits (no credit used). */
export async function checkAccount(account, mode) {
  const browser = await browserFor(account, mode);
  const page = await browser.newPage();
  try {
    const panel = await openAccount(page, account);
    return {ok: true, ...panel};
  } catch (err) {
    return {ok: false, reason: err.message};
  } finally {
    await page.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Images (Nano Banana): cleaning product photos
// ---------------------------------------------------------------------------

/** Prompt that turns a shop photo (text, stickers, price, model) into a clean packshot. */
export const CLEAN_IMAGE_PROMPT =
  'Tái tạo ảnh sản phẩm trong ảnh tham chiếu thành ảnh sản phẩm sạch. Giữ nguyên tuyệt đối hình dáng, tỉ lệ, màu sắc, chất liệu, logo, chữ in trên nhãn và mọi chi tiết của chính sản phẩm. ' +
  'Xoá hết chữ quảng cáo, sticker, giá tiền, khung viền, biểu tượng, người mẫu, bàn tay và đồ vật khác không phải sản phẩm. ' +
  'Đặt sản phẩm ở giữa khung trên nền trắng trơn sạch, ánh sáng studio mềm, bóng đổ nhẹ dưới sản phẩm, sản phẩm chiếm khoảng 70% khung hình. Ảnh vuông 1:1, sắc nét.';

/**
 * Prompt for a B-roll still: the clean product placed in a scene, portrait 9:16, so it fills the
 * video frame when zoomed (a white-background packshot shows up as a white box).
 */
export const sceneImagePrompt = (scene) =>
  `Ảnh quảng cáo sản phẩm khung dọc 9:16. Đặt đúng sản phẩm trong ảnh tham chiếu vào cảnh: ${scene}. ` +
  'Giữ nguyên tuyệt đối hình dáng, tỉ lệ, màu sắc, logo, chữ in trên nhãn và mọi chi tiết của sản phẩm; sản phẩm là chủ thể, nằm giữa khung, rõ nét, chiếm khoảng 45% chiều cao khung. ' +
  'Ánh sáng điện ảnh, chiều sâu, hậu cảnh hơi mờ. Không thêm chữ, sticker, giá tiền, logo lạ, người hay bàn tay.';

/**
 * ffmpeg filter that hides the Gemini sparkle in the bottom-right corner of a w×h packshot: delogo
 * fills that corner from the pixels around it, so a gradient background stays smooth.
 */
export const hideMarkSquare = (w, h) => `delogo=x=${Math.round(w * 0.88)}:y=${Math.round(h * 0.88)}:w=${Math.round(w * 0.11)}:h=${Math.round(h * 0.11)}`;

/** Generation bar → Image mode, `aspect` (1:1 | 9:16), one output. Returns {cost}. */
async function switchToImage(page, aspect = '1:1') {
  await page.evaluate(() => {
    const send = [...document.querySelectorAll('button')].find((b) => /^arrow_forward$/.test(b.innerText.trim()));
    const bar = send?.previousElementSibling?.matches?.('button') ? send.previousElementSibling : null;
    (bar ?? [...document.querySelectorAll('button')].find((b) => /crop_\w+.*x\d\s*$/.test(b.innerText.replace(/\s+/g, ' ').trim())))?.click();
  });
  await sleep(1200);
  const pick = async (re) => {
    const r = page.getByRole('radio').filter({hasText: re}).first();
    if ((await r.count()) && (await r.getAttribute('aria-checked')) !== 'true') await r.click().catch(() => {}), await sleep(600);
    return (await r.count()) > 0;
  };
  if (!(await pick(/^\s*(image\s*)?(Image|Hình ảnh)\s*$/))) throw new FlowError('error', 'không thấy chế độ tạo ảnh (Image) trên thanh tạo của Flow');
  await pick(new RegExp(aspect.replace(':', '\\s*:\\s*')));
  await pick(/^\s*x1\s*$/);
  const cost = await page.evaluate(() => Number(document.body.innerText.match(/(?:use|tốn)\s*(\d+)\s*(?:credits?|tín dụng)/i)?.[1] ?? NaN));
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(600);
  return {cost: Number.isFinite(cost) ? cost : null};
}

/**
 * Picture tiles of the project grid, newest first: [{src, width, text}] (`text` = the tile's own
 * caption: the prompt summary, or the file name of an upload). Video thumbnails are left out.
 * A tile is the largest ancestor of its <img> holding no other <img>.
 */
const pictureTiles = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('img')]
      .filter((img) => !img.closest('[role="dialog"], .cdk-overlay-container') && /\/asb\//.test(img.currentSrc || img.src) && !/video/i.test(img.alt ?? ''))
      .map((img) => {
        let tile = img;
        while (tile.parentElement && tile.parentElement.querySelectorAll('img').length === 1) tile = tile.parentElement;
        return {src: img.currentSrc || img.src, width: img.naturalWidth, height: img.naturalHeight, text: tile.innerText.replace(/\s+/g, ' ').trim()};
      }),
  );

/**
 * Makes a clean packshot of `image` on Google Flow (image mode, Nano Banana; 0 credits in 11/2026)
 * and writes it to outFile (JPEG). Throws FlowError.
 */
export async function generateImage({account, image, images, outFile, prompt = CLEAN_IMAGE_PROMPT, aspect = '1:1', plain = aspect === '1:1', keepAspect = false, mode, log = console.log, debugDir}) {
  const browser = await browserFor(account, mode);
  const page = await browser.newPage();
  // Reference pictures, uploaded under unique names (the picker and the grid check find uploads by
  // name; several products have a portrait.jpg or an ai-clean-01.jpg).
  const refs = (images ?? (image ? [image] : [])).map((file, i) => {
    const unique = path.join(runDir(), `ref-${Date.now()}-${i}${path.extname(file)}`);
    copyFileSync(file, unique);
    return unique;
  });
  try {
    const panel = await openAccount(page, account);
    log(`    · ${panel.email}: ${panel.credits ?? '?'} credit`);
    await openFirstProject(page);
    await dismissDialogs(page);
    const {cost} = await switchToImage(page, aspect);
    log(`    · chế độ tạo ảnh${cost != null ? ` · ${cost} credit/ảnh` : ''}`);
    if (cost && panel.credits != null && panel.credits < cost) throw new FlowError('out_of_credit', `${account.label} còn ${panel.credits} credit, ảnh cần ${cost}`);
    for (const ref of refs) {
      const attached = await attachImageViaPicker(page, ref);
      if (attached.error) throw new FlowError(attached.consent ? 'needs_user' : 'error', attached.error);
    }
    // The grid lists newest first and loads its pictures lazily: wait until the first picture that is
    // not one of our uploads changes, then check on its own page that it was made from this prompt.
    const uploads = refs.map((r) => path.basename(r));
    const newest = async () => (await pictureTiles(page)).find((t) => !uploads.some((u) => t.text.includes(u)));
    const firstBefore = (await newest())?.src ?? null;

    const box = page.getByRole('textbox').last();
    await box.click();
    await page.keyboard.insertText(prompt);
    await sleep(500);
    const typed = await box.innerText().catch(() => '');
    if (!typed.includes(prompt.slice(0, 30))) throw new FlowError('error', 'không nhập được prompt vào ô "Bạn muốn tạo gì?"');
    await page.locator('button').filter({hasText: /^\s*arrow_forward\s*$/}).last().click();

    const deadline = Date.now() + 4 * 60_000;
    let found = null;
    while (!found && Date.now() < deadline) {
      await sleep(3000);
      const first = await newest();
      if (first && first.src !== firstBefore && first.width >= 256) found = first;
      else if (/vi phạm|policy|không thể tạo|couldn.t generate|unable to generate/i.test(await page.evaluate(() => document.body.innerText))) {
        throw new FlowError('refused', 'Google Flow không tạo được ảnh (có thể ảnh/prompt bị chặn)');
      }
    }
    if (!found) throw new FlowError('timeout', 'Quá 4 phút chưa có ảnh');
    // Empty the prompt bar, so the check below only finds the prompt on the image's own page.
    await box.click().catch(() => {});
    await page.keyboard.press('Control+A').catch(() => {});
    await page.keyboard.press('Backspace').catch(() => {});
    // The grid shows a 512 px preview; the image's own page (click the tile) loads it full size
    // (1024 px for 1:1 in 11/2026), under a URL starting the same way.
    const prefix = found.src.slice(0, 80);
    await page.locator(`img[src^="${prefix}"]`).first().click().catch(() => {});
    let ours = false;
    for (let t = 0; t < 10; t++) {
      await sleep(1000);
      ours ||= await page.evaluate((p) => document.body.innerText.replace(/\s+/g, ' ').includes(p), prompt.slice(0, 40));
      const big = await page.evaluate((p) => [...document.querySelectorAll('img')].filter((i) => (i.currentSrc || i.src).startsWith(p)).map((i) => ({src: i.currentSrc || i.src, width: i.naturalWidth, height: i.naturalHeight})).sort((a, b) => b.width - a.width)[0], prefix);
      if (big && big.width > found.width) found = big;
      if (ours && found.width > 512) break;
    }
    if (!ours) throw new FlowError('error', 'ảnh mới nhất trên Flow không mang prompt vừa gửi: không chắc là ảnh vừa tạo, không tải về');
    let bytes;
    if (/^https?:/.test(found.src)) {
      const res = await page.context().request.get(found.src, {timeout: 120_000});
      if (!res.ok()) throw new FlowError('error', `tải ảnh thất bại (${res.status()})`);
      bytes = await res.body();
    } else {
      const b64 = await page.evaluate(async (src) => {
        const blob = await (await fetch(src)).blob();
        const buf = new Uint8Array(await blob.arrayBuffer());
        let s = '';
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return btoa(s);
      }, found.src);
      bytes = Buffer.from(b64, 'base64');
    }
    const raw = `${outFile}.download`;
    writeFileSync(raw, bytes);
    // Flow stamps the Gemini sparkle near the bottom-right corner, a fixed number of pixels from the
    // edges. On a plain background (packshot, outfit) that corner is filled in from its surroundings
    // (cropping could cut a tall product or the shoes); a scene has no plain background, so its
    // bottom 10% is cut off.
    const [rw, rh] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', raw], {encoding: 'utf8'}).trim().split(',').map(Number);
    const hide = plain || keepAspect ? hideMarkSquare(rw, rh) : 'crop=iw:trunc(ih*0.9/2)*2:0:0';
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-vf', hide, '-frames:v', '1', '-q:v', '2', outFile]);
    rmSync(raw, {force: true});
    return {width: found.width, height: found.height, cost};
  } catch (err) {
    if (debugDir) await page.screenshot({path: path.join(debugDir, `flow-image-${Date.now()}.png`)}).catch(() => {});
    throw err instanceof FlowError ? err : new FlowError(classify(err.message), err.message);
  } finally {
    for (const ref of refs) rmSync(ref, {force: true});
    await page.close().catch(() => {});
  }
}
