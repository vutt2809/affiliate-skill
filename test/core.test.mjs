import assert from 'node:assert/strict';
import path from 'node:path';
import {test} from 'node:test';
import {chunkText, timeChunks} from '../scripts/lib/captions.mjs';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {atempo} from '../scripts/lib/media.mjs';
import {productIdOf} from '../scripts/lib/tiktok-shop.mjs';
import {P, fold, slugify} from '../scripts/lib/util.mjs';
import {buildPrompts} from '../scripts/lib/video.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';

test('slugify / fold handle Vietnamese', () => {
  assert.equal(slugify('Hộp Đồ Nghề Kapusi 3 tầng!'), 'hop-do-nghe-kapusi-3-tang');
  assert.equal(fold('Tốt NHẤT'), 'tot nhat');
});

test('TikTok product id from links', () => {
  assert.equal(productIdOf('https://www.tiktok.com/view/product/1729384756123456789?region=VN'), '1729384756123456789');
  assert.equal(productIdOf('https://shop.tiktok.com/x?product_id=1729384756123456789'), '1729384756123456789');
  assert.equal(productIdOf('https://vt.tiktok.com/ZSabc/'), null);
});

test('captions: chunks are short and timed inside their segment', () => {
  const chunks = chunkText('Mọi người ơi, nhìn cái hộp này đi! Ba khay xếp tầng gọn gàng xách đi đâu cũng được luôn nha');
  assert.ok(chunks.every((c) => c.split(' ').length <= 6));
  const timed = timeChunks([{text: 'một hai ba bốn năm sáu bảy tám chín mười', start: 1, end: 5}]);
  assert.equal(timed[0].start, 1);
  assert.ok(Math.abs(timed.at(-1).end - 5) < 0.02);
});

test('atempo chains outside 0.5..2', () => {
  assert.equal(atempo(1.2), 'atempo=1.2');
  assert.equal(atempo(3), 'atempo=2,atempo=1.5');
});

const ANY_FILE = FIXTURE_PORTRAIT; // existing file standing in for the product picture / research.md

async function fakeVideo(patch = {}, characterPatch = {}) {
  const character = await testCharacter(characterPatch);
  const spec = {
    product: 'x', character: 'test', style: 'cinematic', provider: 'flow', duration: 15, title: 'Tiêu đề', caption: 'Caption',
    productVisual: 'Hộp đồ nghề màu cam', hashtags: ['#review'], concept: 'satin-champagne',
    clips: [{hook: 'Mở đầu', scene: 'Cảnh', action: 'Hành động', setting: 'Phòng khách', dialogue: 'Mọi người ơi cái hộp này gọn lắm, ba khay xếp tầng để đủ cờ lê tua vít kìm búa, xách đi đâu cũng nhẹ. Xem ngay ở giỏ hàng nha!'}],
    claims: [{text: 'ba khay', source: 'mô tả'}],
    ...patch,
  };
  return {
    dir: '/tmp', slug: 't', spec, character,
    recent: [], // no recent videos: keeps lint tests independent of videos/ and lich-dang.json
    product: {slug: 'x', status: 'researched', title: 'Hộp'},
    productImage: ANY_FILE,
    researchFile: ANY_FILE,
  };
}

test('lint passes a clean script and builds prompts with CORE RULES', async () => {
  const video = await fakeVideo();
  const {errors} = lintVideo(video);
  assert.deepEqual(errors, []);
  const [prompt] = buildPrompts(video);
  assert.match(prompt, /^VISUAL CONSISTENCY ACROSS SHOTS\./);
  assert.match(prompt, /Hook \(2 giây đầu\): Mở đầu/);
  assert.match(prompt, /CORE RULES:\n1\. /);
});

test('prompt dresses the character from the chosen concept; outfit replaces only the clothes', async () => {
  const video = await fakeVideo();
  const look = video.character.concepts['satin-champagne'];
  const [prompt] = buildPrompts(video);
  for (const part of [look.outfit, look.hair, look.makeup]) assert.ok(prompt.includes(part), part);
  assert.match(prompt, /Thần thái: /);
  assert.ok(prompt.includes(video.character.body.slice(0, 40)), 'body description in the character line');
  const [own] = buildPrompts(await fakeVideo({outfit: 'mặc chính chiếc áo khoác gió màu xanh'}));
  assert.ok(own.includes('Trang phục: mặc chính chiếc áo khoác gió màu xanh.'));
  assert.ok(own.includes(look.hair) && !own.includes(look.outfit));
});

test('lint: unknown concept is an error, no concept and no outfit too', async () => {
  assert.ok(lintVideo(await fakeVideo({concept: 'khong-co'})).errors.some((e) => /concept "khong-co" không có/.test(e)));
  const bare = lintVideo(await fakeVideo({concept: undefined}));
  assert.ok(bare.errors.some((e) => /Thiếu trang phục/.test(e)));
  assert.ok(bare.warnings.some((w) => /Chưa chọn concept/.test(w)));
});

/** A product-only (tvc) script: no character, concept or outfit; narration in voiceover.segments. */
async function tvcVideo(patch = {}) {
  const video = await fakeVideo({
    style: 'tvc', provider: undefined, character: undefined, concept: undefined,
    clips: [{hook: 'Kính hiện ra từ bóng tối', scene: 'Cảnh', action: 'Kính xoay chậm', setting: 'Bàn làm việc ban đêm'}],
    voiceover: {enabled: null, voice: null, segments: ['Gọng vuông kim loại mảnh, nhẹ, đeo cả ngày vẫn êm.', 'Tròng kính hỗ trợ hạn chế ánh sáng xanh khi đọc sách và dùng máy tính, có nhiều độ để chọn.', 'Tặng kèm hộp đựng và khăn lau, xem ngay ở giỏ hàng nha!']},
    ...patch,
  });
  return {...video, productImage: video.character.portrait, character: null};
}

test('tvc: lint needs no character and the prompt has no person, portrait or outfit', async () => {
  const video = await tvcVideo();
  assert.deepEqual(lintVideo(video).errors, []);
  const [prompt] = buildPrompts(video);
  assert.match(prompt, /^VISUAL CONSISTENCY ACROSS SHOTS\./);
  assert.match(prompt, /Quảng cáo sản phẩm, không có người\. Sản phẩm: Hộp đồ nghề màu cam\./);
  assert.match(prompt, /Không có người, khuôn mặt hay bàn tay/);
  assert.match(prompt, /Âm thanh: Không có lời thoại/);
  assert.doesNotMatch(prompt, /Nhân vật|Trang phục|Kiểu tóc|chân dung|Thần thái|khớp môi|Chuyển động môi/);
});

test('tvc: narration is required, leftover character fields only warn', async () => {
  assert.ok(lintVideo(await tvcVideo({voiceover: {enabled: false, segments: []}})).errors.some((e) => /phải lồng giọng/.test(e)));
  assert.ok(lintVideo(await tvcVideo({voiceover: {segments: []}})).errors.some((e) => /cần voiceover\.segments/.test(e)));
  const leftover = lintVideo(await tvcVideo({character: 'test', concept: 'satin-champagne'}));
  assert.deepEqual(leftover.errors, []);
  assert.ok(leftover.warnings.some((w) => /chỉ quay sản phẩm/.test(w)));
});

test('tvcInsert: needs the product TVC clip and must sit inside a character video', async () => {
  const video = await fakeVideo();
  const file = video.character.portrait; // any existing file stands in for the clip
  assert.deepEqual(lintVideo(await fakeVideo({tvcInsert: {file, at: 6, duration: 3, from: 7.5}})).errors, []);
  assert.ok(lintVideo(await fakeVideo({tvcInsert: {at: 6, duration: 3}})).errors.some((e) => /không thấy clip TVC/.test(e)));
  assert.ok(lintVideo(await fakeVideo({tvcInsert: {file, at: 0.5, duration: 3}})).errors.some((e) => /phải nằm giữa video/.test(e)));
  assert.ok(lintVideo(await fakeVideo({tvcInsert: {file, at: 11, duration: 3}})).errors.some((e) => /phải nằm giữa video/.test(e)));
  assert.ok(lintVideo(await fakeVideo({tvcInsert: {file, at: 5, duration: 8}})).errors.some((e) => /từ 1 đến 6 giây/.test(e)));
  assert.ok(lintVideo(await tvcVideo({tvcInsert: {file, at: 6, duration: 3}})).errors.some((e) => /chỉ dùng cho video có nhân vật/.test(e)));
});

test('lint blocks links, discount codes, absolute claims and missing CTA', async () => {
  const video = await fakeVideo({clips: [{hook: 'h', scene: 's', action: 'a', setting: 'x', dialogue: 'Sản phẩm tốt nhất, vào shope.ee/abc nhập mã giảm giá SALE50'}]});
  const {errors} = lintVideo(video);
  const all = errors.join('\n');
  assert.match(all, /link/);
  assert.match(all, /mã giảm giá/);
  assert.match(all, /tốt nhất/);
  assert.match(all, /CTA/);
});

test('lint refuses a character template that still has [ĐIỀN …] placeholders', async () => {
  const video = await fakeVideo({}, {appearance: '[ĐIỀN ngoại hình]'});
  assert.ok(lintVideo(video).errors.some((e) => /\[ĐIỀN/.test(e)));
});

test('lint requires 2 clips for 30 s', async () => {
  const video = await fakeVideo({duration: 30});
  assert.ok(lintVideo(video).errors.some((e) => /cần đúng 2 clip/.test(e)));
});

test('lint blocks wording that sends viewers off TikTok', async () => {
  const video = await fakeVideo({caption: 'Inbox Zalo shop nha', clips: [{hook: 'h', scene: 's', action: 'a', setting: 'x', dialogue: 'Cái hộp này gọn lắm, ba khay xếp tầng, link ở bio, bấm vào giỏ hàng để mua ngay nha!'}]});
  const all = lintVideo(video).errors.join('\n');
  assert.match(all, /ra ngoài TikTok \("link ở bio"\)/);
  assert.match(all, /ra ngoài TikTok \("zalo"\)/);
});

test('lint checks Flow dialogue pace per 15 s clip', async () => {
  const long = Array.from({length: 70}, () => 'nhanh').join(' ') + ' bấm vào giỏ hàng để mua ngay';
  const video = await fakeVideo({clips: [{hook: 'h', scene: 's', action: 'a', setting: 'x', dialogue: long}]});
  assert.ok(lintVideo(video).errors.some((e) => /giọng Flow.*quá dài/.test(e)));
});
