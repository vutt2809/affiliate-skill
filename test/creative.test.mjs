// Đa dạng video: danh mục sáng tạo, lint theo presenter / săn deal, luật chống lặp, kế hoạch sáng tạo, nhóm giọng.
// Không gọi Flow / Muse / SaydiVoice.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import voiceConfig from '../voice.config.mjs';
import rules from '../rules.config.mjs';
import {
  CAMERA_STYLES, CTAS, DIALECTS, HOOKS, PRESENTERS, PRESENTER_IDS, REVIEW_FORMATS, catalogId, freshOrder, isDealVideo, presenterFits,
} from '../scripts/lib/creative-catalog.mjs';
import {dealCount, planCreative, presenterDeficit} from '../scripts/lib/creative-plan.mjs';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {varietyIssues} from '../scripts/lib/variety.mjs';
import {buildPrompts, isFaceless, presenterOf, providerOf, usesVoiceover} from '../scripts/lib/video.mjs';
import {museWrap} from '../scripts/lib/muse-prompt.mjs';
import {pickPoolVoice, poolOfVoice, poolsFor, speedForVoice} from '../scripts/lib/voices.mjs';
import {PRESENTER_TAGS, REVIEW_FORMAT_IDS as BOT_FORMAT_IDS, extractTikTokItems} from '../vps-bot/src/parser.mjs';
import {formatCreateVideoArgs} from '../scripts/worker.mjs';
import {REVIEW_FORMAT_IDS} from '../scripts/lib/creative-catalog.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';

const SPOKEN_PLAIN = [
  'Ủa sao cái hộp đồ nghề này nhỏ xíu vầy mà để được ba khay luôn á?',
  'Nhựa dày hai phẩy năm mi li mét, bấm mở nghe chắc tay thiệt.',
  'Ưng thì bấm giỏ hàng góc trái coi giá của mình liền nha.',
].join(' ');
const DISCLAIMER = 'Mỗi tài khoản sẽ thấy một mức giá khác nhau, bạn bấm giỏ hàng góc trái xem giá thực tế của mình nha.';

async function video(patch = {}, characterPatch = {}) {
  const spec = {
    product: 'x', character: 'test', style: 'cinematic', provider: 'flow', duration: 15, title: 'Hộp đồ nghề ba khay gọn bất ngờ',
    caption: 'Hộp đồ nghề ba khay xếp tầng, xách đi đâu cũng nhẹ', hookText: 'Hộp đồ nghề *ba khay* gọn bất ngờ',
    productVisual: 'Hộp đồ nghề màu cam', hashtags: ['#review'], concept: 'satin-champagne',
    clips: [{hook: 'Giơ hộp đồ nghề sát máy', scene: 'Bàn trong phòng khách', action: 'Tay mở ba khay', setting: 'Phòng khách nhà thật', dialogue: SPOKEN_PLAIN}],
    claims: [{text: 'ba khay', source: 'mô tả'}],
    ...patch,
  };
  return {
    dir: '/tmp', slug: 't', spec, character: await testCharacter(characterPatch), recent: [],
    product: {slug: 'x', status: 'researched', title: 'Hộp'}, productImage: FIXTURE_PORTRAIT, researchFile: FIXTURE_PORTRAIT, outfitImage: null,
  };
}

// ---------------------------------------------------------------------------
// Danh mục
// ---------------------------------------------------------------------------
test('catalog: ids unique, hook / CTA examples carry no price number, CTAs mention the cart, deal flags are set', () => {
  for (const table of [HOOKS, CTAS, REVIEW_FORMATS, CAMERA_STYLES, PRESENTERS]) {
    const ids = Object.keys(table);
    assert.equal(new Set(ids).size, ids.length);
  }
  for (const [id, h] of Object.entries(HOOKS)) assert.doesNotMatch(h.example, /\d/, `hook ${id} has a digit`);
  for (const [id, c] of Object.entries(CTAS)) {
    assert.match(c.example, /giỏ hàng/i, `cta ${id} must mention the cart`);
    assert.doesNotMatch(c.example, /\d/, `cta ${id} has a digit`);
  }
  for (const id of ['deal_gia_nay', 'deal_ne_nhat', 'deal_ba_con', 'deal_ay_cha']) assert.equal(HOOKS[id].deal, true);
  for (const id of ['chot_keo_mat', 'dung_trach_em']) assert.equal(CTAS[id].deal, true);
  assert.equal(REVIEW_FORMATS.san_deal.deal, true);
  assert.deepEqual(Object.keys(DIALECTS).sort(), ['bac', 'nam', 'trung']);
});

test('catalog: ids are recognised from free text and presenter fit uses whole words', () => {
  assert.equal(catalogId('hookFormula', 'Deal Ba Con'), 'deal_ba_con');
  assert.equal(catalogId('hookFormula', 'tự nghĩ ra'), null);
  assert.equal(isDealVideo({hookFormula: 'deal_ne_nhat'}), true);
  assert.equal(isDealVideo({ctaFormula: 'ung_thi_bam', hookFormula: 'bat_ngo', reviewFormat: 'test_nhanh'}), false);
  assert.equal(presenterFits('hands', 'Bộ dụng cụ bếp đa năng'), true);
  assert.equal(presenterFits('faceless', 'Áo khoác nữ'), true);
  assert.equal(presenterFits('faceless', 'Bao cát tập boxing'), false, '"ao" must not match inside "bao"');
  assert.deepEqual(freshOrder(['a', 'b', 'c'], ['b', 'a']), ['c', 'a', 'b'], 'never used first, then the longest ago');
});

// ---------------------------------------------------------------------------
// Lint
// ---------------------------------------------------------------------------
test('lint: unknown presenter / reviewFormat / cameraStyle are errors', async () => {
  assert.ok(lintVideo(await video({presenter: 'robot'})).errors.some((e) => /presenter "robot"/.test(e)));
  assert.ok(lintVideo(await video({reviewFormat: 'kieu_la'})).errors.some((e) => /reviewFormat "kieu_la"/.test(e)));
  assert.ok(lintVideo(await video({cameraStyle: 'bay_drone'})).errors.some((e) => /cameraStyle "bay_drone"/.test(e)));
  const ok = lintVideo(await video({presenter: 'character', reviewFormat: 'test_nhanh', cameraStyle: 'selfie_cam_tay'}));
  assert.deepEqual(ok.errors, []);
});

test('lint: bargain-hunting video needs the "each account sees its own price" line, only when spoken', async () => {
  const deal = {hookFormula: 'deal_ba_con', ctaFormula: 'chot_keo_mat', reviewFormat: 'san_deal'};
  const bare = lintVideo(await video(deal));
  assert.ok(bare.errors.some((e) => /săn deal/.test(e) && /mỗi tài khoản/i.test(e)), 'expected the disclaimer error');
  const dialogue = `Bà con ơi giá hời tới rồi! ${SPOKEN_PLAIN} ${DISCLAIMER}`.replace('Ưng thì bấm giỏ hàng góc trái coi giá của mình liền nha.', '');
  const withLine = lintVideo(await video({...deal, clips: [{hook: 'Giơ hộp sát máy', scene: 'Bàn trong nhà', action: 'Tay mở khay', setting: 'Phòng khách', dialogue}]}));
  assert.ok(!withLine.errors.some((e) => /săn deal/.test(e)), withLine.errors.join('\n'));
  assert.ok(!lintVideo(await video({hookFormula: 'bat_ngo'})).errors.some((e) => /săn deal/.test(e)));
});

test('lint: "giá hời / deal hời" may be spoken but never shown in title, caption, hookText or cover', async () => {
  for (const patch of [
    {title: 'Giá hời cho hộp đồ nghề ba khay xếp tầng'},
    {caption: 'Deal hời hộp đồ nghề ba khay'},
    {hookText: 'Hộp đồ *giá hời* ba khay'},
    {thumbnail: {headline: 'Hộp đồ nghề *giá rẻ* ba khay'}},
  ]) {
    const {errors} = lintVideo(await video(patch));
    assert.ok(errors.some((e) => /Chữ hứa hẹn về giá/.test(e)), JSON.stringify(patch));
  }
  // spoken only: no display error
  const spoken = await video({clips: [{hook: 'Giơ hộp', scene: 'Bàn', action: 'Mở khay', setting: 'Nhà', dialogue: `Bà con ơi giá hời tới rồi! ${DISCLAIMER}`}]});
  assert.ok(!lintVideo(spoken).errors.some((e) => /Chữ hứa hẹn về giá/.test(e)));
});

test('lint: written-style words in speech and film-look words in the scene are warnings only', async () => {
  const stiff = await video({clips: [{hook: 'Giơ hộp sát máy', scene: 'Bàn', action: 'Mở khay', setting: 'Nhà', dialogue: 'Trải nghiệm vượt trội, hoàn hảo cho mọi người. Bấm giỏ hàng góc trái nha.'}]});
  const r = lintVideo(stiff);
  assert.ok(r.warnings.some((w) => /văn viết|văn quảng cáo/.test(w)));
  assert.ok(!r.errors.some((e) => /văn viết|văn quảng cáo/.test(e)));
  const filmClips = [{hook: 'Giơ hộp sát máy', scene: 'Cảnh điện ảnh 4K ánh sáng studio', action: 'Mở khay', setting: 'Nhà', dialogue: SPOKEN_PLAIN}];
  const film = await video({style: 'lifestyle', clips: filmClips});
  assert.ok(lintVideo(film).warnings.some((w) => /kiểu phim/.test(w)));
  assert.ok(!lintVideo(film).errors.some((e) => /điện ảnh|studio/.test(e)));
  // style `cinematic` is chosen on purpose: exempt from the film-look warning
  assert.ok(!lintVideo(await video({style: 'cinematic', clips: filmClips})).warnings.some((w) => /kiểu phim/.test(w)));
});

test('lint: guest needs a description, faceless presenters need narration and cannot use Muse by default', async () => {
  const guestNo = lintVideo(await video({presenter: 'guest', concept: undefined, character: undefined}));
  assert.ok(guestNo.errors.some((e) => /guest/.test(e)));
  const guestOk = lintVideo(await video({
    presenter: 'guest', concept: undefined, character: undefined,
    guest: {gender: 'nữ', age: 32, look: 'dáng gầy, tóc buộc đuôi thấp', outfit: 'áo thun xám', voice: 'giọng nữ miền Tây, nói chậm'},
  }));
  assert.deepEqual(guestOk.errors.filter((e) => !/Muse|giỏ hàng|ảnh/.test(e)), []);

  const handsMuse = lintVideo(await video({presenter: 'hands', provider: 'muse', duration: 10, voiceover: {enabled: true, voice: 'vi-adam-hot-tiktok-mien-nam', segments: [SPOKEN_PLAIN]}}));
  assert.ok(handsMuse.errors.some((e) => /Muse/.test(e) && /hands/.test(e)));
  const handsNoVoice = lintVideo(await video({presenter: 'hands', provider: 'flow', voiceover: {enabled: false, segments: []}}));
  assert.ok(handsNoVoice.errors.some((e) => /lồng giọng/.test(e)));
});

// ---------------------------------------------------------------------------
// Prompt theo presenter, không cần ảnh chân dung
// ---------------------------------------------------------------------------
test('prompts: each presenter builds a prompt, faceless ones send no character lines and use narration', async () => {
  const faceless = {voiceover: {enabled: true, voice: 'vi-adam-hot-tiktok-mien-nam', segments: [SPOKEN_PLAIN]}};
  const cases = [
    ['character', {}],
    ['guest', {guest: {gender: 'nữ', age: 32, look: 'dáng gầy, tóc buộc đuôi thấp', outfit: 'áo thun xám', voice: 'giọng nữ miền Tây'}}],
    ['hands', faceless],
    ['faceless', {...faceless, faceless: {outfit: 'áo thun đen'}}],
    ['product', faceless],
  ];
  for (const [presenter, extra] of cases) {
    const v = await video({presenter, cameraStyle: presenter === 'character' ? 'selfie_cam_tay' : undefined, ...extra});
    assert.equal(presenterOf(v.spec), presenter);
    const prompts = buildPrompts(v);
    assert.ok(prompts.length >= 1 && prompts.every((p) => p.length > 200), presenter);
    for (const p of prompts) assert.doesNotMatch(p, /điện ảnh|chuyên nghiệp|4K/i, `${presenter} prompt has film wording`);
    if (['hands', 'faceless', 'product'].includes(presenter)) {
      assert.equal(isFaceless(v.spec), true);
      assert.equal(usesVoiceover(v.spec), true);
      assert.equal(providerOf(v.spec), 'flow');
    } else {
      assert.equal(isFaceless(v.spec), false);
    }
  }
  const guest = buildPrompts(await video({presenter: 'guest', guest: {gender: 'nữ', age: 32, look: 'tóc buộc đuôi thấp'}}))[0];
  assert.match(guest, /miền Nam/);
});

test('muse prompt: camera style block replaces the three cinematic blocks', () => {
  const p = museWrap('Phân cảnh: x', {index: 1, total: 2, cameraStyle: 'dien_thoai_dung_ban'});
  assert.match(p, /KIỂU QUAY: /);
  assert.match(p, /MỘT cú quay liền/);
  assert.doesNotMatch(p, /điện ảnh|chuyên nghiệp/i);
});

// ---------------------------------------------------------------------------
// Chống lặp theo người xuất hiện, săn deal, cách review
// ---------------------------------------------------------------------------
const look = (patch) => ({slug: 'v', style: 'motion', ...patch});

test('variety: same presenter 3 videos in a row is an error unless the presenter was asked for', () => {
  const recent = [look({slug: 'a', presenter: 'hands'}), look({slug: 'b', presenter: 'hands'}), look({slug: 'c', presenter: 'hands'})];
  const cfg = {...rules.variety, presenterRunMax: 3};
  const spec = {presenter: 'hands', style: 'motion', hookFormula: 'bat_ngo'};
  assert.ok(varietyIssues(spec, recent, cfg).errors.some((e) => /hands/.test(e)));
  assert.ok(!varietyIssues({...spec, presenter: 'guest'}, recent, cfg).errors.some((e) => /Người xuất hiện/.test(e)));
  const forced = varietyIssues({...spec, presenterForced: true}, recent, cfg);
  assert.ok(!forced.errors.some((e) => /Người xuất hiện/.test(e)));
  assert.ok(forced.warnings.some((w) => /hands/.test(w)));
});

test('variety: at most dealHookMax săn-deal videos in the last dealHookWindow', () => {
  const cfg = {...rules.variety, dealHookMax: 3, dealHookWindow: 10};
  const deal = {hookFormula: 'deal_ba_con', ctaFormula: 'chot_keo_mat'};
  const three = [look({deal: true}), look({}), look({deal: true}), look({deal: true})];
  assert.ok(varietyIssues(deal, three, cfg).errors.some((e) => /săn deal/.test(e)));
  const two = [look({deal: true}), look({}), look({deal: true})];
  assert.ok(!varietyIssues(deal, two, cfg).errors.some((e) => /săn deal/.test(e)));
  assert.ok(!varietyIssues({hookFormula: 'bat_ngo'}, three, cfg).errors.some((e) => /săn deal/.test(e)));
  assert.equal(dealCount(three, 10), 3);
});

// ---------------------------------------------------------------------------
// Kế hoạch sáng tạo
// ---------------------------------------------------------------------------
test('planCreative: follows the mix, avoids the repeated presenter, caps săn deal, keeps deal wording with deal formats', () => {
  const fresh = planCreative({recent: [], productText: 'Bộ dụng cụ bếp'});
  assert.ok(PRESENTER_IDS.includes(fresh.presenter));
  assert.ok(fresh.hookChoices.length && fresh.ctaChoices.length);

  // three character videos in a row: the next one is not a character
  const chars = [look({presenter: 'character'}), look({presenter: 'character'}), look({presenter: 'character'})];
  assert.notEqual(planCreative({recent: chars}).presenter, 'character');
  // an explicit presenter is kept (and flagged forced)
  const forced = planCreative({recent: chars, presenter: 'character'});
  assert.equal(forced.presenter, 'character');
  assert.equal(forced.forced, true);
  assert.throws(() => planCreative({presenter: 'robot'}), /presenter/);

  // săn-deal cap reached: no deal format, hook or CTA is suggested
  const dealt = [look({deal: true}), look({deal: true}), look({deal: true})];
  const capped = planCreative({recent: dealt, presenter: 'character'});
  assert.notEqual(capped.reviewFormat, 'san_deal');
  assert.ok(capped.hookChoices.every((id) => !HOOKS[id].deal));
  assert.ok(capped.ctaChoices.every((id) => !CTAS[id].deal));
  // explicit săn-deal format: deal hooks and CTAs
  const dealPlan = planCreative({recent: [], presenter: 'character', format: 'san_deal'});
  assert.ok(dealPlan.hookChoices.every((id) => HOOKS[id].deal));
  assert.ok(dealPlan.ctaChoices.every((id) => CTAS[id].deal));
  assert.throws(() => planCreative({format: 'khong_co'}), /format/);

  const deficit = presenterDeficit([look({presenter: 'character'})]);
  assert.equal(deficit.at(-1).id, 'character');
});

test('planCreative: providers that cannot run faceless presenters never get one', () => {
  for (let i = 0; i < 6; i++) {
    const recent = Array.from({length: i}, () => look({presenter: 'character'}));
    const plan = planCreative({recent, productText: 'Bộ dụng cụ bếp', allowFaceless: false});
    assert.ok(['character', 'guest'].includes(plan.presenter), plan.presenter);
  }
  assert.throws(() => planCreative({presenter: 'hands', allowFaceless: false}), /provider flow/);
  assert.equal(planCreative({presenter: 'hands', allowFaceless: true}).presenter, 'hands');
});

test('planCreative: a character picks a delivery profile, faceless presenters get a narration voice', () => {
  const char = planCreative({presenter: 'character', recent: [], deliveryProfiles: ['thu_thi', 'hao_hung', 'ke_chuyen', 'livestream']});
  assert.ok(['thu_thi', 'hao_hung', 'ke_chuyen', 'livestream'].includes(char.voiceProfile));
  const hands = planCreative({presenter: 'hands', recent: []});
  assert.ok(hands.poolVoice, 'hands needs a narration voice');
  assert.equal(planCreative({presenter: 'guest', recent: []}).poolVoice, null);
});

// ---------------------------------------------------------------------------
// Nhóm giọng
// ---------------------------------------------------------------------------
test('voices: Southern male pool first, no cartoon voices, Northern voices never auto-picked, rotation avoids the last voice', () => {
  const all = Object.values(voiceConfig.voicePools).flat();
  assert.ok(!all.some((v) => /doraemon|cuppy/.test(v)));
  assert.equal(voiceConfig.autoPools[0], 'nam_mien_nam');
  assert.ok(!voiceConfig.autoPools.includes('nam_bac'));
  assert.ok(voiceConfig.voicePools.nam_mien_nam.includes('vi-adam-hot-tiktok-mien-nam'));
  assert.equal(poolOfVoice('vi-adam-hot-tiktok-mien-nam'), 'nam_mien_nam');
  assert.ok(voiceConfig.voicePools.nu_mien_nam.length > 0, 'a Southern female voice pool exists');
  assert.equal(poolOfVoice(voiceConfig.voicePools.nu_mien_nam[0]), 'nu_mien_nam');
  assert.ok(poolsFor('asmr').every((p) => ['nam_am', 'nu_nhe'].includes(p)));
  const first = pickPoolVoice({reviewFormat: 'mot_ngay_dung', recentVoices: []});
  const second = pickPoolVoice({reviewFormat: 'mot_ngay_dung', recentVoices: [first]});
  assert.notEqual(second, first);
  for (const pool of Object.keys(voiceConfig.speedByPool)) assert.ok(voiceConfig.speedByPool[pool] <= voiceConfig.maxSpeed, pool);
  assert.ok(speedForVoice('vi-adam-hot-tiktok-mien-nam', 'motion') > 0);
});

test('real characters speak Southern and keep voice profiles', async () => {
  for (const id of ['vukay', 'be-heo']) {
    const {default: c} = await import(`../characters/${id}/character.mjs`).catch(() => ({default: null}));
    if (!c) continue;
    assert.equal(c.dialect, 'nam', id);
    assert.match(c.voiceStyle, /miền Nam/, id);
    assert.ok(['thu_thi', 'hao_hung', 'ke_chuyen', 'livestream'].every((k) => c.deliveryProfiles?.[k]), id);
    assert.doesNotMatch(JSON.stringify([c.presence, c.delivery, c.voiceStyle, c.speakingStyle]), /chuyên nghiệp|điện ảnh/i, id);
  }
});

// ---------------------------------------------------------------------------
// Telegram: hashtag chọn người xuất hiện / cách review
// ---------------------------------------------------------------------------
const LINK = 'https://vt.tiktok.com/ZS95UDwmCDYpV-Fw2lh/';

test('telegram parser: presenter and format ids match the catalog (vps-bot keeps its own copy)', () => {
  assert.deepEqual([...BOT_FORMAT_IDS].sort(), [...REVIEW_FORMAT_IDS].sort());
  for (const id of Object.values(PRESENTER_TAGS)) assert.ok(PRESENTER_IDS.includes(id), id);
  assert.deepEqual(Object.values(PRESENTER_TAGS).sort(), [...PRESENTER_IDS].sort());
});

test('telegram parser: #tay / #khach / #khongmat / #sanpham / #nhanvat and #fmt-<id> become hints, and leave the title clean', () => {
  const tag = (t) => extractTikTokItems(`Bộ dụng cụ bếp đa năng ${LINK} ${t}`)[0];
  assert.equal(tag('#tay').presenterHint, 'hands');
  assert.equal(tag('#khach').presenterHint, 'guest');
  assert.equal(tag('#khongmat').presenterHint, 'faceless');
  assert.equal(tag('#sanpham').presenterHint, 'product');
  assert.equal(tag('#nhanvat').presenterHint, 'character');
  assert.equal(tag('#fmt-san_deal').formatHint, 'san_deal');
  assert.equal(tag('#fmt-khong_co').formatHint, undefined, 'unknown format id is ignored');
  const both = tag('#nu #veo #tay #fmt-asmr');
  assert.equal(both.presenterHint, 'hands');
  assert.equal(both.formatHint, 'asmr');
  assert.equal(both.characterHint, 'be-heo');
  assert.equal(both.aiOverride, 'veo');
  assert.equal(both.titleHint, 'Bộ dụng cụ bếp đa năng');
  assert.equal(extractTikTokItems(LINK)[0].presenterHint, undefined);
  // hashtag in front of the link, and a trailing global tag for several links
  assert.equal(extractTikTokItems(`#khach ${LINK}`)[0].presenterHint, 'guest');
  const multi = extractTikTokItems(`SP một ${LINK}\nSP hai https://vt.tiktok.com/ZSabcdef12/\n#tay #fmt-mo_hop`);
  assert.equal(multi.length, 2);
  assert.ok(multi.every((i) => i.presenterHint === 'hands' && i.formatHint === 'mo_hop'));
});

test('worker: presenter / format hints become --presenter / --format, unknown values never reach the command line', () => {
  const base = {resolved_url: 'https://shop.tiktok.com/view/product/123'};
  assert.equal(
    formatCreateVideoArgs({...base, payload: JSON.stringify({provider: 'flow', flowModel: 'veo-fast', flowMode: 'frames', duration: 24, presenterHint: 'hands', formatHint: 'asmr'})}),
    'https://shop.tiktok.com/view/product/123 --provider flow --model veo-fast --mode frames --duration 24 --presenter hands --format asmr',
  );
  const bad = formatCreateVideoArgs({...base, payload: JSON.stringify({presenterHint: 'x; rm -rf /', formatHint: '$(whoami)'})});
  assert.doesNotMatch(bad, /--presenter|--format|rm|whoami/);
});
