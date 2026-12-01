// Timeline helpers for assemble.mjs: trimming each clip to its speech (style chot_don) and finding
// when the cart call-to-action is spoken (cart arrow). Pure functions, so they are unit-tested.
//
// Times from audio/dialogue.json are in "untrimmed video time": clip i (from 0) starts at
// i × clipSeconds. A trim plan maps such a time to the final, trimmed video.
import {fold} from './util.mjs';

const round = (x) => Number(x.toFixed(2));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * Which part of each clip is kept. `clips` = dialogue.json clips[] ({scriptStart, scriptEnd,
 * speechStart, speechEnd} in clip time) or null. With `trim`, each clip keeps `lead` seconds
 * before its first scripted word and `tail` after its last one (speech Flow made up after the
 * last line is cut too); clips without timing are kept whole.
 * Returns {segments: [{clip, from, to, offset}], total, map(t)}: map(t) = where untrimmed time t
 * lands in the final video (times inside a cut-out part snap to its edge).
 */
export function trimPlan(n, clipSeconds, clips = null, {trim = true, lead = 0.15, tail = 0.3} = {}) {
  const segments = [];
  let offset = 0;
  for (let i = 0; i < n; i++) {
    const c = clips?.[i];
    let from = 0;
    let to = clipSeconds;
    const s = c?.scriptStart ?? c?.speechStart;
    const e = c?.scriptEnd ?? c?.speechEnd;
    if (trim && s != null && e != null && e > s) {
      from = clamp(s - lead, 0, clipSeconds);
      to = clamp(e + tail, Math.min(from + 0.5, clipSeconds), clipSeconds);
    }
    segments.push({clip: i + 1, from: round(from), to: round(to), offset: round(offset)});
    offset += to - from;
  }
  const map = (t) => {
    const i = clamp(Math.floor(t / clipSeconds), 0, n - 1);
    const seg = segments[i];
    return round(seg.offset + clamp(t - i * clipSeconds, seg.from, seg.to) - seg.from);
  };
  return {segments, total: round(offset), map};
}

/**
 * When the cart call-to-action is spoken: every sentence of the dialogue that contains one of
 * `phrases` (e.g. "giỏ hàng"), as [{start, end}] in untrimmed time, each at least `minSeconds`
 * long, overlapping windows merged. `words` = dialogue.json words [{text, start, end}] (text keeps
 * the script's punctuation, which splits sentences; with `clipSeconds`, so does the end of each
 * clip). [] when no such sentence was heard.
 */
export function ctaWindows(words, phrases, {minSeconds = 2.5, clipSeconds = null} = {}) {
  const wanted = [...new Set(phrases.map((p) => fold(p).trim()).filter(Boolean))];
  const sentences = [];
  let cur = [];
  // A clip's lines end with the clip even without a full stop (`clipSeconds`: words are in untrimmed time).
  const clipOf = (w) => (clipSeconds && w.start != null ? Math.floor(w.start / clipSeconds) : null);
  for (const w of words ?? []) {
    const prev = cur.findLast((x) => x.start != null);
    if (prev && clipOf(w) != null && clipOf(w) !== clipOf(prev)) sentences.push(cur), (cur = []);
    cur.push(w);
    if (/[.!?…]["”')]*$/.test(w.text)) sentences.push(cur), (cur = []);
  }
  if (cur.length) sentences.push(cur);
  const out = [];
  for (const sentence of sentences) {
    const text = ` ${fold(sentence.map((w) => w.text).join(' '))} `;
    if (!wanted.some((p) => text.includes(` ${p} `))) continue;
    const timed = sentence.filter((w) => w.start != null);
    if (!timed.length) continue;
    const start = Math.max(0, timed[0].start - 0.2);
    const end = Math.max(timed.at(-1).end + 0.3, start + minSeconds);
    const last = out.at(-1);
    if (last && start <= last.end) last.end = round(Math.max(last.end, end));
    else out.push({start: round(start), end: round(end)});
  }
  return out;
}

/**
 * Fits the inserts timed by speech (`timedBySpeech`) around each other and around the cart arrow,
 * on the final timeline. `inserts` = [{index, at, duration, timedBySpeech}], `avoid` = cart arrow
 * windows [{start, end}] (the presenter must be on screen while the cart sentence is spoken).
 * - An insert timed by speech that runs into an arrow window ends `avoidGap` before it starts.
 * - When an insert overlaps the next by less than `maxOverlap` seconds and one of the two is timed
 *   by speech (a phrase that runs to the clip end, the next one starting at the join), the earlier
 *   one ends `gap` before the next starts. Larger overlaps are left for the caller to reject.
 * An insert that would be shorter than `minSeconds` after trimming is dropped.
 * Returns {inserts: kept copies sorted by `at`, notes: [{index, action: 'trim'|'drop', reason, from, to}]}.
 */
export function fitInserts(inserts, avoid = [], {gap = 0.05, avoidGap = 0.15, maxOverlap = 0.5, minSeconds = 1.2} = {}) {
  const notes = [];
  // Returns false when the insert is dropped.
  const shorten = (x, end, reason) => {
    const duration = round(end - x.at);
    if (duration < minSeconds) {
      notes.push({index: x.index, action: 'drop', reason, from: x.duration, to: Math.max(0, duration)});
      return false;
    }
    notes.push({index: x.index, action: 'trim', reason, from: x.duration, to: duration});
    x.duration = duration;
    return true;
  };

  const sorted = inserts.map((x) => ({...x})).sort((a, b) => a.at - b.at);
  const clear = sorted.filter((x) => {
    if (!x.timedBySpeech) return true;
    for (const w of avoid) {
      const stop = w.start - avoidGap;
      if (x.at < w.end && x.at + x.duration > stop && !shorten(x, stop, 'arrow')) return false;
    }
    return true;
  });

  const kept = [];
  for (const x of clear) {
    const prev = kept.at(-1);
    const overlap = prev ? prev.at + prev.duration - x.at : 0;
    if (overlap > 0 && overlap < maxOverlap && (prev.timedBySpeech || x.timedBySpeech) && !shorten(prev, x.at - gap, 'overlap')) kept.pop();
    kept.push(x);
  }
  return {inserts: kept, notes};
}
