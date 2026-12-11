import assert from 'node:assert/strict';
import {test} from 'node:test';
import config from '../affiliate.config.mjs';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {museTailTrim, punchZoomWindows} from '../scripts/assemble.mjs';
import {FOLLOW_UP, inspectMuseTurn, museAccounts, normalizeMuseTarget, pickMuseAccount} from '../scripts/lib/muse.mjs';
import {museAttachments, museWrap} from '../scripts/lib/muse-prompt.mjs';
import {renderSfxTrack} from '../scripts/lib/sfx.mjs';
import {buildPrompts, clipCount, clipSecondsOf, durationsOf, providerOf} from '../scripts/lib/video.mjs';
import {resolveWorkerConfig} from '../scripts/worker.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';

const DIALOGUE = 'Anh em ơi, cái hộp này gọn lắm, ba khay xếp tầng để đủ đồ nghề, xách đi đâu cũng nhẹ. Xem ngay ở giỏ hàng nha!';

async function museVideo(patch = {}, characterPatch = {}) {
  const character = await testCharacter({gender: 'nam', ...characterPatch});
  const spec = {
    product: 'x', character: 'test', style: 'cinematic', provider: 'muse', duration: 10, title: 'Tiêu đề', caption: 'Caption',
    productVisual: 'Hộp đồ nghề màu cam', hashtags: ['#review'], concept: 'satin-champagne',
    clips: [{hook: 'Mở đầu', scene: 'Cảnh', action: 'Hành động', setting: 'Phòng khách', dialogue: DIALOGUE}],
    claims: [{text: 'ba khay', source: 'mô tả'}],
    ...patch,
  };
  return {
    dir: '/tmp', slug: 't', spec, character, recent: [],
    product: {slug: 'x', status: 'researched', title: 'Hộp'},
    productImage: FIXTURE_PORTRAIT, researchFile: FIXTURE_PORTRAIT, outfitImage: null,
  };
}

test('provider: script.json wins, tvc stays on flow; Muse clips are 10 s and videos 10/20/30 s', () => {
  assert.equal(providerOf({}), config.provider);
  assert.equal(providerOf({provider: 'flow'}), 'flow');
  assert.equal(providerOf({provider: 'muse'}), 'muse');
  assert.equal(providerOf({style: 'tvc'}), 'flow');
  assert.equal(providerOf({purpose: 'tvc-source'}), 'flow');
  assert.equal(clipSecondsOf({style: 'cinematic', provider: 'muse'}), 10);
  assert.equal(clipSecondsOf({style: 'cinematic', provider: 'flow'}), 15);
  assert.deepEqual(durationsOf({provider: 'muse'}), [10, 20, 30]);
  assert.equal(clipCount({style: 'cinematic', provider: 'muse', duration: 30}), 3);
  assert.equal(clipCount({style: 'cinematic', provider: 'flow', duration: 30}), 2);
});

test('muse prompt: vertical 9:16, length, attachment roles in order, spoken Vietnamese, no text in frame', async () => {
  const video = await museVideo();
  const [prompt] = buildPrompts(video);
  assert.match(prompt, /^Tạo video DỌC đúng tỉ lệ 9:16/);
  assert.match(prompt, /dài 10 giây/);
  assert.match(prompt, /ảnh 1 = chân dung nhân vật[^;]*; ảnh 2 = sản phẩm/);
  assert.match(prompt, /nói trực tiếp bằng tiếng Việt, khẩu hình khớp đúng lời thoại, giọng nam/);
  assert.match(prompt, /YÊU CẦU CỨNG: trong khung hình không có chữ/);
  assert.match(prompt, /lời thoại vẫn nói đủ/);
  assert.doesNotMatch(prompt, /VISUAL CONSISTENCY/); // the Flow header is replaced
  assert.ok(prompt.includes(DIALOGUE));
  assert.ok(prompt.includes('CORE RULES:'));
});

test('muse prompt: a female character gets a female voice, a voice-over video has the character silent', async () => {
  const [she] = buildPrompts(await museVideo({}, {gender: 'nữ'}));
  assert.match(she, /giọng nữ/);
  const [silent] = buildPrompts(await museVideo({style: 'motion', voiceover: {enabled: true, segments: ['Anh em ơi, xem giỏ hàng nha']}}));
  assert.match(silent, /Nhân vật không nói/);
});

test('muse prompt: the character name never reaches Muse (it was printed on the product) and the face is pinned to photo 1', async () => {
  const video = await museVideo({clips: [{hook: 'Cận cảnh gương mặt Test mỉm cười', scene: 'Test ngồi ở bàn', action: 'a', setting: 's', dialogue: DIALOGUE}]}, {name: 'Test'});
  const [prompt] = buildPrompts(video);
  assert.doesNotMatch(prompt, /\bTest\b/);
  assert.match(prompt, /Cận cảnh gương mặt nhân vật mỉm cười/);
  assert.match(prompt, /Khuôn mặt, kính, kiểu tóc và độ tuổi của nhân vật phải giống hệt ảnh 1/);
});

test('museAttachments: portrait, product, outfit in that order; missing ones skipped', () => {
  assert.deepEqual(museAttachments({product: 'p.jpg', portrait: 'a.png'}).map((a) => a.key), ['portrait', 'product']);
  assert.deepEqual(museAttachments({outfit: 'o.jpg', product: 'p.jpg'}).map((a) => a.key), ['product', 'outfit']);
  assert.deepEqual(museAttachments({}), []);
  assert.match(museWrap('Phân cảnh: x', {seconds: 10, attachments: []}), /^Tạo video DỌC/);
});

test('lint with provider muse: 10 s is fine, 15 s is not, product-only styles are refused', async () => {
  assert.deepEqual(lintVideo(await museVideo()).errors, []);
  assert.ok(lintVideo(await museVideo({duration: 15})).errors.some((e) => /duration phải là một trong 10, 20, 30/.test(e)));
  assert.ok(lintVideo(await museVideo({style: 'tvc', voiceover: {enabled: true, segments: ['Xem giỏ hàng nha']}})).errors.some((e) => /chỉ dùng cho video có nhân vật|chỉ quay sản phẩm/.test(e)));
  assert.ok(lintVideo(await museVideo({provider: 'khac'})).errors.some((e) => /provider phải là flow hoặc muse/.test(e)));
});

test('lint with provider flow still wants 15/30 s', async () => {
  const video = await museVideo({provider: 'flow', duration: 10});
  assert.ok(lintVideo(video).errors.some((e) => /duration phải là một trong 15, 30/.test(e)));
});

test('inspectMuseTurn recognizes Generating/🎬 states and strips You: echoes', () => {
  const anchor = 'Không hỏi lại, tạo ngay.';
  const pageGenerating = `Header | You: | Prompt ... ${anchor} | You: | ${FOLLOW_UP} | 🎬 | Generating video...`;
  assert.deepEqual(inspectMuseTurn(pageGenerating, anchor), {generating: true, reply: ''});
  const pageEchoOnly = `Header | You: | Prompt ... ${anchor} | You: | ${FOLLOW_UP} | 👍 | Message`;
  assert.equal(inspectMuseTurn(pageEchoOnly, FOLLOW_UP.slice(-35)).reply, '');
  const pageQuestion = `Header | You: | Prompt ... ${anchor} | Bạn muốn tạo video theo phong cách nào và thời lượng bao lâu?`;
  const q = inspectMuseTurn(pageQuestion, anchor);
  assert.equal(q.generating, false);
  assert.match(q.reply, /phong cách nào/);
});

test('muse prompt includes character faceLock and raw-footage anti-UI-icon rule', async () => {
  const [prompt] = buildPrompts(await museVideo({}, {faceLock: 'Nhân vật LUÔN đeo đúng cặp kính gọng vuông màu đen.'}));
  assert.match(prompt, /LUÔN đeo đúng cặp kính gọng vuông màu đen/);
  assert.match(prompt, /TUYỆT ĐỐI KHÔNG vẽ icon giỏ hàng/);
  assert.match(prompt, /KIỂU QUAY: /);
  assert.match(prompt, /MỘT cú quay liền/);
  assert.doesNotMatch(prompt, /chuyên nghiệp|điện ảnh|lưu ý|ai nên mua/i);
});

test('punchZoomWindows picks mid-clip windows and avoids CTA/B-roll ranges', () => {
  const wins = punchZoomWindows(20, [0, 10], {bannerEnd: 2.9, avoid: [{start: 14.5, end: 19.2}]});
  assert.equal(wins.length, 2);
  assert.ok(wins[0].start >= 3.0 && wins[0].end <= 6.5);
  assert.ok(wins[1].start >= 11.8 && wins[1].end <= 14.5);
});

test('muse multi-account: normalizeMuseTarget, auto-discovery of muse-* profiles, least-used rotation and failover', () => {
  assert.deepEqual(normalizeMuseTarget(), {label: 'muse-1', profile: config.muse.profile});
  assert.deepEqual(normalizeMuseTarget('2'), {label: 'muse-2', profile: 'muse-2'});
  assert.deepEqual(normalizeMuseTarget('muse-2'), {label: 'muse-2', profile: 'muse-2'});
  assert.deepEqual(normalizeMuseTarget('phu'), {label: 'muse-phu', profile: 'muse-phu'});

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'muse-prof-'));
  try {
    mkdirSync(path.join(tmp, 'auto'));
    mkdirSync(path.join(tmp, 'muse-2'));
    mkdirSync(path.join(tmp, 'muse-3'));
    mkdirSync(path.join(tmp, 'flow-other'));
    const discovered = museAccounts({configured: [], profilesDir: tmp, defaultProfile: 'auto'});
    assert.deepEqual(discovered.map((a) => [a.label, a.profile]), [['muse-1', 'auto'], ['muse-2', 'muse-2'], ['muse-3', 'muse-3']]);

    const now = Date.now();
    const day = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Ho_Chi_Minh'}).format(new Date(now));
    // Least-used today wins; cooled-down / needs_login accounts are skipped automatically.
    const state = {
      'muse-1': {day, usedToday: 2, lastUsedAt: now - 5000, status: 'ready'},
      'muse-2': {day, usedToday: 0, lastUsedAt: 0, status: 'ready'},
      'muse-3': {day, usedToday: 0, status: 'limit', cooldownUntil: now + 60_000},
    };
    assert.equal(pickMuseAccount([], {accounts: discovered, state, now, cacheDir: tmp})?.label, 'muse-2');
    assert.equal(pickMuseAccount(['muse-2'], {accounts: discovered, state, now, cacheDir: tmp})?.label, 'muse-1');
    assert.equal(pickMuseAccount(['muse-1', 'muse-2'], {accounts: discovered, state, now, cacheDir: tmp}), null);

    // Parallel busy-account avoidance: simulate another live process (ppid) holding muse-account-muse-2.lock.
    const cacheDir = mkdtempSync(path.join(os.tmpdir(), 'muse-cache-'));
    try {
      const otherPid = process.ppid || 1;
      writeFileSync(path.join(cacheDir, 'muse-account-muse-2.lock'), JSON.stringify({pid: otherPid, at: now}));
      // Even though muse-2 has fewer usedToday (0 vs 2), busy avoidance picks free muse-1 first.
      assert.equal(pickMuseAccount([], {accounts: discovered, state, now, cacheDir})?.label, 'muse-1');
      // Soft preferredLabel skips busy muse-2 and falls back to free muse-1; strictPreferred keeps muse-2.
      assert.equal(pickMuseAccount([], {accounts: discovered, state, now, cacheDir, preferredLabel: 'muse-2'})?.label, 'muse-1');
      assert.equal(pickMuseAccount([], {accounts: discovered, state, now, cacheDir, preferredLabel: 'muse-2', strictPreferred: true})?.label, 'muse-2');
      // Dead PID lock is ignored automatically.
      writeFileSync(path.join(cacheDir, 'muse-account-muse-2.lock'), JSON.stringify({pid: 99999999, at: now}));
      assert.equal(pickMuseAccount([], {accounts: discovered, state, now, cacheDir})?.label, 'muse-2');
    } finally {
      rmSync(cacheDir, {recursive: true, force: true});
    }

    // Worker concurrency parsing: default 1, explicit --concurrency 2, env WORKER_CONCURRENCY=auto.
    assert.equal(resolveWorkerConfig({argv: [], env: {}}).concurrency, 1);
    assert.equal(resolveWorkerConfig({argv: ['--concurrency', '2'], env: {}}).concurrency, 2);
    assert.ok(resolveWorkerConfig({argv: [], env: {WORKER_CONCURRENCY: 'auto'}}).concurrency >= 1);
  } finally {
    rmSync(tmp, {recursive: true, force: true});
  }
});

test('renderSfxTrack synthesizes a valid RIFF PCM wav file for UI accents', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'sfx-test-'));
  try {
    const out = renderSfxTrack([{kind: 'hook', at: 0.1}, {kind: 'spotlight', at: 3.1}, {kind: 'transition', at: 10}, {kind: 'cta', at: 15}], 20, path.join(tmp, 'sfx.wav'));
    assert.ok(out && statSync(out).size > 48000 * 2 * 19);
  } finally {
    rmSync(tmp, {recursive: true, force: true});
  }
});

test('museTailTrim trims fixed tail without dialogue.json and speech-aligned tail with Whisper timing', () => {
  assert.equal(config.muse.trimEndSeconds, 0.45);
  const spec = {provider: 'muse', style: 'cinematic', duration: 20};

  // Fallback fixed trim when audio/dialogue.json is absent.
  const fixed = museTailTrim(spec, {n: 2, clipSeconds: 10, dialogue: null});
  assert.deepEqual(fixed, {trimmed: true, cutSeconds: 0.45, lastClipDuration: 9.55, total: 19.55, fadeOut: 0.08, reason: 'fixed'});

  // Whisper timing with > 0.4 s trailing silence: trims to lastWordEnd + 0.25 s.
  const bySpeech = museTailTrim(spec, {
    n: 2, clipSeconds: 10,
    dialogue: {clips: [{clip: 1, scriptEnd: 9.7, speechEnd: 9.7}, {clip: 2, scriptEnd: 9.0, speechEnd: 9.0}]},
  });
  assert.deepEqual(bySpeech, {trimmed: true, cutSeconds: 0.75, lastClipDuration: 9.25, total: 19.25, fadeOut: 0.08, reason: 'speech'});

  // Whisper timing with long silence: cut is capped at 1.5 s.
  const capped = museTailTrim(spec, {
    n: 2, clipSeconds: 10,
    dialogue: {clips: [{clip: 1, scriptEnd: 9.6}, {clip: 2, scriptEnd: 7.2}]},
  });
  assert.deepEqual(capped, {trimmed: true, cutSeconds: 1.5, lastClipDuration: 8.5, total: 18.5, fadeOut: 0.08, reason: 'speech'});

  // Whisper timing when speech runs to 9.7 s (tail <= 0.4 s): never clips speech.
  const fullSpeech = museTailTrim(spec, {
    n: 2, clipSeconds: 10,
    dialogue: {clips: [{clip: 1, scriptEnd: 9.8}, {clip: 2, scriptEnd: 9.7}]},
  });
  assert.equal(fullSpeech.trimmed, false);
  assert.equal(fullSpeech.total, 20);
  assert.equal(fullSpeech.reason, 'speech-full');

  // Fallback to dialogue.words when clips[] lacks scriptEnd/speechEnd.
  const fromWords = museTailTrim(spec, {
    n: 2, clipSeconds: 10,
    dialogue: {words: [{text: 'xem', start: 18.2, end: 18.5}, {text: 'nhé', start: 18.6, end: 18.9}]},
  });
  assert.deepEqual(fromWords, {trimmed: true, cutSeconds: 0.85, lastClipDuration: 9.15, total: 19.15, fadeOut: 0.08, reason: 'speech'});

  // Disabled via script.json trimEndSeconds: 0, or non-muse / trimToSpeech / voiceover videos.
  assert.equal(museTailTrim({...spec, trimEndSeconds: 0}, {n: 2, clipSeconds: 10, dialogue: null}).trimmed, false);
  assert.equal(museTailTrim({...spec, trimEndSeconds: 0}, {n: 2, clipSeconds: 10, dialogue: {clips: [{clip: 1, scriptEnd: 9.5}, {clip: 2, scriptEnd: 8.5}]}}).trimmed, false);
  assert.equal(museTailTrim({provider: 'flow', style: 'cinematic', duration: 30}, {n: 2, clipSeconds: 15}).trimmed, false);
  assert.equal(museTailTrim({provider: 'muse', style: 'chot_don', duration: 30}, {n: 3, clipSeconds: 10}).trimmed, false);
  assert.equal(museTailTrim({provider: 'muse', style: 'motion', duration: 20}, {n: 2, clipSeconds: 10}).trimmed, false);
});
