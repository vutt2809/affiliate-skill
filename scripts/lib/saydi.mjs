// SaydiVoice text-to-speech (adapted from ~/Desktop/video-auto/scripts/lib/saydi.mjs).
// Uses SAYDI_API_KEY when set, otherwise the Studio session in SAYDI_REFRESH_TOKEN, which
// rotates on every refresh. With voice.config.mjs → borrowTokenFrom, the token is read from
// that file (video-auto's .env) and every rotated token is written back to BOTH files, under a
// lock, so the two projects keep working on one free account.
import {existsSync, mkdirSync, rmSync, statSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import voiceConfig from '../../voice.config.mjs';
import {P, expandHome, loadEnv, readEnvVar, saveEnvVar, sleep} from './util.mjs';

const BASE = 'https://voice.saydi.ai/api';
const LOCK = path.join(homedir(), '.cache', 'saydi-token.lock');

loadEnv();
const borrowFile = () => {
  const f = expandHome(voiceConfig.borrowTokenFrom ?? '');
  return f && existsSync(f) ? f : null;
};

async function withLock(fn) {
  mkdirSync(path.dirname(LOCK), {recursive: true});
  for (let t = 0; ; t++) {
    try {
      mkdirSync(LOCK);
      break;
    } catch {
      // A lock older than 60 s belongs to a crashed run.
      if (existsSync(LOCK) && Date.now() - statSync(LOCK).mtimeMs > 60_000) rmSync(LOCK, {recursive: true, force: true});
      if (t > 120) throw new Error('Chờ khoá token SaydiVoice quá lâu');
      await sleep(500);
    }
  }
  try {
    return await fn();
  } finally {
    rmSync(LOCK, {recursive: true, force: true});
  }
}

/** Current refresh token: the borrowed file is authoritative (the other project may have rotated it). */
function currentRefreshToken() {
  const borrowed = borrowFile();
  return (borrowed && readEnvVar(borrowed, 'SAYDI_REFRESH_TOKEN')) || readEnvVar(P.env, 'SAYDI_REFRESH_TOKEN') || process.env.SAYDI_REFRESH_TOKEN || null;
}

function saveRotated(token) {
  process.env.SAYDI_REFRESH_TOKEN = token;
  saveEnvVar(P.env, 'SAYDI_REFRESH_TOKEN', token);
  const borrowed = borrowFile();
  if (borrowed) saveEnvVar(borrowed, 'SAYDI_REFRESH_TOKEN', token);
}

let access = {token: '', expiresAt: 0};

async function sessionToken(force = false) {
  if (!force && access.token && Date.now() < access.expiresAt - 60_000) return access.token;
  return withLock(async () => {
    const refreshToken = currentRefreshToken();
    if (!refreshToken) throw new Error('Chưa có SAYDI_API_KEY hoặc SAYDI_REFRESH_TOKEN (trong .env hoặc file borrowTokenFrom)');
    const res = await fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-OmniVoice-Client': 'web'},
      body: JSON.stringify({refresh_token: refreshToken}),
    });
    if (!res.ok) {
      throw new Error(
        `SaydiVoice refresh thất bại (HTTP ${res.status}: ${(await res.text()).slice(0, 200)}). ` +
          'Đăng nhập Studio https://voice.saydi.ai, lấy refresh token mới dán vào SAYDI_REFRESH_TOKEN trong .env' +
          (borrowFile() ? ` (và ${voiceConfig.borrowTokenFrom})` : ''),
      );
    }
    const data = await res.json();
    if (data.refresh_token) saveRotated(data.refresh_token);
    access = {token: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 1800) * 1000};
    return access.token;
  });
}

const apiKey = () => readEnvVar(P.env, 'SAYDI_API_KEY') || process.env.SAYDI_API_KEY || null;

async function request(text, voice) {
  const key = apiKey();
  if (key) {
    return fetch(`${BASE}/v1/audio/speech`, {
      method: 'POST',
      headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({model: 'tts-1-hd', voice, input: text, response_format: 'mp3'}),
    });
  }
  return fetch(`${BASE}/tts`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${await sessionToken()}`, 'Content-Type': 'application/json', 'X-OV-Feature': 'tts'},
    body: JSON.stringify({text, sample: voice, lang: 'vi', breaks: {sentence: 250, comma: 120}, output_format: 'mp3'}),
  });
}

/** Speaks `text` with SaydiVoice `voice`; returns {audio: Buffer, chars}. Retries 429/5xx/network. */
export async function speak(text, voice, tries = 4) {
  for (let attempt = 0; attempt < tries; attempt++) {
    let res;
    try {
      res = await request(text, voice);
    } catch (err) {
      if (attempt === tries - 1 || /SAYDI|refresh/.test(err.message)) throw err;
      await sleep(5000 * 2 ** attempt);
      continue;
    }
    if (res.ok) {
      const spoke = res.headers.get('X-OV-Voice');
      if (spoke && spoke !== voice) console.warn(`  ⚠ yêu cầu giọng ${voice} nhưng SaydiVoice đọc bằng ${spoke}`);
      return {audio: Buffer.from(await res.arrayBuffer()), chars: Number(res.headers.get('X-OV-Chars') || text.length)};
    }
    if (res.status === 401 && !apiKey() && attempt === 0) {
      access = {token: '', expiresAt: 0};
      continue;
    }
    if (res.status !== 429 && res.status < 500) throw new Error(`SaydiVoice HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    await sleep(Math.max(1, Number(res.headers.get('Retry-After') || '5')) * 1000 * 2 ** attempt);
  }
  throw new Error('SaydiVoice lỗi sau nhiều lần thử');
}

/** Voice ids SaydiVoice offers now (public endpoint), or null when offline. */
export async function listVoiceIds() {
  try {
    const res = await fetch(`${BASE}/samples?limit=500`);
    if (!res.ok) return null;
    return new Set((await res.json()).map((v) => v.voice_id));
  } catch {
    return null;
  }
}
