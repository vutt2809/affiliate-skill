import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, it} from 'node:test';
import {QueueDB} from '../vps-bot/src/db.mjs';
import {extractTikTokItems, resolveTikTokLink} from '../vps-bot/src/parser.mjs';
import {createBotServer} from '../vps-bot/src/server.mjs';
import {TelegramBot} from '../vps-bot/src/telegram.mjs';

// ---------------------------------------------------------------------------
// Helpers for mocking Telegram Bot API fetch calls
// ---------------------------------------------------------------------------

function createMockTelegramFetch() {
  const calls = [];
  let msgSeq = 100;

  async function fetchImpl(url, opts = {}) {
    const parsed = new URL(url);
    const method = parsed.pathname.split('/').pop();
    let payload = null;
    let isFormData = false;

    if (opts.body instanceof FormData) {
      isFormData = true;
      payload = {};
      for (const [k, v] of opts.body.entries()) {
        if (v instanceof Blob) {
          payload[k] = {
            type: v.type,
            size: v.size,
            name: v.name ?? null,
          };
        } else {
          payload[k] = v;
        }
      }
    } else if (typeof opts.body === 'string') {
      payload = JSON.parse(opts.body);
    }

    calls.push({method, payload, isFormData, url});

    const result =
      method === 'sendMessage' || method === 'sendPhoto'
        ? {message_id: ++msgSeq, chat: {id: Number(payload?.chat_id ?? 0)}}
        : true;

    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({ok: true, result});
      },
    };
  }

  return {calls, fetchImpl};
}

async function httpJson(baseUrl, pathname, {method = 'GET', headers = {}, body} = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(body !== undefined ? {'Content-Type': 'application/json'} : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return {status: res.status, json};
}

// ---------------------------------------------------------------------------
// 1. Parser tests (extractTikTokItems & resolveTikTokLink)
// ---------------------------------------------------------------------------

describe('vps-bot/parser', () => {
  it('extracts bare TikTok share link', () => {
    const items = extractTikTokItems('https://vt.tiktok.com/ZS95UDwmCDYpV-Fw2lh/');
    assert.equal(items.length, 1);
    assert.equal(items[0].rawUrl, 'https://vt.tiktok.com/ZS95UDwmCDYpV-Fw2lh/');
    assert.equal(items[0].titleHint, '');
    assert.equal(items[0].characterHint, null);
    assert.equal(items[0].priority, 0);
    assert.equal(items[0].forceQuality, false);
  });

  it('extracts title + link from forwarded "Nhóm săn sản phẩm win" message', () => {
    const msg =
      '[TẾT 2027] Đèn Lồng Vải Nhung Đỏ Treo Trang Trí Tết Cổ Điển https://vt.tiktok.com/ZS95UDwmCDYpV-Fw2lh/';
    const items = extractTikTokItems(msg);
    assert.equal(items.length, 1);
    assert.equal(items[0].rawUrl, 'https://vt.tiktok.com/ZS95UDwmCDYpV-Fw2lh/');
    assert.equal(items[0].titleHint, '[TẾT 2027] Đèn Lồng Vải Nhung Đỏ Treo Trang Trí Tết Cổ Điển');
    assert.equal(items[0].characterHint, null);
    assert.equal(items[0].priority, 0);
  });

  it('extracts multiple links with per-item title, character hints (nữ/nam), priority (gấp) & #force', () => {
    const msg = [
      '1. [TẾT 2027] Đèn Lồng Vải Nhung Đỏ https://vt.tiktok.com/ZS95AAA111/ nữ gấp',
      '2. Máy cạo râu mini inox chống nước https://vm.tiktok.com/ZS95BBB222/ nam #force',
      '3. Bộ bát thủy tinh cổ điển https://shop.tiktok.com/view/product/1730999888777 #beheo #top',
    ].join('\n');

    const items = extractTikTokItems(msg);
    assert.equal(items.length, 3);

    assert.equal(items[0].rawUrl, 'https://vt.tiktok.com/ZS95AAA111/');
    assert.equal(items[0].titleHint, '[TẾT 2027] Đèn Lồng Vải Nhung Đỏ');
    assert.equal(items[0].characterHint, 'be-heo');
    assert.equal(items[0].priority, 1);
    assert.equal(items[0].forceQuality, false);

    assert.equal(items[1].rawUrl, 'https://vm.tiktok.com/ZS95BBB222/');
    assert.equal(items[1].titleHint, 'Máy cạo râu mini inox chống nước');
    assert.equal(items[1].characterHint, 'vukay');
    assert.equal(items[1].priority, 0);
    assert.equal(items[1].forceQuality, true);

    assert.equal(items[2].productId, '1730999888777');
    assert.equal(items[2].titleHint, 'Bộ bát thủy tinh cổ điển');
    assert.equal(items[2].characterHint, 'be-heo');
    assert.equal(items[2].priority, 1);
  });

  it('supports photo caption, Vũ Kay / Bé Heo names, truncation <= 120 chars, and avoids mid-title "nữ" false positive', () => {
    const longTitle =
      'Áo khoác nữ mùa đông lót lông cừu siêu ấm form rộng thời trang Hàn Quốc cao cấp chống gió chống nước cực tốt dành cho mùa lạnh 2027';
    const items = extractTikTokItems('', `${longTitle}\nhttps://vt.tiktok.com/ZS95CCC333/`);
    assert.equal(items.length, 1);
    assert.ok(items[0].titleHint.length <= 120);
    assert.equal(items[0].characterHint, null);

    const explicit = extractTikTokItems('Vũ Kay ưu tiên\nBình giữ nhiệt 1 lít\nhttps://vt.tiktok.com/ZS95DDD444/');
    assert.equal(explicit[0].characterHint, 'vukay');
    assert.equal(explicit[0].priority, 1);
    assert.equal(explicit[0].titleHint, 'Bình giữ nhiệt 1 lít');

    const explicitBeHeo = extractTikTokItems('Kệ mỹ phẩm xoay 360\nhttps://vt.tiktok.com/ZS95EEE555/\nbé heo');
    assert.equal(explicitBeHeo[0].characterHint, 'be-heo');
  });

  it('resolves TikTok redirects up to 6 hops and extracts productId', async () => {
    const redirects = new Map([
      ['https://vt.tiktok.com/ZS95SHORT/', 'https://m.tiktok.com/redirect?step=2'],
      ['https://m.tiktok.com/redirect?step=2', 'https://shop.tiktok.com/view/product/1729456789012?region=VN'],
    ]);

    const fakeFetch = async (url) => {
      const next = redirects.get(url);
      if (next) {
        return {status: 302, headers: new Headers({location: next})};
      }
      return {status: 200, headers: new Headers()};
    };

    const res = await resolveTikTokLink('https://vt.tiktok.com/ZS95SHORT/', {fetchImpl: fakeFetch});
    assert.equal(res.hops, 2);
    assert.equal(res.productId, '1729456789012');
    assert.equal(res.finalUrl, 'https://shop.tiktok.com/view/product/1729456789012?region=VN');
  });
});

// ---------------------------------------------------------------------------
// 2. QueueDB tests (WAL, dedup, FIFO claim, lease reclaim, paused behavior)
// ---------------------------------------------------------------------------

describe('vps-bot/db QueueDB', () => {
  it('initializes WAL mode and busy_timeout on file-backed SQLite', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'vps-bot-db-'));
    const file = path.join(dir, 'queue.sqlite');
    const db = new QueueDB(file);
    try {
      const mode = db.db.prepare('PRAGMA journal_mode').get();
      const timeout = db.db.prepare('PRAGMA busy_timeout').get();
      assert.equal(String(mode.journal_mode).toLowerCase(), 'wal');
      assert.equal(Number(timeout.timeout), 5000);
    } finally {
      db.close();
      rmSync(dir, {recursive: true, force: true});
    }
  });

  it('handles enqueue, product_id dedup (active + 7d done), force_duplicate, and sequential priority claim', () => {
    let clock = Date.parse('2026-12-06T10:00:00.000Z');
    const db = new QueueDB(':memory:', {now: () => clock});

    try {
      const a = db.enqueueJob({
        type: 'create_video',
        raw_url: 'https://vt.tiktok.com/A/',
        product_id: '173000000001',
        title_hint: 'Sản phẩm A',
      });
      assert.equal(a.duplicate, false);
      assert.equal(a.job.id, 1);

      // Duplicate by product_id while queued
      const dup1 = db.enqueueJob({
        type: 'create_video',
        raw_url: 'https://vt.tiktok.com/A-another-shortlink/',
        product_id: '173000000001',
      });
      assert.equal(dup1.duplicate, true);
      assert.equal(dup1.existing.id, a.job.id);

      // Force duplicate bypasses dedup
      const forced = db.enqueueJob({
        type: 'create_video',
        raw_url: 'https://vt.tiktok.com/A-forced/',
        product_id: '173000000001',
        force_duplicate: true,
        priority: 1,
      });
      assert.equal(forced.duplicate, false);
      assert.equal(forced.job.id, 2);

      // Priority job claimed first, then FIFO
      const first = db.claimNextJob('worker-1', 60_000);
      assert.equal(first.id, 2);
      assert.equal(first.status, 'running');
      assert.equal(first.attempts, 1);

      const second = db.claimNextJob('worker-1', 60_000);
      assert.equal(second.id, 1);

      // Complete both -> still deduped within 7 days
      db.completeJob(1, {status: 'done', result: {videoSlug: 'v1'}});
      db.completeJob(2, {status: 'done', result: {videoSlug: 'v2'}});

      clock += 3 * 24 * 60 * 60 * 1000; // +3 days
      const dupWithin7d = db.enqueueJob({
        type: 'create_video',
        raw_url: 'https://vt.tiktok.com/A-3d/',
        product_id: '173000000001',
      });
      assert.equal(dupWithin7d.duplicate, true);

      // After > 7 days -> allowed again
      clock += 5 * 24 * 60 * 60 * 1000; // +8 days total
      const after7d = db.enqueueJob({
        type: 'create_video',
        raw_url: 'https://vt.tiktok.com/A-8d/',
        product_id: '173000000001',
      });
      assert.equal(after7d.duplicate, false);
    } finally {
      db.close();
    }
  });

  it('reclaims expired leases: requeues when attempts < 2, marks failed on second timeout', () => {
    let clock = Date.parse('2026-12-06T10:00:00.000Z');
    const db = new QueueDB(':memory:', {now: () => clock});

    try {
      const {job} = db.enqueueJob({
        type: 'create_video',
        raw_url: 'https://vt.tiktok.com/LEASE/',
        product_id: '173000000099',
      });

      // Attempt 1
      const c1 = db.claimNextJob('worker-1', 10_000);
      assert.equal(c1.id, job.id);
      assert.equal(c1.attempts, 1);

      // Lease expires -> attempt 1 < 2 -> requeued and immediately claimed as attempt 2
      clock += 15_000;
      const c2 = db.claimNextJob('worker-2', 10_000);
      assert.equal(c2.id, job.id);
      assert.equal(c2.attempts, 2);
      assert.equal(c2.worker_id, 'worker-2');

      // Heartbeat extends lease
      clock += 8_000;
      const hb = db.heartbeatJob(job.id, 'worker-2', {stage: 'generating_clips'}, 10_000);
      assert.equal(hb.ok, true);
      assert.equal(hb.job.stage, 'generating_clips');

      // Wrong worker rejected
      const wrongHb = db.heartbeatJob(job.id, 'worker-1', {stage: 'bad'}, 10_000);
      assert.equal(wrongHb.ok, false);

      // Lease expires after attempt 2 -> NOT < 2 -> marked failed
      clock += 15_000;
      const c3 = db.claimNextJob('worker-3', 10_000);
      assert.equal(c3, null);

      const finalJob = db.getJob(job.id);
      assert.equal(finalJob.status, 'failed');
      assert.match(finalJob.error_message, /Mất kết nối worker/i);
    } finally {
      db.close();
    }
  });

  it('blocks create_video when paused but still claims cancel_schedule and mark_cart', () => {
    const db = new QueueDB(':memory:');
    try {
      db.setPaused(true);
      assert.equal(db.isPaused(), true);

      const vid = db.enqueueJob({
        type: 'create_video',
        raw_url: 'https://vt.tiktok.com/PAUSED/',
        product_id: '173000000077',
      }).job;

      // Cannot claim create_video while paused
      assert.equal(db.claimNextJob('worker-1'), null);

      // Lightweight control jobs ARE claimed even while paused
      const cancelJob = db.enqueueJob({type: 'cancel_schedule', payload: {videoSlug: 'v-1'}}).job;
      const cartJob = db.enqueueJob({type: 'mark_cart', payload: {videoSlug: 'v-2'}}).job;

      const c1 = db.claimNextJob('worker-1');
      assert.equal(c1.id, cancelJob.id);
      assert.equal(c1.type, 'cancel_schedule');

      const c2 = db.claimNextJob('worker-1');
      assert.equal(c2.id, cartJob.id);
      assert.equal(c2.type, 'mark_cart');

      // Still does not claim create_video while paused
      assert.equal(db.claimNextJob('worker-1'), null);

      // Unpause -> create_video is now claimable
      db.setPaused(false);
      const c3 = db.claimNextJob('worker-1');
      assert.equal(c3.id, vid.id);
      assert.equal(c3.type, 'create_video');
    } finally {
      db.close();
    }
  });
});

// ---------------------------------------------------------------------------
// 3. HTTP Server + Telegram Bot Integration Tests (on port: 0)
// ---------------------------------------------------------------------------

describe('vps-bot HTTP server & Telegram integration', () => {
  it('enforces Bearer auth, wakes long-poll immediately on new job & /run, handles heartbeat/report/snapshot', async () => {
    let clock = Date.parse('2026-12-06T12:00:00.000Z');
    const db = new QueueDB(':memory:', {now: () => clock});
    const mockTg = createMockTelegramFetch();

    const telegram = new TelegramBot({
      token: 'TEST_BOT_TOKEN',
      db,
      allowedUserIds: ['777001'],
      fetchImpl: mockTg.fetchImpl,
      resolveLinkImpl: async (url) => ({
        rawUrl: url,
        finalUrl: 'https://shop.tiktok.com/view/product/1730999000111',
        productId: '1730999000111',
        ogTitle: null,
        hops: 1,
      }),
      heartbeatThrottleMs: 4000,
      now: () => clock,
      logger: {log() {}, warn() {}, error() {}},
    });

    const WORKER_SECRET = 'test-worker-secret-xyz';
    const WEBHOOK_SECRET = 'test-webhook-secret-abc';
    const botServer = createBotServer({
      db,
      telegram,
      workerSecret: WORKER_SECRET,
      webhookSecret: WEBHOOK_SECRET,
      now: () => clock,
      logger: {log() {}, warn() {}, error() {}},
    });

    const {port} = await botServer.listen(0, '127.0.0.1');
    const baseUrl = `http://127.0.0.1:${port}`;
    const authHeaders = {Authorization: `Bearer ${WORKER_SECRET}`};

    try {
      // 1) Auth checks: 401 when missing or wrong token
      const noAuth = await httpJson(baseUrl, '/api/worker/state');
      assert.equal(noAuth.status, 401);

      const badAuth = await httpJson(baseUrl, '/api/worker/claim', {
        method: 'POST',
        headers: {Authorization: 'Bearer wrong-token'},
        body: {workerId: 'w1', waitMs: 0},
      });
      assert.equal(badAuth.status, 401);

      // Webhook wrong secret -> 403
      const badHook = await httpJson(baseUrl, '/telegram/webhook/wrong-secret', {
        method: 'POST',
        body: {},
      });
      assert.equal(badHook.status, 403);

      // 2) Long-poll /api/worker/claim wakes immediately (< 500ms) when Telegram forwards a link
      const claimStart = Date.now();
      const longPollPromise = httpJson(baseUrl, '/api/worker/claim', {
        method: 'POST',
        headers: authHeaders,
        body: {workerId: 'laptop-1', waitMs: 15_000},
      });

      // Give server 40ms to enter long-poll wait state
      await new Promise((r) => setTimeout(r, 40));

      // Health reports workerOnline = true during active long-poll
      const health = await httpJson(baseUrl, '/health');
      assert.equal(health.status, 200);
      assert.equal(health.json.ok, true);
      assert.equal(health.json.workerOnline, true);

      // Forward a TikTok link via webhook from authorized user 777001
      const hookRes = await httpJson(baseUrl, `/telegram/webhook/${WEBHOOK_SECRET}`, {
        method: 'POST',
        body: {
          update_id: 1,
          message: {
            message_id: 50,
            chat: {id: 777001},
            from: {id: 777001},
            text: '[TẾT 2027] Đèn Lồng Vải Nhung Đỏ https://vt.tiktok.com/ZS95UDwmCDYpV-Fw2lh/',
          },
        },
      });
      assert.equal(hookRes.status, 200);

      const claimed = await longPollPromise;
      const elapsedMs = Date.now() - claimStart;
      assert.equal(claimed.status, 200);
      assert.ok(claimed.json.job, 'Expected long-poll to receive newly enqueued job');
      assert.equal(claimed.json.job.product_id, '1730999000111');
      assert.ok(elapsedMs < 500, `Expected instant wake (<500ms), got ${elapsedMs}ms`);

      const jobId = claimed.json.job.id;

      // 3) Heartbeat throttling (min 4s between Telegram editMessageText)
      const hb1 = await httpJson(baseUrl, '/api/worker/heartbeat', {
        method: 'POST',
        headers: authHeaders,
        body: {jobId, workerId: 'laptop-1', stage: 'research', message: 'Đang lấy thông tin SP'},
      });
      assert.equal(hb1.status, 200);
      assert.equal(hb1.json.progress.edited, true);

      // Rapid second heartbeat 1s later -> throttled
      clock += 1000;
      const hb2 = await httpJson(baseUrl, '/api/worker/heartbeat', {
        method: 'POST',
        headers: authHeaders,
        body: {jobId, workerId: 'laptop-1', stage: 'script', message: 'Đang viết kịch bản'},
      });
      assert.equal(hb2.status, 200);
      assert.equal(hb2.json.progress.skipped, true);
      assert.equal(hb2.json.progress.reason, 'throttled');

      // Third heartbeat 4.5s later -> edits Telegram again
      clock += 4500;
      const hb3 = await httpJson(baseUrl, '/api/worker/heartbeat', {
        method: 'POST',
        headers: authHeaders,
        body: {jobId, workerId: 'laptop-1', stage: 'render', message: 'Đang ghép video'},
      });
      assert.equal(hb3.status, 200);
      assert.equal(hb3.json.progress.edited, true);

      // 4) Report with checkBase64 image -> updates DB & calls sendPhoto with [🗑️ Hủy lịch] button
      const tinyJpgBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');
      const reportRes = await httpJson(baseUrl, '/api/worker/report', {
        method: 'POST',
        headers: authHeaders,
        body: {
          jobId,
          workerId: 'laptop-1',
          status: 'done',
          result: {
            videoSlug: '2026-12-06-den-long-1',
            channel: 'vukaykhampha',
            slot: '2026-12-06 19:30',
            title: 'Đèn lồng vải nhung đỏ Tết 2027',
          },
          images: {checkBase64: tinyJpgBase64},
        },
      });
      assert.equal(reportRes.status, 200);
      assert.equal(reportRes.json.job.status, 'done');
      assert.equal(reportRes.json.notified, true);

      const photoCall = mockTg.calls.find((c) => c.method === 'sendPhoto');
      assert.ok(photoCall, 'Expected sendPhoto to be called for checkBase64');
      assert.equal(photoCall.isFormData, true);
      assert.match(photoCall.payload.reply_markup, /cancel_schedule:1/);

      // 5) Pause -> enqueue job -> long-poll -> /run wakes long-poll immediately (< 500ms)
      await telegram.handleUpdate({
        update_id: 2,
        message: {message_id: 51, chat: {id: 777001}, from: {id: 777001}, text: '/pause'},
      });
      assert.equal(db.isPaused(), true);

      const pausedJob = db.enqueueJob({
        type: 'create_video',
        raw_url: 'https://vt.tiktok.com/PAUSED_WAKE/',
        product_id: '1730999000222',
        title_hint: 'Sản phẩm chờ chạy',
        chat_id: '777001',
      }).job;

      const wakeStart = Date.now();
      const pollPaused = httpJson(baseUrl, '/api/worker/claim', {
        method: 'POST',
        headers: authHeaders,
        body: {workerId: 'laptop-1', waitMs: 15_000},
      });
      await new Promise((r) => setTimeout(r, 40));

      // Trigger /run
      await telegram.handleUpdate({
        update_id: 3,
        message: {message_id: 52, chat: {id: 777001}, from: {id: 777001}, text: '/run'},
      });

      const wokeRes = await pollPaused;
      const wakeElapsed = Date.now() - wakeStart;
      assert.equal(wokeRes.status, 200);
      assert.equal(wokeRes.json.job?.id, pausedJob.id);
      assert.ok(wakeElapsed < 500, `Expected /run instant wake (<500ms), got ${wakeElapsed}ms`);

      // Report needs_review -> check inline buttons [🔄 Render lại] & [✅ Vẫn lên lịch]
      await httpJson(baseUrl, '/api/worker/report', {
        method: 'POST',
        headers: authHeaders,
        body: {
          jobId: pausedJob.id,
          workerId: 'laptop-1',
          status: 'needs_review',
          result: {videoSlug: '2026-12-06-sp-cho-1', dialogueIssues: ['Lệch câu cuối']},
          error: 'Lời thoại chưa khớp',
        },
      });
      const reviewMsg = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1);
      const reviewButtons = JSON.stringify(reviewMsg.payload.reply_markup);
      assert.match(reviewButtons, new RegExp(`retry_job:${pausedJob.id}`));
      assert.match(reviewButtons, new RegExp(`approve_schedule:${pausedJob.id}`));

      // Clicking approve_schedule:<id> creates approve_schedule lightweight job
      await telegram.handleUpdate({
        update_id: 4,
        callback_query: {
          id: 'cb-approve',
          from: {id: 777001},
          message: {chat: {id: 777001}},
          data: `approve_schedule:${pausedJob.id}`,
        },
      });
      const approveJobs = db.listJobs({type: 'approve_schedule'});
      assert.equal(approveJobs.length, 1);
      assert.equal(approveJobs[0].payload.videoSlug, '2026-12-06-sp-cho-1');

      // 6) Snapshot save + /lich + /giohang + mark_cart callback
      const snapPayload = {
        today: '2026-12-06',
        nowClock: '2026-12-06 12:00',
        days: [
          {date: '2026-12-06', label: 'CN 06/12', isToday: true, isPast: false},
          {date: '2026-12-07', label: 'T2 07/12', isToday: false, isPast: false},
        ],
        channels: [
          {
            channel: {id: 'vukaykhampha', name: 'Vũ Kay Khám Phá', videosPerDay: 10},
            times: ['13:00', '18:00'],
            days: [
              {date: '2026-12-06', label: 'CN 06/12', isToday: true, isPast: false},
              {date: '2026-12-07', label: 'T2 07/12', isToday: false, isPast: false},
            ],
            rows: [
              {
                time: '13:00',
                cells: [
                  {
                    state: 'scheduled',
                    day: '2026-12-06',
                    time: '13:00',
                    slot: '2026-12-06 13:00',
                    productName: 'Đèn lồng Tết',
                  },
                  {state: 'empty', day: '2026-12-07', time: '13:00', slot: '2026-12-07 13:00'},
                ],
              },
              {
                time: '18:00',
                cells: [
                  {state: 'empty', day: '2026-12-06', time: '18:00', slot: '2026-12-06 18:00'},
                  {state: 'empty', day: '2026-12-07', time: '18:00', slot: '2026-12-07 18:00'},
                ],
              },
            ],
            offSlotDays: [],
          },
        ],
        needsCart: [
          {
            videoSlug: '2026-12-03-okia-tay-bon-cau-1',
            channel: 'vukaykhampha',
            slot: '2026-12-03 23:11',
            productName: 'Combo 2 chai tẩy bồn cầu Okia',
            tiktokUrl: 'https://www.tiktok.com/@vukaykhampha/video/7715237133996330258',
            productLink: 'https://vt.tiktok.com/ZS95OKIA/',
          },
        ],
      };

      const snapRes = await httpJson(baseUrl, '/api/worker/snapshot', {
        method: 'POST',
        headers: authHeaders,
        body: {key: 'schedule', payload: snapPayload, workerId: 'laptop-1'},
      });
      assert.equal(snapRes.status, 200);
      assert.deepEqual(snapRes.json.savedKeys, ['schedule']);

      const stateRes = await httpJson(baseUrl, '/api/worker/state', {headers: authHeaders});
      assert.equal(stateRes.status, 200);
      assert.ok(stateRes.json.snapshots.schedule);

      // /lich reads SQLite snapshot cleanly
      await telegram.handleUpdate({
        update_id: 5,
        message: {message_id: 53, chat: {id: 777001}, from: {id: 777001}, text: '/lich'},
      });
      const lichMsg = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1);
      assert.match(lichMsg.payload.text, /1\/10/);
      assert.match(lichMsg.payload.text, /2026-12-06 18:00/);
      assert.match(lichMsg.payload.text, /Đèn lồng Tết/);

      // /giohang shows link + [✅ Đã gắn giỏ] button
      await telegram.handleUpdate({
        update_id: 6,
        message: {message_id: 54, chat: {id: 777001}, from: {id: 777001}, text: '/giohang'},
      });
      const cartMsg = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1);
      assert.match(cartMsg.payload.text, /Combo 2 chai tẩy bồn cầu Okia/);
      assert.match(cartMsg.payload.text, /7715237133996330258/);
      const cartCb = cartMsg.payload.reply_markup.inline_keyboard[0][0].callback_data;
      assert.equal(cartCb, 'mark_cart:2026-12-03-okia-tay-bon-cau-1');

      // Clicking mark_cart enqueues lightweight mark_cart job
      await telegram.handleUpdate({
        update_id: 7,
        callback_query: {
          id: 'cb-cart',
          from: {id: 777001},
          message: {chat: {id: 777001}},
          data: cartCb,
        },
      });
      const cartJobs = db.listJobs({type: 'mark_cart'});
      assert.equal(cartJobs.length, 1);
      assert.equal(cartJobs[0].payload.videoSlug, '2026-12-03-okia-tay-bon-cau-1');
    } finally {
      await botServer.close();
      db.close();
    }
  });

  it('blocks unauthorized Telegram users and enforces one-time /start <PAIR_CODE> auto-claim', async () => {
    // Part A: Explicit env whitelist rejects stranger
    const db1 = new QueueDB(':memory:');
    const mock1 = createMockTelegramFetch();
    const bot1 = new TelegramBot({
      token: 'TEST_TOKEN',
      db: db1,
      allowedUserIds: '10001',
      fetchImpl: mock1.fetchImpl,
      logger: {log() {}, warn() {}, error() {}},
    });

    try {
      const r1 = await bot1.handleUpdate({
        update_id: 10,
        message: {
          message_id: 1,
          chat: {id: 99999},
          from: {id: 99999},
          text: 'https://vt.tiktok.com/ZS95HACKER/',
        },
      });
      assert.equal(r1.authorized, false);
      assert.equal(db1.listJobs().length, 0);

      const cbReject = await bot1.handleUpdate({
        update_id: 11,
        callback_query: {
          id: 'cb-hack',
          from: {id: 99999},
          message: {chat: {id: 99999}},
          data: 'cmd:run',
        },
      });
      assert.equal(cbReject.authorized, false);
      assert.ok(mock1.calls.some((c) => c.method === 'answerCallbackQuery' && c.payload.show_alert === true));
    } finally {
      db1.close();
    }

    // Part B: Empty whitelist + TELEGRAM_PAIR_CODE allows one-time owner binding only
    const db2 = new QueueDB(':memory:');
    const mock2 = createMockTelegramFetch();
    const bot2 = new TelegramBot({
      token: 'TEST_TOKEN',
      db: db2,
      allowedUserIds: '',
      pairCode: 'pair-9f8e7d',
      fetchImpl: mock2.fetchImpl,
      logger: {log() {}, warn() {}, error() {}},
    });

    try {
      // Stranger sending link before pairing -> blocked
      const pre = await bot2.handleUpdate({
        update_id: 20,
        message: {message_id: 1, chat: {id: 55555}, from: {id: 55555}, text: 'https://vt.tiktok.com/ZS95STRANGER/'},
      });
      assert.equal(pre.authorized, false);
      assert.equal(db2.listJobs().length, 0);

      // Wrong pair code -> blocked
      const wrongCode = await bot2.handleUpdate({
        update_id: 21,
        message: {message_id: 2, chat: {id: 55555}, from: {id: 55555}, text: '/start wrong-code'},
      });
      assert.equal(wrongCode.authorized, false);
      assert.deepEqual(db2.getAllowedUserIds(), []);

      // Correct pair code -> binds user 20002 once
      const paired = await bot2.handleUpdate({
        update_id: 22,
        message: {message_id: 3, chat: {id: 20002}, from: {id: 20002}, text: '/start pair-9f8e7d'},
      });
      assert.equal(paired.paired, true);
      assert.deepEqual(db2.getAllowedUserIds(), ['20002']);
      assert.equal(db2.getOwnerChatId(), '20002');

      // Another stranger trying the same pair code AFTER pairing -> rejected!
      const secondAttempt = await bot2.handleUpdate({
        update_id: 23,
        message: {message_id: 4, chat: {id: 30003}, from: {id: 30003}, text: '/start pair-9f8e7d'},
      });
      assert.equal(secondAttempt.authorized, false);
      assert.deepEqual(db2.getAllowedUserIds(), ['20002']);
    } finally {
      db2.close();
    }
  });

  it('handles /start, /queue, /cancel, rejected->force_quality, retry_job, cancel_schedule, force_dup, long mark_cart slug, and aborted long-poll cleanup', async () => {
    const db = new QueueDB(':memory:');
    const mockTg = createMockTelegramFetch();
    const telegram = new TelegramBot({
      token: 'TEST_BOT_TOKEN',
      db,
      allowedUserIds: ['888001'],
      fetchImpl: mockTg.fetchImpl,
      resolveLinkImpl: async (url) => ({
        rawUrl: url,
        finalUrl: url,
        productId: '1730555666777',
        ogTitle: null,
        hops: 0,
      }),
      logger: {log() {}, warn() {}, error() {}},
    });

    const WORKER_SECRET = 'worker-sec-2';
    const botServer = createBotServer({
      db,
      telegram,
      workerSecret: WORKER_SECRET,
      logger: {log() {}, warn() {}, error() {}},
    });
    const {port} = await botServer.listen(0, '127.0.0.1');
    const baseUrl = `http://127.0.0.1:${port}`;
    const authHeaders = {Authorization: `Bearer ${WORKER_SECRET}`};

    try {
      // /start control panel
      await telegram.handleUpdate({
        update_id: 100,
        message: {message_id: 1, chat: {id: 888001}, from: {id: 888001}, text: '/start'},
      });
      const startMsg = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1);
      assert.match(startMsg.payload.text, /Laptop Worker/);
      assert.match(JSON.stringify(startMsg.payload.reply_markup), /cmd:run/);

      // Forward link twice -> 2nd triggers duplicate warning with force_dup button
      await telegram.handleUpdate({
        update_id: 101,
        message: {message_id: 2, chat: {id: 888001}, from: {id: 888001}, text: 'Nồi chiên https://vt.tiktok.com/ZS95DUP/'},
      });
      await telegram.handleUpdate({
        update_id: 102,
        message: {message_id: 3, chat: {id: 888001}, from: {id: 888001}, text: 'Nồi chiên https://vt.tiktok.com/ZS95DUP/'},
      });
      const dupMsg = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1);
      assert.match(JSON.stringify(dupMsg.payload.reply_markup), /force_dup:1/);

      // Click force_dup:1 -> creates job #2
      await telegram.handleUpdate({
        update_id: 103,
        callback_query: {id: 'cb-dup', from: {id: 888001}, message: {chat: {id: 888001}}, data: 'force_dup:1'},
      });
      assert.equal(db.listJobs({type: 'create_video'}).length, 2);

      // /queue & /cancel 2
      await telegram.handleUpdate({
        update_id: 104,
        message: {message_id: 4, chat: {id: 888001}, from: {id: 888001}, text: '/queue'},
      });
      await telegram.handleUpdate({
        update_id: 105,
        message: {message_id: 5, chat: {id: 888001}, from: {id: 888001}, text: '/cancel 2'},
      });
      assert.equal(db.getJob(2).status, 'cancelled');

      // Claim job #1, report rejected -> sends [⚠️ Vẫn ép làm] -> click force_quality:1
      const c1 = db.claimNextJob('w1');
      assert.equal(c1.id, 1);
      await httpJson(baseUrl, '/api/worker/report', {
        method: 'POST',
        headers: authHeaders,
        body: {
          jobId: 1,
          workerId: 'w1',
          status: 'rejected',
          result: {rating: 3.8, reviewCount: 4, soldCount: 12},
          error: 'Số sao thấp (3.8★ < 4.3★)',
        },
      });
      const rejMsg = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1);
      assert.match(JSON.stringify(rejMsg.payload.reply_markup), /force_quality:1/);

      await telegram.handleUpdate({
        update_id: 106,
        callback_query: {id: 'cb-fq', from: {id: 888001}, message: {chat: {id: 888001}}, data: 'force_quality:1'},
      });
      const forcedJob = db.getJob(1);
      assert.equal(forcedJob.status, 'queued');
      assert.equal(forcedJob.force_quality, 1);

      // Claim, fail, then retry_job:1 -> queued again; then done -> cancel_schedule:1
      db.claimNextJob('w1');
      db.completeJob(1, {status: 'failed', error: 'Flow timeout'});
      await telegram.handleUpdate({
        update_id: 107,
        callback_query: {id: 'cb-retry', from: {id: 888001}, message: {chat: {id: 888001}}, data: 'retry_job:1'},
      });
      assert.equal(db.getJob(1).status, 'queued');

      db.claimNextJob('w1');
      db.completeJob(1, {status: 'done', result: {videoSlug: '2026-12-06-noi-chien-1', postId: 'p123'}});
      await telegram.handleUpdate({
        update_id: 108,
        callback_query: {id: 'cb-cancel-sched', from: {id: 888001}, message: {chat: {id: 888001}}, data: 'cancel_schedule:1'},
      });
      const cancelJobs = db.listJobs({type: 'cancel_schedule'});
      assert.equal(cancelJobs.length, 1);
      assert.equal(cancelJobs[0].payload.postId, 'p123');

      // Long slug (> 64 bytes) for /giohang stays <= 64 bytes and decodes back to full slug
      const longSlug = '2026-12-06-thanh-toan-khi-nhan-hang-cod-bo-2-hoac-4-bat-thuy-tinh-co-chan-sieu-dep-1';
      db.saveSnapshot('schedule', {
        needsCart: [
          {
            videoSlug: longSlug,
            channel: 'vukaykhampha',
            productName: 'Bộ bát thủy tinh cổ điển',
            tiktokUrl: 'https://www.tiktok.com/@vukaykhampha/video/123456',
          },
        ],
      });
      await telegram.handleUpdate({
        update_id: 109,
        message: {message_id: 6, chat: {id: 888001}, from: {id: 888001}, text: '/giohang'},
      });
      const longCartMsg = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1);
      const cbData = longCartMsg.payload.reply_markup.inline_keyboard[0][0].callback_data;
      assert.ok(Buffer.byteLength(cbData, 'utf8') <= 64, `callback_data exceeded 64 bytes: ${cbData}`);

      await telegram.handleUpdate({
        update_id: 110,
        callback_query: {id: 'cb-long-cart', from: {id: 888001}, message: {chat: {id: 888001}}, data: cbData},
      });
      const markJobs = db.listJobs({type: 'mark_cart'});
      assert.equal(markJobs.length, 1);
      assert.equal(markJobs[0].payload.videoSlug, longSlug);

      // Drain remaining queued jobs, then test aborted long-poll cleans up activeLongPolls
      while (db.claimNextJob('w1')) {
        // drain
      }
      const ac = new AbortController();
      const abortReq = fetch(`${baseUrl}/api/worker/claim`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', ...authHeaders},
        body: JSON.stringify({workerId: 'w-abort', waitMs: 15_000}),
        signal: ac.signal,
      }).catch(() => null);

      await new Promise((r) => setTimeout(r, 40));
      assert.equal(botServer.getWorkerStatus().activeLongPolls, 1);
      ac.abort();
      await abortReq;
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(botServer.getWorkerStatus().activeLongPolls, 0);
    } finally {
      await botServer.close();
      db.close();
    }
  });
});

describe('vps-bot presenter / format hashtags', () => {
  function makeBot() {
    const db = new QueueDB(':memory:');
    const mockTg = createMockTelegramFetch();
    let n = 0;
    const telegram = new TelegramBot({
      token: 'TEST_BOT_TOKEN',
      db,
      allowedUserIds: ['777001'],
      fetchImpl: mockTg.fetchImpl,
      resolveLinkImpl: async (url) => ({rawUrl: url, finalUrl: url, productId: `17309990001${++n}`, ogTitle: null, hops: 1}),
      logger: {log() {}, warn() {}, error() {}},
    });
    return {db, mockTg, telegram};
  }
  const send = (telegram, text, id) =>
    telegram.handleUpdate({update_id: id, message: {message_id: id, chat: {id: 777001}, from: {id: 777001}, text}});

  it('keeps #khach and #fmt-* in the job payload and shows them on the job card', async () => {
    const {db, mockTg, telegram} = makeBot();
    try {
      await send(telegram, 'Bộ dụng cụ bếp https://vt.tiktok.com/ZSkhach001/ #khach #fmt-mo_hop', 1);
      const job = db.listJobs?.({limit: 5})?.[0] ?? db.getJob(1);
      const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : job.payload;
      assert.equal(payload.presenterHint, 'guest');
      assert.equal(payload.formatHint, 'mo_hop');
      const card = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1).payload.text;
      assert.match(card, /người lạ/);
      assert.match(card, /mo_hop/);
    } finally {
      db.close();
    }
  });

  it('drops #tay on a Muse job (no narration support) and says why; keeps it on a Flow job', async () => {
    const {db, mockTg, telegram} = makeBot();
    try {
      db.setAiConfig?.({provider: 'muse', duration: 20});
      await send(telegram, 'Kẹp tóc https://vt.tiktok.com/ZStaymuse01/ #tay', 1);
      const museJob = db.getJob(1);
      const musePayload = typeof museJob.payload === 'string' ? JSON.parse(museJob.payload) : museJob.payload;
      assert.equal(musePayload.presenterHint, undefined);
      const museCard = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1).payload.text;
      assert.match(museCard, /Muse chưa hỗ trợ/);

      await send(telegram, 'Kẹp tóc nhỏ https://vt.tiktok.com/ZStayflow02/ #tay #veo', 2);
      const flowJob = db.getJob(2);
      const flowPayload = typeof flowJob.payload === 'string' ? JSON.parse(flowJob.payload) : flowJob.payload;
      assert.equal(flowPayload.presenterHint, 'hands');
      assert.equal(flowPayload.provider, 'flow');
    } finally {
      db.close();
    }
  });
});
