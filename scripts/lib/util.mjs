// Shared helpers: paths, JSON files, args, env, per-run temp dirs and cleanup hooks.
import {existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const P = {
  products: path.join(ROOT, 'products'),
  productsIndex: path.join(ROOT, 'products.json'),
  videos: path.join(ROOT, 'videos'),
  characters: path.join(ROOT, 'characters'),
  templates: path.join(ROOT, 'templates'),
  assets: path.join(ROOT, 'assets'),
  cache: path.join(ROOT, '.cache'),
  runs: path.join(ROOT, '.cache', 'runs'),
  env: path.join(ROOT, '.env'),
  profiles: path.join(homedir(), '.affiliate-skill', 'profiles'),
};

export const expandHome = (p) => (p && p.startsWith('~') ? path.join(homedir(), p.slice(1)) : p);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function readJson(file, fallback = null) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function writeAtomic(file, text) {
  mkdirSync(path.dirname(file), {recursive: true});
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

export const writeJson = (file, data) => writeAtomic(file, `${JSON.stringify(data, null, 2)}\n`);

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function readLockPid(file) {
  try {
    const raw = readFileSync(file, 'utf8').trim();
    if (!raw) return 0;
    if (raw.startsWith('{')) return Number(JSON.parse(raw).pid) || 0;
    return Number(raw) || 0;
  } catch {
    return 0;
  }
}

/** True when `.cache/<name>.lock` is currently held by another live process. */
export function isLockHeldByOther(name, {dir = P.cache} = {}) {
  const file = path.join(dir, `${name}.lock`);
  if (!existsSync(file)) return false;
  const pid = readLockPid(file);
  if (!pid || pid === process.pid) return false;
  return isPidAlive(pid);
}

const heldLocks = new Map();

function releaseLockFile(file) {
  try {
    if (readLockPid(file) === process.pid) rmSync(file, {force: true});
  } catch {}
}

function tryCreateLockFile(file) {
  try {
    writeFileSync(file, JSON.stringify({pid: process.pid, at: Date.now()}), {flag: 'wx'});
    return true;
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    let pid = 0;
    let age = 0;
    try {
      pid = readLockPid(file);
      age = Date.now() - statSync(file).mtimeMs;
    } catch {
      return false;
    }
    if (pid === process.pid) return true;
    if ((!pid && age > 5000) || (pid && !isPidAlive(pid))) {
      rmSync(file, {force: true});
    }
    return false;
  }
}

/** Async cross-process file lock (re-entrant within the same PID). */
export async function withFileLock(name, fn, {dir = P.cache, pollMs = 200, log} = {}) {
  mkdirSync(dir, {recursive: true});
  const file = path.join(dir, `${name}.lock`);
  const depth = heldLocks.get(file) ?? 0;
  if (depth > 0) {
    heldLocks.set(file, depth + 1);
    try {
      return await fn();
    } finally {
      heldLocks.set(file, depth);
    }
  }
  let told = false;
  while (!tryCreateLockFile(file)) {
    const owner = readLockPid(file);
    if (!told && owner && typeof log === 'function') {
      log(`⏳ Tiến trình khác (pid ${owner}) đang giữ khoá "${name}": chờ xong rồi tiếp tục…`);
      told = true;
    }
    await sleep(pollMs);
  }
  heldLocks.set(file, 1);
  const cleanup = () => releaseLockFile(file);
  process.once('exit', cleanup);
  try {
    return await fn();
  } finally {
    process.removeListener('exit', cleanup);
    heldLocks.delete(file);
    releaseLockFile(file);
  }
}

const syncWaitBuf = new Int32Array(new SharedArrayBuffer(4));

/** Synchronous cross-process file lock for fast JSON read-modify-write updates. */
export function withFileLockSync(name, fn, {dir = P.cache, pollMs = 25, maxWaitMs = 15_000} = {}) {
  mkdirSync(dir, {recursive: true});
  const file = path.join(dir, `${name}.lock`);
  const depth = heldLocks.get(file) ?? 0;
  if (depth > 0) {
    heldLocks.set(file, depth + 1);
    try {
      return fn();
    } finally {
      heldLocks.set(file, depth);
    }
  }
  const deadline = Date.now() + maxWaitMs;
  while (!tryCreateLockFile(file)) {
    if (Date.now() > deadline) {
      rmSync(file, {force: true});
      if (tryCreateLockFile(file)) break;
      throw new Error(`Hết thời gian chờ khoá "${name}"`);
    }
    Atomics.wait(syncWaitBuf, 0, 0, pollMs);
  }
  heldLocks.set(file, 1);
  try {
    return fn();
  } finally {
    heldLocks.delete(file);
    releaseLockFile(file);
  }
}

/** "Hộp Đồ Nghề Kapusi 3 tầng!" → "hop-do-nghe-kapusi-3-tang" */
export function slugify(s, max = 48) {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/** Lowercase + strip Vietnamese accents, for forgiving text matching. */
export const fold = (s) => slugify(s, 100000).replace(/-/g, ' ');

/** --flag value / --flag=value / --bool; `valued` lists flags that take a value. */
export function parseArgs(argv, valued = []) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) positional.push(a);
    else if (a.includes('=')) flags[a.slice(2, a.indexOf('='))] = a.slice(a.indexOf('=') + 1);
    else if (valued.includes(a.slice(2))) flags[a.slice(2)] = argv[++i];
    else flags[a.slice(2)] = true;
  }
  return {flags, positional};
}

export function fail(msg) {
  console.error(`✖ ${msg}`);
  process.exit(1);
}

export function loadEnv() {
  if (existsSync(P.env)) process.loadEnvFile(P.env);
}

/** Sets NAME=value in an env file (creates it), keeping other lines; file mode 600. */
export function saveEnvVar(file, name, value) {
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const i = lines.findIndex((l) => l.startsWith(`${name}=`));
  if (i >= 0) lines[i] = `${name}=${value}`;
  else {
    if (lines.length && lines.at(-1) === '') lines.pop();
    lines.push(`${name}=${value}`, '');
  }
  writeFileSync(file, lines.join('\n'), {mode: 0o600});
}

export function readEnvVar(file, name) {
  if (!existsSync(file)) return null;
  const m = readFileSync(file, 'utf8').match(new RegExp(`^${name}=(.*)$`, 'm'));
  return m?.[1]?.trim() || null;
}

// ---------------------------------------------------------------------------
// Per-run temp dir + cleanup: .cache/runs/<pid>/ holds temp files and run.json
// (command, started, chrome pids). Removed on exit; `npm run cleanup` sweeps dead runs.
// ---------------------------------------------------------------------------

const cleanups = [];
let runDirPath = null;
let exiting = false;

export function runDir() {
  if (runDirPath) return runDirPath;
  runDirPath = path.join(P.runs, String(process.pid));
  mkdirSync(runDirPath, {recursive: true});
  writeJson(path.join(runDirPath, 'run.json'), {pid: process.pid, cmd: process.argv.slice(1).join(' '), startedAt: new Date().toISOString(), chromePids: []});
  return runDirPath;
}

export function recordChromePid(pid) {
  const file = path.join(runDir(), 'run.json');
  const run = readJson(file);
  run.chromePids = [...new Set([...(run.chromePids ?? []), pid])];
  writeJson(file, run);
}

/** Registers an async cleanup (close browser, kill process…) run once at exit, newest first. */
export const onCleanup = (fn) => cleanups.push(fn);

export async function runCleanups({keepRunDir = false} = {}) {
  if (exiting) return;
  exiting = true;
  for (const fn of cleanups.reverse()) {
    try {
      await fn();
    } catch (err) {
      console.warn(`  ⚠ dọn dẹp: ${err.message}`);
    }
  }
  if (runDirPath && !keepRunDir) rmSync(runDirPath, {recursive: true, force: true});
}

/** Wraps a CLI main: always cleans up (browsers, temp dir), also on Ctrl-C. */
export async function main(fn) {
  const onSignal = async (sig) => {
    console.error(`\n${sig}: đang dọn dẹp…`);
    await runCleanups();
    process.exit(130);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  let code = 0;
  try {
    await fn();
  } catch (err) {
    console.error(`✖ ${err.message}`);
    if (process.env.DEBUG) console.error(err.stack);
    code = 1;
  }
  await runCleanups();
  process.exit(code);
}
