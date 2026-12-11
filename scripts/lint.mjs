// Soát kịch bản theo rules.config.mjs và dựng prompt Flow.
//
//   node scripts/lint.mjs <video>
//       báo lỗi (✖, phải sửa) và cảnh báo (⚠); hợp lệ thì ghi prompts/clip-N.txt
//       thoát mã 1 khi còn lỗi: KHÔNG gửi kịch bản lỗi lên Google Flow.
//       Video chưa có clip còn được so với các video gần đây (rules.config.mjs → variety):
//       3 video liền cùng style là lỗi; trùng hook, kiểu mở đầu tiêu đề, bối cảnh, câu kết, trang phục là cảnh báo
//   node scripts/lint.mjs --recent
//       in các video gần đây (style, hook, mở đầu tiêu đề, mẫu ảnh bìa) để chọn cho kịch bản mới khác đi
import {mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {lintVideo} from './lib/lint.mjs';
import rules from '../rules.config.mjs';
import {main} from './lib/util.mjs';
import {recentLooks, wardrobeRotation} from './lib/variety.mjs';
import {dealCount, planCreative, presenterDeficit} from './lib/creative-plan.mjs';
import {buildPrompts, loadVideo} from './lib/video.mjs';

export async function lintAndWritePrompts(arg, {quiet = false} = {}) {
  const video = await loadVideo(arg);
  const {errors, warnings} = lintVideo(video);
  for (const w of warnings) console.log(`  ⚠ ${w}`);
  for (const e of errors) console.log(`  ✖ ${e}`);
  if (errors.length) {
    console.log(`✖ ${video.slug}: ${errors.length} lỗi, sửa script.json rồi chạy lại`);
    return {ok: false, video};
  }
  const prompts = buildPrompts(video);
  mkdirSync(path.join(video.dir, 'prompts'), {recursive: true});
  prompts.forEach((p, i) => writeFileSync(path.join(video.dir, 'prompts', `clip-${i + 1}.txt`), `${p}\n`));
  if (!quiet) console.log(`✔ ${video.slug}: hợp lệ${warnings.length ? ` (${warnings.length} cảnh báo)` : ''}, đã ghi ${prompts.length} prompt vào prompts/`);
  return {ok: true, video, prompts};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(async () => {
    const args = process.argv.slice(2);
    if (args[0] === '--recent') {
      const looks = recentLooks({limit: rules.variety?.recent ?? 6});
      console.log('Video gần đây (mới nhất trước); kịch bản mới nên khác các video này:');
      for (const l of looks) {
        const cover = l.thumbLayout ? `${l.thumbLayout}/${l.thumbPalette}` : '?';
        console.log(`  ${l.slug}\n    style ${l.style ?? '?'} · hook ${l.hookFormula ?? '?'} · tiêu đề "${l.titleStart ?? '?'}…" · concept ${l.concept ?? '-'} · ảnh bìa ${cover}`);
        console.log(`    người ${l.presenter ?? '?'} · cách review ${l.reviewFormat ?? '?'} · kiểu quay ${l.cameraStyle ?? '?'} · giọng ${l.voice ?? '?'} · kết bài ${l.ctaFormula ?? '?'}${l.deal ? ' · SĂN DEAL' : ''}`);
      }
      // Gợi ý công thức cho video tiếp theo (new-video.mjs làm đúng như vậy khi để --presenter auto).
      const plan = planCreative({recent: looks});
      const mixText = presenterDeficit(looks).map((d) => `${d.id} ${Math.round(d.have * 100)}%/${Math.round(d.want * 100)}%`).join(', ');
      console.log(`Người xuất hiện (đang có/mục tiêu): ${mixText}`);
      console.log(`Video săn deal trong ${rules.variety?.dealHookWindow ?? 10} video gần nhất: ${dealCount(looks)}/${rules.variety?.dealHookMax ?? '-'} (hết chỗ thì hook/kết bài/cách review săn deal bị lint chặn)`);
      console.log(`Gợi ý cho video tiếp theo: người ${plan.presenter} · cách review ${plan.reviewFormat} · kiểu quay ${plan.cameraStyle ?? '-'} · hook ${plan.hookChoices.join(' | ')} · kết bài ${plan.ctaChoices.join(' | ')}`);
      for (const {id, concepts, families} of await wardrobeRotation()) {
        // One line per look family (a cut made in several colours counts once), freshest first.
        const colours = (key) => {
          const family = concepts[key]?.family;
          const n = family ? Object.values(concepts).filter((c) => c.family === family).length : 1;
          return n > 1 ? ` (kiểu ${family}, ${n} màu)` : '';
        };
        console.log(`Concept trang phục của ${id}, mỗi kiểu dáng một dòng, lâu chưa mặc nhất trước (new-video.mjs tự chọn; đổi thì lấy ở nhóm đầu, hợp sản phẩm, mỗi video một kiểu dáng):`);
        for (const key of families) console.log(`  ${key}${colours(key)}`);
      }
      return;
    }
    if (!args.length) throw new Error('Cần chỉ định video: node scripts/lint.mjs videos/<slug>');
    let bad = 0;
    for (const a of args) if (!(await lintAndWritePrompts(a)).ok) bad++;
    if (bad) process.exitCode = 1;
    if (bad) throw new Error(`${bad} video còn lỗi`);
  });
}
