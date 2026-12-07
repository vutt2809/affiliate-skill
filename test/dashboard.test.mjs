import assert from 'node:assert/strict';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import http from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {createDashboardServer} from '../scripts/dashboard.mjs';
import {
  buildScheduleGrid,
  buildSkillCommand,
  findSkillCli,
  formatStreamLine,
  JobManager,
  listSkills,
  parseSkillMd,
  safeMediaPath,
  validateSkillContent,
} from '../scripts/lib/skill-runner.mjs';
import {ROOT} from '../scripts/lib/util.mjs';

function rawHttpGet(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({host: '127.0.0.1', port, path: rawPath, method: 'GET'}, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error', reject);
    req.end();
  });
}

test('parseSkillMd: parses YAML frontmatter and markdown body', () => {
  const md = [
    '---',
    'name: demo-skill',
    'description: "Mô tả ngắn \\"đặc biệt\\" cho skill"',
    'disable-model-invocation: true',
    '---',
    '',
    '# Tiêu đề',
    'Nội dung quy trình.',
  ].join('\n');

  const parsed = parseSkillMd(md);
  assert.equal(parsed.hasFrontmatter, true);
  assert.equal(parsed.validFrontmatter, true);
  assert.equal(parsed.name, 'demo-skill');
  assert.equal(parsed.description, 'Mô tả ngắn "đặc biệt" cho skill');
  assert.equal(parsed.frontmatter['disable-model-invocation'], true);
  assert.match(parsed.body, /# Tiêu đề/);

  const noFm = parseSkillMd('# Không có frontmatter');
  assert.equal(noFm.hasFrontmatter, false);
  assert.equal(noFm.validFrontmatter, false);
});

test('validateSkillContent: validates skill name and required YAML fields', () => {
  assert.equal(validateSkillContent('../evil', '---\nname: evil\ndescription: "x"\n---\n').ok, false);
  assert.equal(validateSkillContent('demo', '# No frontmatter').ok, false);
  assert.equal(validateSkillContent('demo', '---\nname: other\ndescription: "x"\n---\n').ok, false);
  assert.equal(validateSkillContent('demo', '---\nname: demo\n---\n').ok, false);
  assert.equal(validateSkillContent('demo', '---\nname: demo\ndescription: "Hợp lệ"\n---\n\n# Ok').ok, true);
});

test('listSkills: loads skills fresh from .agents/skills/ including dashboard', () => {
  const skills = listSkills(ROOT);
  const names = skills.map((s) => s.name);
  assert.ok(names.includes('them-link'), 'should include them-link');
  assert.ok(names.includes('dang-video'), 'should include dang-video');
  assert.ok(names.includes('lam-video-aff'), 'should include lam-video-aff');
  assert.ok(names.includes('dashboard'), 'should include dashboard');

  const dash = skills.find((s) => s.name === 'dashboard');
  assert.equal(dash.validFrontmatter, true);
  assert.ok(dash.description.length > 10);
  assert.equal(dash.filePath, '.agents/skills/dashboard/SKILL.md');
  assert.ok(Date.parse(dash.updatedAt) > 0);
});

test('buildSkillCommand: builds Claude CLI invocation referencing latest SKILL.md', () => {
  const cmd = buildSkillCommand('them-link', 'https://vt.tiktok.com/abc', {
    cli: {found: true, bin: 'claude', path: '/home/vutt/.local/bin/claude', kind: 'claude'},
    rootDir: ROOT,
  });
  assert.equal(cmd.bin, '/home/vutt/.local/bin/claude');
  assert.equal(cmd.cwd, ROOT);
  assert.ok(cmd.cliArgs.includes('-p'));
  assert.ok(cmd.cliArgs.includes('stream-json'));
  assert.ok(cmd.cliArgs.includes('bypassPermissions'));
  assert.match(cmd.prompt, /\.agents\/skills\/them-link\/SKILL\.md/);
  assert.match(cmd.prompt, /https:\/\/vt\.tiktok\.com\/abc/);
  assert.ok(cmd.env.PATH.includes(path.dirname(process.execPath)));

  assert.throws(() => buildSkillCommand('../hack', ''), /không hợp lệ/);

  // Antigravity (`agy`) CLI invocation
  const agyCmd = buildSkillCommand('auto-pipeline', 'https://vt.tiktok.com/xyz', {
    cli: {found: true, bin: 'agy', path: '/home/vutt/.local/bin/agy', kind: 'agy'},
    rootDir: ROOT,
  });
  assert.equal(agyCmd.bin, '/home/vutt/.local/bin/agy');
  assert.equal(agyCmd.cliArgs[0], '-p');
  assert.match(agyCmd.cliArgs[1], /\.agents\/skills\/auto-pipeline\/SKILL\.md/);
  assert.ok(agyCmd.cliArgs.includes('--output-format'));
  assert.ok(agyCmd.cliArgs.includes('stream-json'));
  assert.ok(agyCmd.cliArgs.includes('--dangerously-skip-permissions'));
  assert.match(agyCmd.displayCommand, /^agy -p --dangerously-skip-permissions/);

  // findSkillCli detects `agy-*` executable via SKILL_CLI
  const tmpBinDir = mkdtempSync(path.join(tmpdir(), 'aff-agy-cli-'));
  try {
    const fakeAgy = path.join(tmpBinDir, 'agy');
    writeFileSync(fakeAgy, '#!/usr/bin/env bash\nexit 0\n');
    chmodSync(fakeAgy, 0o755);
    const detected = findSkillCli({...process.env, SKILL_CLI: fakeAgy});
    assert.equal(detected.found, true);
    assert.equal(detected.kind, 'agy');
    assert.equal(detected.bin, 'agy');
  } finally {
    rmSync(tmpBinDir, {recursive: true, force: true});
  }
});

test('formatStreamLine: formats Claude & Antigravity (agy) stream-json events and falls back to raw text', () => {
  const init = formatStreamLine(JSON.stringify({type: 'system', subtype: 'init', claude_code_version: '2.1.310', model: 'claude', skills: ['a', 'b']}));
  assert.equal(init.length, 1);
  assert.equal(init[0].kind, 'system');
  assert.match(init[0].text, /2\.1\.310/);

  const tool = formatStreamLine(JSON.stringify({
    type: 'assistant',
    message: {content: [{type: 'tool_use', name: 'Bash', input: {command: 'node scripts/links.mjs fetch'}}]},
  }));
  assert.equal(tool[0].kind, 'tool');
  assert.match(tool[0].text, /\[Bash\]/);

  const done = formatStreamLine(JSON.stringify({type: 'result', is_error: false, duration_ms: 2300}));
  assert.equal(done[0].kind, 'result');
  assert.match(done[0].text, /2\.3s/);

  // Antigravity (`agy`) NDJSON events
  const agyInit = formatStreamLine(JSON.stringify({
    event: 'init',
    conversation_id: 'abc',
    init: {permission_mode: 'always-proceed', tools: ['run_command', 'view_file']},
  }));
  assert.equal(agyInit.length, 1);
  assert.equal(agyInit[0].kind, 'system');
  assert.match(agyInit[0].text, /Antigravity CLI \(agy\).*always-proceed.*2 tools/);

  const agyToolStart = formatStreamLine(JSON.stringify({
    event: 'step_update',
    step_update: {
      step_index: 2,
      state: 'ACTIVE',
      step_type: 'tool',
      tool_name: 'run_command',
      tool_info: {name: 'run_command', parameters: {CommandLine: 'node scripts/links.mjs fetch'}},
    },
  }));
  assert.equal(agyToolStart.length, 1);
  assert.equal(agyToolStart[0].kind, 'tool');
  assert.match(agyToolStart[0].text, /\[run_command\] node scripts\/links\.mjs fetch/);

  const agyToolDone = formatStreamLine(JSON.stringify({
    event: 'step_update',
    step_update: {
      step_index: 2,
      state: 'DONE',
      step_type: 'tool',
      tool_name: 'run_command',
      tool_info: {output: 'Command exited with code 0.\nOK\n'},
    },
  }));
  assert.equal(agyToolDone.length, 1);
  assert.equal(agyToolDone[0].kind, 'tool_result');

  // Token-level agent_response delta is suppressed so final result emits clean unbroken lines
  const agyDelta = formatStreamLine(JSON.stringify({
    event: 'step_update',
    step_update: {step_index: 3, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'PIPELINE_'},
  }));
  assert.equal(agyDelta.length, 0);

  const agyResult = formatStreamLine(JSON.stringify({
    event: 'result',
    result: {
      status: 'SUCCESS',
      duration_seconds: 5.82,
      response: 'Đã xong!\nPIPELINE_RESULT: {"status":"done","videoSlug":"2026-12-06-den-1"}\n',
    },
  }));
  assert.equal(agyResult.length, 3);
  assert.equal(agyResult[0].kind, 'assistant');
  assert.equal(agyResult[1].text, 'PIPELINE_RESULT: {"status":"done","videoSlug":"2026-12-06-den-1"}');
  assert.equal(agyResult[2].kind, 'result');
  assert.match(agyResult[2].text, /5\.8s/);

  const agyErr = formatStreamLine(JSON.stringify({
    event: 'result',
    result: {status: 'FAILED', error: 'Quota exceeded', duration_seconds: 1.1},
  }));
  assert.equal(agyErr.at(-1).kind, 'error');
  assert.match(agyErr.at(-1).text, /Quota exceeded/);

  const raw = formatStreamLine('Dòng log thường');
  assert.equal(raw[0].text, 'Dòng log thường');
});

test('safeMediaPath: allows products/videos/characters and blocks path traversal', () => {
  const okPath = safeMediaPath('products', 'okia-combo-2-chai-tay-bon-cau-960ml-san/research.md', ROOT);
  assert.ok(okPath && okPath.endsWith(path.join('products', 'okia-combo-2-chai-tay-bon-cau-960ml-san', 'research.md')));

  assert.equal(safeMediaPath('scripts', 'dashboard.mjs', ROOT), null);
  assert.equal(safeMediaPath('..', '.env', ROOT), null);
  assert.equal(safeMediaPath('products', '../../.env', ROOT), null);
  assert.equal(safeMediaPath('products', '%2e%2e/%2e%2e/.env', ROOT), null);
  assert.equal(safeMediaPath('videos', 'a/b\0.mp4', ROOT), null);
  assert.equal(safeMediaPath('characters', '', ROOT), null);
});

test('buildScheduleGrid: builds 10-slot grid, statuses, proposed videos, off-slot posts and needsCart', () => {
  const tenTimes = ['08:00', '09:00', '10:00', '12:00', '13:00', '15:30', '17:00', '18:00', '19:30', '20:00'];
  const grid = buildScheduleGrid({
    now: new Date('2026-12-06T03:00:00Z'), // 10:00 VN
    days: 3,
    pastDays: 2,
    channels: [{id: 'vukaykhampha', name: 'Vũ Kay Khám Phá', videosPerDay: 10, postTimes: tenTimes, platforms: ['tiktok'], productGapDays: 7}],
    products: {
      'sp-a': {slug: 'sp-a', shortName: 'Sản phẩm A', affiliateUrl: 'https://vt.tiktok.com/a'},
      'sp-b': {slug: 'sp-b', shortName: 'Sản phẩm B', affiliateUrl: 'https://vt.tiktok.com/b'},
      'sp-c': {slug: 'sp-c', shortName: 'Sản phẩm C', affiliateUrl: 'https://vt.tiktok.com/c'},
    },
    ledger: {
      videos: {
        '2026-12-06-sp-a-1': {
          title: 'Video A',
          product: 'sp-a',
          posts: [{
            channel: 'vukaykhampha',
            slot: '2026-12-06 08:00',
            status: 'published',
            caption: 'Caption A',
            posts: [{platforms: [{platform: 'tiktok', status: 'published', url: 'https://tiktok.com/@x/1'}]}],
          }],
        },
        '2026-12-06-sp-b-1': {
          title: 'Video B',
          product: 'sp-b',
          posts: [{
            channel: 'vukaykhampha',
            slot: '2026-12-06 12:00',
            status: 'scheduled',
            caption: 'Caption B',
            posts: [{platforms: [{platform: 'tiktok', status: 'scheduled'}]}],
          }],
        },
        '2026-12-05-sp-a-0': {
          title: 'Video Ngoài Giờ',
          product: 'sp-a',
          posts: [{
            channel: 'vukaykhampha',
            slot: '2026-12-05 23:11',
            status: 'published',
            cartAttached: true,
            posts: [{platforms: [{platform: 'tiktok', status: 'published', url: 'https://tiktok.com/@x/0'}]}],
          }],
        },
      },
    },
    videos: [
      {slug: '2026-12-06-sp-c-1', title: 'Video C sẵn sàng', product: 'sp-c', ready: true, theme: 'affiliate', dialogueIssues: []},
    ],
  });

  assert.equal(grid.today, '2026-12-06');
  assert.equal(grid.days.length, 5); // 2 past + 3 upcoming
  const chGrid = grid.channels[0];
  assert.equal(chGrid.times.length, 10);
  assert.equal(chGrid.rows.length, 10);

  const cell08 = chGrid.rows.find((r) => r.time === '08:00').cells.find((c) => c.day === '2026-12-06');
  assert.equal(cell08.state, 'published');
  assert.equal(cell08.cartAttached, false);

  const cell12 = chGrid.rows.find((r) => r.time === '12:00').cells.find((c) => c.day === '2026-12-06');
  assert.equal(cell12.state, 'scheduled');

  const cell13 = chGrid.rows.find((r) => r.time === '13:00').cells.find((c) => c.day === '2026-12-06');
  assert.equal(cell13.state, 'proposed');
  assert.equal(cell13.videoSlug, '2026-12-06-sp-c-1');

  assert.equal(chGrid.hasOffSlotPosts, true);
  assert.equal(chGrid.offSlotDays.find((d) => d.day === '2026-12-05').items[0].time, '23:11');

  // Only sp-a (08:00) needs cart; 23:11 already has cartAttached: true
  assert.equal(grid.needsCart.length, 1);
  assert.equal(grid.needsCart[0].videoSlug, '2026-12-06-sp-a-1');
});

test('HTTP server: serves UI, /api/state, /api/skills and blocks media traversal', async () => {
  const server = createDashboardServer({rootDir: ROOT});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const {port} = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // UI static files
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /Affiliate Skill Dashboard/);
    assert.match(html, /id="global-product-search"/);
    assert.match(html, /id="global-search-dropdown"/);
    assert.match(html, /id="overview-search-banner"/);
    assert.match(html, /id="schedule-search-banner"/);

    const cssRes = await fetch(`${base}/styles.css`);
    assert.equal(cssRes.status, 200);
    const css = await cssRes.text();
    assert.match(css, /\.global-search-wrap\b/);
    assert.match(css, /\.global-search-dropdown\b/);

    const jsRes = await fetch(`${base}/app.js`);
    assert.equal(jsRes.status, 200);
    const js = await jsRes.text();
    assert.match(js, /function normalizeSearchText\b/);
    assert.match(js, /function collectGlobalSearchResults\b/);

    // State snapshot
    const stateRes = await fetch(`${base}/api/state?days=7`);
    assert.equal(stateRes.status, 200);
    const state = await stateRes.json();
    assert.ok(state.overview);
    assert.ok(Array.isArray(state.channels));
    assert.ok(state.scheduleGrid);
    assert.ok(Array.isArray(state.products));
    assert.ok(Array.isArray(state.videos));
    assert.ok(Array.isArray(state.characters));
    assert.ok(Array.isArray(state.skills));
    assert.ok(state.flowAccounts);
    assert.ok(Array.isArray(state.jobs));

    // Live channel schedule has all 10 fixed slots from channels.config.mjs
    const liveCh = state.scheduleGrid.channels.find((g) => g.channel.id === 'vukaykhampha');
    assert.ok(liveCh);
    assert.deepEqual(liveCh.times, ['08:00', '09:00', '10:00', '12:00', '13:00', '15:30', '17:00', '18:00', '19:30', '20:00']);

    // Product research.md endpoint & media Range 206 support
    const resMd = await fetch(`${base}/api/products/okia-combo-2-chai-tay-bon-cau-960ml-san/research`);
    assert.equal(resMd.status, 200);
    const resMdJson = await resMd.json();
    assert.equal(resMdJson.exists, true);
    assert.ok(resMdJson.content.length > 20);

    const videoWithMp4 = state.videos.find((v) => v.videoUrl);
    if (videoWithMp4) {
      const rangeRes = await fetch(`${base}${videoWithMp4.videoUrl}`, {headers: {Range: 'bytes=0-1023'}});
      assert.equal(rangeRes.status, 206);
      assert.equal(rangeRes.headers.get('content-length'), '1024');
    }

    // Skills API
    const skillsRes = await fetch(`${base}/api/skills`);
    assert.equal(skillsRes.status, 200);
    const skillsData = await skillsRes.json();
    assert.ok(skillsData.skills.some((s) => s.name === 'them-link'));
    assert.ok(skillsData.skills.some((s) => s.name === 'dashboard'));

    const oneSkillRes = await fetch(`${base}/api/skills/them-link`);
    assert.equal(oneSkillRes.status, 200);
    const oneSkill = await oneSkillRes.json();
    assert.equal(oneSkill.skill.name, 'them-link');
    assert.match(oneSkill.skill.content, /name:\s*them-link/);

    // Invalid skill name blocked
    const badSkill = await rawHttpGet(port, '/api/skills/..%2Fpackage.json');
    assert.equal(badSkill.status, 400);

    // Media traversal blocked (using rawHttpGet so Node fetch doesn't normalize `..`)
    for (const badPath of [
      '/api/media/..',
      '/api/media/products/../../.env',
      '/api/media/products/%2e%2e/%2e%2e/package.json',
      '/api/media/scripts/dashboard.mjs',
    ]) {
      const r = await rawHttpGet(port, badPath);
      assert.ok(r.status === 403 || r.status === 400, `expected 403/400 for ${badPath}, got ${r.status}`);
    }
  } finally {
    await server.closeClean();
  }
});

test('HTTP server: PUT /api/skills/:name updates SKILL.md and POST /run streams SSE logs', async () => {
  const tmpRoot = mkdtempSync(path.join(tmpdir(), 'aff-dash-test-'));
  const skillDir = path.join(tmpRoot, '.agents', 'skills', 'demo-skill');
  mkdirSync(skillDir, {recursive: true});
  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    '---\nname: demo-skill\ndescription: "Skill thử nghiệm"\n---\n\n# V1\n',
  );

  // Tiny mock CLI executable that prints lines and exits 0
  const mockCli = path.join(tmpRoot, 'mock-cli.sh');
  writeFileSync(
    mockCli,
    '#!/usr/bin/env bash\necho "MOCK_SKILL=$AFFILIATE_DASHBOARD_SKILL"\necho "MOCK_ARGS=$AFFILIATE_DASHBOARD_ARGS"\nexit 0\n',
  );
  chmodSync(mockCli, 0o755);

  const env = {...process.env, SKILL_CLI: mockCli};
  const jobManager = new JobManager({rootDir: tmpRoot, env});
  const server = createDashboardServer({rootDir: tmpRoot, env, jobManager});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const {port} = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Update SKILL.md via PUT
    const badPut = await fetch(`${base}/api/skills/demo-skill`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({content: 'missing frontmatter'}),
    });
    assert.equal(badPut.status, 400);

    const updatedMd = '---\nname: demo-skill\ndescription: "Skill thử nghiệm V2"\n---\n\n# V2 mới nhất\n';
    const okPut = await fetch(`${base}/api/skills/demo-skill`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({content: updatedMd}),
    });
    assert.equal(okPut.status, 200);
    const putData = await okPut.json();
    assert.equal(putData.skill.description, 'Skill thử nghiệm V2');

    const verifyGet = await (await fetch(`${base}/api/skills/demo-skill`)).json();
    assert.match(verifyGet.skill.content, /# V2 mới nhất/);

    // Run skill and read SSE stream until completion
    const runRes = await fetch(`${base}/api/skills/demo-skill/run`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({args: 'tham-so-test'}),
    });
    assert.equal(runRes.status, 202);
    const {job} = await runRes.json();
    assert.equal(job.skill, 'demo-skill');

    const streamRes = await fetch(`${base}/api/jobs/${job.id}/stream`);
    assert.equal(streamRes.status, 200);
    assert.match(streamRes.headers.get('content-type') || '', /text\/event-stream/);
    const sseBody = await streamRes.text();
    assert.match(sseBody, /event: init/);
    assert.match(sseBody, /MOCK_SKILL=demo-skill/);
    assert.match(sseBody, /MOCK_ARGS=tham-so-test/);
    assert.match(sseBody, /event: done/);
  } finally {
    await server.closeClean();
    rmSync(tmpRoot, {recursive: true, force: true});
  }
});

test('HTTP server: POST /api/schedule/move handles reschedule, swap, conflict 409, and input validation', async () => {
  const tmpRoot = mkdtempSync(path.join(tmpdir(), 'aff-dash-dnd-'));
  const calls = [];
  const server = createDashboardServer({
    rootDir: tmpRoot,
    runPublishScript: async (args) => {
      calls.push(args);
      if (args.includes('clash-vid') && !args.includes('--allow-same-product')) {
        return {exitCode: 1, stdout: '', stderr: '✖ clash-vid: sản phẩm sp-a đã có old lúc 2026-12-06 08:00; cùng sản phẩm phải cách ≥ 7 ngày'};
      }
      return {exitCode: 0, stdout: `✔ OK ${args.join(' ')}`, stderr: ''};
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const {port} = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Reschedule move
    const moveRes = await fetch(`${base}/api/schedule/move`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'reschedule', channel: 'vukaykhampha', slug: '2026-12-06-den-1', targetSlot: '2026-12-07 09:00'}),
    });
    assert.equal(moveRes.status, 200);
    const moveData = await moveRes.json();
    assert.equal(moveData.ok, true);
    assert.deepEqual(calls[0], ['reschedule', '2026-12-06-den-1', '--channel', 'vukaykhampha', '--at', '2026-12-07 09:00']);

    // 2. Swap two scheduled posts
    const swapRes = await fetch(`${base}/api/schedule/move`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'swap', channel: 'vukaykhampha', slug: 'vid-1', targetSlug: 'vid-2'}),
    });
    assert.equal(swapRes.status, 200);
    assert.deepEqual(calls[1], ['swap', 'vid-1', 'vid-2', '--channel', 'vukaykhampha']);

    // 3. Product gap conflict returns 409 + canForce: true
    const clashRes = await fetch(`${base}/api/schedule/move`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'reschedule', channel: 'vukaykhampha', slug: 'clash-vid', targetSlot: '2026-12-07 10:00'}),
    });
    assert.equal(clashRes.status, 409);
    const clashData = await clashRes.json();
    assert.equal(clashData.code, 'PRODUCT_CONFLICT');
    assert.equal(clashData.canForce, true);

    // 4. Retry with allowSameProduct succeeds
    const forceRes = await fetch(`${base}/api/schedule/move`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'reschedule', channel: 'vukaykhampha', slug: 'clash-vid', targetSlot: '2026-12-07 10:00', allowSameProduct: true}),
    });
    assert.equal(forceRes.status, 200);
    assert.ok(calls[3].includes('--allow-same-product'));

    // 5. Blocks traversal / bad slot / unknown action
    for (const badBody of [
      {action: 'drop-db', channel: 'vukaykhampha', slug: 'a'},
      {action: 'reschedule', channel: 'vukaykhampha', slug: '../evil', targetSlot: '2026-12-07 09:00'},
      {action: 'reschedule', channel: 'vukaykhampha', slug: 'a', targetSlot: 'not-a-slot'},
      {action: 'swap', channel: 'vukaykhampha', slug: 'same', targetSlug: 'same'},
    ]) {
      const r = await fetch(`${base}/api/schedule/move`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(badBody),
      });
      assert.equal(r.status, 400);
    }

    // 6. Recorded in Dashboard job history under /dang-video
    const jobsData = await (await fetch(`${base}/api/jobs`)).json();
    assert.ok(jobsData.jobs.some((j) => j.skill === 'dang-video' && j.displayCommand.includes('[Kéo thả]')));
  } finally {
    await server.closeClean();
    rmSync(tmpRoot, {recursive: true, force: true});
  }
});

test('HTTP server: DELETE /api/products/:slug, POST /api/schedule/cart and POST /api/schedule/sync', async () => {
  const tmpRoot = mkdtempSync(path.join(tmpdir(), 'aff-dash-prod-cart-'));
  mkdirSync(path.join(tmpRoot, 'products', 'sp-demo'), {recursive: true});
  writeFileSync(path.join(tmpRoot, 'products', 'sp-demo', 'research.md'), '# Demo');
  writeFileSync(
    path.join(tmpRoot, 'products.json'),
    JSON.stringify({
      products: {
        'sp-demo': {slug: 'sp-demo', productId: '173999', title: 'Sản phẩm demo', shortName: 'SP Demo', status: 'researched', url: 'https://vt.tiktok.com/demo/'},
      },
    }),
  );

  const calls = [];
  const jobManager = new JobManager({rootDir: tmpRoot});
  const server = createDashboardServer({
    rootDir: tmpRoot,
    jobManager,
    runPublishScript: async (args) => {
      calls.push(args);
      return {exitCode: 0, stdout: '✔ Hoàn tất', stderr: ''};
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const {port} = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Delete product validates slug and removes both products.json entry and folder
    const badDel = await fetch(`${base}/api/products/..%2Fevil`, {method: 'DELETE'});
    assert.equal(badDel.status, 400);

    const delRes = await fetch(`${base}/api/products/sp-demo`, {method: 'DELETE'});
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.ok, true);
    assert.equal(delData.deletedDir, true);
    assert.equal(existsSync(path.join(tmpRoot, 'products', 'sp-demo')), false);
    assert.equal(JSON.parse(readFileSync(path.join(tmpRoot, 'products.json'), 'utf8')).products['sp-demo'], undefined);

    const missingDel = await fetch(`${base}/api/products/sp-demo`, {method: 'DELETE'});
    assert.equal(missingDel.status, 404);

    // 2. Instant cart attach & undo
    const cartRes = await fetch(`${base}/api/schedule/cart`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({slug: '2026-12-07-sp-demo-1', channel: 'vukaykhampha'}),
    });
    assert.equal(cartRes.status, 200);
    const cartData = await cartRes.json();
    assert.equal(cartData.ok, true);
    assert.equal(cartData.cartAttached, true);
    assert.deepEqual(calls[0], ['cart', '2026-12-07-sp-demo-1', '--channel', 'vukaykhampha']);

    const undoRes = await fetch(`${base}/api/schedule/cart`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({slug: '2026-12-07-sp-demo-1', channel: 'vukaykhampha', undo: true}),
    });
    assert.equal(undoRes.status, 200);
    assert.deepEqual(calls[1], ['cart', '2026-12-07-sp-demo-1', '--channel', 'vukaykhampha', '--undo']);

    // 3. Instant Zernio sync
    const syncRes = await fetch(`${base}/api/schedule/sync`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({channel: 'vukaykhampha'}),
    });
    assert.equal(syncRes.status, 200);
    assert.deepEqual(calls[2], ['status', '--channel', 'vukaykhampha']);
  } finally {
    await server.closeClean();
    rmSync(tmpRoot, {recursive: true, force: true});
  }
});
