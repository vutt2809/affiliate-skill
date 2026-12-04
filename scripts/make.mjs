// Làm trọn một video từ script.json: lint → Google Flow (xoay tài khoản) → giọng → soát lời thoại → ghép → dọn.
//
//   node scripts/make.mjs <video>... [--visible] [--force-clips] [--skip-flow]
//       nhiều video thì làm lần lượt; video lỗi không chặn video sau (báo tổng kết cuối)
//       --skip-flow: chỉ làm giọng + ghép lại từ clip đã có (đổi phụ đề/nhạc/giọng không tốn credit Flow)
import {readdirSync, rmSync} from 'node:fs';
import path from 'node:path';
import {assemble} from './assemble.mjs';
import {checkDialogue} from './dialogue.mjs';
import {renderVideo} from './flow.mjs';
import {main, parseArgs} from './lib/util.mjs';
import {resolveVideoDir} from './lib/video.mjs';
import {makeVoice} from './voice.mjs';

main(async () => {
  const {flags, positional} = parseArgs(process.argv.slice(2));
  if (!positional.length) throw new Error('Cần chỉ định video: node scripts/make.mjs videos/<slug>');
  const results = [];
  for (const arg of positional) {
    const dir = resolveVideoDir(arg);
    const slug = path.basename(dir);
    console.log(`\n■ ${slug}`);
    try {
      if (!flags['skip-flow']) await renderVideo(dir, {force: Boolean(flags['force-clips']), visible: Boolean(flags.visible)});
      await makeVoice(dir);
      // Videos where the character speaks inside the Flow clip: transcribe and compare with the script.
      const dialogue = await checkDialogue(dir);
      await assemble(dir);
      // Flow / Muse debug screenshots are only useful while a clip is failing.
      for (const f of readdirSync(dir)) if (/^(flow|muse)-\d+-\d+\.png$/.test(f)) rmSync(path.join(dir, f));
      results.push([slug, dialogue && !dialogue.ok ? `⚠ xong nhưng lời thoại có lỗi, cần soát trước khi đăng: ${dialogue.issues.map((i) => i.message).join('; ')}` : '✔ xong']);
    } catch (err) {
      console.log(`✖ ${slug}: ${err.message}`);
      results.push([slug, `✖ ${err.message}`]);
    }
  }
  console.log('\nTổng kết:');
  for (const [slug, r] of results) console.log(`  ${slug}: ${r}`);
  if (results.some(([, r]) => r.startsWith('✖'))) throw new Error('Có video chưa xong');
});
