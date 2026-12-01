// Which product photos are clean enough to show on their own (B-roll of style chot_don, Flow
// reference image): products/<slug>/images.json, written while researching the product.
//
//   {"01.webp": {"state": "sach"}, "02.webp": {"state": "cat-duoc", "crop": "W:H:X:Y"},
//    "03.webp": {"state": "ban", "note": "sticker giá"}, "clean-02.jpg": {"state": "sach", "from": "02.webp"},
//    "ai-clean-03.jpg": {"state": "ai-chua-soat", "from": "03.webp", "ai": true}}
//
// States: sach = only the product, plain background, no text/sticker/price/person (usable as is);
// cat-duoc = a clean product can be cropped out (crop W:H:X:Y, ffmpeg); ban = text, stickers,
// prices or a model over the product (clean it on Google Flow); ai-chua-soat = cleaned by AI, not
// yet compared with the original (AI may redraw the label wrong): only "sach" is used.
import {execFileSync} from 'node:child_process';
import {existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {ffmpeg} from './media.mjs';
import {productDir} from './products.mjs';
import {readJson, writeJson} from './util.mjs';

export const IMAGE_STATES = {
  sach: 'sạch, dùng được',
  'cat-duoc': 'cắt được ra ảnh sạch',
  ban: 'bẩn (chữ, sticker, giá, người): làm sạch bằng Flow',
  'ai-chua-soat': 'AI đã làm sạch, chưa soát với ảnh gốc',
};

const imagesFile = (slug) => path.join(productDir(slug), 'images.json');
const imagesDir = (slug) => path.join(productDir(slug), 'images');

export const readImageStates = (slug) => readJson(imagesFile(slug), {});

export function setImageState(slug, file, patch) {
  if (patch.state && !IMAGE_STATES[patch.state]) throw new Error(`state phải là: ${Object.keys(IMAGE_STATES).join(', ')}`);
  if (patch.crop && !/^\d+:\d+:\d+:\d+$/.test(patch.crop)) throw new Error('crop phải có dạng W:H:X:Y (pixel của ảnh gốc)');
  const all = readImageStates(slug);
  all[file] = {...all[file], ...patch};
  writeJson(imagesFile(slug), all);
  return all[file];
}

/** Product photos on disk with their state: [{file, path, state, …}] (state null = not classified yet). */
export function productPhotos(slug) {
  const dir = imagesDir(slug);
  if (!existsSync(dir)) return [];
  const states = readImageStates(slug);
  return readdirSync(dir)
    .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .sort()
    .map((file) => ({file, path: path.join(dir, file), state: null, ...states[file]}));
}

/** Photos usable as B-roll as they are: [{file: 'images/<name>', …}]. */
export const cleanPhotos = (slug) => productPhotos(slug).filter((p) => p.state === 'sach').map((p) => ({...p, file: `images/${p.file}`}));

/** State of a photo given relative to the product folder ("images/clean-01.jpg"), or null. */
export const photoState = (slug, rel) => readImageStates(slug)[path.basename(rel)]?.state ?? null;

/**
 * Crops a clean product out of a photo (its `crop` W:H:X:Y) onto a white square, as
 * images/clean-<name>.jpg marked "sach". Returns the new file name.
 */
export async function cropPhoto(slug, file, crop = readImageStates(slug)[file]?.crop) {
  if (!crop) throw new Error(`${file}: chưa có vùng cắt (crop=W:H:X:Y)`);
  const src = path.join(imagesDir(slug), file);
  if (!existsSync(src)) throw new Error(`Không thấy images/${file}`);
  const out = `clean-${path.parse(file).name}.jpg`;
  await ffmpeg(['-i', src, '-vf', `crop=${crop},scale=1000:1000:force_original_aspect_ratio=decrease:flags=lanczos,pad=1024:1024:(ow-iw)/2:(oh-ih)/2:white`, '-frames:v', '1', '-q:v', '2', path.join(imagesDir(slug), out)], {label: `cắt ${file}`});
  setImageState(slug, file, {crop});
  setImageState(slug, out, {state: 'sach', from: file});
  return out;
}

/** {width, height} of an image file (ffprobe), or null when it cannot be read. */
export function imageSize(file) {
  try {
    const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], {encoding: 'utf8'});
    const [width, height] = out.trim().split(',').map(Number);
    return width && height ? {width, height} : null;
  } catch {
    return null;
  }
}

/** Portrait (about 9:16): fills the video frame as B-roll. */
export const isPortrait = (size) => Boolean(size && size.height / size.width >= 1.5);

