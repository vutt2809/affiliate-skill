import assert from 'node:assert/strict';
import {chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import http from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {createDashboardServer} from '../scripts/dashboard.mjs';
import {
  buildSnapshotPayload,
  createWorkerClient,
  executeJob,
  formatCreateVideoArgs,
  inferStageFromLog,
  parsePipelineResult,
  resolveWorkerConfig,
} from '../scripts/worker.mjs';

function startMockVpsServer({secret = 'test-secret-123', initialState = null} = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${secret}`) {
      res.writeHead(401, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({error: 'Unauthorized'}));
      return;
    }

    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = raw;
      }
      calls.push({method: req.method, url: req.url, auth, body});

      if (req.method === 'GET' && req.url === '/api/worker/state') {
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify(initialState ?? {
          workerOnline: true,
          lastWorkerSeen: new Date().toISOString(),
          paused: false,
          counts: {queued: 1, running: 0, done: 2, failed: 0},
          jobs: [{id: 101, type: 'create_video', raw_url: 'https://vt.tiktok.com/demo', status: 'queued', stage: null}],
        }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/worker/claim') {
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({job: null, paused: false}));
        return;
      }
      if (req.method === 'POST' && ['/api/worker/heartbeat', '/api/worker/report', '/api/worker/snapshot'].includes(req.url)) {
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({ok: true}));
        return;
      }
      res.writeHead(404, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({error: 'Not found'}));
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        calls,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

test('parsePipelineResult: parses 1-line JSON, markdown fenced JSON, noisy logs, and returns null when absent', () => {
  // 1. Single-line JSON
  const oneLine = parsePipelineResult('PIPELINE_RESULT: {"status":"done","videoSlug":"2026-12-06-sp-1","slot":"2026-12-06 18:00"}');
  assert.deepEqual(oneLine, {status: 'done', videoSlug: '2026-12-06-sp-1', slot: '2026-12-06 18:00'});

  // 2. JSON wrapped in markdown code fence with braces inside string values
  const fenced = [
    'Đang hoàn tất quy trình...',
    'PIPELINE_RESULT:',
    '```json',
    '{',
    '  "status": "done",',
    '  "videoSlug": "2026-12-06-quat-1",',
    '  "note": "giá {tốt nhất}"',
    '}',
    '```',
    'Xong rồi nhé!',
  ].join('\n');
  assert.deepEqual(parsePipelineResult(fenced), {
    status: 'done',
    videoSlug: '2026-12-06-quat-1',
    note: 'giá {tốt nhất}',
  });

  // 3. Multiple log lines + template echo earlier, picks LAST valid JSON
  const multi = [
    'Đọc SKILL.md: nhớ in dòng PIPELINE_RESULT: {...} ở cuối.',
    'Log dòng 1',
    'Log dòng 2',
    'PIPELINE_RESULT: {"status":"old"}',
    'Log dòng 3',
    '**PIPELINE_RESULT:** {"status":"needs_review","videoSlug":"2026-12-06-ao-2","issues":["lệch thoại"]}',
    'Cảm ơn!',
  ].join('\n');
  assert.deepEqual(parsePipelineResult(multi), {
    status: 'needs_review',
    videoSlug: '2026-12-06-ao-2',
    issues: ['lệch thoại'],
  });

  // 4. Absent or invalid JSON
  assert.equal(parsePipelineResult('Chỉ có log thường, không có kết quả JSON'), null);
  assert.equal(parsePipelineResult('PIPELINE_RESULT: {khong-hop-le}'), null);
  assert.equal(parsePipelineResult(''), null);
});

test('inferStageFromLog: detects them-link, lam-video-aff, muse, make, and dang-video accurately', () => {
  assert.equal(inferStageFromLog('🔧 [Bash] node scripts/links.mjs add https://vt.tiktok.com/abc'), 'them-link');
  assert.equal(inferStageFromLog('Đang chạy /them-link và viết research.md'), 'them-link');

  // Must recognize lam-video-aff even when line mentions "provider muse"
  assert.equal(inferStageFromLog('🔧 [Skill] /lam-video-aff sp-demo provider muse 20s'), 'lam-video-aff');
  assert.equal(inferStageFromLog('🔧 [Bash] node scripts/new-video.mjs sp-demo --provider muse'), 'lam-video-aff');
  assert.equal(inferStageFromLog('🔧 [Bash] node scripts/lint.mjs videos/2026-12-06-sp-demo-1'), 'lam-video-aff');

  // Muse stage
  assert.equal(inferStageFromLog('🔧 [Bash] node scripts/muse.mjs render videos/2026-12-06-sp-demo-1'), 'muse');
  assert.equal(inferStageFromLog('Đang tạo clip 1/2 trên Muse (muse.ai)...'), 'muse');

  // Make/assemble stage
  assert.equal(inferStageFromLog('🔧 [Bash] node scripts/assemble.mjs videos/2026-12-06-sp-demo-1'), 'make');

  // Dang-video / publish stage
  assert.equal(inferStageFromLog('🔧 [Bash] node scripts/publish.mjs schedule 2026-12-06-sp-demo-1 --channel vukaykhampha'), 'dang-video');
  assert.equal(inferStageFromLog('Chạy /dang-video tải video lên Zernio'), 'dang-video');

  // Preserves currentStage on unrelated line or auto-pipeline banner
  assert.equal(inferStageFromLog('▶ Khởi chạy /auto-pipeline https://vt.tiktok.com/x', 'them-link'), 'them-link');
  assert.equal(inferStageFromLog('Dòng log thường không rõ bước', 'muse'), 'muse');
  assert.equal(inferStageFromLog('Dòng log thường'), null);

  // Multi-line output returns the latest stage
  const multiLog = [
    'node scripts/links.mjs fetch',
    'node scripts/new-video.mjs sp-a',
    'Đang tạo clip bằng Muse',
    'node scripts/publish.mjs schedule 2026-12-06-sp-a-1 --channel vukaykhampha',
  ].join('\n');
  assert.equal(inferStageFromLog(multiLog), 'dang-video');
});

test('resolveWorkerConfig & formatCreateVideoArgs: handles auto SSH tunnel, --url, and job args', () => {
  const autoTunnel = resolveWorkerConfig({argv: [], env: {WORKER_SHARED_SECRET: 's'}});
  assert.equal(autoTunnel.useSshTunnel, true);
  assert.equal(autoTunnel.mode, 'ssh-tunnel');
  assert.equal(autoTunnel.effectiveUrl, 'http://127.0.0.1:4174');
  assert.equal(autoTunnel.sshHost, 'vps-edu');

  const sshUrl = resolveWorkerConfig({argv: [], env: {VPS_BOT_URL: 'ssh://my-vps', VPS_TUNNEL_LOCAL_PORT: '4299'}});
  assert.equal(sshUrl.useSshTunnel, true);
  assert.equal(sshUrl.sshHost, 'my-vps');
  assert.equal(sshUrl.effectiveUrl, 'http://127.0.0.1:4299');

  const direct = resolveWorkerConfig({
    argv: ['--url', 'https://aff.vukay.cloud/', '--fallback-ssh', '--once'],
    env: {WORKER_SHARED_SECRET: 'sec'},
  });
  assert.equal(direct.useSshTunnel, false);
  assert.equal(direct.fallbackSsh, true);
  assert.equal(direct.once, true);
  assert.equal(direct.effectiveUrl, 'https://aff.vukay.cloud');

  const forcedSsh = resolveWorkerConfig({
    argv: ['--ssh-tunnel'],
    env: {VPS_BOT_URL: 'https://aff.vukay.cloud'},
  });
  assert.equal(forcedSsh.useSshTunnel, true);
  assert.equal(forcedSsh.effectiveUrl, 'http://127.0.0.1:4174');

  assert.equal(
    formatCreateVideoArgs({
      raw_url: 'https://vt.tiktok.com/abc',
      resolved_url: 'https://shop.tiktok.com/view/product/123',
      character_hint: 'be-heo',
      force_quality: 1,
    }),
    'https://shop.tiktok.com/view/product/123 --character be-heo --force-quality',
  );
  assert.equal(
    formatCreateVideoArgs({raw_url: 'https://vt.tiktok.com/xyz'}),
    'https://vt.tiktok.com/xyz',
  );
});

test('buildSnapshotPayload: aggregates products/flow/schedule and keeps total payload under 50 KB', async () => {
  const tmpRoot = mkdtempSync(path.join(tmpdir(), 'aff-snap-test-'));
  try {
    mkdirSync(path.join(tmpRoot, '.cache'), {recursive: true});
    writeFileSync(path.join(tmpRoot, 'products.json'), JSON.stringify({
      products: {
        'sp-1': {shortName: 'SP 1', status: 'researched', rating: 4.8, price: '99k', updatedAt: '2026-12-06T01:00:00Z'},
        'sp-2': {shortName: 'SP 2', status: 'rejected', rating: 3.9, price: '49k', updatedAt: '2026-12-06T02:00:00Z'},
      },
    }));
    writeFileSync(path.join(tmpRoot, '.cache', 'flow-accounts.json'), JSON.stringify({
      _meta: {lastGenerationAt: '2026-12-06T03:00:00Z'},
      acc1: {status: 'active', credits: 240},
      acc2: {status: 'cooldown', credits: 0, cooldownUntil: '2026-12-07T00:00:00Z'},
    }));

    // Huge synthetic schedule (> 80 KB raw) to verify compaction keeps it strictly < 50 KB
    const bigSlots = Array.from({length: 200}, (_, i) => ({
      slot: `2026-12-${String(6 + Math.floor(i / 10)).padStart(2, '0')} 10:00`,
      day: `2026-12-${String(6 + Math.floor(i / 10)).padStart(2, '0')}`,
      time: '10:00',
      state: i < 3 ? 'scheduled' : 'empty',
      status: i < 3 ? 'scheduled' : 'empty',
      slug: i < 3 ? `2026-12-06-sp-${i}` : null,
      title: i < 3 ? `Video tiêu đề ${i}` : null,
      product: i < 3 ? `sp-${i}` : null,
      productName: i < 3 ? `Sản phẩm ${i}` : null,
      cartAttached: false,
      url: null,
      draft: false,
    }));
    const bigPosts = Array.from({length: 120}, (_, i) => ({
      slug: `2026-11-${String(i).padStart(2, '0')}-sp-${i}`,
      title: `Video dài ${i} `.repeat(5),
      product: `sp-${i}`,
      productName: `Sản phẩm ${i}`,
      channel: 'vukaykhampha',
      slot: '2026-12-05 12:00',
      status: 'published',
      cartAttached: true,
      caption: 'Caption rất dài '.repeat(40),
      platforms: [{platform: 'tiktok', status: 'published', url: `https://tiktok.com/@vukay/video/${i}`}],
    }));

    const snap = await buildSnapshotPayload({
      rootDir: tmpRoot,
      execPublishJson: async () => ({
        generatedAt: '2026-12-06T07:00:00Z',
        timezone: 'Asia/Ho_Chi_Minh',
        daysAhead: 14,
        channels: [{
          id: 'vukaykhampha',
          name: 'Vũ Kay Khám Phá',
          videosPerDay: 10,
          postTimes: ['08:00', '10:00'],
          slots: bigSlots,
          posts: bigPosts,
          rotation: [],
        }],
        readyVideos: [],
      }),
    });

    const bytes = Buffer.byteLength(JSON.stringify(snap), 'utf8');
    assert.ok(bytes < 50 * 1024, `expected snapshot < 50 KB, got ${bytes} bytes`);
    assert.equal(snap.productsSummary.total, 2);
    assert.equal(snap.productsSummary.researched, 1);
    assert.equal(snap.productsSummary.rejected, 1);
    assert.equal(snap.flowSummary.totalCredits, 240);
    assert.equal(snap.flowSummary.activeAccounts, 1);
    assert.ok(snap.schedule?.channels?.length === 1);
    assert.ok(Array.isArray(snap.schedule?.days) && snap.schedule.days.length > 0);
    assert.ok(snap.schedule?.nextFreeSlot);
    assert.ok(snap.generatedAt);

    // Verify `state: 'occupied'` from publish.mjs json is counted in `schedule.days[].used`
    const occupiedSnap = await buildSnapshotPayload({
      rootDir: tmpRoot,
      execPublishJson: async () => ({
        generatedAt: '2026-12-06T08:00:00Z',
        timezone: 'Asia/Ho_Chi_Minh',
        daysAhead: 2,
        channels: [{
          id: 'vukaykhampha',
          name: 'Vũ Kay Khám Phá',
          videosPerDay: 10,
          postTimes: ['08:00', '09:00'],
          slots: [
            {slot: '2026-12-06 08:00', day: '2026-12-06', time: '08:00', state: 'occupied', status: 'published', slug: 's1', title: 'T1', productName: 'SP 1'},
            {slot: '2026-12-06 17:00', day: '2026-12-06', time: '17:00', state: 'occupied', status: 'scheduled', slug: 's2', title: 'T2', productName: 'SP 2'},
            {slot: '2026-12-07 08:00', day: '2026-12-07', time: '08:00', state: 'empty', status: 'empty'},
          ],
          posts: [],
          rotation: [],
        }],
        readyVideos: [],
      }),
    });
    const dToday = occupiedSnap.schedule.days.find((d) => d.date === '2026-12-06');
    assert.equal(dToday.used, 2, 'occupied slots must count toward day.used');
    assert.equal(dToday.posts.length, 2);
    assert.equal(occupiedSnap.schedule.nextFreeSlot, '2026-12-07 08:00');

    // Also gracefully catches publish.mjs failures
    const errSnap = await buildSnapshotPayload({
      rootDir: tmpRoot,
      execPublishJson: async () => { throw new Error('publish failed'); },
    });
    assert.equal(errSnap.schedule, null);
    assert.match(errSnap.scheduleError, /publish failed/);
  } finally {
    rmSync(tmpRoot, {recursive: true, force: true});
  }
});

test('E2E executeJob + createWorkerClient: runs mock skill CLI, sends Bearer token, heartbeats, base64 images & snapshot', async () => {
  const secret = 'super-secret-token';
  const vps = await startMockVpsServer({secret});
  const tmpRoot = mkdtempSync(path.join(tmpdir(), 'aff-worker-e2e-'));

  try {
    // Prepare fake video output images that mock skill CLI will report
    const videoSlug = '2026-12-06-sp-demo-1';
    const videoDir = path.join(tmpRoot, 'videos', videoSlug);
    mkdirSync(videoDir, {recursive: true});
    const fakeCheckBytes = Buffer.from('FAKE_CHECK_JPG_CONTENT_12345');
    const fakeThumbBytes = Buffer.from('FAKE_THUMB_JPG_CONTENT_67890');
    writeFileSync(path.join(videoDir, 'check.jpg'), fakeCheckBytes);
    writeFileSync(path.join(videoDir, 'thumbnail.jpg'), fakeThumbBytes);

    // Mock skill CLI script emitting multi-stage logs + PIPELINE_RESULT JSON
    const mockCli = path.join(tmpRoot, 'mock-claude.sh');
    writeFileSync(
      mockCli,
      [
        '#!/usr/bin/env bash',
        'echo "SKILL=$AFFILIATE_DASHBOARD_SKILL ARGS=$AFFILIATE_DASHBOARD_ARGS"',
        'echo "node scripts/links.mjs add https://vt.tiktok.com/demo"',
        'echo "node scripts/new-video.mjs sp-demo --provider muse"',
        'echo "node scripts/muse.mjs render videos/2026-12-06-sp-demo-1"',
        'echo "node scripts/publish.mjs schedule 2026-12-06-sp-demo-1 --channel vukaykhampha"',
        `echo 'PIPELINE_RESULT: {"status":"done","videoSlug":"${videoSlug}","slot":"2026-12-06 18:00","checkImage":"videos/${videoSlug}/check.jpg","thumbnail":"videos/${videoSlug}/thumbnail.jpg"}'`,
        'exit 0',
      ].join('\n') + '\n',
    );
    chmodSync(mockCli, 0o755);

    // Verify invalid token is rejected by mock VPS
    const badClient = createWorkerClient({baseUrl: vps.baseUrl, secret: 'wrong-secret', workerId: 'w-bad'});
    await assert.rejects(() => badClient.getState(), (err) => err.status === 401);

    // Run create_video job with valid client
    const client = createWorkerClient({baseUrl: vps.baseUrl, secret, workerId: 'laptop-test'});
    const statusUpdates = [];
    const job = {
      id: 42,
      type: 'create_video',
      raw_url: 'https://vt.tiktok.com/demo',
      resolved_url: 'https://shop.tiktok.com/view/product/999',
      character_hint: 'be-heo',
      force_quality: 1,
    };

    const outcome = await executeJob(job, {
      client,
      rootDir: tmpRoot,
      env: {...process.env, SKILL_CLI: mockCli},
      heartbeatIntervalMs: 5000,
      onStatusUpdate: (u) => statusUpdates.push(u),
    });

    assert.equal(outcome.status, 'done');
    assert.equal(outcome.result.videoSlug, videoSlug);
    assert.equal(outcome.error, null);

    // Every call to mock VPS carried the right Bearer header
    assert.ok(vps.calls.length >= 3);
    for (const c of vps.calls) {
      assert.equal(c.auth, `Bearer ${secret}`);
    }

    // Heartbeats captured stage transitions
    const heartbeats = vps.calls.filter((c) => c.url === '/api/worker/heartbeat');
    assert.ok(heartbeats.length >= 4, `expected >= 4 heartbeats, got ${heartbeats.length}`);
    const stages = heartbeats.map((h) => h.body.stage);
    assert.ok(stages.includes('them-link'), `missing them-link in ${stages}`);
    assert.ok(stages.includes('lam-video-aff'), `missing lam-video-aff in ${stages}`);
    assert.ok(stages.includes('muse'), `missing muse in ${stages}`);
    assert.ok(stages.includes('dang-video'), `missing dang-video in ${stages}`);
    assert.equal(heartbeats[0].body.jobId, 42);
    assert.equal(heartbeats[0].body.workerId, 'laptop-test');

    // Report carried parsed result and exact base64 images
    const reports = vps.calls.filter((c) => c.url === '/api/worker/report');
    assert.equal(reports.length, 1);
    const rep = reports[0].body;
    assert.equal(rep.jobId, 42);
    assert.equal(rep.workerId, 'laptop-test');
    assert.equal(rep.status, 'done');
    assert.equal(rep.result.videoSlug, videoSlug);
    assert.equal(rep.images.checkBase64, fakeCheckBytes.toString('base64'));
    assert.equal(rep.images.thumbBase64, fakeThumbBytes.toString('base64'));

    // Snapshot was pushed after job completion
    const snapshots = vps.calls.filter((c) => c.url === '/api/worker/snapshot');
    assert.equal(snapshots.length, 1);
    assert.equal(snapshots[0].body.workerId, 'laptop-test');
    assert.ok(snapshots[0].body.summary?.generatedAt);
    assert.ok(snapshots[0].body.products);
    assert.ok(snapshots[0].body.credits);
    assert.ok(snapshots[0].body.cart);

    // Verify status callbacks received activeJob & final clear
    assert.ok(statusUpdates.some((u) => u.activeJob?.id === 42));
    assert.equal(statusUpdates.at(-1).activeJob, null);
  } finally {
    await vps.close();
    rmSync(tmpRoot, {recursive: true, force: true});
  }
});

test('executeJob: handles cancel_schedule, approve_schedule, mark_cart, and sync_status', async () => {
  const secret = 'ops-secret';
  const vps = await startMockVpsServer({secret});
  const tmpRoot = mkdtempSync(path.join(tmpdir(), 'aff-worker-ops-'));

  try {
    const client = createWorkerClient({baseUrl: vps.baseUrl, secret, workerId: 'laptop-ops'});
    const invokedScripts = [];
    const runNodeScript = async (args) => {
      invokedScripts.push(args);
      if (args.includes('schedule')) {
        return {exitCode: 0, stdout: '✔ 2026-12-06-sp-1 → vukaykhampha lúc 2026-12-07 09:00 (scheduled)\n', stderr: ''};
      }
      return {exitCode: 0, stdout: '✔ ok\n', stderr: ''};
    };

    // 1. cancel_schedule
    const r1 = await executeJob(
      {id: 1, type: 'cancel_schedule', payload_json: JSON.stringify({video: '2026-12-06-sp-1', channel: 'vukaykhampha'})},
      {client, rootDir: tmpRoot, runNodeScript},
    );
    assert.equal(r1.status, 'done');
    assert.deepEqual(invokedScripts[0].slice(1), ['cancel', '2026-12-06-sp-1', '--channel', 'vukaykhampha']);

    // 2. approve_schedule
    const r2 = await executeJob(
      {id: 2, type: 'approve_schedule', payload_json: JSON.stringify({video: '2026-12-06-sp-1', channel: 'vukaykhampha'})},
      {client, rootDir: tmpRoot, runNodeScript},
    );
    assert.equal(r2.status, 'done');
    assert.equal(r2.result.slot, '2026-12-07 09:00');
    assert.ok(invokedScripts[1].includes('--max-days=30'));
    assert.ok(invokedScripts[1].includes('--allow-dialogue-issues'));

    // 3. mark_cart with undo
    const r3 = await executeJob(
      {id: 3, type: 'mark_cart', payload_json: JSON.stringify({video: '2026-12-06-sp-1', channel: 'vukaykhampha', undo: true})},
      {client, rootDir: tmpRoot, runNodeScript},
    );
    assert.equal(r3.status, 'done');
    assert.deepEqual(invokedScripts[2].slice(1), ['cart', '2026-12-06-sp-1', '--channel', 'vukaykhampha', '--undo']);

    // 4. sync_status (pushes snapshot before reporting done)
    const beforeLen = vps.calls.length;
    const r4 = await executeJob(
      {id: 4, type: 'sync_status', payload_json: '{}'},
      {client, rootDir: tmpRoot, runNodeScript},
    );
    assert.equal(r4.status, 'done');
    const syncCalls = vps.calls.slice(beforeLen).map((c) => c.url);
    assert.ok(syncCalls.indexOf('/api/worker/snapshot') < syncCalls.indexOf('/api/worker/report'));
  } finally {
    await vps.close();
    rmSync(tmpRoot, {recursive: true, force: true});
  }
});

test('Dashboard /api/state exposes Telegram worker status (live vs stale PID) and VPS queue', async () => {
  const secret = 'dash-secret';
  const vps = await startMockVpsServer({secret});
  const tmpRoot = mkdtempSync(path.join(tmpdir(), 'aff-dash-tg-'));

  try {
    mkdirSync(path.join(tmpRoot, '.cache'), {recursive: true});
    // Live worker status pointing to current PID and mock VPS URL
    writeFileSync(path.join(tmpRoot, '.cache', 'worker-status.json'), JSON.stringify({
      pid: process.pid,
      workerId: 'laptop-live',
      online: true,
      startedAt: '2026-12-06T06:00:00Z',
      lastPollAt: '2026-12-06T07:00:00Z',
      vpsUrl: 'https://aff.vukay.cloud',
      effectiveUrl: vps.baseUrl,
      mode: 'ssh-tunnel',
      paused: false,
      activeJob: {id: 101, type: 'create_video', stage: 'muse', message: 'Đang tạo clip'},
    }));

    const server = createDashboardServer({
      rootDir: tmpRoot,
      env: {...process.env, WORKER_SHARED_SECRET: secret},
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const {port} = server.address();

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/state`);
      assert.equal(res.status, 200);
      const state = await res.json();
      assert.equal(state.telegram.worker.online, true);
      assert.equal(state.telegram.worker.stale, false);
      assert.equal(state.telegram.worker.activeJob.stage, 'muse');
      assert.equal(state.telegram.queue.counts.queued, 1);
      assert.equal(state.telegram.queue.jobs.length, 1);

      // Simulate crashed worker (non-existent PID)
      writeFileSync(path.join(tmpRoot, '.cache', 'worker-status.json'), JSON.stringify({
        pid: 999999,
        online: true,
        effectiveUrl: vps.baseUrl,
      }));
      const res2 = await fetch(`http://127.0.0.1:${port}/api/state`);
      const state2 = await res2.json();
      assert.equal(state2.telegram.worker.online, false);
      assert.equal(state2.telegram.worker.stale, true);
      assert.equal(state2.telegram.worker.activeJob, null);
    } finally {
      await server.closeClean();
    }
  } finally {
    await vps.close();
    rmSync(tmpRoot, {recursive: true, force: true});
  }
});

test('E2E executeJob with mock Antigravity (agy) stream-json CLI parses stages and PIPELINE_RESULT', async () => {
  const secret = 'agy-secret-token';
  const vps = await startMockVpsServer({secret});
  const tmpRoot = mkdtempSync(path.join(tmpdir(), 'aff-worker-agy-'));

  try {
    const mockAgy = path.join(tmpRoot, 'agy');
    writeFileSync(
      mockAgy,
      [
        '#!/usr/bin/env bash',
        'echo \'{"event":"init","conversation_id":"c1","init":{"permission_mode":"always-proceed","tools":["run_command"]}}\'',
        'echo \'{"event":"step_update","step_update":{"step_index":1,"state":"ACTIVE","step_type":"tool","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"node scripts/links.mjs fetch"}}}}\'',
        'echo \'{"event":"step_update","step_update":{"step_index":2,"state":"ACTIVE","step_type":"tool","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"node scripts/muse.mjs render videos/2026-12-06-den-1"}}}}\'',
        'echo \'{"event":"step_update","step_update":{"step_index":3,"state":"ACTIVE","step_type":"tool","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"node scripts/publish.mjs schedule 2026-12-06-den-1"}}}}\'',
        'echo \'{"event":"result","result":{"conversation_id":"c1","status":"SUCCESS","duration_seconds":4.2,"response":"Hoàn tất quy trình!\\nPIPELINE_RESULT: {\\"status\\":\\"done\\",\\"videoSlug\\":\\"2026-12-06-den-1\\",\\"slot\\":\\"2026-12-06 18:00\\"}\\n"}}\'',
        'exit 0',
      ].join('\n') + '\n',
    );
    chmodSync(mockAgy, 0o755);

    const client = createWorkerClient({baseUrl: vps.baseUrl, secret, workerId: 'laptop-agy'});
    const outcome = await executeJob(
      {id: 77, type: 'create_video', raw_url: 'https://vt.tiktok.com/den-dau'},
      {client, rootDir: tmpRoot, env: {...process.env, SKILL_CLI: mockAgy}, heartbeatIntervalMs: 5000},
    );

    assert.equal(outcome.status, 'done');
    assert.equal(outcome.result.videoSlug, '2026-12-06-den-1');
    assert.equal(outcome.result.slot, '2026-12-06 18:00');
    assert.equal(outcome.error, null);

    const stages = vps.calls.filter((c) => c.url === '/api/worker/heartbeat').map((c) => c.body.stage);
    assert.ok(stages.includes('them-link'), `missing them-link in ${stages}`);
    assert.ok(stages.includes('muse'), `missing muse in ${stages}`);
    assert.ok(stages.includes('dang-video'), `missing dang-video in ${stages}`);

    const reports = vps.calls.filter((c) => c.url === '/api/worker/report');
    assert.equal(reports.length, 1);
    assert.equal(reports[0].body.status, 'done');
    assert.equal(reports[0].body.result.videoSlug, '2026-12-06-den-1');
  } finally {
    await vps.close();
    rmSync(tmpRoot, {recursive: true, force: true});
  }
});
