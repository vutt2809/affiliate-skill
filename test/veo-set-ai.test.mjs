import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, it} from 'node:test';
import {clipCost} from '../scripts/lib/flow-accounts.mjs';
import {lintVideo} from '../scripts/lib/lint.mjs';
import {
  buildPrompts,
  buildStartFramePrompt,
  clipCount,
  clipSecondsOf,
  defaultDurationOf,
  durationsOf,
  flowInputModeOf,
  flowModelOf,
  normalizeFlowModel,
} from '../scripts/lib/video.mjs';
import {formatCreateVideoArgs, inferStageFromLog} from '../scripts/worker.mjs';
import {QueueDB, formatAiShortBadge, parseAiCommandArgs} from '../vps-bot/src/db.mjs';
import {extractTikTokItems} from '../vps-bot/src/parser.mjs';
import {createBotServer} from '../vps-bot/src/server.mjs';
import {BOT_COMMANDS, TelegramBot} from '../vps-bot/src/telegram.mjs';

function createMockTelegramFetch() {
  const calls = [];
  let seq = 500;
  async function fetchImpl(url, opts = {}) {
    const method = new URL(url).pathname.split('/').pop();
    const payload = typeof opts.body === 'string' ? JSON.parse(opts.body) : {};
    calls.push({method, payload});
    const result =
      method === 'sendMessage' || method === 'sendPhoto'
        ? {message_id: ++seq, chat: {id: Number(payload?.chat_id ?? 0)}}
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

describe('Google Flow Veo 3.1 Fast/Lite & Frames mode', () => {
  it('normalizes Flow model aliases and computes clipSeconds/durations/inputMode accurately', () => {
    assert.equal(normalizeFlowModel('veo'), 'veo-fast');
    assert.equal(normalizeFlowModel('Veo 3.1 - Fast'), 'veo-fast');
    assert.equal(normalizeFlowModel('veo-lite'), 'veo-lite');
    assert.equal(normalizeFlowModel('Veo 3.1 - Lite'), 'veo-lite');
    assert.equal(normalizeFlowModel('omni'), 'omni');
    assert.equal(normalizeFlowModel('keep'), 'keep');
    assert.equal(normalizeFlowModel('unknown-model'), null);

    // Veo 3.1 Fast: fixed 8s, Frames mode, default 24s (3 clips), 20 credits/clip
    const veoFast = {provider: 'flow', flowModel: 'veo-fast', style: 'cinematic'};
    assert.equal(flowModelOf(veoFast), 'veo-fast');
    assert.equal(flowInputModeOf(veoFast), 'frames');
    assert.equal(clipSecondsOf(veoFast), 8);
    assert.deepEqual(durationsOf(veoFast), [8, 16, 24]);
    assert.equal(defaultDurationOf(veoFast), 24);
    assert.equal(clipCount({...veoFast, duration: 24}), 3);
    assert.equal(clipCount({...veoFast, duration: 16}), 2);
    assert.equal(clipCost(8, 'veo-fast'), 20);

    // Veo 3.1 Lite: fixed 8s, Frames mode, 10 credits/clip
    const veoLite = {provider: 'flow', flowModel: 'veo-lite', style: 'lifestyle'};
    assert.equal(flowInputModeOf(veoLite), 'frames');
    assert.equal(clipSecondsOf(veoLite), 8);
    assert.equal(clipCost(8, 'veo-lite'), 10);

    // Explicit ingredients override on Veo
    assert.equal(flowInputModeOf({...veoFast, flowMode: 'ingredients'}), 'ingredients');

    // Backward compatibility: bare Flow (Omni) stays 15s / [15, 30] / ingredients
    const legacyFlow = {provider: 'flow', style: 'cinematic'};
    assert.equal(flowModelOf(legacyFlow), 'omni');
    assert.equal(flowInputModeOf(legacyFlow), 'ingredients');
    assert.equal(clipSecondsOf(legacyFlow), 15);
    assert.deepEqual(durationsOf(legacyFlow), [15, 30]);
    assert.equal(clipCount({...legacyFlow, duration: 30}), 2);
  });

  it('builds 9:16 Start Frame prompt and Frames-mode continuity prompts, and passes lint for 24s Veo 3.1 Fast', () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'aff-veo-test-'));
    try {
      const fakeImg = path.join(tmp, 'img.jpg');
      const researchFile = path.join(tmp, 'research.md');
      writeFileSync(fakeImg, 'jpg');
      writeFileSync(researchFile, '# Research\nĐèn LED chống cận.');

      const video = {
        dir: tmp,
        slug: '2026-12-06-den-led-veo-1',
        product: {slug: 'den-led', shortName: 'Đèn LED học bài', title: 'Đèn LED học bài chống cận', status: 'researched', rating: 4.9, reviewCount: 200, soldCount: 500, price: '57.000₫'},
        productImage: fakeImg,
        researchFile,
        outfitImage: null,
        recent: [],
        character: {
          id: 'vukay',
          name: 'Vũ Kay',
          appearance: 'Nam 26 tuổi, tóc ngắn gọn gàng',
          faceLock: 'giữ nguyên gương mặt',
          job: 'reviewer công nghệ',
          portrait: fakeImg,
          concepts: {casual: {outfit: 'áo polo xanh navy', hair: 'tóc vuốt gọn'}},
        },
        spec: {
          product: 'den-led',
          character: 'vukay',
          concept: 'casual',
          style: 'pov',
          provider: 'flow',
          flowModel: 'veo-fast',
          flowMode: 'frames',
          duration: 24,
          title: 'Đèn LED học bài chống cận có thật sự dịu mắt khi học đêm?',
          hookFormula: 'test-thuc-te',
          hookText: 'Soi thử *đèn LED học bài* chống cận đêm khuya',
          productVisual: 'Đèn LED học bài thân trắng gấp gọn, đế chữ nhật cảm ứng',
          clips: [
            {
              hook: 'Nhân vật bật đèn LED học bài ngay trước mặt, ánh sáng chiếu đều mặt bàn.',
              scene: 'Bàn học buổi tối ánh sáng ấm áp',
              action: 'Chạm nhẹ công tắc cảm ứng bật đèn LED học bài và xoay cổ đèn',
              setting: 'Bàn học gỗ sáng gọn gàng trong phòng làm việc tối nhẹ',
              dialogue: 'Học đêm đau mắt thì xem ngay chiếc đèn LED học bài chống cận gấp gọn này chiếu sáng đều thế nào nhé.',
            },
            {
              scene: 'Cận cảnh đôi tay đổi ba chế độ sáng của đèn LED học bài',
              action: 'Đưa tay chạm nút cảm ứng chuyển ánh sáng trắng, trung tính và vàng ấm',
              setting: 'Bàn học gỗ sáng gọn gàng trong phòng làm việc tối nhẹ',
              dialogue: 'Điểm trừ là thân nhựa khá nhẹ nên cần đặt mặt bàn phẳng, đổi lại ánh sáng rất êm, không nhấp nháy camera.',
            },
            {
              scene: 'Nhân vật gập gọn đèn LED học bài lại, mỉm cười thân thiện nhìn máy',
              action: 'Đặt đèn trên bàn, gật đầu thân thiện',
              setting: 'Bàn học gỗ sáng gọn gàng trong phòng làm việc tối nhẹ',
              dialogue: 'Không phải một trăm nghìn, không phải sáu mươi nghìn, cũng không phải năm mươi nghìn đâu. Mỗi tài khoản một giá khác nhau, bấm giỏ hàng góc trái xem nhé.',
            },
          ],
          claims: [{text: 'ba chế độ sáng', source: 'research.md'}],
          caption: 'Đèn LED học bài chống cận gấp gọn ba chế độ sáng dịu mắt.',
          thumbnail: {headline: 'Soi *đèn LED học bài* chống cận'},
          hashtags: ['#denledhocbai'],
        },
      };

      const startPrompt = buildStartFramePrompt(video);
      assert.match(startPrompt, /9:16/);
      assert.match(startPrompt, /áo polo xanh navy/);
      assert.match(startPrompt, /Đèn LED học bài thân trắng/);
      assert.match(startPrompt, /không có giá tiền/i);

      const prompts = buildPrompts(video);
      assert.equal(prompts.length, 3);
      assert.match(prompts[0], /Start Frame/);
      assert.match(prompts[1], /khung hình cuối của clip trước/);

      const lint = lintVideo(video);
      assert.deepEqual(lint.errors, []);

      // Invalid duration for Veo (20s is Muse, not 8/16/24)
      const badDur = lintVideo({...video, spec: {...video.spec, duration: 20}});
      assert.ok(badDur.errors.some((e) => /8, 16, 24/.test(e)));

      // Invalid flowModel
      const badModel = lintVideo({...video, spec: {...video.spec, flowModel: 'sora'}});
      assert.ok(badModel.errors.some((e) => /flowModel/.test(e)));
    } finally {
      rmSync(tmp, {recursive: true, force: true});
    }
  });
});

describe('Telegram /set-ai, parser AI hashtags & Worker args propagation', () => {
  it('parses /set-ai command variants and validates durations', () => {
    assert.deepEqual(parseAiCommandArgs('flow').config, {
      provider: 'flow',
      model: 'veo-fast',
      mode: 'frames',
      duration: 24,
    });
    assert.deepEqual(parseAiCommandArgs('veo 16').config, {
      provider: 'flow',
      model: 'veo-fast',
      mode: 'frames',
      duration: 16,
    });
    assert.deepEqual(parseAiCommandArgs('flow lite 16').config, {
      provider: 'flow',
      model: 'veo-lite',
      mode: 'frames',
      duration: 16,
    });
    assert.deepEqual(parseAiCommandArgs('veo ingredients').config, {
      provider: 'flow',
      model: 'veo-fast',
      mode: 'ingredients',
      duration: 24,
    });
    assert.deepEqual(parseAiCommandArgs('omni 30').config, {
      provider: 'flow',
      model: 'omni',
      mode: 'ingredients',
      duration: 30,
    });
    assert.deepEqual(parseAiCommandArgs('muse').config, {
      provider: 'muse',
      model: null,
      mode: null,
      duration: 20,
    });
    assert.equal(parseAiCommandArgs('flow 20').ok, false);
    assert.equal(parseAiCommandArgs('bogus').ok, false);
  });

  it('extracts per-link #flow/#veo/#muse hashtags cleanly without polluting titleHint', () => {
    const items = extractTikTokItems('Đèn LED chống cận #veo-lite https://vt.tiktok.com/ZS95AAA111/ nữ');
    assert.equal(items.length, 1);
    assert.equal(items[0].aiOverride, 'veo-lite');
    assert.equal(items[0].characterHint, 'be-heo');
    assert.equal(items[0].titleHint, 'Đèn LED chống cận');
  });

  it('persists /set-ai in SQLite and stamps all subsequent forwarded links + supports inline callbacks', async () => {
    const db = new QueueDB(':memory:');
    const mockTg = createMockTelegramFetch();
    const bot = new TelegramBot({
      token: 'test-token',
      db,
      allowedUserIds: ['1001'],
      fetchImpl: mockTg.fetchImpl,
      resolveLinkImpl: async (u) => ({rawUrl: u, finalUrl: u, productId: u.slice(-6), ogTitle: 'SP Demo'}),
    });
    const srv = createBotServer({db, telegram: bot, workerSecret: 'sec-ai'});
    const {port} = await srv.listen(0, '127.0.0.1');

    try {
      // BOT_COMMANDS only contains valid Telegram command names (a-z0-9_)
      for (const cmd of BOT_COMMANDS) {
        assert.match(cmd.command, /^[a-z0-9_]+$/);
      }
      assert.ok(BOT_COMMANDS.some((c) => c.command === 'ai'));
      assert.ok(BOT_COMMANDS.some((c) => c.command === 'set_ai'));

      // Default is Muse 20s
      assert.deepEqual(db.getAiConfig(), {provider: 'muse', model: null, mode: null, duration: 20});

      // 1. User sends `/set-ai flow` (hyphenated command!)
      const resFlow = await bot.handleUpdate({
        message: {message_id: 10, chat: {id: 1001}, from: {id: 1001}, text: '/set-ai flow'},
      });
      assert.equal(resFlow.command, 'set_ai');
      assert.deepEqual(db.getAiConfig(), {provider: 'flow', model: 'veo-fast', mode: 'frames', duration: 24});

      // Verify /health exposes active AI config
      const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
      const health = await healthRes.json();
      assert.deepEqual(health.ai, {provider: 'flow', model: 'veo-fast', mode: 'frames', duration: 24});

      // 2. Forwarded TikTok link automatically picks up Flow Veo 3.1 Fast (24s, frames)
      await bot.handleUpdate({
        message: {
          message_id: 11,
          chat: {id: 1001},
          from: {id: 1001},
          text: 'Quạt mini cầm tay https://vt.tiktok.com/ZS95FLOW01/ nam',
        },
      });
      const flowJob = db.listJobs({limit: 1})[0];
      assert.equal(flowJob.payload.provider, 'flow');
      assert.equal(flowJob.payload.flowModel, 'veo-fast');
      assert.equal(flowJob.payload.flowMode, 'frames');
      assert.equal(flowJob.payload.duration, 24);
      const flowCard = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1).payload.text;
      assert.match(flowCard, /Veo Fast 24s/);

      // 3. Per-link #muse override works without overwriting global Flow setting
      await bot.handleUpdate({
        message: {
          message_id: 12,
          chat: {id: 1001},
          from: {id: 1001},
          text: 'Son dưỡng môi #muse https://vt.tiktok.com/ZS95MUSE02/',
        },
      });
      const museOverrideJob = db.listJobs({limit: 1})[0];
      assert.equal(museOverrideJob.payload.provider, 'muse');
      assert.equal(museOverrideJob.payload.duration, 20);
      assert.equal(db.getAiConfig().provider, 'flow'); // global still flow!

      // 4. Inline callback `set_ai:veo-lite:16` updates global AI
      await bot.handleUpdate({
        callback_query: {
          id: 'cb-1',
          from: {id: 1001},
          message: {chat: {id: 1001}, message_id: 10},
          data: 'set_ai:veo-lite:16',
        },
      });
      assert.deepEqual(db.getAiConfig(), {provider: 'flow', model: 'veo-lite', mode: 'frames', duration: 16});
      assert.equal(formatAiShortBadge(db.getAiConfig()), '⚡ Veo Lite 16s');

      // 5. `/set-ai muse` switches back to Muse 20s and subsequent forward uses Muse
      await bot.handleUpdate({
        message: {message_id: 13, chat: {id: 1001}, from: {id: 1001}, text: '/set-ai muse'},
      });
      assert.deepEqual(db.getAiConfig(), {provider: 'muse', model: null, mode: null, duration: 20});

      await bot.handleUpdate({
        message: {
          message_id: 14,
          chat: {id: 1001},
          from: {id: 1001},
          text: 'Bình giữ nhiệt https://vt.tiktok.com/ZS95MUSE03/',
        },
      });
      const museJob = db.listJobs({limit: 1})[0];
      assert.equal(museJob.payload.provider, 'muse');
      assert.equal(museJob.payload.duration, 20);

      // 6. `/start` panel shows AI line & inline toggle buttons
      await bot.handleUpdate({
        message: {message_id: 15, chat: {id: 1001}, from: {id: 1001}, text: '/start'},
      });
      const startMsg = mockTg.calls.filter((c) => c.method === 'sendMessage').at(-1).payload;
      assert.match(startMsg.text, /AI tạo video/);
      assert.match(JSON.stringify(startMsg.reply_markup), /set_ai:veo-fast:24/);
      assert.match(JSON.stringify(startMsg.reply_markup), /set_ai:muse:20/);
    } finally {
      await srv.close();
      db.close();
    }
  });

  it('formatCreateVideoArgs & inferStageFromLog pass AI provider/model/mode/duration to /auto-pipeline', () => {
    assert.equal(
      formatCreateVideoArgs({
        resolved_url: 'https://shop.tiktok.com/view/product/111',
        character_hint: 'be-heo',
        payload: {provider: 'flow', flowModel: 'veo-fast', flowMode: 'frames', duration: 24},
      }),
      'https://shop.tiktok.com/view/product/111 --character be-heo --provider flow --model veo-fast --mode frames --duration 24',
    );
    assert.equal(
      formatCreateVideoArgs({
        raw_url: 'https://vt.tiktok.com/abc',
        payload: {provider: 'flow', flowModel: 'veo-lite', flowMode: 'frames', duration: 16},
      }),
      'https://vt.tiktok.com/abc --provider flow --model veo-lite --mode frames --duration 16',
    );
    assert.equal(
      formatCreateVideoArgs({
        raw_url: 'https://vt.tiktok.com/xyz',
        payload: {provider: 'muse', duration: 20},
      }),
      'https://vt.tiktok.com/xyz --provider muse --duration 20',
    );

    assert.equal(inferStageFromLog('→ khung hình đầu (Khung hình / 0 credit): vukaydigital'), 'flow');
    assert.equal(inferStageFromLog('→ clip 1/3 [veo-fast · Khung hình · 8s]: vukaydigital'), 'flow');
  });
});
