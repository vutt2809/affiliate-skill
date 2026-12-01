// Clip TVC nguồn của sản phẩm: clip Google Flow chỉ quay sản phẩm (không người), lưu ở
// products/<slug>/tvc/ để cắt 2–4 giây chèn vào giữa video có nhân vật (tvcInsert trong script.json).
//
//   node scripts/tvc.mjs new <product-slug> [--seconds N] [--kind hero|hero-khong-gian|macro|dong-goi|cam-sat|day-chuyen|ung-dung]
//       tạo nháp products/<slug>/tvc/draft/script.json để Claude điền cảnh hiệu ứng (docs/kich-ban.md mục 7).
//       Độ dài clip: tvc.clipSeconds trong affiliate.config.mjs (mặc định 4 giây), --seconds để đổi (3–15).
//       --kind: hero (mặc định: chỉ sản phẩm, không người, không tay), hero-khong-gian (xoay lơ lửng nền tối),
//       macro (cận chi tiết), ung-dung (đang dùng thật, chỉ thấy tay), dong-goi (tay đeo găng đóng hộp),
//       cam-sat (tay cầm sản phẩm sát máy), day-chuyen (băng chuyền / kệ kho, người mờ hậu cảnh)
//   node scripts/tvc.mjs make <product-slug>... [--visible]
//       soát nháp → tạo clip trên Google Flow (clip ngắn nên rẻ: 4 giây khoảng 12 credit; ưu tiên tài
//       khoản còn ít credit nhất mà vẫn đủ) → lưu thành tvc/clip-N.mp4 + clip-N.json (kịch bản, shots)
//       + clip-N.jpg (ảnh soát: mỗi giây một khung, 5 khung một hàng, hàng 1 = giây 0–4) → xoá nháp.
//       Nhiều sản phẩm thì làm lần lượt.
//   node scripts/tvc.mjs list [product-slug]
//       các clip TVC đang có, từng cảnh (shots), và đoạn nào đã dùng cho video nào
import {existsSync, mkdirSync, readdirSync, renameSync, rmSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import {renderVideo} from './flow.mjs';
import {lintVideo} from './lib/lint.mjs';
import {duration, ffmpeg} from './lib/media.mjs';
import {getProduct} from './lib/products.mjs';
import {BROLL_KINDS} from './lib/video.mjs';
import {asList, draftDir, readUses, tvcClips, tvcDir} from './lib/tvc.mjs';
import {P, ROOT, main, parseArgs, readJson, writeJson} from './lib/util.mjs';
import {loadVideo} from './lib/video.mjs';

const rel = (file) => path.relative(ROOT, file);

/** One frame per second, 5 per row, so frame k (reading order, from 0) is second k. */
async function contactSheet(clip, out) {
  const rows = Math.max(1, Math.ceil(Math.floor(await duration(clip)) / 5));
  await ffmpeg(['-i', clip, '-vf', `fps=1,scale=216:-1,tile=5x${rows}`, '-frames:v', '1', '-q:v', '3', out], {label: 'ảnh soát clip TVC'});
}

function newDraft(slug, seconds, kind = 'hero') {
  if (!BROLL_KINDS[kind]) throw new Error(`--kind phải là một trong: ${Object.keys(BROLL_KINDS).join(', ')}`);
  const product = getProduct(slug);
  if (!Number.isInteger(seconds) || seconds < 3 || seconds > 15) throw new Error(`Độ dài clip TVC phải là số nguyên 3–15 giây (đang là ${seconds})`);
  const dir = draftDir(product.slug);
  const file = path.join(dir, 'script.json');
  if (existsSync(file)) return console.log(`${rel(dir)} (đã có nháp)`);
  if (!product.refImage) throw new Error(`Sản phẩm ${product.slug} chưa có ảnh tham chiếu (links.mjs set ${product.slug} refImage=images/…)`);
  mkdirSync(dir, {recursive: true});
  writeJson(file, {
    product: product.slug,
    style: (config.productOnlyStyles ?? ['tvc'])[0],
    purpose: 'tvc-source',
    kind,
    duration: seconds,
    productVisual: product.visual ?? 'TODO: mô tả ngoại hình sản phẩm (màu, chất liệu, hình dáng) giống ảnh',
    clips: [{
      hook: 'TODO: giây đầu',
      scene: `${kind === 'hero' ? '' : `TODO (${BROLL_KINDS[kind]}): `}${seconds <= 8 ? 'TODO: MỘT cảnh liền, một hiệu ứng (clip ngắn không đủ chỗ cho nhiều cảnh)' : 'TODO: các cảnh ngắn 3–4 giây, ghi mốc giây từng cảnh'}`,
      action: 'TODO: chuyển động của máy quay / ánh sáng / sản phẩm',
      setting: 'TODO',
      camera: '',
    }],
    shots: [{from: 0, to: seconds, label: 'TODO: cảnh chiếu gì'}],
  });
  console.log(rel(dir));
}

async function makeClip(slug, {visible}) {
  const product = getProduct(slug);
  const draft = draftDir(product.slug);
  if (!existsSync(path.join(draft, 'script.json'))) throw new Error(`chưa có nháp (node scripts/tvc.mjs new ${product.slug})`);
  const video = await loadVideo(draft);
  const {errors} = lintVideo(video);
  if (errors.length) throw new Error(`nháp chưa đạt: ${errors.join('; ')}`);
  await renderVideo(draft, {visible});
  const rendered = path.join(draft, 'clips', 'clip-1.mp4');
  if (!existsSync(rendered)) throw new Error('Google Flow chưa tạo được clip');

  const n = (tvcClips(product.slug).at(-1)?.n ?? 0) + 1;
  const base = path.join(tvcDir(product.slug), `clip-${n}`);
  renameSync(rendered, `${base}.mp4`);
  const flow = readJson(path.join(draft, 'flow.json'))?.clips?.[1] ?? null;
  writeJson(`${base}.json`, {...video.spec, madeAt: new Date().toISOString(), account: flow?.account ?? null});
  await contactSheet(`${base}.mp4`, `${base}.jpg`);
  rmSync(draft, {recursive: true, force: true});
  console.log(`✔ ${product.slug}: ${rel(`${base}.mp4`)} · xem ${rel(`${base}.jpg`)} rồi sửa shots trong ${rel(`${base}.json`)} cho đúng giây thật`);
}

async function list(slug) {
  const slugs = slug ? [getProduct(slug).slug] : existsSync(P.products) ? readdirSync(P.products).filter((s) => existsSync(tvcDir(s))) : [];
  let any = false;
  for (const s of slugs) {
    const clips = tvcClips(s);
    const uses = Object.entries(readUses(s)).flatMap(([video, u]) => asList(u).map((use) => [video, use]));
    if (!clips.length && !existsSync(draftDir(s)) && !uses.length) continue;
    any = true;
    console.log(s);
    if (existsSync(path.join(draftDir(s), 'script.json'))) console.log('  nháp đang chờ tạo clip: tvc/draft/script.json');
    for (const clip of clips) {
      const sheet = clip.path.replace(/\.mp4$/, '.jpg');
      if (!existsSync(sheet)) await contactSheet(clip.path, sheet);
      console.log(`  ${clip.file}${clip.info?.kind ? ` [${clip.info.kind}]` : ''} · ảnh soát ${path.basename(sheet)}`);
      for (const shot of clip.info?.shots ?? []) console.log(`    giây ${shot.from}–${shot.to}: ${shot.label}`);
      if (!clip.info?.shots?.length) console.log('    (chưa ghi shots: xem ảnh soát để biết giây nào chiếu gì)');
      for (const [video, use] of uses.filter(([, u]) => u.file === clip.file)) console.log(`    đã dùng giây ${use.from}–${Number((use.from + use.duration).toFixed(2))} ở ${video}`);
    }
    for (const [video, use] of uses.filter(([, u]) => u.image)) console.log(`  ảnh ${use.image} (zoom ${use.zoom}) đã dùng ở ${video}`);
  }
  if (!any) console.log(slug ? `${slug}: chưa có clip TVC nguồn (node scripts/tvc.mjs new ${slug})` : 'Chưa sản phẩm nào có clip TVC nguồn.');
}

main(async () => {
  const {flags, positional} = parseArgs(process.argv.slice(2), ['seconds', 'kind']);
  const [cmd, ...args] = positional;
  if (cmd === 'new') {
    if (!args.length) throw new Error('Cần slug sản phẩm: node scripts/tvc.mjs new <product-slug>');
    for (const slug of args) newDraft(slug, Number(flags.seconds ?? config.tvc?.clipSeconds ?? config.clipSeconds), flags.kind ?? 'hero');
  } else if (cmd === 'make') {
    if (!args.length) throw new Error('Cần slug sản phẩm: node scripts/tvc.mjs make <product-slug>...');
    const failed = [];
    for (const slug of args) {
      console.log(`\n■ clip TVC: ${slug}`);
      try {
        await makeClip(slug, {visible: Boolean(flags.visible)});
      } catch (err) {
        console.log(`✖ ${slug}: ${err.message}`);
        failed.push(slug);
      }
    }
    if (failed.length) throw new Error(`Chưa tạo được clip TVC cho: ${failed.join(', ')}`);
  } else if (cmd === 'list') {
    await list(args[0]);
  } else {
    console.log('Clip TVC nguồn của sản phẩm (chèn vào giữa video có nhân vật):\n  node scripts/tvc.mjs new <product-slug> [--seconds N] [--kind hero|hero-khong-gian|macro|dong-goi|cam-sat|day-chuyen|ung-dung]\n  node scripts/tvc.mjs make <product-slug>... [--visible]\n  node scripts/tvc.mjs list [product-slug]');
  }
});
