// Speech check: scripted dialogue vs. what the transcriber heard in the Flow clip. The heard words
// below are real transcriptions (Whisper small) of clips Flow rendered for the same script, with the
// transcriber's usual Vietnamese misspellings left in.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {alignDialogue, dialogueIssues, phraseInDialogue, phraseTiming, timedCaptions} from '../scripts/lib/speech.mjs';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {clipCount, clipSecondsOf, tvcInsertOf} from '../scripts/lib/video.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';
import {P} from '../scripts/lib/util.mjs';
import path from 'node:path';

const words = (line) => line.trim().split(/\s+/).map((item) => {
  const [word, start] = item.split('@');
  return {word, start: Number(start), end: Number(start) + 0.15};
});

const SCRIPT = 'Mọi người ơi, tối nào cũng ôm điện thoại, đọc sách thì ngó cặp kính này nè. Tròng kính hỗ trợ hạn chế ánh sáng xanh, gọng hợp kim mảnh, đeo lên nhẹ tênh. Có nhiều độ để chọn, còn tặng kèm hộp với khăn lau. Bấm giỏ hàng mua ngay nha!';
const HEAD = 'Mọi@0.00 người@0.46 ơi,@0.80 tối@1.20 nào@1.32 cũng@1.50 ơm@1.64 điện@1.86 thoại,@1.98 đọc@2.42 sắt@2.58 thì@2.76 ngó@2.92 cập@3.10 kính@3.26 này@3.40 nè.@3.56 Trong@4.14 kính@4.26 hỗ@4.44 trợ@4.64 hạn@4.86 chế@5.06 ánh@5.24 sáng@5.38 xanh,@5.52 gộng@6.10 hợp@6.24 kim@6.48 mảnh,@6.58 đeo@7.16 lên@7.26 nhẹ@7.40 tên.@7.60 Có@8.28 nhiều@8.36 độ@8.58 để@8.78 chọn,@8.96';
const CLEAN = words(`${HEAD} còn@9.56 tặng@9.70 kem@9.94 hộp@10.16 với@10.44 khăn@10.54 lao.@10.70 Bấm@11.44 dõi@11.66 hàng@11.86 mua@11.96 ngay@12.20 nha!@12.36`);
const REPEATED = words(`${HEAD} còn@9.56 tặng@9.70 kem@9.94 hộp,@10.16 tặng@10.44 kem@10.60 hộp@10.80 với@11.04 khăn@11.14 lao.@11.30 Bấm@12.02 dõi@12.26 hàng@12.46 mua@12.56 ngay@12.80 nha!@12.96`);

test('speech: a clean take has no faults despite misheard tones and letters', () => {
  const aligned = alignDialogue(SCRIPT, CLEAN);
  assert.deepEqual(dialogueIssues(aligned), []);
  assert.ok(aligned.matched > 0.9);
  assert.ok(aligned.script.every((w) => w.start != null), 'every scripted word is timed');
});

test('speech: a phrase said twice is reported with its time', () => {
  const issues = dialogueIssues(alignDialogue(SCRIPT, REPEATED));
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, 'extra');
  assert.match(issues[0].text, /tặng kem hộp/);
  assert.ok(issues[0].start >= 9.6 && issues[0].end <= 11.1);
});

test('speech: speech made up after the lines run out is reported', () => {
  const script = 'Tròng kính hỗ trợ hạn chế ánh sáng xanh, gọng hợp kim mảnh. Bấm giỏ hàng mua ngay nha!';
  const heard = words('Trong@4.0 kính@4.1 hỗ@4.3 trợ@4.5 hạn@4.7 chế@4.9 ánh@5.0 sáng@5.1 xanh,@5.3 gộng@5.8 hợp@5.9 kim@6.1 mảnh.@6.2 Bấm@8.3 giỏ@8.5 hàng@8.6 mua@8.8 ngay@9.0 nha.@9.2 Với@10.1 vừa@10.3 cho@10.4 trong@10.5 trở@10.7 hạn@10.9 chế@11.1 ánh@11.2 chiền@11.3 có@11.5 chế@11.6 ánh@11.7 sáng@11.8 xanh@12.0');
  const issues = dialogueIssues(alignDialogue(script, heard));
  assert.ok(issues.some((i) => i.kind === 'extra' && i.start >= 10 && /hạn chế ánh/.test(i.text)));
});

test('speech: a dropped sentence is reported; one stray word is not', () => {
  const dropped = CLEAN.filter((w) => w.start < 8.2 || w.start > 11.3); // "Có nhiều độ … khăn lau." never said
  const issues = dialogueIssues(alignDialogue(SCRIPT, dropped));
  assert.ok(issues.some((i) => i.kind === 'missing' && /nhiều độ để chọn/.test(i.text)));
  const stray = [...CLEAN.slice(0, 10), {word: 'ờ', start: 2.2, end: 2.3}, ...CLEAN.slice(10)];
  assert.deepEqual(dialogueIssues(alignDialogue(SCRIPT, stray)), []);
});

test('speech: captions follow the heard words and a phrase can be timed', () => {
  const aligned = alignDialogue(SCRIPT, CLEAN);
  const caps = timedCaptions(SCRIPT, aligned.script);
  assert.equal(caps[0].text, 'Mọi người ơi,');
  assert.equal(caps[0].start, 0);
  const blue = caps.find((c) => /ánh sáng xanh/.test(c.text));
  assert.ok(blue.start >= 4.1 && blue.end <= 6.2, JSON.stringify(blue));
  for (let i = 1; i < caps.length; i++) assert.ok(caps[i].start >= caps[i - 1].end - 1e-9, 'captions never overlap');
  const hit = phraseTiming('tròng kính hỗ trợ hạn chế ánh sáng xanh, gọng hợp kim mảnh', aligned.script);
  assert.equal(hit.start, 4.14);
  assert.ok(Math.abs(hit.end - 6.73) < 0.01);
  assert.equal(phraseTiming('không có trong lời thoại', aligned.script), null);
  assert.ok(phraseInDialogue('Gọng hợp kim mảnh', SCRIPT));
  assert.ok(!phraseInDialogue('gọng hợp kim dày', SCRIPT));
});

test('tvcInsert.on: timed from the heard words, validated against the script before any clip exists', async () => {
  const character = await testCharacter();
  const video = (tvcInsert) => ({
    dir: '/tmp', slug: 't', character, recent: [],
    spec: {
      product: 'x', character: 'test', style: 'cinematic', duration: 15, title: 'Tiêu đề', caption: 'Caption', productVisual: 'Kính gọng đen',
      concept: 'satin-champagne', clips: [{hook: 'h', scene: 's', action: 'a', setting: 'x', dialogue: SCRIPT}], claims: [{text: 'a', source: 'b'}], tvcInsert,
    },
    product: {slug: 'x', status: 'researched', title: 'Kính'},
    productImage: character.portrait,
    researchFile: FIXTURE_PORTRAIT,
  });
  const file = character.portrait; // any existing file stands in for the clip
  const aligned = alignDialogue(SCRIPT, CLEAN);
  const on = 'Tròng kính hỗ trợ hạn chế ánh sáng xanh, gọng hợp kim mảnh';

  const placed = tvcInsertOf(video({file, on, from: 7.5}), aligned.script);
  assert.equal(placed.at, 4.04);
  assert.ok(Math.abs(placed.duration - 2.79) < 0.02);
  assert.ok(placed.timedBySpeech);
  assert.equal(tvcInsertOf(video({file, on}), null).at, null, 'no timing before the clip is checked');
  assert.equal(tvcInsertOf(video({file, on, at: 6}), null).at, 6, 'at is the fallback');

  const errors = (t) => lintVideo(video(t)).errors.filter((e) => /tvcInsert/.test(e));
  assert.deepEqual(errors({file, on}), []);
  assert.ok(errors({file, on: 'câu này không có trong thoại'}).some((e) => /không có nguyên văn/.test(e)));
  assert.ok(errors({file}).some((e) => /cần `on`/.test(e)));
});

test('TVC source draft: only what Flow needs is checked; reused seconds of a clip overlap', async () => {
  const {overlaps} = await import('../scripts/lib/tvc.mjs');
  const character = await testCharacter();
  const draft = (patch = {}) => ({
    dir: '/tmp', slug: 'draft', character: null, recent: [],
    spec: {
      product: 'x', style: 'tvc', purpose: 'tvc-source', duration: 15, productVisual: 'Kính gọng đen',
      clips: [{hook: 'Kính hiện ra từ bóng tối', scene: 'Bốn cảnh ngắn', action: 'Máy quay lướt chậm', setting: 'Bàn gỗ ban đêm'}],
      shots: [{from: 0, to: 3, label: 'vệt sáng quét gọng'}], ...patch,
    },
    product: {slug: 'x', status: 'researched', title: 'Kính'},
    productImage: character.portrait,
    researchFile: FIXTURE_PORTRAIT,
  });
  // No title, caption, narration or CTA: a source clip is never posted on its own.
  assert.deepEqual(lintVideo(draft()), {errors: [], warnings: []});
  assert.ok(lintVideo(draft({clips: [{scene: 'TODO: 3–4 cảnh', action: 'a', setting: 's'}]})).errors.some((e) => /thiếu scene/.test(e)));
  assert.ok(lintVideo(draft({style: 'lifestyle'})).errors.some((e) => /style chỉ quay sản phẩm/.test(e)));
  assert.ok(lintVideo(draft({clips: [{scene: 's', action: 'hiện chữ giảm giá', setting: 'x'}]})).errors.some((e) => /chữ trong khung hình/.test(e)));
  assert.ok(lintVideo(draft({shots: []})).warnings.some((w) => /shots/.test(w)));
  // Its own short length (cheaper on Flow), always one clip.
  assert.deepEqual(lintVideo(draft({duration: 6})).errors, []);
  assert.ok(lintVideo(draft({duration: 2})).errors.some((e) => /3–15 giây/.test(e)));
  assert.equal(clipSecondsOf({purpose: 'tvc-source', duration: 6}), 6);
  assert.equal(clipCount({purpose: 'tvc-source', duration: 6}), 1);
  assert.equal(clipSecondsOf({style: 'lifestyle', provider: 'flow', duration: 30}), 15);
  assert.equal(clipCount({style: 'lifestyle', provider: 'flow', duration: 30}), 2);

  const used = {file: 'tvc/clip-1.mp4', from: 7.5, duration: 3};
  assert.ok(overlaps(used, {file: 'tvc/clip-1.mp4', from: 9, duration: 3}));
  assert.ok(!overlaps(used, {file: 'tvc/clip-1.mp4', from: 11, duration: 3}));
  assert.ok(!overlaps(used, {file: 'tvc/clip-2.mp4', from: 7.5, duration: 3}));
});

test('digits written by the transcriber are spelled out before comparing with the script', async () => {
  const {numberWords, spellNumbers, alignDialogue} = await import('../scripts/lib/speech.mjs');
  assert.equal(numberWords(112).join(' '), 'một trăm mười hai');
  assert.equal(numberWords(11000).join(' '), 'mười một nghìn');
  assert.equal(numberWords(105).join(' '), 'một trăm linh năm');
  assert.equal(numberWords(21).join(' '), 'hai mươi mốt');
  const words = spellNumbers([{word: '112g,', start: 1, end: 2}, {word: 'xin', start: 2, end: 3}]);
  assert.deepEqual(words.map((w) => w.word), ['một', 'trăm', 'mười', 'hai', 'gam,', 'xin']);
  assert.equal(words[0].start, 1);
  assert.equal(words[4].end, 2);
  const heard = [{word: 'nặng', start: 0, end: 0.3}, {word: 'có', start: 0.3, end: 0.5}, {word: '112g', start: 0.5, end: 1.4}];
  const a = alignDialogue('nặng có một trăm mười hai gam', heard);
  assert.deepEqual(a.missing, []);
  assert.equal(a.matched, 1);
  const extraUnits = spellNumbers([{word: '180gr', start: 0, end: 1}, {word: '30ml', start: 1, end: 2}, {word: '43.000đ', start: 2, end: 3}]);
  assert.deepEqual(extraUnits.map((w) => w.word), ['một', 'trăm', 'tám', 'mươi', 'gam', 'ba', 'mươi', 'mi', 'li', 'lít', 'bốn', 'mươi', 'ba', 'nghìn', 'đồng']);
});

test('findUv locates uv in ~/.local/bin even when PATH is minimal', async () => {
  const {findUv} = await import('../scripts/lib/speech.mjs');
  const found = findUv({PATH: '/usr/bin:/bin'});
  assert.ok(typeof found === 'string' && found.length > 0);
});
