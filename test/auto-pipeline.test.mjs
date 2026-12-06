import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import config from '../channels.config.mjs';
import {validateSkillContent} from '../scripts/lib/skill-runner.mjs';
import {ROOT} from '../scripts/lib/util.mjs';
import {channelTimes, freeSlots, nextAvailableSlot, resolveScheduleDays} from '../scripts/publish.mjs';

const EXPECTED_TIMES = ['08:00', '09:00', '10:00', '12:00', '13:00', '15:30', '17:00', '18:00', '19:30', '20:00'];

function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function getMainChannel() {
  const ch = config.channels.find((c) => c.id === 'vukaykhampha');
  assert.ok(ch, 'vukaykhampha channel exists in channels.config.mjs');
  return ch;
}

function fillFullDays(fromDay, numDays) {
  const taken = [];
  let seq = 1;
  for (let d = 0; d < numDays; d++) {
    const day = addDays(fromDay, d);
    for (const time of EXPECTED_TIMES) {
      taken.push({
        slot: `${day} ${time}`,
        slug: `${day}-sp-${seq}-1`,
        product: `sp-${seq}`,
      });
      seq++;
    }
  }
  return taken;
}

test('nextAvailableSlot / freeSlots: khi 3 ngày đầu (daysAhead: 3) đã kín 10/10 slot thì tự tràn sang 08:00 ngày thứ 4', () => {
  const ch = getMainChannel();
  assert.deepEqual(channelTimes(ch), EXPECTED_TIMES);

  const fromDay = '2026-12-10';
  // Kín trọn 3 ngày đầu (ngày 1, 2, 3 = 30 slot)
  const taken3Days = fillFullDays(fromDay, 3);
  assert.equal(taken3Days.length, 30);

  // Trong khung mặc định daysAhead = 3 không còn slot trống nào
  const freeIn3Days = freeSlots(ch, taken3Days, fromDay, 3, `${fromDay} 00:00`);
  assert.deepEqual(freeIn3Days, []);

  // Tràn sang ngày thứ 4 (fromDay + 3) lúc 08:00
  const expectedDay4 = `${addDays(fromDay, 3)} 08:00`;
  const next = nextAvailableSlot(ch, taken3Days, 'san-pham-moi', {from: fromDay, maxDays: 30});
  assert.equal(next, expectedDay4);

  // Kiểm tra thêm: kín luôn 4 ngày (hôm nay + 3 ngày tới = 40 slot) thì tràn sang ngày tiếp theo (fromDay + 4) lúc 08:00
  const taken4Days = fillFullDays(fromDay, 4);
  assert.equal(taken4Days.length, 40);
  const nextAfter4 = nextAvailableSlot(ch, taken4Days, 'san-pham-moi', {from: fromDay, maxDays: 30});
  assert.equal(nextAfter4, `${addDays(fromDay, 4)} 08:00`);
});

test('nextAvailableSlot: tôn trọng productGapDays = 7 (sản phẩm A đăng ngày D → nhảy đúng D + 7 lúc 08:00)', () => {
  const ch = getMainChannel();
  assert.equal(ch.productGapDays ?? config.productGapDays, 7);

  const dayD = '2026-12-10';
  const taken = [
    {slot: `${dayD} 08:00`, slug: `${dayD}-san-pham-a-1`, product: 'san-pham-a'},
  ];

  // Cùng sản phẩm A phải nhảy đúng sang D + 7 lúc 08:00
  const nextA = nextAvailableSlot(ch, taken, 'san-pham-a', {from: dayD, maxDays: 30});
  assert.equal(nextA, `${addDays(dayD, 7)} 08:00`);

  // Sản phẩm khác B vẫn được xếp ngay vào slot trống kế tiếp trong ngày D (09:00)
  const nextB = nextAvailableSlot(ch, taken, 'san-pham-b', {from: dayD, maxDays: 30});
  assert.equal(nextB, `${dayD} 09:00`);

  // Nếu 08:00 ngày D + 7 đã có sản phẩm C chiếm thì sản phẩm A lấy 09:00 ngày D + 7
  const takenWithD7Busy = [
    ...taken,
    {slot: `${addDays(dayD, 7)} 08:00`, slug: `${addDays(dayD, 7)}-san-pham-c-1`, product: 'san-pham-c'},
  ];
  assert.equal(
    nextAvailableSlot(ch, takenWithD7Busy, 'san-pham-a', {from: dayD, maxDays: 30}),
    `${addDays(dayD, 7)} 09:00`,
  );

  // Nếu maxDays < productGapDays thì trả null
  assert.equal(nextAvailableSlot(ch, taken, 'san-pham-a', {from: dayD, maxDays: 5}), null);

  // allowSameProduct: true bỏ qua luật cách ngày
  assert.equal(
    nextAvailableSlot(ch, taken, 'san-pham-a', {from: dayD, maxDays: 30, allowSameProduct: true}),
    `${dayD} 09:00`,
  );

  // Truyền from dạng "YYYY-MM-DD HH:mm" bỏ qua các khung giờ đã qua trong ngày
  assert.equal(
    nextAvailableSlot(ch, [], 'san-pham-b', {from: `${dayD} 12:30`, maxDays: 30}),
    `${dayD} 13:00`,
  );
});

test('resolveScheduleDays và CLI --max-days hoạt động đúng luật tràn ngày & kiểm tra giá trị hợp lệ', () => {
  // schedule <video>... không truyền --days/--max-days → mặc định tràn 30 ngày
  assert.equal(resolveScheduleDays({auto: false, defaultDays: 3}), 30);
  assert.equal(resolveScheduleDays({auto: false, maxDays: '45', hasMaxDays: true, defaultDays: 3}), 45);
  assert.equal(resolveScheduleDays({auto: false, days: '7', hasDays: true, maxDays: '30', hasMaxDays: true, defaultDays: 3}), 30);
  assert.equal(resolveScheduleDays({auto: false, days: '14', hasDays: true, defaultDays: 3}), 14);

  // schedule --auto giữ mặc định daysAhead (3), nhưng mở rộng khi truyền --max-days
  assert.equal(resolveScheduleDays({auto: true, defaultDays: 3}), 3);
  assert.equal(resolveScheduleDays({auto: true, maxDays: '30', hasMaxDays: true, defaultDays: 3}), 30);
  assert.equal(resolveScheduleDays({auto: true, days: '7', hasDays: true, maxDays: '30', hasMaxDays: true, defaultDays: 3}), 30);
  assert.equal(resolveScheduleDays({auto: true, days: '14', hasDays: true, defaultDays: 3}), 14);

  // Giá trị --max-days không hợp lệ → lỗi
  assert.throws(() => resolveScheduleDays({maxDays: '0', hasMaxDays: true}), /--max-days phải là số nguyên ≥ 1/);
  assert.throws(() => resolveScheduleDays({maxDays: '-5', hasMaxDays: true}), /--max-days phải là số nguyên ≥ 1/);
  assert.throws(() => resolveScheduleDays({maxDays: 'abc', hasMaxDays: true}), /--max-days phải là số nguyên ≥ 1/);

  // Kiểm tra CLI publish.mjs từ chối --max-days 0
  const run = spawnSync(
    process.execPath,
    [path.join(ROOT, 'scripts/publish.mjs'), 'schedule', '--auto', '--channel', 'vukaykhampha', '--max-days', '0', '--dry-run'],
    {cwd: ROOT, encoding: 'utf8'},
  );
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /--max-days phải là số nguyên ≥ 1/);
});

test('.agents/skills/auto-pipeline/SKILL.md tồn tại, YAML frontmatter hợp lệ, đủ 3 skill và PIPELINE_RESULT', () => {
  const skillPath = path.join(ROOT, '.agents/skills/auto-pipeline/SKILL.md');
  assert.ok(existsSync(skillPath), 'SKILL.md exists');

  const raw = readFileSync(skillPath, 'utf8');
  const check = validateSkillContent('auto-pipeline', raw);
  assert.equal(check.ok, true, check.error ?? 'valid frontmatter');
  assert.equal(check.parsed.name, 'auto-pipeline');
  assert.ok(check.parsed.description.length > 20, 'description is meaningful');
  // Đảm bảo description trong frontmatter nằm trong dấu ngoặc kép
  assert.match(raw, /^---\r?\n[\s\S]*?\ndescription:\s*"[^"]+"\r?\n[\s\S]*?\n---/);

  // Bắt buộc đi qua đúng 3 skill chuyên môn
  assert.match(raw, /\.agents\/skills\/them-link\/SKILL\.md/);
  assert.match(raw, /\.agents\/skills\/lam-video-aff\/SKILL\.md/);
  assert.match(raw, /\.agents\/skills\/dang-video\/SKILL\.md/);

  // Đủ các hợp đồng PIPELINE_RESULT và bước quan trọng
  assert.match(raw, /PIPELINE_RESULT:\s*\{"status":"rejected"/);
  assert.match(raw, /PIPELINE_RESULT:\s*\{"status":"needs_review"/);
  assert.match(raw, /PIPELINE_RESULT:\s*\{"status":"done"/);
  assert.match(raw, /\.cache\/telegram-previews\//);
  assert.match(raw, /--max-days 30/);
  assert.match(raw, /auto_with_gate/);
  assert.match(raw, /--provider muse/);
  assert.match(raw, /--duration 20/);
  assert.match(raw, /be-heo/);
  assert.match(raw, /vukay/);
  assert.match(raw, /TPCN/);
  assert.match(raw, /mỹ phẩm/i);
  assert.match(raw, /phong thủy/i);
});

test('.agents/skills/dang-video/SKILL.md hợp lệ và đã bổ sung --max-days + /auto-pipeline', () => {
  const skillPath = path.join(ROOT, '.agents/skills/dang-video/SKILL.md');
  const raw = readFileSync(skillPath, 'utf8');
  const check = validateSkillContent('dang-video', raw);
  assert.equal(check.ok, true, check.error ?? 'valid frontmatter');
  assert.match(raw, /--max-days/);
  assert.match(raw, /auto-pipeline/);
});
