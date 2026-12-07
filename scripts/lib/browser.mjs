// Opens the real Google Chrome with a dedicated profile, then attaches Playwright over CDP.
// Launching Chrome normally (no automation flags) keeps Google sign-in working; the session
// lives in ~/.affiliate-skill/profiles/<name>/ and is reused by later runs.
import {execFileSync, spawn} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {P, expandHome, onCleanup, recordChromePid, sleep} from './util.mjs';

const CHROME_PATHS = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'],
  win32: ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'],
};

export const findChrome = () => process.env.CHROME_PATH ?? (CHROME_PATHS[process.platform] ?? []).find((p) => existsSync(p));
export const profileDir = (name) => path.join(P.profiles, name);

/** Stable debug port per profile so two runs never collide and a running profile is found again. */
export function portFor(name) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 9400 + (h % 500);
}

async function cdpReady(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {signal: AbortSignal.timeout(1500)});
    return res.ok;
  } catch {
    return false;
  }
}

let chromeVersion;
function headlessUserAgent(exe) {
  chromeVersion ??= execFileSync(exe, ['--version'], {encoding: 'utf8'}).match(/(\d+\.\d+\.\d+\.\d+)/)?.[1] ?? '140.0.0.0';
  const major = chromeVersion.split('.')[0];
  return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

const USER_CHROME_DIR = {
  darwin: '~/Library/Application Support/Google/Chrome',
  linux: '~/.config/google-chrome',
  win32: '~/AppData/Local/Google/Chrome/User Data',
};

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
};

const locked = new Set();
const lockReleasers = new Map();

/** True when Chrome profile `name` currently has a lock held by another live process. */
export function isChromeLockedByOther(name, {cacheDir = P.cache} = {}) {
  const file = path.join(cacheDir, `chrome-${name}.lock`);
  if (!existsSync(file)) return false;
  try {
    const pid = Number(readFileSync(file, 'utf8'));
    return Boolean(pid && pid !== process.pid && alive(pid));
  } catch {
    return false;
  }
}

/** Releases `chrome-<name>.lock` early (e.g. after closing a Muse browser before ffmpeg/Whisper runs). */
export function unlockChrome(name) {
  locked.delete(name);
  const rel = lockReleasers.get(name);
  if (rel) {
    lockReleasers.delete(name);
    rel();
  }
}

/**
 * One run at a time per Chrome. Two Playwright clients on the same Chrome both answer the Flow
 * page's bridge calls (the other one with "Function … is not exposed"), and the run that ends
 * first would quit a shared profile Chrome under the other. Waits for the other run, then holds
 * the lock until unlockChrome(name) or this process exits.
 */
export async function lockChrome(name, log = console.log) {
  if (locked.has(name)) return;
  mkdirSync(P.cache, {recursive: true});
  const file = path.join(P.cache, `chrome-${name}.lock`);
  let told = false;
  for (;;) {
    try {
      writeFileSync(file, String(process.pid), {flag: 'wx'});
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    let pid = 0;
    let age = 0;
    try {
      pid = Number(readFileSync(file, 'utf8'));
      age = Date.now() - statSync(file).mtimeMs;
    } catch {
      continue; // released meanwhile
    }
    if (pid === process.pid) break;
    if ((!pid && age > 5000) || (pid && !alive(pid))) {
      rmSync(file, {force: true}); // left by a run that crashed
      continue;
    }
    if (!told && pid) {
      log(`⏳ Lượt chạy khác (pid ${pid}) đang dùng Chrome "${name}": chờ nó xong rồi chạy tiếp…`);
      told = true;
    }
    await sleep(pid ? 5000 : 200);
  }
  locked.add(name);
  const release = () => {
    locked.delete(name);
    lockReleasers.delete(name);
    try {
      if (Number(readFileSync(file, 'utf8')) === process.pid) rmSync(file, {force: true});
    } catch {}
  };
  lockReleasers.set(name, release);
  onCleanup(async () => release());
  process.once('exit', release);
}

let userChrome = null;

/**
 * Attaches to the Chrome you are using right now (with its signed-in Google accounts).
 * Needs remote debugging switched on once at chrome://inspect/#remote-debugging; Chrome then
 * writes DevToolsActivePort into its data dir. Pages are opened in a separate window without
 * taking focus; close() closes only those pages and disconnects (your tabs stay untouched).
 */
export async function openUserChrome({dataDir} = {}) {
  if (userChrome) return userChrome;
  await lockChrome('user-chrome');
  const dir = expandHome(dataDir ?? USER_CHROME_DIR[process.platform]);
  const file = path.join(dir, 'DevToolsActivePort');
  if (!existsSync(file)) {
    throw new Error('Chrome của bạn chưa bật remote debugging: mở chrome://inspect/#remote-debugging trong Chrome, bật "Allow remote debugging for this browser instance", rồi chạy lại.');
  }
  const [port, wsPath] = readFileSync(file, 'utf8').trim().split('\n');
  let browser;
  try {
    browser = await chromium.connectOverCDP(`ws://127.0.0.1:${port}${wsPath}`, {timeout: 60_000});
  } catch (err) {
    throw new Error(`Không kết nối được Chrome đang mở (cổng ${port}). Chrome có đang chạy và đã bật chrome://inspect/#remote-debugging? Nếu Chrome hỏi cho phép kết nối thì bấm Allow. (${err.message.split('\n')[0]})`);
  }
  const context = browser.contexts()[0];
  const session = await browser.newBrowserCDPSession();
  const ours = new Set();
  let closed = false;

  const newPage = async () => {
    const waitPage = context.waitForEvent('page', {timeout: 20_000});
    // Own window, opened in the background: Flow keeps running while you use your other tabs.
    await session.send('Target.createTarget', {url: 'about:blank', newWindow: true, background: true});
    const page = await waitPage;
    ours.add(page);
    page.once('close', () => ours.delete(page));
    return page;
  };
  const close = async () => {
    if (closed) return;
    closed = true;
    for (const p of [...ours]) await p.close().catch(() => {});
    // connectOverCDP: close() only disconnects; the browser and your tabs keep running.
    await browser.close().catch(() => {});
    userChrome = null;
  };
  onCleanup(close);
  userChrome = {context, reused: true, userChrome: true, newPage, close, waitClosed: () => new Promise((r) => browser.once('disconnected', r))};
  return userChrome;
}

/** pid of the process listening on a local port (the Chrome we launched through `open`). */
function pidOnPort(port) {
  try {
    return Number(execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {encoding: 'utf8'}).trim().split('\n')[0]) || null;
  } catch {
    return null;
  }
}

/**
 * Starts Chrome and returns {pid, exited(), onExit(fn), kill(sig)}.
 * macOS + background: launched through `open -g -j` (not brought to the front, app hidden), so it
 * never steals focus or shows a window while you work; the window position off-screen is a
 * fallback. Other modes/platforms: a plain child process.
 */
async function launchChrome(exe, args, {mode, port}) {
  const app = exe.includes('.app/') ? exe.slice(0, exe.indexOf('.app/') + 4) : null;
  if (mode === 'background' && process.platform === 'darwin' && app) {
    execFileSync('open', ['-g', '-j', '-n', '-a', app, '--args', ...args]);
    let pid = null;
    for (let t = 0; t < 40 && !pid; t++) {
      if (await cdpReady(port)) pid = pidOnPort(port);
      if (!pid) await sleep(500);
    }
    if (!pid) return null;
    // Chrome may unhide itself when it opens its window: hide it again (it keeps rendering).
    try {
      execFileSync('osascript', ['-e', `tell application "System Events" to set visible of (first process whose unix id is ${pid}) to false`], {stdio: 'ignore'});
    } catch {}
    const exited = () => !alive(pid);
    return {
      pid,
      exited,
      onExit: (fn) => {
        const timer = setInterval(() => exited() && (clearInterval(timer), fn()), 500);
        timer.unref();
      },
      kill: (sig = 'SIGTERM') => {
        try {
          process.kill(pid, sig);
        } catch {}
      },
    };
  }
  const child = spawn(exe, args, {stdio: 'ignore', detached: false});
  child.on('error', () => {});
  let ok = false;
  for (let t = 0; t < 40 && !ok; t++) {
    ok = await cdpReady(port);
    if (!ok) await sleep(500);
  }
  if (!ok) {
    child.kill();
    return null;
  }
  const exited = () => child.exitCode !== null || child.signalCode !== null;
  return {pid: child.pid, exited, onExit: (fn) => (exited() ? fn() : child.once('exit', fn)), kill: (sig) => child.kill(sig)};
}

/**
 * Opens Chrome for profile `name`. mode: 'visible' | 'background' (hidden, never takes focus) | 'headless'.
 * Returns {context, newPage, close, reused}. A Chrome already running on this profile's port is
 * reused and left open; one we started is closed by close() and by the run's exit cleanup.
 */
export async function openBrowser(name, {mode = 'background', url} = {}) {
  await lockChrome(name);
  const dir = profileDir(name);
  mkdirSync(dir, {recursive: true});
  const port = portFor(name);
  let child = null;

  if (!(await cdpReady(port))) {
    const exe = findChrome();
    if (!exe) throw new Error('Không tìm thấy Google Chrome. Cài Chrome hoặc đặt CHROME_PATH.');
    const args = [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${dir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--lang=vi-VN',
    ];
    if (mode === 'background') args.push('--window-position=-2400,-2400', '--window-size=1280,900');
    if (mode === 'headless') args.push('--headless=new', '--window-size=1280,900', `--user-agent=${headlessUserAgent(exe)}`);
    if (mode === 'visible') args.push('--window-size=1280,900');
    args.push(url ?? 'about:blank');
    child = await launchChrome(exe, args, {mode, port});
    if (!child) {
      throw new Error(`Chrome profile "${name}" không sẵn sàng. Nếu Chrome với profile này đang mở (không qua script), hãy đóng nó rồi chạy lại.`);
    }
    recordChromePid(child.pid);
  }

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0] ?? (await browser.newContext());
  let closed = false;

  const close = async () => {
    if (closed) return;
    closed = true;
    try {
      if (!child) {
        // Not ours (opened by `login` or another run): only detach.
        await browser.close().catch(() => {});
        return;
      }
      if (child.exited()) return;
      // Quit Chrome properly (not kill) so cookies are flushed to the profile.
      try {
        const session = await browser.newBrowserCDPSession();
        await session.send('Browser.close');
      } catch {
        await browser.close().catch(() => {});
      }
      const exited = await Promise.race([new Promise((r) => child.onExit(() => r(true))), sleep(8000).then(() => false)]);
      if (!exited) child.kill('SIGKILL');
    } finally {
      unlockChrome(name);
    }
  };
  onCleanup(close);

  // Tabs open in the background so a hidden Chrome stays hidden.
  const newPage = async () => {
    if (mode !== 'background') return context.newPage();
    const waitPage = context.waitForEvent('page', {timeout: 20_000});
    const session = await browser.newBrowserCDPSession();
    await session.send('Target.createTarget', {url: 'about:blank', background: true});
    await session.detach().catch(() => {});
    const page = await waitPage;
    if (process.platform === 'darwin' && child?.pid) {
      try {
        execFileSync('osascript', ['-e', `tell application "System Events" to set visible of (first process whose unix id is ${child.pid}) to false`], {stdio: 'ignore'});
      } catch {}
    }
    return page;
  };

  return {
    context,
    reused: !child,
    newPage,
    close,
    waitClosed: () => (child ? new Promise((r) => child.onExit(r)) : new Promise((r) => browser.once('disconnected', r))),
  };
}
