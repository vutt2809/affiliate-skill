import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {renderHookBanner} from '../scripts/lib/captions.mjs';
import {hookIssues, productClarityKeywords} from '../scripts/lib/lint.mjs';
import {extractLastFrame} from '../scripts/lib/muse.mjs';
import {buildPrompts} from '../scripts/lib/video.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';

const spec = (first, hookText = 'Cây héo đọt? *Thử cái này*') => ({hookText, clips: [{dialogue: first}]});
const issues = (first, hookText) => hookIssues(spec(first, hookText), [first]);

test('hook: a greeting before the point is a weak hook', () => {
  assert.ok(issues('Anh em ơi, hôm nay mình review cái ổ cắm này.').some((w) => /lời chào/.test(w)));
  assert.ok(issues('Xin chào mọi người, hôm nay mình giới thiệu một món đồ.').some((w) => /lời chào/.test(w)));
});

test('hook: a question, a number or a warning has pull; a flat statement does not', () => {
  assert.deepEqual(issues('Cây mới thay chậu mà héo đọt thì sao?'), []);
  assert.deepEqual(issues('Bốn ổ cắm, hai cổng USB, mỗi ổ một công tắc riêng.'), []);
  assert.deepEqual(issues('Đừng mua ổ cắm nữa nếu chưa xem cái này.'), []);
  assert.ok(issues('Đây là một chiếc ổ cắm màu trắng khá đẹp và gọn gàng.').some((w) => /thiếu lực kéo/.test(w)));
});

test('hook: flags generic openers without concrete pull and generic praise clichés', () => {
  for (const weak of [
    'Sản phẩm này dùng mỗi ngày cho góc bếp.',
    'Cái này hợp đặt trên bàn làm việc.',
    'Em này ai cũng nên có ở nhà.',
    'Món này dành cho gia đình hay nấu ăn.',
    'Review hộp đựng đồ nghề mới lấy về.',
    'Test thử cái máy xay mini mới đặt về.',
  ]) {
    assert.ok(issues(weak).some((w) => /Hook chung chung/.test(w)), `expected generic opener warning for: ${weak}`);
  }
  for (const cliché of [
    'Ổ cắm bốn cổng này rất tốt cho bàn làm việc.',
    'Bốn ổ cắm này tiện lợi lắm luôn?',
    'Hộp đồ nghề ba tầng này đáng mua thật sự!',
  ]) {
    assert.ok(issues(cliché).some((w) => /Hook sáo rỗng/.test(w)), `expected generic praise warning for: ${cliché}`);
  }
  // Sharp, clear product-identifying hooks pass cleanly.
  assert.deepEqual(issues('Đổ đầy cốc nước này lên áo mưa xem có thấm giọt nào không?'), []);
  assert.deepEqual(issues('Mua hộp đồ nghề mà bỏ qua bản lề này là dễ gãy lắm?'), []);
  assert.deepEqual(issues('Test thử 3 ký đá bằng cối xay này xem có gãy không?'), []);

  // Vague openings ("loại này / chỗ này") without naming the product are flagged.
  assert.ok(issues('Mua loại này mà bỏ qua khớp khoá là mất tiền oan.').some((w) => /Mở đầu mơ hồ/.test(w)));
});

test('hook clarity: flags openings & hookText that fail to identify WHAT product it is, passes clear engaging hooks', () => {
  const gel = {shortName: 'Gel Làm Sạch Da SKINNEXEL', title: 'Ưu Đãi Có Hạn Gel Làm Sạch Da Niacinamide SKINNEXEL 300g'};
  const bot = {shortName: 'Bột giải khát hương mãng cầu', title: 'Combo 3 Bịch Bột Giải Khát Hoà Tan Hương Mãng Cầu'};
  const den = {shortName: 'Đèn dầu bầu trám pha lê', title: 'Đèn dầu bầu trám thủy tinh pha lê để bàn'};

  assert.ok(productClarityKeywords(gel).includes('gel'));
  assert.ok(productClarityKeywords(bot).includes('mang'));
  assert.ok(productClarityKeywords(den).includes('den'));

  // Real confusing cases from earlier videos MUST be flagged:
  const badGel = hookIssues(
    {hookText: 'Kỳ da siêu êm, cực kỳ nhẹ'},
    ['Kỳ khuỷu tay thì siêu êm, mềm mịn bất ngờ luôn!'],
    gel,
  );
  assert.ok(badGel.some((w) => /Mở đầu chưa rõ sản phẩm/.test(w)), badGel.join('; '));
  assert.ok(badGel.some((w) => /hookText chưa rõ sản phẩm/.test(w)), badGel.join('; '));

  const badBot = hookIssues(
    {hookText: 'Pha nước nguội *5 giây* tan sạch?'},
    ['Pha nước nguội năm giây bột có tan sạch không?'],
    bot,
  );
  assert.ok(badBot.some((w) => /Mở đầu chưa rõ sản phẩm/.test(w)), badBot.join('; '));
  assert.ok(badBot.some((w) => /hookText chưa rõ sản phẩm/.test(w)), badBot.join('; '));

  const badDen = hookIssues(
    {hookText: 'Chỉnh núm xoay bấc khỏi lem dầu'},
    ['Khoan đặt mua nếu chưa soi kỹ chỗ này.'],
    den,
  );
  assert.ok(badDen.some((w) => /Mở đầu chưa rõ sản phẩm/.test(w)), badDen.join('; '));
  assert.ok(badDen.some((w) => /Mở đầu mơ hồ/.test(w)), badDen.join('; '));
  assert.ok(badDen.some((w) => /hookText chưa rõ sản phẩm/.test(w)), badDen.join('; '));

  // Clear, engaging, product-identifying hooks pass with ZERO warnings:
  assert.deepEqual(
    hookIssues(
      {hookText: 'Kỳ *gel tẩy da chết* lên tay thật'},
      ['Khuỷu tay sần mà sợ rát, kỳ thử gel tẩy da chết này coi ra cặn thật không?'],
      gel,
    ),
    [],
  );
  assert.deepEqual(
    hookIssues(
      {hookText: 'Pha *bột mãng cầu* nước nguội 5 giây?'},
      ['Thèm nước mãng cầu mà lười gọt, pha thử bột mãng cầu nước nguội năm giây coi tan không?'],
      bot,
    ),
    [],
  );
  assert.deepEqual(
    hookIssues(
      {hookText: '*Đèn dầu pha lê* chỉnh bấc không lem'},
      ['Đốt đèn dầu pha lê chẳng hề lem tay nhờ núm chỉnh bấc cực tinh tế này!'],
      den,
    ),
    [],
  );
});

test('hook: first sentence longer than 20 words is flagged', () => {
  const long = 'Cái ổ cắm này có rất nhiều ổ và nhiều cổng để anh em cắm đủ thứ thiết bị khác nhau trên bàn?';
  assert.ok(issues(long).some((w) => /Hook dài/.test(w)));
});

test('hook: hookText is wanted, short, and TODO does not count', () => {
  assert.ok(hookIssues({clips: [{dialogue: 'Có bao giờ bạn thiếu ổ cắm chưa?'}]}, ['Có bao giờ bạn thiếu ổ cắm chưa?']).some((w) => /Thiếu hookText/.test(w)));
  assert.ok(issues('Có bao giờ bạn thiếu ổ cắm chưa?', 'TODO: viết').some((w) => /Thiếu hookText/.test(w)));
  assert.ok(issues('Có bao giờ bạn thiếu ổ cắm chưa?', 'Một hai ba bốn năm sáu bảy tám chín mười').some((w) => /hookText dài/.test(w)));
  assert.deepEqual(issues('Có bao giờ bạn thiếu ổ cắm chưa?'), []);
});

test('seamless join: clip 2 of a Muse video gets the previous last frame, clip 1 does not; the first clip never ends with a goodbye', async () => {
  const character = await testCharacter({gender: 'nam'});
  const video = {
    dir: '/tmp', slug: 't', character, recent: [],
    spec: {
      product: 'x', character: 'test', style: 'cinematic', provider: 'muse', duration: 20, title: 'T', caption: 'C', productVisual: 'hộp', concept: 'satin-champagne',
      clips: [
        {hook: 'h', scene: 's', action: 'a', setting: 'x', dialogue: 'Có bao giờ bạn thiếu ổ cắm chưa?'},
        {scene: 's', action: 'a', setting: 'x', dialogue: 'Cái này có bốn ổ. Bấm vào giỏ hàng nha!'},
      ],
    },
    product: {slug: 'x', title: 'Hộp'}, productImage: FIXTURE_PORTRAIT, outfitImage: null,
  };
  const [one, two] = buildPrompts(video);
  assert.doesNotMatch(one, /khung hình CUỐI của clip trước/);
  assert.match(one, /Clip KẾT THÚC khi nhân vật đang nói dở/);
  assert.match(one, /bắt đầu nói NGAY từ khung hình đầu tiên/);
  assert.match(two, /ảnh 3 = khung hình CUỐI của clip trước/);
  assert.match(two, /Đây là clip 2\/2 của CÙNG MỘT video: mở đầu bằng đúng khung hình ảnh 3/);
  assert.match(two, /Đây là clip cuối/);
});

test('extractLastFrame writes a jpg of the end of a clip', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'frame-'));
  try {
    const clip = path.join(dir, 'c.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x284:rate=24:duration=1', '-pix_fmt', 'yuv420p', clip]);
    const out = extractLastFrame(clip, path.join(dir, 'last.jpg'));
    assert.ok(existsSync(out) && statSync(out).size > 500);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('hook banner renders to a png', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'banner-'));
  try {
    const b = await renderHookBanner('Cây héo đọt? *Thử cái này*', dir);
    assert.ok(existsSync(b.file) && b.width > 300 && b.height > 60);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('hook v2: flags flat Shopee-label hookText, flat thumbnail.headline, brochure openings, and looking-down Frame 0', () => {
  const bat = {shortName: 'Bát tụ bảo mini 150 thỏi vàng', title: 'Bát Tụ Bảo Thần Tài Phong Thủy Kèm 150 Thỏi Vàng Mini'};

  // Exact weak Job #5 pattern MUST be flagged now:
  const weakJob5 = hookIssues(
    {
      hookText: 'Bát tụ bảo mini *150 thỏi vàng* gọn kệ',
      thumbnail: {headline: '*Bát tụ bảo mini* khắc chữ Việt'},
      clips: [{hook: 'Nhân vật cúi mặt nhìn xuống kệ gỗ đặt chiếc bát nhỏ.'}],
    },
    ['Thay vì bày tượng lớn chật kệ, thử bát tụ bảo mini này coi gọn không?'],
    bat,
  );
  assert.ok(weakJob5.some((w) => /Hook nhạt kiểu quảng cáo/.test(w)), weakJob5.join('; '));
  assert.ok(weakJob5.some((w) => /hookText nhạt kiểu mô tả sản phẩm/.test(w)), weakJob5.join('; '));
  assert.ok(weakJob5.some((w) => /thumbnail\.headline nhạt kiểu nhãn hàng/.test(w)), weakJob5.join('; '));
  assert.ok(weakJob5.some((w) => /Hình mở đầu yếu/.test(w)), weakJob5.join('; '));

  // Upgraded sharp, scroll-stopping, direct-to-product hooks pass with ZERO warnings:
  assert.deepEqual(
    hookIssues(
      {
        hookText: '*Bát tụ bảo* 150 thỏi vàng cực sang!',
        thumbnail: {headline: '*Bát tụ bảo mini* sắc nét bất ngờ!'},
        clips: [{hook: 'Nhân vật nhìn thẳng ống kính, nâng rõ chiếc bát tụ bảo mini ngang ngực.'}],
      },
      ['Cầm bát tụ bảo mini tận tay mới bất ngờ độ nặng tay với từng đường nét cực sắc!'],
      bat,
    ),
    [],
  );
  assert.deepEqual(
    hookIssues(
      {
        hookText: '*Bát tụ bảo mini* ngoài đời đẹp cỡ nào?',
        thumbnail: {headline: '*Bát tụ bảo mini* có như hình?'},
        clips: [{hook: 'Cận cảnh nhân vật nhìn thẳng ống kính đưa bát tụ bảo sát máy.'}],
      },
      ['Bát tụ bảo mini xếp tận trăm rưỡi thỏi vàng lấp lánh, nhìn ngoài đời đã mắt cỡ nào!'],
      bat,
    ),
    [],
  );
});

test('lintVideo blocks rambling titles/captions, meta test openers, and buying-advice filler', async () => {
  const {lintVideo} = await import('../scripts/lib/lint.mjs');
  const character = await testCharacter({gender: 'nam'});
  const makeVid = (patch = {}) => ({
    dir: '/tmp',
    slug: 't',
    character,
    recent: [],
    product: {slug: 'tem-tai-loc', status: 'researched', shortName: 'Tem dán chữ Tài Lộc', title: 'Tem dán chữ Tài Lộc phủ kim tuyến sẵn keo dán trái cây'},
    productImage: FIXTURE_PORTRAIT,
    researchFile: FIXTURE_PORTRAIT,
    outfitImage: null,
    spec: {
      product: 'tem-tai-loc',
      character: 'test',
      style: 'cinematic',
      provider: 'muse',
      duration: 10,
      title: 'Tem dán chữ Tài Lộc kim tuyến lên dưa hấu cực sang!',
      caption: 'Tem chữ Tài Lộc phủ kim tuyến sẵn keo, dán lên dưa hấu sáng bừng mâm ngũ quả!',
      hookText: '*Tem chữ Tài Lộc* dán dưa hấu cực sang!',
      productVisual: 'Tem dán chữ Tài Lộc phủ kim tuyến đỏ vàng',
      hashtags: ['#temdantraicay', '#trangtritet'],
      concept: 'satin-champagne',
      thumbnail: {headline: '*Tem chữ Tài Lộc* dán dưa hấu sang bất ngờ!'},
      clips: [{
        hook: 'Nhân vật nhìn thẳng ống kính, nâng rõ tờ tem chữ Tài Lộc kim tuyến ngang ngực.',
        scene: 'Bàn gỗ sáng bày quả dưa hấu xanh mướt',
        action: 'Tay bóc nhẹ miếng tem sẵn keo dán lên vỏ dưa hấu, ánh kim tuyến lấp lánh',
        setting: 'Bàn bếp sáng nắng tự nhiên',
        camera: 'Cận mặt hào hứng chuyển cận tay dán tem sắc nét',
        dialogue: 'Tem chữ Tài Lộc phủ kim tuyến có sẵn keo bóc ra dán phát ăn ngay, lên vỏ dưa hấu nhìn sang bừng cả mâm ngũ quả, bấm giỏ hàng góc trái xem giá của mình nhé.',
      }],
      claims: [{text: 'phủ kim tuyến sẵn keo', source: 'mô tả sản phẩm'}],
      ...patch,
    },
  });

  // Clean, direct-to-product script passes with 0 errors and 0 warnings
  const ok = lintVideo(makeVid());
  assert.deepEqual(ok.errors, []);

  // Exact bad title/caption reported by user MUST be rejected hard
  const badTitle = 'Test lột dán trực tiếp tem chữ Tài Lộc lên vỏ dưa hấu, nhớ chọn đủ cả tờ Tài và Lộc đúng cỡ quả nhé.';
  const rTitle = lintVideo(makeVid({title: badTitle}));
  assert.ok(rTitle.errors.some((e) => /title quá dài/.test(e)), rTitle.errors.join('; '));
  assert.ok(rTitle.errors.some((e) => /title mở bằng kiểu kể việc test/.test(e)), rTitle.errors.join('; '));
  assert.ok(rTitle.errors.some((e) => /Viết lan man \/ dặn dò mua hàng/.test(e)), rTitle.errors.join('; '));

  const rCaption = lintVideo(makeVid({caption: badTitle}));
  assert.ok(rCaption.errors.some((e) => /caption mở bằng kiểu kể việc test/.test(e)), rCaption.errors.join('; '));
  assert.ok(rCaption.errors.some((e) => /Viết lan man \/ dặn dò mua hàng/.test(e)), rCaption.errors.join('; '));

  // Meta openers on title/caption ("Bóc thử...", "Rót test...", "Nhớ soi...") MUST be rejected
  for (const t of ['Bóc thử tem dán trái cây chữ Tài Lộc lên dưa hấu', 'Rót test nước lau sàn 6KG có loãng không?']) {
    const r = lintVideo(makeVid({title: t}));
    assert.ok(r.errors.some((e) => /title mở bằng kiểu kể việc test/.test(e)), `expected error for title: ${t}`);
  }
  const rAdviceDialogue = lintVideo(makeVid({
    clips: [{
      ...makeVid().spec.clips[0],
      dialogue: 'Tem chữ Tài Lộc dán lên dưa hấu cực đẹp, nhớ chọn đủ cả tờ Tài và Lộc đúng cỡ quả, bấm giỏ hàng góc trái xem nhé.',
    }],
  }));
  assert.ok(rAdviceDialogue.errors.some((e) => /Viết lan man \/ dặn dò mua hàng/.test(e)));
});
