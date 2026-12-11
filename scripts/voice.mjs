// Tạo giọng đọc SaydiVoice cho video có lồng tiếng (style trong voice.config.mjs → voiceoverStyles).
//
//   node scripts/voice.mjs <video> [--force]
//       voiceover.segments → audio/voice.mp3 + audio/voice.json (mốc thời gian để làm phụ đề).
//       Đoạn "[cười]", "[cạch]"… chèn hiệu ứng trong assets/sfx/. Giọng đã tạo được cache theo
//       nội dung (đổi chữ mới tốn ký tự SaydiVoice); đổi tốc độ không tốn thêm.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import voiceConfig from '../voice.config.mjs';
import {atempo, duration, ffmpeg} from './lib/media.mjs';
import {speak} from './lib/saydi.mjs';
import {P, main, parseArgs, runDir, writeJson} from './lib/util.mjs';
import {loadVideo, presenterOf, isFaceless, usesVoiceover} from './lib/video.mjs';
import {pickPoolVoice, poolOfVoice as poolOfVoiceName, speedForVoice} from './lib/voices.mjs';

const GAP = 0.12; // seconds between segments
const LEAD = 0.15; // voice starts after the first frames

export function pickVoice(video) {
  const {spec, character} = video;
  // Faceless presenters (hands / faceless / product) without a chosen voice: one from the pools (new-video.mjs normally writes it).
  const pooled = !spec.voiceover?.voice && isFaceless(spec) ? pickPoolVoice({reviewFormat: spec.reviewFormat, recentVoices: []}) : null;
  return spec.voiceover?.voice ?? pooled ?? voiceConfig.byStyle?.[spec.style] ?? character?.voice?.[spec.style] ?? character?.voice?.default ?? 'vi-adam';
}

function sfxFile(marker, seed) {
  const prefix = voiceConfig.sfx?.[marker];
  const dir = path.join(P.assets, 'sfx');
  if (!prefix || !existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => f.startsWith(prefix) && /\.(mp3|wav|m4a)$/i.test(f)).sort();
  if (!files.length) return null;
  return path.join(dir, files[seed % files.length]);
}

/** Returns {file, json} or null when the video has no SaydiVoice narration. */
export async function makeVoice(arg, {force = false, dryRun = false} = {}) {
  const video = await loadVideo(arg);
  const {spec} = video;
  if (!usesVoiceover(spec)) return null;
  const segments = spec.voiceover?.segments ?? [];
  if (!segments.length) throw new Error('voiceover.segments trống');
  const voice = pickVoice(video);
  if (dryRun) {
    // Nothing is sent to SaydiVoice: show what would be used.
    const chars = segments.filter((t) => !/^\[[^\]]+\]$/.test(t.trim())).join(' ').replace(/\[[^\]]+\]/g, ' ').replace(/\s+/g, ' ').trim().length;
    console.log(`Giọng ${voice} (nhóm ${poolOfVoiceName(voice) ?? 'không thuộc nhóm nào'}), tốc độ gốc ${speedForVoice(voice, spec.style)}x, khoảng ${chars} ký tự (chưa gọi SaydiVoice).`);
    return {dryRun: true, voice, chars};
  }
  const audioDir = path.join(video.dir, 'audio');
  mkdirSync(audioDir, {recursive: true});
  const tmp = runDir();
  const seed = [...video.slug].reduce((s, c) => s + c.charCodeAt(0), 0);

  // 1. Raw pieces: TTS per spoken segment (cached by text+voice), SFX for markers.
  const pieces = [];
  let chars = 0;
  for (const [i, seg] of segments.entries()) {
    const text = seg.trim();
    if (/^\[[^\]]+\]$/.test(text)) {
      const file = sfxFile(text, seed + i);
      if (file) pieces.push({kind: 'sfx', file, text: ''});
      else console.log(`  ⚠ chưa có file hiệu ứng cho ${text} trong assets/sfx/ (bỏ qua)`);
      continue;
    }
    const clean = text.replace(/\[[^\]]+\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const hash = createHash('sha1').update(`${voice}|${clean}`).digest('hex').slice(0, 12);
    const file = path.join(audioDir, `tts-${hash}.mp3`);
    if (!existsSync(file) || force) {
      const res = await speak(clean, voice);
      writeFileSync(file, res.audio);
      chars += res.chars;
      console.log(`  🎙 ${voice}: "${clean.slice(0, 50)}${clean.length > 50 ? '…' : ''}" (${res.chars} ký tự)`);
    }
    pieces.push({kind: 'tts', file, text: clean});
  }

  // 2. Fit to the video: speed up within maxSpeed so narration ends before the last 0.4 s.
  const target = (spec.duration ?? config.duration) - LEAD - 0.4;
  const rawDur = [];
  for (const p of pieces) rawDur.push(await duration(p.file));
  const ttsTotal = pieces.reduce((s, p, i) => s + (p.kind === 'tts' ? rawDur[i] : 0), 0);
  const fixed = pieces.reduce((s, p, i) => s + (p.kind === 'sfx' ? rawDur[i] : 0), 0) + GAP * (pieces.length - 1);
  const baseSpeed = speedForVoice(voice, spec.style);
  let speed = baseSpeed;
  if (ttsTotal / speed + fixed > target) speed = ttsTotal / Math.max(0.5, target - fixed);
  if (speed > voiceConfig.maxSpeed + 1e-6) {
    throw new Error(`Lời đọc dài ${(ttsTotal / baseSpeed + fixed).toFixed(1)}s, video chỉ ${spec.duration}s (cần tốc độ ${speed.toFixed(2)}x > maxSpeed ${voiceConfig.maxSpeed}). Viết voiceover ngắn lại.`);
  }

  // 3. Process pieces (trim edge silence, tempo), then concat with gaps; record timings.
  const timeline = [];
  const parts = [];
  let t = LEAD;
  for (const [i, p] of pieces.entries()) {
    const out = path.join(tmp, `piece-${i}.wav`);
    const filters = p.kind === 'tts'
      ? `silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,${atempo(speed)}`
      : 'anull';
    await ffmpeg(['-i', p.file, '-af', `${filters},aresample=48000`, '-ac', '2', out], {label: 'xử lý giọng'});
    const d = await duration(out);
    if (p.kind === 'tts') timeline.push({text: p.text, start: Number(t.toFixed(2)), end: Number((t + d).toFixed(2))});
    parts.push(out);
    t += d + GAP;
  }
  const listFile = path.join(tmp, 'voice-list.txt');
  const gapFile = path.join(tmp, 'gap.wav');
  const leadFile = path.join(tmp, 'lead.wav');
  await ffmpeg(['-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo`, '-t', String(GAP), gapFile]);
  await ffmpeg(['-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo`, '-t', String(LEAD), leadFile]);
  const seq = [leadFile, ...parts.flatMap((p, i) => (i ? [gapFile, p] : [p]))];
  writeFileSync(listFile, seq.map((f) => `file '${f}'`).join('\n'));
  const voiceFile = path.join(audioDir, 'voice.mp3');
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', listFile, '-c:a', 'libmp3lame', '-b:a', '192k', voiceFile], {label: 'ghép giọng'});
  const json = {voice, speed: Number(speed.toFixed(3)), duration: Number((await duration(voiceFile)).toFixed(2)), segments: timeline, chars};
  writeJson(path.join(audioDir, 'voice.json'), json);
  console.log(`✔ giọng ${voice} ${json.duration}s (tốc độ ${json.speed}x${chars ? `, tốn ${chars} ký tự` : ', dùng cache'})`);
  return {file: voiceFile, json};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(async () => {
    const {flags, positional} = parseArgs(process.argv.slice(2));
    const r = await makeVoice(positional[0], {force: Boolean(flags.force), dryRun: Boolean(flags['dry-run'])});
    if (!r) console.log('Video này không lồng giọng SaydiVoice (nhân vật nói trong clip Flow).');
  });
}
