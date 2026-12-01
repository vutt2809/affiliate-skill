import assert from 'node:assert/strict';
import {test} from 'node:test';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {museAttachments, museWrap} from '../scripts/lib/muse-prompt.mjs';
import {buildPrompts, clipCount, clipSecondsOf, durationsOf, providerOf} from '../scripts/lib/video.mjs';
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

test('provider: script.json wins, default is flow; Muse clips are 10 s and videos 10/20/30 s', () => {
  assert.equal(providerOf({}), 'flow');
  assert.equal(providerOf({provider: 'muse'}), 'muse');
  assert.equal(clipSecondsOf({style: 'cinematic', provider: 'muse'}), 10);
  assert.equal(clipSecondsOf({style: 'cinematic'}), 15);
  assert.deepEqual(durationsOf({provider: 'muse'}), [10, 20, 30]);
  assert.equal(clipCount({style: 'cinematic', provider: 'muse', duration: 30}), 3);
  assert.equal(clipCount({style: 'cinematic', duration: 30}), 2);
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
