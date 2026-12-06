import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {test} from 'node:test';
import config from '../channels.config.mjs';
import {ROOT} from '../scripts/lib/util.mjs';
import {channelTimes, freeSlots, mergeZernioPostsIntoLedger, planSwap, platformCell} from '../scripts/publish.mjs';

const EXPECTED_TIMES = ['08:00', '09:00', '10:00', '12:00', '13:00', '15:30', '17:00', '18:00', '19:30', '20:00'];

function todayInTimezone(timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date()).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

test('channels.config.mjs: vukaykhampha uses 10 fixed slots/day and public TikTok posting (draft off)', () => {
  assert.equal(config.timezone, 'Asia/Ho_Chi_Minh');
  assert.equal(config.productGapDays, 7);

  const ch = config.channels.find((c) => c.id === 'vukaykhampha');
  assert.ok(ch, 'vukaykhampha channel exists');
  assert.notEqual(ch.enabled, false);
  assert.equal(ch.videosPerDay, 10);
  assert.deepEqual(ch.postTimes, EXPECTED_TIMES);
  assert.deepEqual(ch.postWindow, ['08:00', '20:30']);
  assert.equal(Boolean(ch.tiktok?.draft), false, 'TikTok draft mode must be disabled');
  assert.deepEqual(ch.hashtags, ['#vukaykhampha', '#vukayreview', '#daocaorau']);
  assert.equal(ch.mergeScriptHashtags, true);
  assert.equal(ch.maxHashtags, 8);
  assert.deepEqual(channelTimes(ch), EXPECTED_TIMES);
});

test('publish.mjs platformCell shows cart attachment status for published TikTok posts', () => {
  const base = {
    status: 'published',
    posts: [{platforms: [{platform: 'tiktok', status: 'published', url: 'https://www.tiktok.com/@vukaykhampha/video/123'}]}],
  };
  assert.match(platformCell({...base, cartAttached: false}, 'tiktok'), /🛒 chưa gắn giỏ/);
  assert.match(platformCell({...base}, 'tiktok'), /🛒 chưa gắn giỏ/);
  assert.match(platformCell({...base, cartAttached: true}, 'tiktok'), /🛒 đã gắn giỏ/);
});

test('publish.mjs json --days 2 outputs valid JSON with all 10 slots for tomorrow', () => {
  const stdout = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts/publish.mjs'), 'json', '--days', '2'],
    {cwd: ROOT, encoding: 'utf8'},
  );
  const data = JSON.parse(stdout);

  assert.equal(typeof data.generatedAt, 'string');
  assert.equal(data.timezone, 'Asia/Ho_Chi_Minh');
  assert.equal(data.daysAhead, 2);
  assert.ok(Array.isArray(data.channels));
  assert.ok(Array.isArray(data.readyVideos));

  const ch = data.channels.find((c) => c.id === 'vukaykhampha');
  assert.ok(ch, 'vukaykhampha channel included in JSON');
  assert.equal(ch.enabled, true);
  assert.deepEqual(ch.platforms, ['tiktok']);
  assert.equal(ch.videosPerDay, 10);
  assert.deepEqual(ch.postTimes, EXPECTED_TIMES);
  assert.equal(ch.draft, false);
  assert.equal(ch.productGapDays, 7);
  assert.deepEqual(ch.hashtags, ['#vukaykhampha', '#vukayreview', '#daocaorau']);
  assert.ok(Array.isArray(ch.slots));
  assert.ok(Array.isArray(ch.posts));
  assert.ok(Array.isArray(ch.rotation));

  const tomorrow = addDays(todayInTimezone(data.timezone), 1);
  const tomorrowSlots = ch.slots.filter((s) => s.day === tomorrow);
  assert.equal(tomorrowSlots.length, 10, `expected 10 slots for tomorrow (${tomorrow})`);
  assert.deepEqual(tomorrowSlots.map((s) => s.time), EXPECTED_TIMES);
  for (const s of tomorrowSlots) {
    assert.equal(s.slot, `${tomorrow} ${s.time}`);
    assert.ok(['occupied', 'proposed', 'empty'].includes(s.state));
  }
});

test('mergeZernioPostsIntoLedger: imports remote scheduled/published posts, updates moved slots, and cancels deleted remote posts', () => {
  const ch = {
    id: 'vukaykhampha',
    videosPerDay: 10,
    postTimes: EXPECTED_TIMES,
    accounts: [{platform: 'tiktok', accountId: 'acc-1', apiKeyEnv: 'ZERNIO_API_KEY'}],
  };

  const ledger = {
    videos: {
      '2026-12-06-local-1': {
        uploads: {},
        posts: [{
          channel: 'vukaykhampha',
          slot: '2026-12-06 17:00',
          status: 'scheduled',
          posts: [{apiKeyEnv: 'ZERNIO_API_KEY', postId: 'p-existing', status: 'scheduled', platforms: [{platform: 'tiktok', status: 'pending'}]}],
        }],
      },
      '2026-12-06-deleted-remotely': {
        uploads: {},
        posts: [{
          channel: 'vukaykhampha',
          slot: '2026-12-06 19:30',
          status: 'scheduled',
          posts: [{apiKeyEnv: 'ZERNIO_API_KEY', postId: 'p-gone', status: 'scheduled', platforms: [{platform: 'tiktok', status: 'pending'}]}],
        }],
      },
    },
  };

  const remotePosts = [
    // Existing post rescheduled in Zernio Studio from 17:00 -> 18:00
    {
      _id: 'p-existing',
      status: 'scheduled',
      scheduledFor: '2026-12-06T11:00:00.000Z', // 18:00 GMT+7
      content: 'Caption đã sửa trên Zernio',
      platforms: [{platform: 'tiktok', accountId: {_id: 'acc-1'}, status: 'pending'}],
    },
    // External scheduled post created from another machine
    {
      _id: 'p-remote-new',
      status: 'scheduled',
      scheduledFor: '2026-12-07T10:00:00.000Z', // 17:00 GMT+7
      title: 'Bộ khuếch đại WiFi',
      content: 'Review ngắn\n\n🛍️ Sản phẩm: Bộ khuếch đại WiFi 2 râu',
      tags: ['wifi', 'congnghe'],
      metadata: {slug: '2026-12-04-bo-khuech-dai-wifi-1', channel: 'vukaykhampha'},
      platforms: [{platform: 'tiktok', accountId: {_id: 'acc-1'}, status: 'pending'}],
    },
    // External failed post (must be skipped)
    {
      _id: 'p-remote-failed',
      status: 'failed',
      scheduledFor: '2026-12-06T03:00:00.000Z',
      content: 'Failed post',
      platforms: [{platform: 'tiktok', accountId: {_id: 'acc-1'}, status: 'failed'}],
    },
    // Post belonging to a different account (must be ignored)
    {
      _id: 'p-other-acc',
      status: 'scheduled',
      scheduledFor: '2026-12-06T12:30:00.000Z',
      content: 'Other channel',
      platforms: [{platform: 'tiktok', accountId: {_id: 'acc-other'}, status: 'pending'}],
    },
  ];

  const res = mergeZernioPostsIntoLedger(ledger, remotePosts, {
    channels: [ch],
    apiKeyEnv: 'ZERNIO_API_KEY',
    today: '2026-12-06',
    completeList: true,
  });

  assert.equal(res.imported, 1);
  assert.equal(res.updated, 2); // p-existing updated + p-gone cancelled

  // Existing post moved to 18:00
  assert.equal(ledger.videos['2026-12-06-local-1'].posts[0].slot, '2026-12-06 18:00');
  assert.equal(ledger.videos['2026-12-06-local-1'].posts[0].caption, 'Caption đã sửa trên Zernio');

  // Deleted post marked cancelled
  assert.equal(ledger.videos['2026-12-06-deleted-remotely'].posts[0].status, 'cancelled');

  // New external post imported cleanly and blocks 2026-12-07 17:00
  const imported = ledger.videos['2026-12-04-bo-khuech-dai-wifi-1'];
  assert.ok(imported);
  assert.equal(imported.source, 'zernio');
  assert.equal(imported.productName, 'Bộ khuếch đại WiFi 2 râu');
  assert.deepEqual(imported.hashtags, ['#wifi', '#congnghe']);
  assert.equal(imported.posts[0].slot, '2026-12-07 17:00');

  const taken = Object.entries(ledger.videos).flatMap(([slug, e]) =>
    e.posts.filter((r) => r.status !== 'cancelled').map((r) => ({slot: r.slot, slug, product: e.product})),
  );
  const freeTomorrow = freeSlots(ch, taken, '2026-12-07', 1, '2026-12-07 00:00');
  assert.equal(freeTomorrow.length, 9);
  assert.ok(!freeTomorrow.includes('2026-12-07 17:00'), '17:00 slot occupied on Zernio must not be offered as free');
});

test('planSwap: swaps two future scheduled posts and enforces productGapDays unless allowSameProduct is true', () => {
  const ch = {id: 'vukaykhampha', videosPerDay: 10, productGapDays: 7, postTimes: EXPECTED_TIMES};
  const makeRec = (status, slot, postId) => ({
    channel: 'vukaykhampha',
    slot,
    status,
    posts: [{apiKeyEnv: 'ZERNIO_API_KEY', postId, status}],
  });
  const taken = [
    {slug: 'vid-a', product: 'sp-a', slot: '2026-12-07 09:00', record: makeRec('scheduled', '2026-12-07 09:00', 'p-a')},
    {slug: 'vid-b', product: 'sp-b', slot: '2026-12-08 17:00', record: makeRec('scheduled', '2026-12-08 17:00', 'p-b')},
    {slug: 'vid-pub', product: 'sp-c', slot: '2026-12-06 09:00', record: makeRec('published', '2026-12-06 09:00', 'p-c')},
  ];

  // Clean swap
  const ok = planSwap(ch, taken, 'vid-a', 'vid-b', {after: '2026-12-06 16:00'});
  assert.equal(ok.ok, true);
  assert.equal(ok.moves[0].slug, 'vid-a');
  assert.equal(ok.moves[0].to, '2026-12-08 17:00');
  assert.equal(ok.moves[1].slug, 'vid-b');
  assert.equal(ok.moves[1].to, '2026-12-07 09:00');

  // Rejects published or same video
  assert.equal(planSwap(ch, taken, 'vid-a', 'vid-pub', {after: '2026-12-06 16:00'}).code, 'NOT_MOVABLE');
  assert.equal(planSwap(ch, taken, 'vid-a', 'vid-a', {after: '2026-12-06 16:00'}).code, 'INVALID_ARGS');

  // Detects productGapDays conflict when moving sp-a into a day near another sp-a post
  const withClash = [
    ...taken,
    {slug: 'vid-a-old', product: 'sp-a', slot: '2026-12-12 09:00', record: makeRec('scheduled', '2026-12-12 09:00', 'p-a2')},
    {slug: 'vid-far', product: 'sp-d', slot: '2026-12-15 10:00', record: makeRec('scheduled', '2026-12-15 10:00', 'p-d')},
  ];
  const conflict = planSwap(ch, withClash, 'vid-a', 'vid-far', {after: '2026-12-06 16:00'});
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'PRODUCT_CONFLICT');

  // Override with allowSameProduct
  const forced = planSwap(ch, withClash, 'vid-a', 'vid-far', {after: '2026-12-06 16:00', allowSameProduct: true});
  assert.equal(forced.ok, true);
});
