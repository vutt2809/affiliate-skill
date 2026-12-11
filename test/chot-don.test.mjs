// Style chot_don (skill lam-nhieu-video-chot-don): 3 clips of 10 s trimmed to speech, several
// inserts (clips and clean photos), cart arrow on the CTA, price countdown checked against the page.
import assert from 'node:assert/strict';
import path from 'node:path';
import {test} from 'node:test';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {outfitPrompt} from '../scripts/lib/outfit.mjs';
import {priceLadderIssues, priceMentions, thousands} from '../scripts/lib/price-ladder.mjs';
import {ctaWindows, trimPlan} from '../scripts/lib/timeline.mjs';
import {asList, sameFootage} from '../scripts/lib/tvc.mjs';
import {P} from '../scripts/lib/util.mjs';
import {varietyIssues} from '../scripts/lib/variety.mjs';
import {buildPrompts, clipCount, clipSecondsOf, ctaArrowOn, subtitlesOn, trimsToSpeech, tvcInsertsOf} from '../scripts/lib/video.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';

const CLIPS = [
  {hook: 'Nhân vật giơ hộp lên ngang ngực, nói ngay', scene: 'Kho hàng', action: 'Cầm sản phẩm', setting: 'Kho hàng sáng, kệ xếp sản phẩm', dialogue: 'Mọi người nào đọc sách tới khuya mà mỏi mắt thì nghe em nè. Nguyên bộ kính đọc sách gọng kim loại mảnh, đeo nhẹ tênh cả ngày, tròng hỗ trợ hạn chế ánh sáng xanh luôn.'},
  {scene: 'Kho hàng', action: 'Chỉ tay xuống góc trái', setting: 'Kho hàng sáng', dialogue: 'Giá hôm nay không phải hai trăm nghìn đâu, không phải một trăm nghìn, cũng không phải tám mươi nghìn luôn. Mỗi tài khoản thấy một mức giá khác nhau nha, chọn màu mình thích là được.'},
  {scene: 'Kho hàng', action: 'Mỉm cười', setting: 'Kho hàng sáng', dialogue: 'Muốn biết tài khoản mình đang được mức ưu đãi bao nhiêu thì xem liền nha, ưu đãi chỉ trong hôm nay thôi. Đọc sách thoải mái mỗi tối, bấm vào giỏ hàng để mua ngay nha!'},
];

async function salesVideo(patch = {}) {
  const character = await testCharacter();
  const spec = {
    product: 'x', character: 'test', style: 'chot_don', duration: 30, title: 'Kính đọc sách cho hội cú đêm', caption: 'Caption',
    productVisual: 'Kính gọng kim loại đen', hashtags: ['#kinh'], concept: 'satin-champagne', hookFormula: 'nỗi đau',
    offerFormula: 'thang giá lùi dần', ctaFormula: 'giỏ hàng góc trái', pose: 'dung', persona: 'nguoi-mau', opening: 'trung-canh', clips: CLIPS,
    claims: [{text: 'hạn chế ánh sáng xanh', source: 'mô tả'}],
    tvcInserts: [
      {on: 'Nguyên bộ kính đọc sách gọng kim loại mảnh', image: character.portrait, zoom: 'left'},
      {on: 'mỗi tài khoản thấy một mức giá khác nhau', file: character.portrait, from: 1},
      {on: 'Đọc sách thoải mái mỗi tối', image: character.portrait},
    ],
    ...patch,
  };
  return {
    dir: '/tmp', slug: 't', spec, character, recent: [],
    product: {slug: 'x', status: 'researched', title: 'Kính', price: '₫92.402'},
    productImage: character.portrait,
    researchFile: FIXTURE_PORTRAIT,
    outfitImage: character.portrait, // any existing picture stands in for the approved outfit picture
  };
}

test('chot_don: 3 clips of 10 s, no subtitles, cart arrow, trimmed to speech', () => {
  const spec = {style: 'chot_don', duration: 30};
  assert.equal(clipSecondsOf(spec), 10);
  assert.equal(clipCount(spec), 3);
  assert.equal(subtitlesOn(spec), false);
  assert.equal(subtitlesOn({...spec, subtitles: true}), true);
  assert.equal(ctaArrowOn(spec), true);
  assert.equal(ctaArrowOn({style: 'drama'}), true);
  assert.equal(ctaArrowOn({style: 'drama', ctaArrow: false}), false);
  assert.equal(trimsToSpeech(spec), true);
  assert.equal(clipSecondsOf({style: 'drama', provider: 'flow'}), 15); // Flow styles unchanged
  assert.equal(clipSecondsOf({style: 'drama', provider: 'muse'}), 10); // Muse styles use 10 s clips
  assert.equal(trimsToSpeech({style: 'drama'}), false);
});

test('trimPlan keeps the spoken part of each clip and maps times onto the trimmed video', () => {
  const clips = [{scriptStart: 0.2, scriptEnd: 8.4}, {scriptStart: 0.5, scriptEnd: 9.1, speechEnd: 9.9}, {speechStart: 0.1, speechEnd: 8}];
  const plan = trimPlan(3, 10, clips, {lead: 0.15, tail: 0.3});
  assert.deepEqual(plan.segments.map((s) => [s.from, s.to, s.offset]), [[0.05, 8.7, 0], [0.35, 9.4, 8.65], [0, 8.3, 17.7]]);
  assert.equal(plan.total, 26);
  assert.equal(plan.map(4), 3.95); // clip 1
  assert.equal(plan.map(12), 10.3); // clip 2: 8.65 + (2 - 0.35)
  assert.equal(plan.map(9.5), 8.65); // cut-out tail of clip 1 snaps to its edge
  const whole = trimPlan(2, 15, null, {trim: false});
  assert.equal(whole.total, 30);
  assert.equal(whole.map(17), 17);
});

test('ctaWindows: the sentence with "giỏ hàng", split at full stops and clip ends', () => {
  const w = (text, start) => ({text, start, end: start + 0.3});
  const words = [
    w('mỗi', 15), w('tài', 15.3), w('khoản', 15.6), w('một', 16), w('giá', 16.3), // clip 2 ends without a full stop
    w('Bấm', 20.2), w('ngay', 20.5), w('vào', 20.8), w('giỏ', 21.1), w('hàng', 21.4), w('nha.', 21.7),
    w('Ưu', 22.5), w('đãi', 22.8), w('hôm', 23.1), w('nay.', 23.4),
  ];
  assert.deepEqual(ctaWindows(words, ['giỏ hàng'], {clipSeconds: 10}), [{start: 20, end: 22.5}]);
  // Without the clip split the sentence would start in clip 2.
  assert.equal(ctaWindows(words, ['giỏ hàng'])[0].start, 14.8);
  assert.deepEqual(ctaWindows(words, ['mã giảm giá']), []);
});

test('price countdown: amounts in words or digits, checked against the real price and no-fixed-price policy', () => {
  const m1 = priceMentions('Giá không phải là năm trăm đâu, không phải 400K, không phải là 300 luôn, chưa tới một trăm ca thì săn liền');
  assert.deepEqual({ladder: m1.ladder, under: m1.under, fixed: m1.fixed, digitMentions: m1.digitMentions}, {ladder: [500, 400, 300], under: [100], fixed: [], digitMentions: ['400K']});
  const m2 = priceMentions('không phải chín mươi chín nghìn, dưới 99.000 thôi');
  assert.deepEqual({ladder: m2.ladder, under: m2.under}, {ladder: [99], under: [99]});
  assert.equal(thousands('₫92.402'), 92.402);
  assert.equal(thousands('₫1'), null);
  const ok = priceLadderIssues('không phải hai trăm nghìn, không phải một trăm nghìn, cũng không phải tám mươi nghìn đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau', {sale: 92.4, original: 279});
  assert.deepEqual([ok.errors, ok.warnings], [[], []]);
  // Ceiling/floor promises ("chưa tới X", "dưới X") are blocked even when X >= sale to avoid TikTok price-mismatch strikes.
  const under = priceLadderIssues('chưa tới một trăm ca là săn liền', {sale: 92.4, original: 279});
  assert.ok(under.errors.some((e) => /hứa trần\/sàn giá/.test(e)), under.errors.join());
  // Negated anchors without per-account variable-price disclaimer are blocked.
  const noDisc = priceLadderIssues('không phải hai trăm nghìn đâu', {sale: 92.4, original: 279});
  assert.ok(noDisc.errors.some((e) => /mỗi tài khoản/.test(e)), noDisc.errors.join());
  const high = priceLadderIssues('không phải năm trăm nghìn đâu, mỗi tài khoản thấy một mức giá khác nhau', {sale: 92.4, original: 279});
  assert.ok(high.warnings.some((x) => /cao hơn giá gốc/.test(x)));
  assert.ok(priceLadderIssues('không phải năm trăm nghìn, mỗi tài khoản thấy một mức giá khác nhau', {sale: null}).warnings.some((x) => /chưa biết giá bán thật/.test(x)));
});

test('tvcInserts: clips and photos, the older single tvcInsert still works', async () => {
  const video = await salesVideo();
  const cuts = tvcInsertsOf(video);
  assert.deepEqual(cuts.map((c) => [c.source, c.zoom, c.from]), [['image', 'left', 0], ['clip', null, 1], ['image', 'in', 0]]);
  const old = tvcInsertsOf({spec: {product: 'x', tvcInsert: {at: 6, duration: 3}}});
  assert.equal(old.length, 1);
  assert.equal(old[0].source, 'clip');
  assert.ok(old[0].file.endsWith('tvc/clip-1.mp4'));
  assert.ok(sameFootage({image: 'images/a.jpg', zoom: 'in'}, {image: 'images/a.jpg'}));
  assert.ok(!sameFootage({image: 'images/a.jpg', zoom: 'in'}, {image: 'images/a.jpg', zoom: 'left'}));
  assert.ok(sameFootage({file: 'tvc/clip-1.mp4', from: 1, duration: 2}, {file: 'tvc/clip-1.mp4', from: 2.5, duration: 2}));
  assert.deepEqual(asList({file: 'a'}), [{file: 'a'}]);
});

test('lint: a clean chot_don script passes; its rules flag hook, inserts and the price promise', async () => {
  const good = lintVideo(await salesVideo());
  assert.deepEqual(good.errors, []);
  assert.ok(!good.warnings.some((w) => /chot_don/.test(w)), good.warnings.join('\n'));

  const noOutfit = lintVideo({...(await salesVideo()), outfitImage: null});
  assert.ok(noOutfit.warnings.some((w) => /ảnh bộ trang phục/.test(w)));

  const silent = lintVideo(await salesVideo({clips: [{...CLIPS[0], dialogue: ''}, CLIPS[1], CLIPS[2]], tvcInserts: []}));
  assert.ok(silent.errors.some((e) => /clip 1 phải có lời thoại/.test(e)));
  assert.ok(silent.warnings.some((w) => /nên có 3–4 đoạn chèn/.test(w)));

  const onCart = lintVideo(await salesVideo({tvcInserts: [{on: 'bấm vào giỏ hàng để mua ngay nha', image: (await salesVideo()).character.portrait}]}));
  assert.ok(onCart.warnings.some((w) => /câu chốt giỏ hàng/.test(w)));

  const cheap = CLIPS.map((c, i) => (i === 2 ? {...c, dialogue: `Thấy giá chưa tới năm mươi ca là săn liền. ${c.dialogue}`} : c));
  assert.ok(lintVideo(await salesVideo({clips: cheap})).errors.some((e) => /chưa tới \/ dưới \/ chỉ từ 50K/.test(e)));
  const fixedPrice = CLIPS.map((c, i) => (i === 2 ? {...c, dialogue: `Giá chỉ chín mươi hai nghìn thôi. ${c.dialogue}`} : c));
  assert.ok(lintVideo(await salesVideo({clips: fixedPrice})).errors.some((e) => /giá cố định/.test(e)));
});

test('prompts: chot_don talks from the first frame; B-roll kinds get their own CORE RULES', async () => {
  const [p1] = buildPrompts(await salesVideo());
  assert.match(p1, /giọng chốt đơn livestream/);
  assert.match(p1, /Bắt đầu nói ngay từ khung hình đầu tiên/);
  const character = await testCharacter();
  const broll = {
    spec: {product: 'x', style: 'tvc', purpose: 'tvc-source', kind: 'dong-goi', duration: 6, productVisual: 'Kính', clips: [{scene: 's', action: 'a', setting: 'xưởng'}]},
    character: null, product: {slug: 'x'}, productImage: character.portrait,
  };
  const [p2] = buildPrompts(broll);
  assert.match(p2, /Cảnh quay sản phẩm \(B-roll\): tay đeo găng/);
  assert.match(p2, /găng tay y tế/);
  assert.doesNotMatch(p2, /Không có người, khuôn mặt hay bàn tay/);
  const [p3] = buildPrompts({...broll, spec: {...broll.spec, kind: 'hero'}});
  assert.match(p3, /Quảng cáo sản phẩm, không có người\./);
});

test('variety: the same offer / CTA formula as a recent video is a warning', () => {
  const recent = [{slug: 'v1', offerFormula: 'thang gia lui dan', ctaFormula: 'gio hang goc trai'}];
  const {warnings} = varietyIssues({style: 'chot_don', offerFormula: 'Thang giá lùi dần', ctaFormula: 'Giỏ hàng góc trái'}, recent, {});
  assert.ok(warnings.some((w) => /Cách kể giá/.test(w)));
  assert.ok(warnings.some((w) => /câu chốt giỏ hàng/.test(w)));
});

test('outfit picture: prompt shows only clothes, clips are told to wear exactly that outfit', async () => {
  const prompt = outfitPrompt('đầm ôm body midi màu đỏ rượu, giày cao gót nude');
  assert.match(prompt, /đầm ôm body midi màu đỏ rượu/);
  assert.match(prompt, /KHÔNG có người/);
  const [withRef] = buildPrompts(await salesVideo());
  assert.match(withRef, /mặc đúng bộ trang phục trong ảnh tham chiếu bộ đồ/);
  const [without] = buildPrompts({...(await salesVideo()), outfitImage: null});
  assert.doesNotMatch(without, /ảnh tham chiếu bộ đồ/);
});


test('chot_don axes: pose and opening go into the prompts, unknown values are errors', async () => {
  const [p1, p2] = buildPrompts(await salesVideo({pose: 'ngoi-ban', opening: 'can-sat'}));
  assert.match(p1, /ngồi sau một chiếc bàn/);
  assert.match(p1, /nhân vật đưa sản phẩm sát ống kính cho thấy rõ chi tiết/);
  assert.match(p2, /ngồi sau một chiếc bàn/);
  assert.doesNotMatch(p2, /nhân vật đưa sản phẩm sát ống kính cho thấy rõ chi tiết/); // the opening shot is clip 1 only
  assert.ok(lintVideo(await salesVideo({pose: 'nam'})).errors.some((e) => /pose "nam" không có/.test(e)));
});

test('lint blocks name badges on the character and "no profit" claims', async () => {
  const badge = lintVideo(await salesVideo({outfit: 'áo sơ mi trắng, đeo thẻ tên trên dây đeo thẻ màu xám'}));
  assert.ok(badge.errors.some((e) => /thẻ tên/.test(e)));
  const noProfit = CLIPS.map((c, i) => (i === 0 ? {...c, dialogue: `${c.dialogue} Bán giá này là không có lấy một đồng lời nào luôn.`} : c));
  assert.ok(lintVideo(await salesVideo({clips: noProfit})).errors.some((e) => /đồng lời/.test(e)));
  // "tiện lợi" (handy) is not "tiền lời" (profit): matched with the accents.
  const handy = CLIPS.map((c, i) => (i === 0 ? {...c, dialogue: c.dialogue.replace('luôn.', 'luôn, tiện lợi lắm.')} : c));
  assert.ok(!lintVideo(await salesVideo({clips: handy})).errors.some((e) => /lời/.test(e)));
});

test('variety: two sales-host videos in a row must differ on at least 3 of 5 axes', () => {
  const prev = {slug: 'v1', pose: 'dung', persona: 'nguoi-mau', opening: 'trung-canh', hookFormula: 'noi dau', setting: 'kho hang sang ke cao xep hop san pham'};
  const alike = {style: 'chot_don', pose: 'dung', persona: 'nguoi-mau', opening: 'can-sat', hookFormula: 'nỗi đau', clips: [{setting: 'kho hàng sáng kệ cao xếp hộp sản phẩm'}]};
  assert.ok(varietyIssues(alike, [prev], {}).warnings.some((w) => /4\/5 trục/.test(w)));
  const different = {style: 'chot_don', pose: 'ngoi-ban', persona: 'nhan-vien', opening: 'can-sat', hookFormula: 'cho không', clips: [{setting: 'xưởng lắp ráp điện tử nhiều công nhân'}]};
  assert.ok(!varietyIssues(different, [prev], {}).warnings.some((w) => /trục/.test(w)));
});

test('B-roll kinds: space and macro shots stay product-only, in-use shots allow hands', async () => {
  const character = await testCharacter();
  const kind = (k) => buildPrompts({spec: {product: 'x', style: 'tvc', purpose: 'tvc-source', kind: k, duration: 4, productVisual: 'Camera', clips: [{scene: 's', action: 'a', setting: 'nền tối'}]}, character: null, product: {slug: 'x'}, productImage: character.portrait})[0];
  assert.match(kind('hero-khong-gian'), /xoay chậm lơ lửng/);
  assert.match(kind('hero-khong-gian'), /Không có người, khuôn mặt hay bàn tay/);
  assert.match(kind('macro'), /cận cảnh macro/);
  assert.match(kind('ung-dung'), /găng tay y tế|Chỉ được có bàn tay/);
});

test('only one cart line: a second one is an error unless cut with endAfter', async () => {
  const twice = [CLIPS[0], {...CLIPS[1], dialogue: `${CLIPS[1].dialogue} Bấm vào giỏ hàng góc trái giúp em.`}, CLIPS[2]];
  assert.ok(lintVideo(await salesVideo({clips: twice})).errors.some((e) => /giỏ hàng" 2 lần/.test(e)));
  const cut = [CLIPS[0], {...twice[1], endAfter: 'chọn màu mình thích là được.'}, CLIPS[2]];
  assert.ok(!lintVideo(await salesVideo({clips: cut})).errors.some((e) => /giỏ hàng" 2 lần/.test(e)));
  const wrong = [CLIPS[0], {...twice[1], endAfter: 'không có câu này'}, CLIPS[2]];
  assert.ok(lintVideo(await salesVideo({clips: wrong})).errors.some((e) => /endAfter "không có câu này"/.test(e)));
});


test('wardrobe: an approved concept picture is reused by a video and dropped once the outfit text changes', async () => {
  const {approvedWardrobe, keepInWardrobe, outfitFile, readOutfit, useWardrobe, wardrobeDir, writeOutfit} = await import('../scripts/lib/outfit.mjs');
  const {mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const path = (await import('node:path')).default;
  const id = `test-wardrobe-${process.pid}`;
  const videoDir = mkdtempSync(path.join(tmpdir(), 'outfit-'));
  try {
    mkdirSync(videoDir, {recursive: true});
    writeFileSync(outfitFile(videoDir), 'jpg');
    writeOutfit(videoDir, {file: 'outfit.jpg', ok: true, okAt: 'now', outfit: 'đầm đỏ', prompt: 'p', madeAt: 'm', account: 'a'});
    assert.equal(keepInWardrobe(videoDir, id, 'dam-do', 'đầm đỏ'), true);
    assert.ok(approvedWardrobe(id, 'dam-do', 'đầm đỏ'));
    assert.equal(approvedWardrobe(id, 'dam-do', 'đầm đỏ sẫm'), null, 'edited outfit text → picture no longer valid');
    const other = mkdtempSync(path.join(tmpdir(), 'outfit-'));
    try {
      assert.ok(useWardrobe(other, id, 'dam-do', 'đầm đỏ'));
      assert.ok(existsSync(outfitFile(other)));
      assert.equal(readOutfit(other).ok, true);
      assert.equal(readOutfit(other).fromWardrobe, 'dam-do');
    } finally {
      rmSync(other, {recursive: true, force: true});
    }
  } finally {
    rmSync(videoDir, {recursive: true, force: true});
    rmSync(wardrobeDir(id), {recursive: true, force: true});
    rmSync(path.dirname(wardrobeDir(id)), {recursive: true, force: true});
  }
});
