// Auto-detect and enable Chrome VPN extensions (e.g. VeePN) installed inside a specific
// Chrome profile (`~/.affiliate-skill/profiles/<profile>/Default/Extensions/`).
// Profiles without a VPN extension installed are untouched (zero overhead).
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import path from 'node:path';
import {profileDir} from './browser.mjs';
import {sleep} from './util.mjs';

export const KNOWN_VPN_IDS = new Set([
  'majdfhpaihoncoakbjgbdhglocklcgno', // Free VPN for Chrome - VPN Proxy VeePN
]);

function readJsonSafe(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function resolveLocaleName(raw, verDir) {
  if (!raw || !String(raw).includes('__MSG_')) return String(raw ?? '');
  for (const lang of ['en', 'en_US', 'vi']) {
    const msgs = readJsonSafe(path.join(verDir, '_locales', lang, 'messages.json'));
    if (!msgs) continue;
    const resolved = String(raw).replace(/__MSG_([A-Za-z0-9_@]+)__/g, (_, key) => msgs[key]?.message ?? msgs[key.toLowerCase()]?.message ?? raw);
    if (!resolved.includes('__MSG_')) return resolved;
  }
  return String(raw);
}

/**
 * Scans a Chrome profile's Extensions directory for an installed VPN proxy extension
 * (prefers known VPN extensions like VeePN, otherwise any extension with `proxy` permission + popup).
 * Returns `{id, version, name, popup, popupUrl}` or `null`.
 */
export function detectVpnExtension(profile, {profilesRoot} = {}) {
  const base = profilesRoot ? path.join(profilesRoot, profile) : profileDir(profile);
  const extRoot = path.join(base, 'Default', 'Extensions');
  if (!existsSync(extRoot)) return null;

  const candidates = [];
  for (const id of readdirSync(extRoot)) {
    const extDir = path.join(extRoot, id);
    let isDir = false;
    try {
      isDir = statSync(extDir).isDirectory();
    } catch {
      continue;
    }
    if (!isDir) continue;
    const versions = readdirSync(extDir)
      .filter((v) => existsSync(path.join(extDir, v, 'manifest.json')))
      .sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
    const version = versions.at(-1);
    if (!version) continue;
    const verDir = path.join(extDir, version);
    const manifest = readJsonSafe(path.join(verDir, 'manifest.json'));
    if (!manifest) continue;
    const popup = manifest.action?.default_popup || manifest.browser_action?.default_popup || null;
    if (!popup) continue;
    const perms = Array.isArray(manifest.permissions) ? manifest.permissions : [];
    const name = resolveLocaleName(manifest.name || manifest.short_name || id, verDir);
    const known = KNOWN_VPN_IDS.has(id);
    if (known || perms.includes('proxy') || /\bvpn\b/i.test(name)) {
      candidates.push({
        id,
        version,
        name,
        popup,
        popupUrl: `chrome-extension://${id}/${popup.replace(/^\/+/, '')}`,
        known,
      });
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => Number(b.known) - Number(a.known));
  return candidates[0];
}

async function readVpnPopupState(page) {
  return page.evaluate(() => {
    const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
    const connectBtn = document.querySelector(
      'button.connect-button, button[aria-label="Connect"], button[aria-label="Disconnect"], [class*="connect-button"]',
    );
    const cls = String(connectBtn?.className || '');
    const aria = String(connectBtn?.getAttribute('aria-label') || '');
    const connected =
      /connect-button--connected/i.test(cls) ||
      /^disconnect$/i.test(aria) ||
      /\bConnection is ON\b/i.test(text) ||
      /\bVPN is ON\b/i.test(text) ||
      (/\bConnected\b/i.test(text) && !/\bDisconnected\b|\bNot connected\b|\bConnection is OFF\b/i.test(text));
    const connecting =
      /connect-button--connecting/i.test(cls) ||
      /\bConnecting\b/i.test(text);
    const ipMatch = text.match(/Your IP:\s*([0-9a-f.:]+)/i);
    const locEl = document.querySelector('[class*="location"], [class*="country"]');
    const location = (locEl?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    return {connected, connecting, ip: ipMatch?.[1] ?? null, location, text: text.slice(0, 300)};
  });
}

async function dismissVpnOverlays(page) {
  await page.evaluate(() => {
    const dismissRe = /no,\s*thanks|continue limited|maybe later|skip|close|not now/i;
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      const txt = (el.innerText || el.getAttribute('aria-label') || '').trim();
      if (dismissRe.test(txt) && el.offsetParent !== null) {
        el.click();
        return true;
      }
    }
    return false;
  }).catch(() => false);
}

/**
 * If `profile` has a Chrome VPN extension installed, opens its popup and turns it ON (waiting until
 * connected, up to `timeoutMs`). Returns `{hasVpn, connected, justConnected, extension, ip, location}`.
 * If the profile has no VPN extension, returns `{hasVpn: false, connected: false}` immediately.
 */
export async function ensureProfileVpn(browser, profile, {timeoutMs = 20_000, log = console.log, profilesRoot} = {}) {
  const ext = detectVpnExtension(profile, {profilesRoot});
  if (!ext) return {hasVpn: false, connected: false, justConnected: false};

  const page = await browser.newPage();
  try {
    await page.goto(ext.popupUrl, {waitUntil: 'domcontentloaded', timeout: 20_000});
    await sleep(1500);
    await dismissVpnOverlays(page);
    await sleep(400);

    let state = await readVpnPopupState(page);
    if (state.connected) {
      log(`  🛡 VPN [${profile}] (${ext.name}) đã bật sẵn${state.ip ? ` · IP ${state.ip}` : ''}.`);
      return {hasVpn: true, connected: true, justConnected: false, extension: ext, ip: state.ip, location: state.location};
    }

    const initialIp = state.ip;
    // Click Connect button
    const clicked = await page.evaluate(() => {
      const btn = document.querySelector(
        'button.connect-button--disconnected, button[aria-label="Connect"], button.connect-button, [class*="connect-button"]',
      );
      if (btn) {
        btn.click();
        return true;
      }
      for (const b of document.querySelectorAll('button, [role="button"]')) {
        if (/^connect$|^turn on$|^start$/i.test((b.innerText || b.getAttribute('aria-label') || '').trim())) {
          b.click();
          return true;
        }
      }
      return false;
    });
    if (!clicked) {
      log(`  ⚠ VPN [${profile}]: không tìm thấy nút Connect trong ${ext.name}, tiếp tục không bật VPN.`);
      return {hasVpn: true, connected: false, justConnected: false, extension: ext};
    }

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await sleep(1000);
      await dismissVpnOverlays(page);
      state = await readVpnPopupState(page);
      if (state.connected) {
        // Brief pause so Chrome proxy routing & IP settle cleanly before loading Muse
        if (!state.ip || state.ip === initialIp) {
          await sleep(1500);
          state = await readVpnPopupState(page);
        }
        log(`  🛡 Đã bật VPN [${profile}] (${ext.name})${state.location ? ` · ${state.location}` : ''}${state.ip ? ` · IP ${state.ip}` : ''}.`);
        return {hasVpn: true, connected: true, justConnected: true, extension: ext, ip: state.ip, location: state.location};
      }
    }

    log(`  ⚠ VPN [${profile}]: chờ quá ${Math.round(timeoutMs / 1000)}s chưa thấy trạng thái Connected (${state.text.slice(0, 80)}).`);
    return {hasVpn: true, connected: false, justConnected: false, extension: ext, ip: state.ip};
  } catch (err) {
    log(`  ⚠ VPN [${profile}]: lỗi bật extension (${err.message.split('\n')[0]}).`);
    return {hasVpn: true, connected: false, justConnected: false, extension: ext};
  } finally {
    await page.close().catch(() => {});
  }
}
