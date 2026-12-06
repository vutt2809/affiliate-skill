// Google Flow account pool. Remembers per account, in .cache/flow-accounts.json:
//   {<label>: {status, authuser, email, credits, creditsAt, resetAt, used: {date, count},
//              cooldownUntil, lastUsedAt, lastError}, _meta: {creditsPerClip}}
// Credits and the reset time are read from Flow's account panel whenever the account is opened
// anyway (before and after each clip, or `flow.mjs credits`), so an account known to be out of
// credit is not opened again until its reset time.
import {existsSync} from 'node:fs';
import path from 'node:path';
import config from '../../affiliate.config.mjs';
import {profileDir} from './browser.mjs';
import {P, readJson, writeJson} from './util.mjs';

const FILE = path.join(P.cache, 'flow-accounts.json');
const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Ho_Chi_Minh'}).format(new Date());
export const profileOf = (label) => `flow-${label}`;
/**
 * Where Flow runs (flow.browser):
 *   'auto-profile' one Chrome profile of our own (~/.affiliate-skill/profiles/<flow.profile>) holding
 *                  every Google account as /u/N/; started with a debug port, so no "Allow" popup
 *   'user-chrome'  the Chrome you have open (chrome://inspect remote debugging; Chrome asks to allow
 *                  each connection)
 *   'profiles'     one Chrome profile per account (flow-<label>)
 */
export const flowBrowser = () => config.flow.browser ?? 'user-chrome';
export const userChromeMode = () => flowBrowser() === 'user-chrome';
/** Every account in one Chrome, addressed as /u/N/ (your Chrome or the auto profile). */
export const sharedBrowserMode = () => ['user-chrome', 'auto-profile'].includes(flowBrowser());
export const autoProfile = () => config.flow.profile ?? 'auto';

export const readState = () => readJson(FILE, {});
function patch(label, change) {
  const state = readState();
  state[label] = {...(state[label] ?? {}), ...change};
  writeJson(FILE, state);
  return state[label];
}

/** Credits one clip costs: learned average, else the configured estimate. */
export const creditsPerClip = (model = null) => {
  if (model && model !== 'omni' && model !== 'keep') {
    const preset = config.flow?.models?.[model];
    const learned = readState()._meta?.costByModel?.[model];
    return learned ?? preset?.creditsPerClip ?? config.flow.creditsPerClip ?? 20;
  }
  return readState()._meta?.creditsPerClip ?? config.flow.creditsPerClip ?? 20;
};

/**
 * Credits a clip of `seconds` costs for `model`: the price Flow showed for that model/length
 * (learned by `flow.mjs durations` and before every render), else the model preset / share of usual cost.
 */
export function clipCost(seconds = config.clipSeconds, model = null) {
  if (model && model !== 'omni' && model !== 'keep') {
    const key = `${model}:${seconds}`;
    const state = readState()._meta ?? {};
    const preset = config.flow?.models?.[model];
    return state.costByModel?.[key] ?? state.costByModel?.[model] ?? preset?.creditsPerClip ?? 20;
  }
  return seconds === config.clipSeconds
    ? creditsPerClip()
    : readState()._meta?.costBySeconds?.[seconds] ?? Math.ceil((creditsPerClip() * seconds) / config.clipSeconds);
}

/** Remembers Flow's price list for a specific model: {key: credits}. */
export function learnModelCost(model, seconds, cost) {
  if (!model || !(cost > 0 && cost < 2000)) return;
  const state = readState();
  state._meta = {
    ...(state._meta ?? {}),
    costByModel: {...(state._meta?.costByModel ?? {}), [model]: cost, [`${model}:${seconds}`]: cost},
  };
  writeJson(FILE, state);
}

/** Remembers Flow's price list: {seconds: credits}. */
export function learnCostBySeconds(costs) {
  const state = readState();
  state._meta = {...(state._meta ?? {}), costBySeconds: {...(state._meta?.costBySeconds ?? {}), ...costs}};
  writeJson(FILE, state);
}

export function learnClipCost(spent) {
  if (!(spent > 0 && spent < 2000)) return;
  const state = readState();
  const prev = state._meta?.creditsPerClip;
  state._meta = {...(state._meta ?? {}), creditsPerClip: Math.round(prev ? prev * 0.6 + spent * 0.4 : spent), lastClipCost: spent};
  writeJson(FILE, state);
}

const fmtReset = (iso) => {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('vi-VN', {timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit'}).format(d);
};

/**
 * Every configured account with its live status:
 * active | cooldown | out_of_credit | needs_login | limit | disabled.
 * `credits` is the last known balance (null = unknown, e.g. after the reset time passed).
 * `cost`: credits the clip to render needs (default: a usual clip). For a cheaper, shorter clip an
 * account that ran out for usual clips counts as active again while its balance covers that cost.
 */
export function accountsStatus(cost = creditsPerClip()) {
  const state = readState();
  const now = Date.now();
  const cheaper = cost < creditsPerClip();
  return config.flow.accounts.map((a) => {
    const s = state[a.label] ?? {};
    const usedToday = s.used?.date === today() ? s.used.count : 0;
    const resetPassed = s.resetAt && Date.parse(s.resetAt) <= now;
    const credits = s.credits != null && !resetPassed ? s.credits : null;
    let status = 'active';
    let detail = '';
    if (a.enabled === false) status = 'disabled';
    else if (flowBrowser() === 'profiles' && !existsSync(profileDir(profileOf(a.label)))) [status, detail] = ['needs_login', `chạy: node scripts/flow.mjs login ${a.label}`];
    else if (flowBrowser() === 'auto-profile' && !existsSync(profileDir(autoProfile()))) [status, detail] = ['needs_login', 'chạy: node scripts/flow.mjs login (đăng nhập các tài khoản Google 1 lần)'];
    else if (s.status === 'needs_login') [status, detail] = ['needs_login', s.lastError ?? ''];
    else if (credits != null && credits < cost) [status, detail] = ['out_of_credit', `còn ${credits}, reset ${s.resetAt ? fmtReset(s.resetAt) : '?'}`];
    else if (s.status === 'out_of_credit' && !(cheaper && credits != null) && !resetPassed && (s.resetAt || s.statusDate === today())) [status, detail] = ['out_of_credit', s.resetAt ? `reset ${fmtReset(s.resetAt)}` : s.lastError ?? ''];
    else if (s.cooldownUntil && Date.parse(s.cooldownUntil) > now) [status, detail] = ['cooldown', `tới ${fmtReset(s.cooldownUntil)}`];
    else if (a.dailyLimit && usedToday >= a.dailyLimit) [status, detail] = ['limit', `đã dùng ${usedToday}/${a.dailyLimit} hôm nay`];
    return {
      ...a,
      authuser: s.authuser ?? a.authuser,
      status,
      detail,
      credits,
      creditsAt: s.creditsAt ?? null,
      resetAt: s.resetAt ?? null,
      clipsLeft: credits != null ? Math.floor(credits / cost) : null,
      usedToday,
      lastUsedAt: s.lastUsedAt ?? null,
      lastError: s.lastError ?? null,
    };
  });
}

/**
 * Next usable account, skipping `exclude` labels; null when none is available.
 * `cost`: credits the clip needs (default: a usual clip). `smallestFirst`: first use up leftovers too
 * small for a usual clip (the smallest balance that covers the cost); only when there is none, take
 * an account by the usual rotation, so a short clip does not cost a full account a usual clip.
 */
export function pickAccount(exclude = [], {cost, smallestFirst = false} = {}) {
  const usable = accountsStatus(cost).filter((a) => a.status === 'active' && !exclude.includes(a.label));
  if (!usable.length) return null;
  const byLast = (a, b) => (a.lastUsedAt ?? '').localeCompare(b.lastUsedAt ?? '');
  // Unknown credits (never read, or reset time passed) count as plenty: they get read on open.
  const creditsOf = (a) => a.credits ?? Number.MAX_SAFE_INTEGER;
  if (smallestFirst) {
    const leftovers = usable.filter((a) => a.credits != null && a.credits < creditsPerClip());
    if (leftovers.length) return leftovers.sort((a, b) => a.credits - b.credits || byLast(a, b))[0];
  }
  const sorters = {
    'most-credits': (a, b) => creditsOf(b) - creditsOf(a) || byLast(a, b),
    'least-used': (a, b) => a.usedToday - b.usedToday || byLast(a, b),
    'round-robin': byLast,
  };
  usable.sort(sorters[config.flow.rotation] ?? sorters['most-credits']);
  return usable[0];
}

/** Saves what the account panel showed: {email, credits, resetAt} (+ the /u/ index it was read on). */
export function recordPanel(label, {email, credits, resetAt, authuser}) {
  const change = {creditsAt: new Date().toISOString()};
  if (email) change.email = email;
  if (credits != null) change.credits = credits;
  if (resetAt) change.resetAt = resetAt;
  if (authuser != null) change.authuser = authuser;
  if (credits != null && credits >= creditsPerClip()) Object.assign(change, {status: 'active', statusDate: null});
  return patch(label, change);
}

export function markUsed(label) {
  const s = readState()[label] ?? {};
  const count = s.used?.date === today() ? s.used.count + 1 : 1;
  patch(label, {used: {date: today(), count}, lastUsedAt: new Date().toISOString(), status: 'active', lastError: null});
}

/** kind: out_of_credit | needs_login | cooldown */
export function markProblem(label, kind, message) {
  const change = {lastError: message, lastErrorAt: new Date().toISOString()};
  if (kind === 'cooldown') change.cooldownUntil = new Date(Date.now() + config.flow.cooldownMinutes * 60_000).toISOString();
  else Object.assign(change, {status: kind, statusDate: today()});
  patch(label, change);
}

export const resetAccount = (label) => patch(label, {status: 'active', cooldownUntil: null, lastError: null, statusDate: null});

/**
 * Pause before the next Flow generation (video or image, any account) so that two generations in
 * the shared Chrome profile are at least flow.restSecondsBetweenGenerations apart, counted from
 * when the previous one ended. Flow flags back-to-back automated generations as "unusual activity".
 * The time is kept in the state file, so separate runs (tvc.mjs then make.mjs) respect it too.
 */
export async function waitBetweenGenerations(log = console.log) {
  const [min = 0, max = min] = [].concat(config.flow.restSecondsBetweenGenerations ?? 0);
  if (!(max > 0)) return;
  const last = Date.parse(readState()._meta?.lastGenerationAt ?? '') || 0;
  const wait = last + (min + Math.random() * (max - min)) * 1000 - Date.now();
  if (wait <= 0) return;
  log(`  · nghỉ ${Math.round(wait / 1000)}s trước lượt tạo tiếp (tránh Flow coi là spam)`);
  await new Promise((r) => setTimeout(r, wait));
}

/** Marks that a Flow generation just ended (success or failure). */
export const noteGenerationEnded = () => patch('_meta', {lastGenerationAt: new Date().toISOString()});
