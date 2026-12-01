// Ảnh bộ trang phục sạch của một video: chỉ quần áo, giày, phụ kiện trên nền trắng, không có người.
// Ảnh được gửi lên Google Flow làm ảnh tham chiếu cùng ảnh chân dung và ảnh sản phẩm cho MỌI clip của
// video, để bộ đồ giữ đúng màu và chi tiết từ clip này sang clip khác.
//
// Tủ đồ (characters/<id>/outfits/<concept>.jpg): ảnh của từng concept làm sẵn một lần; video mặc
// concept đó chép ảnh đã duyệt từ tủ, không phải tạo lại và không phải duyệt lại.
//
//   node scripts/outfit.mjs <video> [--force] [--visible]
//       videos/<video>/outfit.jpg: chép từ tủ đồ nếu concept đã có ảnh duyệt (xong luôn), không thì
//       tạo trên Google Flow (chế độ tạo ảnh, 0 credit) từ concept / outfit trong script.json. Ảnh
//       mới chưa được dùng: Claude xem ảnh (không có người, đúng màu, đủ món) rồi duyệt bằng --ok.
//       Sai thì --force để tạo lại.
//   node scripts/outfit.mjs <video> --ok
//       duyệt ảnh: từ giờ mọi clip của video gửi kèm ảnh này; concept chưa có trong tủ thì ảnh
//       được cất vào tủ luôn. Style chot_don bắt buộc có ảnh đã duyệt trước khi tạo clip.
//   node scripts/outfit.mjs wardrobe <character> [--concepts a,b] [--force] [--visible]
//       tạo ảnh cho mọi concept chưa có trong tủ (hoặc chỉ --concepts), lần lượt trên Flow, 0 credit;
//       xem từng ảnh rồi duyệt.
//   node scripts/outfit.mjs wardrobe <character> --ok <concept>...   duyệt ảnh trong tủ
//   node scripts/outfit.mjs wardrobe <character> --list                tủ có gì, thiếu gì
//   node scripts/outfit.mjs wardrobe <character> --adopt               nhận ảnh <concept>.jpg chép tay vào tủ (tạo bằng công cụ khác)
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, rmSync} from 'node:fs';
import path from 'node:path';
import {flowImage} from './lib/flow-image-jobs.mjs';
import {
  approvedWardrobe, keepInWardrobe, outfitFile, outfitPrompt, readOutfit, readWardrobe, useWardrobe,
  wardrobeConcepts, wardrobeDir, wardrobeFile, writeOutfit, writeWardrobe,
} from './lib/outfit.mjs';
import {main, parseArgs} from './lib/util.mjs';
import {loadCharacter, loadVideo, lookOf} from './lib/video.mjs';

const rel = (file) => path.relative(process.cwd(), file);

async function makePicture({outFile, outfit, visible, debugDir}) {
  const prompt = outfitPrompt(outfit);
  const r = await flowImage({outFile, prompt, aspect: '9:16', plain: true, visible, debugDir});
  if (!r) throw new Error('Google Flow chưa tạo được ảnh bộ trang phục');
  return {prompt, madeAt: new Date().toISOString(), account: r.account, size: `${r.width}x${r.height}`};
}

async function wardrobe(flags, positional) {
  const id = positional[1];
  if (!id) throw new Error('Cần nhân vật: node scripts/outfit.mjs wardrobe <character> [--list | --ok <concept>... | --concepts a,b]');
  const character = await loadCharacter(id);
  const concepts = character.concepts ?? {};
  const state = (k) => readWardrobe(id, k);
  const current = (k) => approvedWardrobe(id, k, concepts[k].outfit);

  if (flags.list) {
    for (const k of Object.keys(concepts)) {
      const st = state(k);
      const mark = current(k) ? '✔ đã duyệt' : st?.ok ? '⟳ mô tả đã đổi, cần tạo lại' : st ? '👀 chưa duyệt' : '— chưa có';
      console.log(`${mark.padEnd(28)} ${k}`);
    }
    const extra = wardrobeConcepts(id).filter((k) => !concepts[k]);
    if (extra.length) console.log(`(ảnh của concept không còn trong character.mjs: ${extra.join(', ')})`);
    return;
  }

  // Pictures made elsewhere (e.g. by hand with another image tool) and dropped into the wardrobe
  // folder as <concept>.jpg: give them their state file so they can be approved with --ok.
  if (flags.adopt) {
    // Pictures saved from Windows come as .png with a "Zone.Identifier" side file: convert, tidy up.
    const dir = wardrobeDir(id);
    for (const f of existsSync(dir) ? readdirSync(dir) : []) {
      if (f.endsWith(':Zone.Identifier')) rmSync(path.join(dir, f), {force: true});
      else if (/\.(png|webp|jpeg)$/i.test(f)) {
        const jpg = path.join(dir, f.replace(/\.[^.]+$/, '.jpg'));
        const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(dir, f), '-q:v', '2', jpg]);
        if (r.status !== 0) throw new Error(`Không chuyển được ${f} sang jpg: ${r.stderr}`);
        rmSync(path.join(dir, f), {force: true});
        rmSync(path.join(dir, f.replace(/\.[^.]+$/, '.json')), {force: true}); // a replaced picture starts unapproved
      }
    }
    const found = wardrobeConcepts(id).filter((k) => concepts[k] && !state(k));
    for (const k of found) writeWardrobe(id, k, {file: `${k}.jpg`, ok: false, outfit: concepts[k].outfit, prompt: null, madeAt: new Date().toISOString(), account: 'manual'});
    return console.log(found.length ? `Đã nhận ${found.length} ảnh: ${found.join(', ')}\nXem rồi duyệt: node scripts/outfit.mjs wardrobe ${id} --ok ${found.join(' ')}` : 'Không có ảnh mới nào trong tủ (cần <concept>.jpg đúng tên concept)');
  }

  if (flags.ok) {
    const keys = positional.slice(2);
    if (!keys.length) throw new Error('--ok cần tên concept: node scripts/outfit.mjs wardrobe <character> --ok <concept>...');
    for (const k of keys) {
      const st = state(k);
      if (!st || !existsSync(wardrobeFile(id, k))) throw new Error(`Tủ chưa có ảnh của "${k}"`);
      writeWardrobe(id, k, {...st, ok: true, okAt: new Date().toISOString()});
      console.log(`✔ ${k}: đã duyệt ${rel(wardrobeFile(id, k))}`);
    }
    return;
  }

  const wanted = flags.concepts ? String(flags.concepts).split(',').map((s) => s.trim()).filter(Boolean) : Object.keys(concepts);
  const todo = wanted.filter((k) => {
    if (!concepts[k]) throw new Error(`Concept "${k}" không có trong characters/${id}/character.mjs`);
    return flags.force || !(existsSync(wardrobeFile(id, k)) && state(k)?.outfit === concepts[k].outfit);
  });
  if (!todo.length) return console.log('Tủ đã đủ ảnh cho các concept này; xem --list, duyệt bằng --ok <concept>');
  console.log(`Tạo ${todo.length} ảnh (0 credit): ${todo.join(', ')}`);
  const made = [];
  for (const k of todo) {
    const outFile = wardrobeFile(id, k);
    const info = await makePicture({outFile, outfit: concepts[k].outfit, visible: Boolean(flags.visible)});
    writeWardrobe(id, k, {file: `${k}.jpg`, ok: false, outfit: concepts[k].outfit, ...info});
    made.push(k);
    console.log(`✔ ${rel(outFile)} (${info.size})`);
  }
  console.log(`Xem từng ảnh (không có người, đúng màu, đủ món) rồi: node scripts/outfit.mjs wardrobe ${id} --ok ${made.join(' ')}`);
}

main(async () => {
  const {flags, positional} = parseArgs(process.argv.slice(2), ['concepts']);
  if (positional[0] === 'wardrobe') return wardrobe(flags, positional);
  if (!positional[0]) throw new Error('Cần chỉ định video: node scripts/outfit.mjs videos/<slug> [--ok | --force], hoặc node scripts/outfit.mjs wardrobe <character>');
  const video = await loadVideo(positional[0]);
  const file = outfitFile(video.dir);
  const {outfit} = lookOf(video.spec, video.character);
  // The wardrobe applies only when the video wears the concept as written (no `outfit` override).
  const concept = video.spec.concept && !video.spec.outfit?.trim() ? video.spec.concept : null;
  const characterId = video.character?.id;

  if (flags.ok) {
    if (!existsSync(file)) throw new Error(`Chưa có ${rel(file)}: chạy node scripts/outfit.mjs ${video.slug}`);
    writeOutfit(video.dir, {...readOutfit(video.dir), ok: true, okAt: new Date().toISOString()});
    const kept = concept && keepInWardrobe(video.dir, characterId, concept, outfit);
    return console.log(`✔ ${video.slug}: đã duyệt ${rel(file)}, mọi clip sẽ gửi kèm ảnh này${kept ? ` (đã cất vào tủ đồ: ${rel(wardrobeFile(characterId, concept))})` : ''}`);
  }
  if (existsSync(file) && !flags.force) return console.log(`${rel(file)} đã có${readOutfit(video.dir)?.ok ? ' (đã duyệt)' : ': xem rồi duyệt bằng --ok, hoặc --force để tạo lại'}`);

  if (!outfit || /^TODO/.test(outfit)) throw new Error('script.json chưa có trang phục (concept hoặc outfit)');
  if (concept && !flags.force && useWardrobe(video.dir, characterId, concept, outfit)) {
    return console.log(`✔ ${rel(file)}: chép từ tủ đồ (${concept}), đã duyệt sẵn`);
  }
  const info = await makePicture({outFile: file, outfit, visible: Boolean(flags.visible), debugDir: video.dir});
  writeOutfit(video.dir, {file: 'outfit.jpg', ok: false, outfit, ...info});
  console.log(`✔ ${rel(file)} (${info.size}): xem ảnh (không có người, đúng màu, đủ món) rồi node scripts/outfit.mjs ${video.slug} --ok`);
});
