// Anti-price-violation policy tests (TikTok Shop "Vi phạm về giá gây hiểu lầm"):
//   - No price rendered on video overlays (spotlight, CTA) or thumbnails (config defaults + layouts).
//   - No price allowed in title, caption, hookText, thumbnail.*, hashtags, or visual scene prompts.
//   - No fixed price ("chỉ 57K", "57 nghìn") or ceiling/floor ("chưa tới 60K", "dưới 100K") in dialogue.
//   - Negated price anchors ("không phải 100, không phải 60, cũng không phải 50 nghìn đâu. Mỗi tài
//     khoản sẽ thấy một mức giá khác nhau…") are validated cleanly without false positives.
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import config from '../affiliate.config.mjs';
import rules from '../rules.config.mjs';
import {renderCtaImages, renderProductSpotlight} from '../scripts/lib/cta-overlay.mjs';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {
  findPriceInDisplayText,
  priceLadderIssues,
  priceMentions,
  suggestPriceAnchors,
  suggestedNegatedLine,
} from '../scripts/lib/price-ladder.mjs';
import {validateSkillContent} from '../scripts/lib/skill-runner.mjs';
import {LAYOUTS} from '../scripts/lib/thumbnail-layouts.mjs';
import {ROOT} from '../scripts/lib/util.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';

async function baseVideo(patch = {}, productPatch = {}) {
  const character = await testCharacter({gender: 'nam'});
  const spec = {
    product: 'bong-led',
    character: 'test',
    style: 'cinematic',
    provider: 'muse',
    duration: 20,
    title: 'Bóng đèn LED đĩa bay pha lê đui E27 vặn 5 giây sáng rực',
    hookFormula: 'test kiểm chứng trực tiếp 3 giây',
    hookText: 'Vặn *5 giây* sáng rực cả phòng',
    caption: 'Bóng đèn LED đĩa bay pha lê E27 20W ánh sáng trắng dịu mắt, lắp 5 giây sáng rực.',
    productVisual: 'Bóng đèn LED đĩa bay pha lê màu trắng đui xoáy E27',
    hashtags: ['#bongdenled', '#dendiabay', '#denphale', '#reviewgiadung'],
    concept: 'satin-champagne',
    thumbnail: {
      layout: 'the-san-pham',
      headline: 'Vặn *5 giây* sáng cả phòng',
      badge: 'SOI KỸ NGAY',
      points: ['Đui xoáy E27 lắp nhanh', 'Công suất 20W sáng đều'],
    },
    clips: [
      {
        hook: 'Tay nhân vật vặn bóng LED vào đui E27 ngay giây đầu, đèn bật sáng rực cả bàn',
        scene: 'Phòng làm việc bật đèn kiểm chứng ánh sáng trắng',
        action: 'Nhân vật cầm bóng LED vặn vào đui đèn, xoay nghiêng cho thấy mặt đèn đĩa bay',
        setting: 'Bàn làm việc gỗ ấm áp, nền kệ sách gọn gàng',
        camera: 'Cận cảnh bàn tay vặn đèn rồi lùi trung cảnh',
        dialogue:
          'Vặn đúng năm giây là sáng rực cả phòng luôn, đui xoáy phổ thông lắp nhà nào cũng vừa, mặt đèn tán sáng dịu mắt không gây chói, bất ngờ hơn nữa là...',
      },
      {
        scene: 'Tiếp tục cầm bóng đèn LED xoay cận mặt nhựa tán sáng',
        action: 'Nhân vật gõ nhẹ lên vỏ đèn rồi chỉ tay xuống góc dưới trái màn hình',
        setting: 'Bàn làm việc gỗ ấm áp, nền kệ sách gọn gàng',
        camera: 'Cận cảnh mặt đèn rồi trung cảnh nhìn thẳng ống kính',
        dialogue:
          'dùng cả buổi vẫn mát rượi cực thích. Không phải một trăm, không phải sáu mươi, cũng chẳng phải năm mươi nghìn đâu. Mỗi tài khoản thấy một mức giá khác nhau, bấm giỏ hàng góc trái xem giá nhé.',
      },
    ],
    claims: [
      {text: 'Đui E27 công suất 20W ánh sáng trắng', source: 'mô tả sản phẩm'},
    ],
    ...patch,
  };
  return {
    dir: '/tmp',
    slug: 't',
    spec,
    character,
    recent: [],
    product: {slug: 'bong-led', status: 'researched', title: 'Bóng LED đĩa bay', price: '57.000₫', ...productPatch},
    productImage: FIXTURE_PORTRAIT,
    researchFile: FIXTURE_PORTRAIT,
    outfitImage: null,
  };
}

test('config & rules defaults disable price display on thumbnails and video overlays', () => {
  assert.equal(config.assemble.thumbnailPrice, false);
  assert.equal(config.assemble.videoPrice, false);
  assert.equal(rules.forbidPriceInText, true);
  assert.equal(rules.priceLadder.forbidFixedPrice, true);
  assert.equal(rules.priceLadder.forbidUnderPrice, true);
  assert.equal(rules.priceLadder.requireVariablePriceDisclaimer, true);
  for (const list of [rules.coreRules, rules.coreRulesBroll, rules.coreRulesProductOnly]) {
    assert.ok(list.some((r) => /giá tiền/.test(r)), 'CORE RULES must forbid price tags in frames');
  }
});

test('suggestPriceAnchors produces clean descending triples bracketing real price without matching it', () => {
  assert.deepEqual(suggestPriceAnchors(57), [100, 60, 50]);
  assert.deepEqual(suggestPriceAnchors(60), [100, 70, 50]); // never equals 60
  assert.deepEqual(suggestPriceAnchors(35.5), [60, 40, 30]);
  assert.deepEqual(suggestPriceAnchors(99, 200), [180, 110, 90]); // avoids 100 (too close to 99)
  assert.deepEqual(suggestPriceAnchors(149, 300), [250, 160, 140]); // avoids 150
  assert.deepEqual(suggestPriceAnchors(250, 500), [400, 300, 200]);
  const line57 = suggestedNegatedLine(57);
  assert.match(line57, /không phải một trăm nghìn, không phải sáu mươi nghìn, cũng không phải năm mươi nghìn đâu/);
  assert.match(line57, /Mỗi tài khoản sẽ thấy một mức giá khác nhau/);
});

test('findPriceInDisplayText catches every price leak and avoids Vietnamese false positives', () => {
  // Must CATCH real prices (digits, symbols, words, negated, hashtags)
  for (const leaky of [
    'Bóng LED 57.000đ',
    'Bóng đèn LED đĩa bay pha lê đui E27 sáng rực cả phòng chỉ 57K',
    'Bí quyết chăm đàn gà vịt ăn khỏe mượt lông với hũ bột 43K',
    'Chỉ *66 nghìn* vừa uốn vừa duỗi?',
    'Đèn dầu bầu trám ₫35.504 siêu đẹp',
    'Deal chỉ 99.000 vnđ',
    'Giá 57.000 đồng',
    'Hộp đồ nghề 1.5tr cực bền',
    'Bình giữ nhiệt chỉ năm mươi bảy nghìn',
    'Chưa tới 60K cho cả combo',
    'Không phải 100K mà cực hời',
    'DEAL 50K',
    '#deal57k',
    '#chi43k',
  ]) {
    assert.ok(findPriceInDisplayText(leaky).length > 0, `expected price leak caught in: "${leaky}"`);
  }

  // Must NOT flag legitimate specs, counts, resolutions, Kelvin, or Vietnamese homonyms
  for (const clean of [
    'Bóng đèn LED đĩa bay 20W đui E27 ánh sáng trắng 6500K',
    'Quay chuẩn 4K sắc nét từng chi tiết',
    'Đèn LED 4 cánh sáng rực cả phòng',
    '2 củ sạc nhanh 65W dây dài 2m',
    '3 đồng hồ báo thức mini để bàn',
    'Máy uốn duỗi tóc 2in1 nóng nhanh 30 giây',
    'Bịch 300 màng bọc thực phẩm siêu dai',
    'Hơn 10k lượt bán và 2 nghìn đánh giá 5 sao',
    'Đã bán 5k đơn trên TikTok Shop',
    'Bỏ *3 ổ cũ* chỉ dùng 1',
    'Đừng mất *tiền oan* vì chỗ này',
    'Chạy *10 phút*: vẫn mát tay',
    'Cao gần 20 phân, nhựa dày 2.5mm',
    '100 phần trăm hài lòng',
    'Vỗ Béo Pro 200G bột bổ sung dinh dưỡng',
    'Một ca nước ấm sau giờ làm',
    '#bongdenled #e27 #20w #reviewgiadung',
  ]) {
    assert.deepEqual(findPriceInDisplayText(clean), [], `unexpected false positive in: "${clean}"`);
  }
});

test('priceMentions & priceLadderIssues: allows negated anchors + disclaimer, blocks fixed/under/exact-match', () => {
  // 1. Clean 3-anchor negation in words (57K product)
  const good1 = priceLadderIssues(
    'Mà giá không phải một trăm nghìn, không phải sáu mươi nghìn, cũng không phải năm mươi nghìn đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau, bạn bấm giỏ hàng góc trái xem giá nhé.',
    {sale: 57, original: 120},
  );
  assert.deepEqual(good1.errors, []);
  assert.deepEqual(good1.warnings, []);
  assert.deepEqual(good1.ladder, [100, 60, 50]);

  // 2. Chained negation with "hay" + "đừng đoán" + "chẳng phải"
  const good2 = priceLadderIssues(
    'Đừng đoán một trăm nghìn, cũng chẳng phải sáu mươi hay năm mươi nghìn đâu nha. Tùy từng tài khoản sẽ hiện mức trợ giá khác nhau, bấm giỏ hàng góc trái xem giá của bạn nhé.',
    {sale: 57, original: 120},
  );
  assert.deepEqual(good2.errors, []);
  assert.deepEqual(good2.warnings, []);
  assert.deepEqual(good2.ladder, [100, 60, 50]);

  // 3. No numbers at all (per-account qualitative mention)
  const good3 = priceLadderIssues(
    'Giá thì tùy voucher và trợ giá nên mỗi tài khoản sẽ thấy một mức khác nhau, bạn bấm vào giỏ hàng góc trái màn hình xem đúng mức giá của mình nhé.',
    {sale: 57},
  );
  assert.deepEqual(good3.errors, []);
  assert.deepEqual(good3.warnings, []);

  // 4. Non-price "chưa tới 5 giây" / "không phải 30 giây" does NOT trigger
  const nonPrice = priceLadderIssues(
    'Không phải ba mươi giây đâu, chưa tới năm giây đã nóng rực, cao hai mươi phân, bấm giỏ hàng góc trái xem nhé.',
    {sale: 57},
  );
  assert.deepEqual(nonPrice.errors, []);
  assert.deepEqual(nonPrice.warnings, []);

  // 5. Fixed price in words or digits → ERROR
  for (const badFixed of [
    'Sáu mươi sáu nghìn cho máy vừa uốn vừa duỗi, bấm giỏ hàng nhé.',
    'Bóng đèn chỉ năm mươi bảy nghìn thôi, bấm giỏ hàng nha.',
    'Giá chỉ 57K thôi mọi người, xem giỏ hàng nhé.',
    'Hôm nay còn 57.000đ, bấm giỏ hàng nha.',
    'Chỉ mấy chục nghìn thôi mà sáng lắm.',
    'Giá chỉ 57 thôi anh em ơi.',
  ]) {
    const res = priceLadderIssues(badFixed, {sale: 57});
    assert.ok(res.errors.some((e) => /giá cố định/.test(e)), `expected fixed-price error for: "${badFixed}" → ${res.errors.join('; ')}`);
  }

  // 6. Ceiling/floor price promise ("chưa tới / dưới / không tới / chỉ từ") → ERROR
  for (const badUnder of [
    'Giá chưa tới sáu mươi nghìn đâu, bấm giỏ hàng nhé.',
    'Dưới một trăm ca là săn liền nha.',
    'Không tới một trăm nghìn đâu mọi người.',
    'Giá chỉ từ năm mươi nghìn thôi nhé.',
  ]) {
    const res = priceLadderIssues(badUnder, {sale: 57});
    assert.ok(res.errors.some((e) => /trần\/sàn giá/.test(e)), `expected under-price error for: "${badUnder}" → ${res.errors.join('; ')}`);
  }

  // 7. Negated anchor equal to real sale price (57K → "không phải 57 nghìn") → ERROR
  const sameAsSale = priceLadderIssues(
    'Không phải một trăm nghìn, không phải năm mươi bảy nghìn đâu. Mỗi tài khoản thấy một mức giá khác nhau.',
    {sale: 57},
  );
  assert.ok(sameAsSale.errors.some((e) => /trùng với giá bán thật/.test(e)), sameAsSale.errors.join('; '));

  // 8. Negated anchors without variable-account disclaimer → ERROR
  const missingDisc = priceLadderIssues(
    'Không phải một trăm nghìn, không phải sáu mươi nghìn, cũng không phải năm mươi nghìn đâu, bấm giỏ hàng ngay.',
    {sale: 57},
  );
  assert.ok(missingDisc.errors.some((e) => /mỗi tài khoản/.test(e)), missingDisc.errors.join('; '));

  // 9. Digit currency inside negated anchors → WARNING to spell out in Vietnamese words
  const digitWarn = priceLadderIssues(
    'Không phải 100K, không phải 60K, cũng không phải 50K đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau.',
    {sale: 57, original: 120},
  );
  assert.deepEqual(digitWarn.errors, []);
  assert.ok(digitWarn.warnings.some((w) => /viết bằng chữ/.test(w)), digitWarn.warnings.join('; '));
});

test('lintVideo: passes compliant negated-price script and blocks prices in every display/dialogue field', async () => {
  const clean = lintVideo(await baseVideo());
  assert.deepEqual(clean.errors, []);

  // thumbnail.price blocked
  const withThumbPrice = lintVideo(await baseVideo({thumbnail: {headline: 'Vặn *5 giây* sáng phòng', price: '57.000đ'}}));
  assert.ok(withThumbPrice.errors.some((e) => /thumbnail\.price/.test(e)));

  // title / caption / hookText / thumbnail.headline / thumbnail.badge / thumbnail.points / hashtags blocked
  const cases = [
    ['title', {title: 'Bóng đèn LED đĩa bay pha lê chỉ 57K'}],
    ['caption', {caption: 'Bóng đèn sáng rực cả phòng chỉ 57.000đ.'}],
    ['hookText', {hookText: 'Chỉ *57 nghìn* sáng cả phòng?'}],
    ['thumbnail.headline', {thumbnail: {headline: 'Bóng LED *57K* siêu sáng'}}],
    ['thumbnail.badge', {thumbnail: {headline: 'Vặn *5 giây* sáng phòng', badge: 'CHỈ 57K'}}],
    ['thumbnail.name', {thumbnail: {headline: 'Vặn *5 giây* sáng phòng', name: 'Bóng LED 57.000đ'}}],
    ['thumbnail.points[0]', {thumbnail: {headline: 'Vặn *5 giây* sáng phòng', points: ['Giá chỉ 57 nghìn']}}],
    ['hashtag', {hashtags: ['#bongdenled', '#deal57k']}],
  ];
  for (const [label, patch] of cases) {
    const res = lintVideo(await baseVideo(patch));
    assert.ok(res.errors.some((e) => e.includes(label)), `expected lint error mentioning ${label}, got: ${res.errors.join('; ')}`);
  }

  // Scene prompt asking for price tag blocked
  const base = await baseVideo();
  base.spec.clips[0].scene = 'Góc bàn có bảng giá 57.000đ bên cạnh sản phẩm';
  const sceneRes = lintVideo(base);
  assert.ok(sceneRes.errors.some((e) => /khung hình|giá tiền/.test(e)));
});

test('all thumbnail layouts omit price when price is null and san-pham-lon falls back to cart pill', () => {
  const h = {esc: (x) => String(x ?? ''), headline: (x) => `<b>${x}</b>`};
  const opts = {
    headline: 'Vặn *5 giây* sáng phòng',
    quote: 'Sáng rực cả phòng',
    badge: 'SOI KỸ NGAY',
    name: 'Bóng LED đĩa bay',
    category: 'ĐỒ GIA DỤNG',
    price: null,
    points: ['Đui E27 lắp nhanh', '20W sáng đều'],
    hasPicture: true,
  };
  for (const [name, layout] of Object.entries(LAYOUTS)) {
    const html = layout.body(opts, h);
    assert.doesNotMatch(html, /class="price"/, `layout ${name} must not render .price when price is null`);
    if (!['gon', 'gon-dai'].includes(name)) {
      assert.match(html, /class="cart"/, `layout ${name} should show cart button when price is null`);
    }
  }
});

test('renderCtaImages & renderProductSpotlight render cleanly without any price', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'noprice-overlay-'));
  try {
    const cta = await renderCtaImages(dir, {label: 'Bấm Giỏ Hàng', productImage: FIXTURE_PORTRAIT, price: null});
    assert.ok(existsSync(cta.button.file) && statSync(cta.button.file).size > 1000);
    assert.ok(existsSync(cta.arrow.file) && statSync(cta.arrow.file).size > 1000);
    const spot = await renderProductSpotlight(dir, {productImage: FIXTURE_PORTRAIT, name: 'Bóng LED đĩa bay', price: null});
    assert.ok(existsSync(spot.file) && statSync(spot.file).size > 1000);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('all skills have valid YAML frontmatter and enforce the no-price policy consistently', () => {
  const skillNames = [
    'them-link',
    'lam-video-aff',
    'lam-nhieu-video-aff',
    'lam-nhieu-video-tvc',
    'lam-nhieu-video-chot-don',
    'dang-video',
    'auto-pipeline',
  ];
  for (const name of skillNames) {
    const raw = readFileSync(path.join(ROOT, '.agents/skills', name, 'SKILL.md'), 'utf8');
    const check = validateSkillContent(name, raw);
    assert.equal(check.ok, true, `${name}: ${check.error ?? 'invalid frontmatter'}`);
    assert.doesNotMatch(raw, /thấy giá chưa tới/i, `${name} must not recommend "chưa tới X" price promise`);
    assert.doesNotMatch(raw, /Giá thật & CTA/i, `${name} must not instruct stating fixed price`);
  }
  for (const name of ['lam-video-aff', 'lam-nhieu-video-aff', 'lam-nhieu-video-chot-don', 'auto-pipeline']) {
    const raw = readFileSync(path.join(ROOT, '.agents/skills', name, 'SKILL.md'), 'utf8');
    assert.match(raw, /mục 2f/, `${name} should reference docs/kich-ban.md mục 2f`);
    assert.match(raw, /mỗi tài khoản/i, `${name} should instruct per-account variable-price phrasing`);
  }
});
