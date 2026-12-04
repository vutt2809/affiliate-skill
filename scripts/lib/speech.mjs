// What the character really says in a Flow clip, compared with the script.
//
// Flow voices the dialogue itself, at its own pace: it may finish early and fill the rest of the
// clip with garbled repeats, say a phrase twice, or drop a sentence. The clip's audio is transcribed
// on this machine (faster-whisper through `uv`, scripts/transcribe.py) and aligned word by word with
// script.json, which gives: the faults (extra / missing speech), and when each scripted word is
// spoken (for subtitles and for placing the TVC insert on a phrase).
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, statSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import config from '../../affiliate.config.mjs';
import {chunkText} from './captions.mjs';
import {ffmpeg} from './media.mjs';
import {ROOT, fold, readJson, runDir} from './util.mjs';

const exec = promisify(execFile);
const cfg = () => config.speech ?? {};

/** Model files live outside the repo, next to the Chrome profiles. */
const modelDir = () => path.join(homedir(), '.affiliate-skill', 'models');

/**
 * Finds `uv` even in non-interactive shells (e.g. `wsl --exec`, cron, IDE runners) where
 * `~/.local/bin` or `~/.cargo/bin` is not in PATH. Returns the absolute path, or `'uv'` as fallback.
 */
export function findUv(env = process.env) {
  if (env.UV_BIN && existsSync(env.UV_BIN)) return env.UV_BIN;
  const bin = process.platform === 'win32' ? 'uv.exe' : 'uv';
  const dirs = [
    ...(env.PATH ?? '').split(path.delimiter).filter(Boolean),
    path.join(homedir(), '.local', 'bin'),
    path.join(homedir(), '.cargo', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  for (const d of dirs) {
    const candidate = path.join(d, bin);
    if (existsSync(candidate)) return candidate;
  }
  return 'uv';
}

/**
 * Transcribes the audio of a video file. Returns {model, text, words: [{word, start, end}]}, or
 * null when the transcriber cannot run on this machine (no `uv`): callers then skip the check.
 */
export async function transcribe(file, {log = console.log} = {}) {
  const wav = path.join(runDir(), `speech-${path.basename(file, path.extname(file))}-${Date.now()}.wav`);
  await ffmpeg(['-i', file, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], {label: 'tách tiếng'});
  mkdirSync(modelDir(), {recursive: true});
  const uvBin = findUv();
  const uvDir = path.isAbsolute(uvBin) ? path.dirname(uvBin) : '';
  const childPath = uvDir ? `${uvDir}${path.delimiter}${process.env.PATH ?? ''}` : process.env.PATH;
  const args = ['run', '--quiet', '--no-project', '--with', `faster-whisper==${cfg().fasterWhisper ?? '1.2.1'}`, 'python', path.join(ROOT, 'scripts', 'transcribe.py'), wav, cfg().model ?? 'small', 'vi'];
  try {
    const {stdout} = await exec(uvBin, args, {maxBuffer: 16 * 1024 * 1024, timeout: 15 * 60_000, env: {...process.env, PATH: childPath, HF_HOME: modelDir()}});
    return JSON.parse(stdout);
  } catch (err) {
    if (err.code === 'ENOENT') {
      log('  ⚠ không soát được lời thoại: máy chưa có `uv` (https://docs.astral.sh/uv/). Bỏ qua bước soát.');
      return null;
    }
    throw new Error(`chép lời lỗi: ${(err.stderr || err.message).toString().trim().split('\n').slice(-3).join(' | ')}`);
  }
}

// Split on whitespace AND hyphens inside compound words ("xen-ti-mét", "mi-li-lít") so each syllable
// aligns 1-to-1 with ASR words ("6cm" → "sáu xen ti mét").
const tokens = (text) => String(text).split(/[\s-]+/).map((w) => ({text: w, key: fold(w).replace(/\s+/g, '')})).filter((w) => w.key);

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let prev = Array.from({length: b.length + 1}, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = row;
  }
  return prev[b.length];
}

/** Same word once tones are dropped, or one letter apart (the transcriber mishears "tênh" as "tên"). */
const sameWord = (a, b) => a === b || (Math.min(a.length, b.length) >= 2 && editDistance(a, b) <= 1);

const DIGIT = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

/** 0–999 in words, the way it is spoken ("một trăm linh năm", "hai mươi mốt", "mười lăm"). */
function under1000(n, full = false) {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const out = [];
  if (h || full) out.push(DIGIT[h], 'trăm');
  if (t === 0 && u && (h || full)) out.push('linh', DIGIT[u]);
  else if (t === 1) out.push('mười', ...(u ? [u === 5 ? 'lăm' : DIGIT[u]] : []));
  else if (t > 1) out.push(DIGIT[t], 'mươi', ...(u ? [u === 1 ? 'mốt' : u === 5 ? 'lăm' : DIGIT[u]] : []));
  else if (!h && !full) out.push(DIGIT[u]);
  return out;
}

/** A whole number in Vietnamese words: 112 → "một trăm mười hai", 11000 → "mười một nghìn". */
export function numberWords(n) {
  if (!Number.isFinite(n) || n < 0 || n >= 1e12) return null;
  if (n === 0) return ['không'];
  const groups = [];
  for (let x = Math.floor(n); x > 0; x = Math.floor(x / 1000)) groups.unshift(x % 1000);
  const units = ['tỷ', 'triệu', 'nghìn', ''].slice(-groups.length);
  const out = [];
  groups.forEach((g, i) => {
    if (!g) return;
    out.push(...under1000(g, i > 0 && out.length > 0), ...(units[i] ? [units[i]] : []));
  });
  return out;
}

const UNIT_WORDS = {
  g: ['gam'], gr: ['gam'], gam: ['gam'], mg: ['mi', 'li', 'gam'], kg: ['ki', 'lô', 'gam'],
  k: ['ca'], h: ['giờ'], '%': ['phần', 'trăm'],
  ml: ['mi', 'li', 'lít'], l: ['lít'],
  m: ['mét'], cm: ['xen', 'ti', 'mét'], mm: ['mi', 'li', 'mét'],
  đ: ['đồng'], vnd: ['đồng'],
};

/**
 * The transcriber writes numbers as digits ("112g", "11.000", "1-2", "100K") while scripts spell
 * them out: rewrite each such heard word as the spoken words, sharing its time span.
 */
export function spellNumbers(heard) {
  const out = [];
  for (const w of heard) {
    const raw = String(w.word).trim();
    const parts = raw.split(/[-–]/).filter(Boolean);
    const spoken = [];
    let ok = parts.length > 0;
    for (const part of parts) {
      const m = part.match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?([a-zA-ZđĐ%]*)([.,!?…]*)$/);
      const words = m && numberWords(Number(m[1].replace(/\./g, '')));
      if (!words) {
        ok = false;
        break;
      }
      spoken.push(...words, ...(m[2] ? ['phẩy', ...m[2].split('').map((d) => DIGIT[Number(d)])] : []), ...(UNIT_WORDS[m[3].toLowerCase()] ?? (m[3] ? [m[3]] : [])));
      if (m[4]) spoken[spoken.length - 1] += m[4];
    }
    if (!ok) {
      out.push(w);
      continue;
    }
    const step = (w.end - w.start) / spoken.length;
    spoken.forEach((word, i) => out.push({word, start: Number((w.start + i * step).toFixed(2)), end: Number((w.start + (i + 1) * step).toFixed(2))}));
  }
  return out;
}

/**
 * Aligns the scripted dialogue with the transcribed words (global alignment, edit costs 1).
 * Returns {script: [{text, start, end}] (start/end null when the word was not heard),
 *          extra: [[asrIndex…]…] runs of heard words that are not in the script,
 *          missing: [[scriptIndex…]…] runs of scripted words that were not heard,
 *          changed: [[{script, heard}…]…] runs of scripted words heard as something else,
 *          matched: share of scripted words heard}.
 */
export function alignDialogue(dialogue, heard) {
  const s = tokens(dialogue);
  const h = spellNumbers(heard).map((w) => ({...w, key: fold(w.word).replace(/\s+/g, '')})).filter((w) => w.key);
  const n = s.length;
  const m = h.length;
  const cost = Array.from({length: n + 1}, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++) cost[i][0] = i;
  for (let j = 1; j <= m; j++) cost[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      cost[i][j] = Math.min(cost[i - 1][j - 1] + (sameWord(s[i - 1].key, h[j - 1].key) ? 0 : 1), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
    }
  }
  const script = s.map((w) => ({text: w.text, start: null, end: null}));
  const extraIdx = [];
  const missingIdx = [];
  const changedIdx = [];
  const heardFor = new Map(); // script index → heard index, for words said differently
  let hits = 0;
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const same = i > 0 && j > 0 && sameWord(s[i - 1].key, h[j - 1].key);
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + (same ? 0 : 1)) {
      // A substitution still tells when the scripted word was spoken (it was misheard, not skipped).
      script[i - 1].start = h[j - 1].start;
      script[i - 1].end = h[j - 1].end;
      if (same) hits++;
      else changedIdx.push(i - 1), heardFor.set(i - 1, j - 1);
      i--;
      j--;
    } else if (j > 0 && cost[i][j] === cost[i][j - 1] + 1) {
      extraIdx.push(j - 1);
      j--;
    } else {
      missingIdx.push(i - 1);
      i--;
    }
  }
  const runs = (idx) => {
    const out = [];
    for (const k of idx.sort((a, b) => a - b)) {
      if (out.length && out.at(-1).at(-1) === k - 1) out.at(-1).push(k);
      else out.push([k]);
    }
    return out;
  };
  return {
    script,
    heard: h,
    extra: runs(extraIdx),
    missing: runs(missingIdx),
    changed: runs(changedIdx).map((run) => run.map((k) => ({script: k, heard: heardFor.get(k)}))),
    matched: n ? hits / n : 1,
  };
}

/**
 * Faults of one clip's speech, from an alignment. Single stray words are transcription noise and are
 * ignored: only runs count (config speech.minExtraWords / minMissingWords).
 * → [{kind: 'extra' | 'missing' | 'changed' | 'garbled', text, start?, end?, message}]
 */
export function dialogueIssues(aligned, {minExtraWords = 2, minMissingWords = 3, minMatched = 0.6} = {}) {
  const issues = [];
  const t = (x) => x.toFixed(1);
  if (aligned.script.length && aligned.matched < minMatched) {
    issues.push({kind: 'garbled', text: aligned.heard.map((w) => w.word).join(' '), message: `lời nói khác kịch bản nhiều (chỉ khớp ${Math.round(aligned.matched * 100)}% số từ)`});
  }
  for (const run of aligned.extra) {
    if (run.length < minExtraWords) continue;
    const words = run.map((k) => aligned.heard[k]);
    const text = words.map((w) => w.word).join(' ');
    issues.push({kind: 'extra', text, start: words[0].start, end: words.at(-1).end, message: `nói thừa hoặc lặp ở giây ${t(words[0].start)}–${t(words.at(-1).end)}: "${text}"`});
  }
  for (const run of aligned.missing) {
    if (run.length < minMissingWords) continue;
    const text = run.map((k) => aligned.script[k].text).join(' ');
    issues.push({kind: 'missing', text, message: `thiếu lời thoại: "${text}"`});
  }
  // One or two words heard differently are usually the transcriber's mistakes; a longer run is not.
  for (const run of aligned.changed) {
    if (run.length < minMissingWords) continue;
    const said = run.map((p) => aligned.heard[p.heard]);
    const text = said.map((w) => w.word).join(' ');
    issues.push({kind: 'changed', text, start: said[0].start, end: said.at(-1).end, message: `nói khác kịch bản ở giây ${t(said[0].start)}–${t(said.at(-1).end)}: nghe "${text}" thay cho "${run.map((p) => aligned.script[p.script].text).join(' ')}"`});
  }
  return issues;
}

/**
 * Subtitle segments [{text, start, end}] timed by the heard words: the scripted text cut into caption
 * chunks (same cut as captions.mjs), each shown while its own words are spoken. Chunks nobody
 * said are dropped.
 */
export function timedCaptions(dialogue, scriptWords, offset = 0) {
  const out = [];
  let k = 0;
  for (const chunk of chunkText(dialogue)) {
    const count = tokens(chunk).length;
    const timed = scriptWords.slice(k, k + count).filter((w) => w.start != null);
    k += count;
    if (!timed.length) continue;
    const start = Math.max(timed[0].start + offset, out.at(-1)?.end ?? 0);
    const end = Math.max(timed.at(-1).end + offset, start + 0.3);
    out.push({text: chunk, start: Number(start.toFixed(2)), end: Number(end.toFixed(2))});
  }
  // Keep a caption up through a short breath, so subtitles do not blink between phrases.
  for (const [i, c] of out.entries()) {
    const next = out[i + 1];
    if (next && next.start - c.end <= 0.45) c.end = next.start;
  }
  return out;
}

/**
 * When a phrase of the dialogue is spoken: {start, end} in video time, or null when the phrase is
 * not in the dialogue or none of its words were heard. `words` = dialogue.json words (video time).
 */
export function phraseTiming(phrase, words) {
  const want = tokens(phrase).map((w) => w.key);
  const keys = words.map((w) => fold(w.text).replace(/\s+/g, ''));
  for (let i = 0; want.length && i + want.length <= keys.length; i++) {
    if (!want.every((k, j) => keys[i + j] === k)) continue;
    const timed = words.slice(i, i + want.length).filter((w) => w.start != null);
    if (timed.length) return {start: timed[0].start, end: timed.at(-1).end};
  }
  return null;
}

/** Whether `phrase` appears word for word in the scripted dialogue (lint, before any clip exists). */
export const phraseInDialogue = (phrase, dialogue) => {
  const want = tokens(phrase).map((w) => w.key).join(' ');
  return Boolean(want) && ` ${tokens(dialogue).map((w) => w.key).join(' ')} `.includes(` ${want} `);
};

export const speechCheckEnabled = () => cfg().check !== false;
export const dialogueFile = (videoDir) => path.join(videoDir, 'audio', 'dialogue.json');
export const clipFile = (videoDir, n) => path.join(videoDir, 'clips', `clip-${n}.mp4`);

/** Changes whenever a clip is rendered again or the scripted dialogue is edited: a check made before is then stale. */
export function dialogueKey(video) {
  const parts = (video.spec.clips ?? []).map((c, i) => {
    const file = clipFile(video.dir, i + 1);
    const st = existsSync(file) ? statSync(file) : null;
    return `${(c.dialogue ?? '').trim()}|${st ? `${st.size}:${Math.round(st.mtimeMs)}` : 'none'}`;
  });
  return createHash('sha1').update([cfg().model ?? 'small', ...parts].join('\n')).digest('hex').slice(0, 16);
}

/** audio/dialogue.json of this video when it still matches the clips and the script, else null. */
export function readDialogue(video) {
  const data = readJson(dialogueFile(video.dir));
  return data?.key && data.key === dialogueKey(video) ? data : null;
}
