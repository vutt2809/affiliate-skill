// Soát lời nhân vật nói trong clip Google Flow so với kịch bản (video thường, không lồng SaydiVoice).
//
//   node scripts/dialogue.mjs <video> [--force]
//       chép lời từng clip ngay trên máy (không tốn credit, không gửi đi đâu), so từng từ với
//       clips[].dialogue, ghi audio/dialogue.json: lỗi thoại (nói thừa / lặp, thiếu câu, nói khác
//       kịch bản) và mốc giờ từng từ. assemble.mjs dùng file này để căn phụ đề theo giờ nói thật và
//       đặt đoạn TVC (tvcInsert.on) đúng câu. make.mjs tự chạy bước này sau khi tạo clip.
//       Đã soát rồi mà clip và lời thoại không đổi thì dùng lại kết quả (--force để soát lại).
import {existsSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import {alignDialogue, clipFile, dialogueFile, dialogueIssues, dialogueKey, readDialogue, speechCheckEnabled, timedCaptions, transcribe} from './lib/speech.mjs';
import {main, parseArgs, writeJson} from './lib/util.mjs';
import {clipSecondsOf, loadVideo, styleOption, usesVoiceover} from './lib/video.mjs';

/** Seconds of silence at the start of a sales-host video before it counts as a late start. */
export const LATE_START = 0.8;

/**
 * Returns audio/dialogue.json's content {ok, issues, segments, words, …}, or null when there is
 * nothing to check (SaydiVoice narration, check switched off, transcriber not installed).
 */
export async function checkDialogue(arg, {force = false, quiet = false} = {}) {
  const video = await loadVideo(arg);
  const {spec, dir} = video;
  if (usesVoiceover(spec) || !speechCheckEnabled()) return null;
  const say = (line) => quiet || console.log(line);
  const cached = force ? null : readDialogue(video);
  if (cached) {
    say(cached.ok ? '✔ lời thoại khớp kịch bản (đã soát)' : `⚠ lời thoại có lỗi (đã soát): ${cached.issues.map((i) => i.message).join('; ')}`);
    return cached;
  }

  const opts = config.speech ?? {};
  const clips = [];
  const issues = [];
  const segments = [];
  const words = [];
  for (const [i, clip] of spec.clips.entries()) {
    const n = i + 1;
    const dialogue = (clip.dialogue ?? '').trim();
    const file = clipFile(dir, n);
    if (!existsSync(file)) throw new Error(`Thiếu clips/clip-${n}.mp4 (chạy flow.mjs render)`);
    const heard = await transcribe(file);
    if (!heard) return null;
    const offset = i * clipSecondsOf(spec);
    const aligned = alignDialogue(dialogue, heard.words);
    // A clip scripted as silent must stay silent: anything heard is Flow making speech up.
    const found = dialogue
      ? dialogueIssues(aligned, opts)
      : heard.words.length >= (opts.minExtraWords ?? 2)
        ? [{kind: 'extra', text: heard.text, start: heard.words[0].start, end: heard.words.at(-1).end, message: `clip không có lời thoại nhưng nhân vật vẫn nói: "${heard.text}"`}]
        : [];
    for (const issue of found) {
      issues.push({
        clip: n,
        ...issue,
        ...(issue.start != null ? {start: Number((issue.start + offset).toFixed(2)), end: Number((issue.end + offset).toFixed(2))} : {}),
        message: spec.clips.length > 1 ? `clip ${n}: ${issue.message}` : issue.message,
      });
    }
    segments.push(...timedCaptions(dialogue, aligned.script, offset));
    words.push(...aligned.script.map((w) => ({text: w.text, start: w.start == null ? null : Number((w.start + offset).toFixed(2)), end: w.end == null ? null : Number((w.end + offset).toFixed(2))})));
    // When the scripted lines start and end in the clip (clip time): the trim of style chot_don keeps
    // just that, which also drops speech Flow made up after the last line.
    const said = aligned.script.filter((w) => w.start != null);
    clips.push({
      clip: n,
      heard: heard.text,
      matched: Number(aligned.matched.toFixed(2)),
      speechStart: heard.words[0]?.start ?? 0,
      speechEnd: heard.words.at(-1)?.end ?? 0,
      scriptStart: said[0]?.start ?? null,
      scriptEnd: said.at(-1)?.end ?? null,
    });
  }

  const result = {key: dialogueKey(video), model: opts.model ?? 'small', checkedAt: new Date().toISOString(), ok: issues.length === 0, issues, clips, segments, words};
  mkdirSync(path.dirname(dialogueFile(dir)), {recursive: true});
  writeJson(dialogueFile(dir), result);
  if (result.ok) say(`✔ lời thoại khớp kịch bản (${clips.map((c) => `clip ${c.clip}: nói tới giây ${c.speechEnd.toFixed(1)}`).join(', ')})`);
  else for (const issue of issues) say(`  ⚠ lời thoại: ${issue.message}`);
  // Sales-host videos open on speech (the reference videos talk from 0.0 s). Not a fault: the first
  // seconds can be trimmed only between clips, so it is a hint for the next script.
  const start = clips[0]?.speechStart ?? 0;
  if (styleOption(spec, 'fastTalk', false) && start > LATE_START) say(`  ⚠ clip 1: nhân vật bắt đầu nói ở giây ${start.toFixed(1)} (nên ≤ ${LATE_START}s): hook nên là câu nói ngay, không mở bằng động tác im lặng`);
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(async () => {
    const {flags, positional} = parseArgs(process.argv.slice(2));
    const r = await checkDialogue(positional[0], {force: Boolean(flags.force)});
    if (!r) console.log('Không soát: video lồng giọng SaydiVoice, hoặc speech.check đang tắt, hoặc máy chưa có uv.');
    else for (const c of r.clips) console.log(`  clip ${c.clip} nghe được: ${c.heard}`);
  });
}
