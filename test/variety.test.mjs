// Anti-duplicate checks: video "looks", cover rotation, lint against recent videos.
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {AUTO_LAYOUTS, LAYOUTS, PALETTES, pickLook} from '../scripts/lib/thumbnail-layouts.mjs';
import {formatPrice} from '../scripts/lib/thumbnail.mjs';
import {fingerprint, freshConcepts, freshFamilies, pickConcept, recentLooks, titleStart, varietyIssues, wordOverlap} from '../scripts/lib/variety.mjs';

const spec = (patch = {}) => ({
  style: 'lifestyle', title: 'Chạy bộ hết bí chân', hookFormula: 'Câu hỏi chạm nỗi đau', outfit: 'áo ba lỗ vàng', concept: 'gym-den-ton-dang',
  clips: [{setting: 'Đường chạy bộ quanh hồ trong công viên lúc sáng sớm', dialogue: 'Chạy xong bí chân hả. Giỏ hàng ở góc trái màn hình nha!'}],
  ...patch,
});

test('titleStart groups titles by their opener', () => {
  assert.equal(titleStart('Soi kỹ nồi lẩu điện nắp kính'), 'soi');
  assert.equal(titleStart('POV: bạn đạp xe tối'), 'pov');
  assert.equal(titleStart('Đừng mang giày nặng đi tập nữa'), 'dung');
  assert.equal(titleStart('Đừng tập tay bằng chai nước nữa'), 'dung');
  assert.equal(titleStart('Chạy bộ hết bí chân'), 'chay bo');
  assert.equal(titleStart(''), null);
});

test('fingerprint keeps the parts that make videos alike', () => {
  const fp = fingerprint(spec(), {thumbnail: {layout: 'bong-thoai', palette: 'mint'}});
  assert.equal(fp.style, 'lifestyle');
  assert.equal(fp.hookFormula, 'cau hoi cham noi dau');
  assert.equal(fp.cta, 'gio hang o goc trai man hinh nha');
  assert.equal(fp.thumbLayout, 'bong-thoai');
  assert.equal(fp.thumbPalette, 'mint');
});

test('recentLooks: scheduled posts by slot, then unscheduled videos; old log entries give the title opener', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'variety-'));
  try {
    const ledgerFile = path.join(root, 'lich-dang.json');
    writeFileSync(ledgerFile, JSON.stringify({videos: {
      old: {title: 'Soi kỹ găng tay', posts: [{slot: '2026-11-14 17:00', status: 'published'}]},
      newer: {title: 'x', look: {style: 'drama', titleStart: 'pov'}, posts: [{slot: '2026-11-17 11:30', status: 'scheduled'}]},
      gone: {title: 'Bị huỷ', posts: [{slot: '2026-11-20 11:30', status: 'cancelled'}]},
    }}));
    const videosDir = path.join(root, 'videos');
    mkdirSync(path.join(videosDir, 'local'), {recursive: true});
    writeFileSync(path.join(videosDir, 'local', 'script.json'), JSON.stringify(spec()));
    const looks = recentLooks({videosDir, ledgerFile, limit: 10});
    assert.deepEqual(looks.map((l) => l.slug), ['local', 'newer', 'old']);
    assert.equal(looks[2].titleStart, 'soi');
    assert.equal(looks[2].style, undefined);
    assert.deepEqual(recentLooks({videosDir, ledgerFile, exclude: 'local'}).map((l) => l.slug), ['newer', 'old']);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

test('variety: a third video in a row with the same style is an error', () => {
  const recent = [{slug: 'a', style: 'lifestyle'}, {slug: 'b', style: 'lifestyle'}];
  assert.match(varietyIssues(spec(), recent, {maxSameStyleInRow: 2}).errors.join(), /lifestyle.*2 video liền trước/);
  assert.equal(varietyIssues(spec({style: 'drama'}), recent, {}).errors.length, 0);
  // A style listed in styleRunExempt may run in a batch.
  const batch = [{slug: 'a', style: 'chot_don'}, {slug: 'b', style: 'chot_don'}];
  assert.equal(varietyIssues(spec({style: 'chot_don'}), batch, {maxSameStyleInRow: 2, styleRunExempt: ['chot_don']}).errors.length, 0);
  assert.equal(varietyIssues(spec(), [{slug: 'a', style: 'lifestyle'}, {slug: 'b', style: 'pov'}], {}).errors.length, 0);
  // Old log entries have no style: never counted.
  assert.equal(varietyIssues(spec(), [{slug: 'a', style: 'lifestyle'}, {slug: 'b'}], {}).errors.length, 0);
});

test('variety: warns on repeated hook formula, title opener, setting, CTA, outfit and concept', () => {
  const recent = [{slug: 'r1', ...fingerprint(spec({style: 'drama'}))}];
  const {errors, warnings} = varietyIssues(spec(), recent, {});
  assert.equal(errors.length, 0);
  const all = warnings.join('\n');
  for (const re of [/Công thức hook/, /Tiêu đề mở đầu kiểu "chay bo"/, /Bối cảnh/, /Câu kết/, /Trang phục/, /Concept trang phục "gym-den-ton-dang"/]) assert.match(all, re);
  assert.deepEqual(varietyIssues(spec(), [], {}), {errors: [], warnings: []});
});

test('variety: the same concept within conceptBlock videos is an error, further back a warning', () => {
  const recent = [{slug: 'r1', concept: 'satin-champagne'}, {slug: 'r2', concept: 'gym-den-ton-dang'}];
  const blocked = varietyIssues(spec(), recent, {conceptBlock: 2, concept: 10});
  assert.match(blocked.errors.join(), /"gym-den-ton-dang" đã mặc ở r2/);
  assert.ok(!blocked.warnings.some((w) => /Concept trang phục/.test(w)));
  const older = varietyIssues(spec(), recent, {conceptBlock: 1, concept: 10});
  assert.equal(older.errors.length, 0);
  assert.ok(older.warnings.some((w) => /Concept trang phục "gym-den-ton-dang"/.test(w)));
});

test('freshConcepts: never worn first in wardrobe order, then worn longest ago', () => {
  const wardrobe = {a: {}, b: {}, c: {}, d: {}};
  const recent = [{concept: 'b'}, {concept: null}, {concept: 'd'}];
  assert.deepEqual(freshConcepts(wardrobe, recent), ['a', 'c', 'd', 'b']);
  assert.deepEqual(freshConcepts(wardrobe, []), ['a', 'b', 'c', 'd']);
});

test('wordOverlap tells near-identical settings from different ones', () => {
  const a = 'duong chay bo quanh ho trong cong vien luc sang som';
  assert.ok(wordOverlap(a, 'duong chay bo quanh ho trong cong vien luc chieu muon') >= 0.5);
  assert.ok(wordOverlap(a, 'bep nha sang sua ban go mat ong') < 0.2);
});

test('pickLook rotates covers away from recent videos', () => {
  const recent = [{thumbLayout: 'gon', thumbPalette: 'vang-hong'}, {thumbLayout: 'gon-dai', thumbPalette: 'mint'}, {thumbLayout: 'gon', thumbPalette: 'cam'}];
  for (let seed = 0; seed < 20; seed++) {
    const look = pickLook({recent, seed, rotation: ['gon', 'gon-dai'], avoid: {layout: 1, palette: 3}});
    assert.equal(look.layout, 'gon-dai'); // never the layout of the video just before
    assert.ok(!['vang-hong', 'mint', 'cam'].includes(look.palette), look.palette);
    assert.deepEqual(pickLook({recent, seed, rotation: ['gon', 'gon-dai'], avoid: {layout: 1, palette: 3}}), look); // repeatable
  }
  // Auto rotation includes pop-out review covers and clean covers; special ones stay manual.
  assert.deepEqual(AUTO_LAYOUTS, ['noi-bat', 'poster-review', 'gon', 'gon-dai']);
  for (const k of ['the-san-pham', 'tieu-de-lon', 'san-pham-lon', 'bong-thoai', 'truoc-sau']) assert.ok(!AUTO_LAYOUTS.includes(k), k);
  assert.ok(Object.keys(PALETTES).length >= 5);
});

test('pickLook: script choice wins, an earlier render is kept unless a fresh look is asked', () => {
  const previous = {layout: 'gon-dai', palette: 'lilac'};
  assert.deepEqual(pickLook({requested: {layout: 'truoc-sau'}, previous}), {layout: 'truoc-sau', palette: 'lilac'});
  assert.deepEqual(pickLook({previous}), previous);
  const recent = [{thumbLayout: 'gon-dai', thumbPalette: 'lilac'}];
  const fresh = pickLook({previous, recent, fresh: true});
  assert.notEqual(fresh.layout, 'gon-dai');
  assert.notEqual(fresh.palette, 'lilac');
});

test('pickLook: a video rendered with a retired layout gets a clean one, keeping its palette', () => {
  const look = pickLook({previous: {layout: 'the-san-pham', palette: 'mint'}});
  assert.ok(AUTO_LAYOUTS.includes(look.layout), look.layout);
  assert.equal(look.palette, 'mint');
});

test('clean covers: product photo and name, no title', () => {
  const h = {esc: (x) => x, headline: (x) => `<b>${x}</b>`};
  const body = LAYOUTS.gon.body({headline: 'Đi làm về là nằm dài?', name: 'Tinh dầu sâm rừng', hasPicture: true}, h);
  assert.doesNotMatch(body, /id="title"|nằm dài/);
  assert.match(body, /class="pic"[\s\S]*Tinh dầu sâm rừng/);
  assert.doesNotMatch(LAYOUTS['gon-dai'].body({headline: 'T', name: 'N', hasPicture: false}, h), /class="pic"/);
});

test('formatPrice takes the first amount of a price range', () => {
  assert.equal(formatPrice('28.000₫ (gốc 129.000₫)'), '28.000₫');
  assert.equal(formatPrice('₫\n54.000'), '54.000₫');
  assert.equal(formatPrice('₫1'), null);
});

test('concept families: another colour of the same cut is blocked like the same concept', () => {
  const wardrobe = {'om-do': {family: 'om'}, 'om-den': {family: 'om'}, satin: {}};
  const recent = [{slug: 'r1', concept: 'satin'}, {slug: 'r2', concept: 'om-den'}];
  const blocked = varietyIssues(spec({concept: 'om-do'}), recent, {familyBlock: 2, family: 10}, wardrobe);
  assert.match(blocked.errors.join(), /cùng kiểu dáng "om" với "om-den"/);
  const older = varietyIssues(spec({concept: 'om-do'}), recent, {familyBlock: 1, family: 10}, wardrobe);
  assert.equal(older.errors.length, 0);
  assert.ok(older.warnings.some((w) => /kiểu dáng "om"/.test(w)));
  // Without families every concept is its own look.
  assert.equal(varietyIssues(spec({concept: 'om-do'}), recent, {familyBlock: 2}).errors.length, 0);
});

test('freshConcepts rotates by family first, then by colour', () => {
  const wardrobe = {'om-a': {family: 'om'}, 'om-b': {family: 'om'}, x: {}, y: {}};
  const recent = [{concept: 'om-a'}, {concept: 'x'}];
  assert.deepEqual(freshConcepts(wardrobe, recent), ['y', 'x', 'om-b', 'om-a']);
  assert.deepEqual(freshFamilies(wardrobe, recent), ['y', 'x', 'om-b']);
});

test('pickConcept: fresh family that fits the product, one family per video of a batch', () => {
  const wardrobe = {
    'om-a': {family: 'om', fits: 'thực phẩm bổ sung'}, 'om-b': {family: 'om', fits: 'thực phẩm bổ sung'},
    gym: {fits: 'gym, dụng cụ tập'}, bep: {fits: 'bếp nhà, gia dụng'}, pho: {fits: 'dạo phố'},
  };
  const recent = [{concept: 'pho'}];
  assert.equal(pickConcept(wardrobe, recent, {productText: 'Nồi chiên gia dụng'}), 'bep');
  const batch = [];
  for (let i = 0; i < 3; i++) batch.push(pickConcept(wardrobe, recent, {productText: 'Viên uống thực phẩm bổ sung', exclude: batch}));
  assert.equal(batch[0], 'om-a');
  assert.equal(new Set(batch.map((k) => wardrobe[k].family ?? k)).size, 3);
  assert.ok(!batch.includes('pho'), 'family worn in the latest videos is skipped');
  assert.equal(pickConcept({}, recent), null);
});
