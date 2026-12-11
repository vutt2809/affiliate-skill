import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {pathToFileURL} from 'node:url';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {CLOSING_BEAT, NATURAL_ACTING, museWrap} from '../scripts/lib/muse-prompt.mjs';
import {buildPrompts} from '../scripts/lib/video.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';

async function museLintFixture(patch = {}) {
  const character = await testCharacter({gender: 'nam'});
  const longEnoughDialogue =
    'Cầm thử hộp đồ nghề này bất ngờ luôn, nhựa dày hai phẩy năm mi li mét bấm mở rất chắc tay, ba khay xếp cực gọn, bấm giỏ hàng góc trái xem giá nhé.';
  const spec = {
    product: 'x', character: 'test', style: 'cinematic', provider: 'muse', duration: 10,
    title: 'Tiêu đề', caption: 'Caption', hookText: 'Khoan mua nếu *chưa soi*',
    productVisual: 'Hộp đồ nghề màu cam', hashtags: ['#review'], concept: 'satin-champagne',
    clips: [{
      hook: 'Đưa sát bản lề hộp vào ống kính, gương mặt tập trung',
      scene: 'Bàn làm việc gọn gàng với hộp đồ nghề',
      action: 'Tay mở ba khay xếp tầng, nhíu mày nhẹ rồi gật đầu dứt khoát',
      setting: 'Phòng khách sáng rõ',
      camera: 'Cận cảnh đôi tay rồi trung cảnh ánh mắt nhìn thẳng máy',
      dialogue: longEnoughDialogue,
    }],
    claims: [{text: 'nhựa dày 2.5mm', source: 'mô tả'}],
    ...patch,
  };
  return {
    dir: '/tmp', slug: 't', spec, character, recent: [],
    product: {slug: 'x', status: 'researched', title: 'Hộp'},
    productImage: FIXTURE_PORTRAIT, researchFile: FIXTURE_PORTRAIT, outfitImage: null,
  };
}

test('muse prompt: every talking clip gets warm natural smiling NATURAL_ACTING without overacting or giggling', () => {
  for (const [index, total] of [[1, 2], [2, 2], [1, 1]]) {
    const prompt = museWrap('Phân cảnh: x', {index, total});
    assert.ok(prompt.includes(NATURAL_ACTING));
    assert.match(prompt, /DIỄN XUẤT NHƯ NGƯỜI THẬT/i);
    assert.match(prompt, /mỉm cười nhẹ tự nhiên/i);
    assert.match(prompt, /không làm mặt lố/i);
    assert.match(prompt, /cấm tuyệt đối cười khặt khặt, cười khúc khích.*2 giây cuối clip/i);
    assert.doesNotMatch(NATURAL_ACTING, /gương mặt tập trung nghiêm túc/i);
  }
  assert.ok(!museWrap('Phân cảnh: x', {talking: false}).includes(NATURAL_ACTING));
});

test('muse prompt: the last clip ends with a warm closed-lip smile and nod, never audible giggling', () => {
  const last = museWrap('Phân cảnh: x', {index: 2, total: 2});
  assert.ok(last.includes(CLOSING_BEAT));
  assert.match(last, /KHÉP MÔI MỈM CƯỜI NHẸ THÂN THIỆN/);
  assert.match(last, /ngậm miệng/i);
  assert.match(last, /MỘT cử chỉ nhỏ tự nhiên \(gật nhẹ, hoặc nhướn mày, hoặc đưa sản phẩm lại gần máy\)/);
  assert.match(last, /Cấm tuyệt đối cười khặt khặt, cười khúc khích, cười thành tiếng/);
  // A single-clip video is also its own last clip.
  assert.ok(museWrap('Phân cảnh: x', {index: 1, total: 1}).includes(CLOSING_BEAT));
  // Clips before the last stay open-ended for the join.
  assert.ok(!museWrap('Phân cảnh: x', {index: 1, total: 2}).includes(CLOSING_BEAT));
});

test('muse prompt: the audio rule forbids audible giggling/laughter sounds', () => {
  assert.match(museWrap('Phân cảnh: x', {index: 1, total: 1}), /không tiếng cười/);
});

test('buildPrompts dialogue instruction ends cleanly with a warm closed-lip smile and nod', async () => {
  const video = await museLintFixture();
  const [prompt] = buildPrompts(video);
  assert.match(prompt, /nói hết thì khép môi mỉm cười nhẹ thân thiện, mắt nhìn thẳng máy, rồi gật nhẹ hoặc nhướn mày hoặc đưa sản phẩm lại gần máy, không phát ra tiếng cười thừa\./);
});

test('lintVideo allows natural gentle smiling and warns only on overacting or audible giggle triggers', async () => {
  // Natural friendly smile wording must pass with zero laugh warnings
  for (const [field, okText] of [
    ['hook', 'Cận cảnh nhân vật mỉm cười nhẹ đưa hộp sát ống kính'],
    ['action', 'Nhân vật tươi cười tự nhiên mở ba khay xếp tầng rồi gật đầu thân thiện'],
    ['scene', 'Phòng khách sáng rõ, gương mặt vui vẻ tươi tắn nhìn máy'],
  ]) {
    const okBase = await museLintFixture();
    okBase.spec.clips[0][field] = okText;
    const {errors, warnings} = lintVideo(okBase);
    assert.deepEqual(errors, []);
    assert.ok(!warnings.some((w) => /kích cười/.test(w)), `should allow natural smile in ${field}: ${okText}`);
  }

  // Overacting / audible giggling triggers must still warn
  for (const [field, badText] of [
    ['action', 'Nhân vật cười khặt khặt rồi mở nắp hộp'],
    ['action', 'Nhân vật cười toe toét và nói haha'],
    ['hook', 'Bật tiếng khúc khích rồi hihi'],
    ['action', 'Nhân vật cười phá lên và làm mặt lố trước máy'],
    ['scene', 'Nhân vật tếu táo lầy lội trước ống kính'],
  ]) {
    const base = await museLintFixture();
    base.spec.clips[0][field] = badText;
    const {warnings} = lintVideo(base);
    assert.ok(warnings.some((w) => /kích cười/.test(w)), `expected warning for ${field}: ${badText}`);
  }
});

test('lintVideo requires at least 28 words on the last clip of a 10 s Muse video', async () => {
  const words28 =
    'Cầm thử hộp đồ nghề này mê liền, nhựa dày bấm chắc tay, ba khay mở cực êm lại siêu bền, bấm giỏ hàng góc trái xem nhé.';
  assert.equal(words28.split(/\s+/).length, 28);
  const words27 =
    'Cầm thử hộp đồ nghề này mê liền, nhựa dày bấm chắc, ba khay mở cực êm lại siêu bền, bấm giỏ hàng góc trái xem nhé.';
  assert.equal(words27.split(/\s+/).length, 27);

  const okVideo = await museLintFixture();
  okVideo.spec.clips[0].dialogue = words28;
  assert.ok(!lintVideo(okVideo).warnings.some((w) => /Lời thoại clip cuối chỉ/.test(w)));

  const shortVideo = await museLintFixture();
  shortVideo.spec.clips[0].dialogue = words27;
  assert.ok(lintVideo(shortVideo).warnings.some((w) => /Lời thoại clip cuối chỉ 27 từ \(nên ≥ 28\)/.test(w)));
});

test('lintVideo strictly blocks negative caveats ("lưu ý", "điểm trừ", "nhược điểm", "không nên mua") everywhere', async () => {
  for (const phrase of ['cần lưu ý nhỏ là', 'điểm trừ lớn là', 'nhược điểm là hơi nhỏ', 'ai không nên mua món này']) {
    const v = await museLintFixture();
    v.spec.clips[0].dialogue = `Cầm thử hộp đồ nghề này cực chắc tay, ${phrase}, bấm giỏ hàng góc trái xem ngay nhé.`;
    const {errors} = lintVideo(v);
    assert.ok(errors.some((e) => /Cấm nêu điểm trừ \/ lưu ý/.test(e)), `expected error for dialogue containing "${phrase}"`);
  }
  const vTitle = await museLintFixture({title: 'Hộp đồ nghề đẹp nhưng cần lưu ý trước khi mua'});
  assert.ok(lintVideo(vTitle).errors.some((e) => /Cấm nêu điểm trừ \/ lưu ý/.test(e)));
  const vThumb = await museLintFixture({thumbnail: {headline: 'Hộp đồ nghề có *điểm trừ* gì?'}});
  assert.ok(lintVideo(vThumb).errors.some((e) => /Cấm nêu điểm trừ \/ lưu ý/.test(e)));
});

test('real character files (when present locally) use warm natural smiles and zero overacting/giggle triggers', async () => {
  const overacting = /(lầy lội|tếu táo|toe toét|haha|hihi|hehe|cười phá lên)/i;
  for (const id of ['vukay', 'be-heo']) {
    const file = path.resolve(process.cwd(), 'characters', id, 'character.mjs');
    if (!existsSync(file)) continue;
    const {default: c} = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
    assert.match(c.presence, /vui vẻ/i, `${id}.presence should be cheerful`);
    assert.match(c.presence, /mỉm cười nhẹ/i, `${id}.presence should include natural gentle smile`);
    assert.match(c.presence, /không làm mặt lố/i, `${id}.presence should block overacting`);
    const fields = [
      c.job, c.appearance, c.presence, ...(c.personality ?? []), c.voiceStyle, c.delivery, c.speakingStyle,
      ...Object.values(c.concepts ?? {}).flatMap((x) => [x.outfit, x.hair, x.makeup]),
    ].filter(Boolean);
    for (const text of fields) {
      assert.doesNotMatch(text, overacting, `${id} contains overacting/giggle trigger: "${text}"`);
    }
  }
});
