// Quản lý link affiliate TikTok Shop và lấy thông tin sản phẩm để phân tích.
//
//   node scripts/links.mjs add <link>... [--note "..."]
//       thêm 1 hoặc nhiều link (link rút gọn vt.tiktok.com cũng được); bỏ qua link trùng
//   node scripts/links.mjs import <file.txt|file.csv>
//       thêm mọi link TikTok có trong file
//   node scripts/links.mjs fetch [<slug>...] [--new] [--all] [--visible]
//       mở trang sản phẩm (Chrome profile "tiktok"), lưu chữ/ảnh/review vào products/<slug>/;
//       không chỉ định gì = mọi sản phẩm trạng thái new/error/captcha
//   node scripts/links.mjs list [--status <s>]
//   node scripts/links.mjs show <slug>
//   node scripts/links.mjs set <slug> key=value... (title, price, category, refImage, status, note, affiliateUrl)
//   node scripts/links.mjs remove <slug> [--files]
//   node scripts/links.mjs images <slug>
//       ảnh sản phẩm và trạng thái từng ảnh (images.json): sach | cat-duoc | ban | ai-chua-soat
//   node scripts/links.mjs image-set <slug> <ảnh> state=<trạng thái> [crop=W:H:X:Y] [note=…]
//       ghi trạng thái một ảnh (Claude xem ảnh rồi phân loại)
//   node scripts/links.mjs crop <slug> <ảnh> [W:H:X:Y]
//       cắt sản phẩm ra ảnh images/clean-<tên>.jpg (nền trắng vuông), đánh dấu sach
//   node scripts/links.mjs clean-image <slug> [<ảnh>...] [--visible]
//       làm sạch ảnh bẩn bằng Google Flow (chế độ tạo ảnh Nano Banana, 0 credit): xoá chữ, sticker, giá,
//       người mẫu, giữ nguyên sản phẩm → images/ai-clean-<tên>.jpg (ai-chua-soat: Claude so với ảnh gốc
//       rồi image-set state=sach, hoặc xoá nếu nhãn bị vẽ sai). Không ghi ảnh = mọi ảnh trạng thái ban
//   node scripts/links.mjs scene-image <slug> "<cảnh>" ["<cảnh 2>"…] [--from images/<ảnh sạch>] [--visible]
//       ảnh B-roll khung dọc 9:16: sản phẩm (từ ảnh sạch, mặc định refImage) đặt trong cảnh mô tả, tạo
//       trên Google Flow (0 credit) → images/scene-N.jpg (ai-chua-soat: soát nhãn rồi image-set state=sach).
//       Đoạn chèn ảnh của video nên dùng ảnh này: phủ kín khung khi zoom (ảnh nền trắng hiện thành ô vuông)
//
// Trạng thái: new → fetched → researched (Claude viết xong research.md thì set status=researched).
import {existsSync, readFileSync, renameSync, rmSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import {openBrowser, openUserChrome} from './lib/browser.mjs';
import {STATUS, getProduct, productDir, productQualityIssues, readIndex, removeProduct, updateProduct} from './lib/products.mjs';
import {captureProduct, isTikTokUrl, resolveLink} from './lib/tiktok-shop.mjs';
import {sceneImagePrompt} from './lib/flow.mjs';
import {flowImage} from './lib/flow-image-jobs.mjs';
import {IMAGE_STATES, cropPhoto, productPhotos, setImageState} from './lib/product-images.mjs';
import {P, main, parseArgs, slugify} from './lib/util.mjs';

const {flags, positional} = parseArgs(process.argv.slice(3), ['note', 'status', 'from']);
const pairs = (list) => Object.fromEntries(list.map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]));
const command = process.argv[2];

const URL_RE = /https?:\/\/[^\s"'<>,;]+/g;

async function addLinks(urls) {
  const index = readIndex();
  const known = Object.values(index.products);
  let added = 0;
  for (const raw of urls) {
    const url = raw.trim().replace(/[).]+$/, '');
    if (!isTikTokUrl(url)) {
      console.log(`  ⚠ bỏ qua (không phải link TikTok): ${url}`);
      continue;
    }
    if (known.some((p) => p.affiliateUrl === url || p.url === url)) {
      console.log(`  • đã có: ${url}`);
      continue;
    }
    const {finalUrl, productId, ogInfo} = await resolveLink(url);
    const dup = productId && known.find((p) => p.productId === productId);
    if (dup) {
      console.log(`  • trùng sản phẩm ${dup.slug} (${productId}): ${url}`);
      continue;
    }
    const base = ogInfo?.title ? slugify(ogInfo.title, 40) : productId ? `tiktok-${productId}` : `tiktok-${slugify(url.split('/').filter(Boolean).pop(), 20)}`;
    let slug = base;
    for (let n = 2; index.products[slug] || known.some((p) => p.slug === slug); n++) slug = `${base}-${n}`;
    const entry = updateProduct(slug, {
      slug,
      affiliateUrl: url,
      url: finalUrl,
      productId,
      title: ogInfo?.title ?? null,
      status: 'new',
      note: flags.note ?? null,
      addedAt: new Date().toISOString(),
      videos: [],
    });
    known.push(entry);
    index.products[slug] = entry;
    added++;
    console.log(`  ✔ ${slug}${productId ? ` (id ${productId})` : ''}${ogInfo?.title ? ` · ${ogInfo.title}` : ''}`);
  }
  console.log(`Đã thêm ${added}/${urls.length} link. Tiếp theo: node scripts/links.mjs fetch`);
}

async function cmdFetch() {
  const index = readIndex();
  const all = Object.values(index.products);
  const targets = positional.length
    ? positional.map((s) => getProduct(s))
    : all.filter((p) => (flags.all ? p.status !== 'archived' : flags.new ? p.status === 'new' : ['new', 'error', 'captcha'].includes(p.status)));
  if (!targets.length) return console.log('Không có sản phẩm nào cần lấy thông tin.');

  const browser =
    (config.research.browser ?? 'user-chrome') === 'user-chrome'
      ? await openUserChrome({dataDir: config.flow.userChromeDataDir})
      : await openBrowser(config.research.profile, {mode: flags.visible ? 'visible' : (config.research.browserMode ?? 'headless')});
  const queue = [...targets];
  const workers = Array.from({length: Math.min(config.research.concurrency, queue.length)}, async () => {
    const page = await browser.newPage();
    try {
      while (queue.length) {
        let p = queue.shift();
        console.log(`→ ${p.slug}: đang mở ${p.url}`);
        try {
          const result = await captureProduct(page, p.url ?? p.affiliateUrl, productDir(p.slug), {
            maxImages: config.research.maxImages,
            // --visible: wait up to 5 minutes for you to solve a CAPTCHA in the window (never solved by the script).
            waitForCaptchaMs: flags.visible ? 5 * 60_000 : 0,
            onCaptcha: () => console.log(`  🧩 ${p.slug}: TikTok hiện CAPTCHA. Hãy tự giải trong cửa sổ Chrome vừa hiện ra (chờ tối đa 5 phút)…`),
          });
          const patch = {status: result.status, error: result.error ?? null, fetchedAt: new Date().toISOString()};
          if (result.title) patch.title = result.title;
          if (result.price) patch.price = result.price;
          if (result.rating != null) patch.rating = result.rating;
          if (result.reviewCount != null) patch.reviewCount = result.reviewCount;
          if (result.soldCount != null) patch.soldCount = result.soldCount;
          if (result.images?.length && !p.refImage) patch.refImage = result.images[0];
          p = updateProduct(p.slug, patch);
          // A placeholder slug (tiktok-<id>) becomes readable once the title is known.
          if (/^tiktok-/.test(p.slug) && p.title && !p.videos?.length) p = renameProduct(p, slugify(p.title, 40));
          const stats = [
            p.rating != null ? `${p.rating}★` : null,
            p.reviewCount != null ? `${p.reviewCount} review` : null,
            p.soldCount != null ? `${p.soldCount} đã bán` : null,
          ].filter(Boolean).join(', ');
          if (result.status === 'fetched') {
            const q = productQualityIssues(p);
            if (q.errors.length) {
              p = updateProduct(p.slug, {status: 'rejected', qualityNote: q.errors.join('; ')});
              console.log(`  ✖ ${p.slug}: TỪ CHỐI (${q.errors.join('; ')})`);
            } else {
              console.log(`  ✔ ${p.slug}: ${STATUS[p.status]}${stats ? ` · ${stats}` : ''}${result.images ? ` · ${result.images.length} ảnh` : ''}`);
              for (const w of q.warnings) console.log(`    ⚠ ${w}`);
            }
          } else {
            console.log(`  ✖ ${p.slug}: ${STATUS[result.status]}${result.error ? ` (${result.error})` : ''}`);
          }
        } catch (err) {
          updateProduct(p.slug, {status: 'error', error: err.message});
          console.log(`  ✖ ${p.slug}: ${err.message}`);
        }
      }
    } finally {
      await page.close().catch(() => {});
    }
  });
  await Promise.all(workers);
  await browser.close();
  const captcha = readIndex();
  if (Object.values(captcha.products).some((p) => p.status === 'captcha')) {
    console.log('\n⚠ Có trang bị CAPTCHA: chạy `node scripts/links.mjs fetch --visible`, tự giải CAPTCHA trong cửa sổ Chrome, hoặc đăng nhập TikTok trước: node scripts/login.mjs tiktok');
  }
}

function renameProduct(p, base) {
  const index = readIndex();
  let slug = base;
  for (let n = 2; index.products[slug]; n++) slug = `${base}-${n}`;
  if (existsSync(productDir(p.slug))) renameSync(productDir(p.slug), productDir(slug));
  removeProduct(p.slug);
  return updateProduct(slug, {...p, slug});
}

function cmdList() {
  const rows = Object.values(readIndex().products).filter((p) => !flags.status || p.status === flags.status);
  if (!rows.length) return console.log('Chưa có sản phẩm nào. Thêm: node scripts/links.mjs add <link>');
  for (const p of rows.sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''))) {
    const researched = existsSync(path.join(productDir(p.slug), 'research.md')) ? '📝' : p.status === 'rejected' ? '⛔' : '  ';
    const stars = p.rating != null ? `${p.rating}★` : '?★';
    console.log(`${researched} ${p.slug.padEnd(42)} ${String(STATUS[p.status] ?? p.status).padEnd(18)} ${String(p.videos?.length ?? 0).padStart(2)} video · ${stars.padEnd(5)} · ${(p.price ?? '?').padEnd(9)} · ${(p.title ?? '').slice(0, 50)}`);
  }
}

function cmdShow() {
  const p = getProduct(positional[0]);
  const dir = productDir(p.slug);
  console.log(JSON.stringify(p, null, 2));
  for (const f of ['meta.json', 'page.txt', 'data.txt', 'screenshot.jpg', 'research.md']) {
    console.log(`${existsSync(path.join(dir, f)) ? '✔' : '·'} ${path.relative(P.products, path.join(dir, f))}`);
  }
}

function cmdSet() {
  const [slug, ...pairs] = positional;
  const p = getProduct(slug);
  const allowed = ['title', 'price', 'category', 'refImage', 'status', 'note', 'qualityNote', 'affiliateUrl', 'shortName', 'visual'];
  const patch = {};
  for (const pair of pairs) {
    const i = pair.indexOf('=');
    const key = pair.slice(0, i);
    if (!allowed.includes(key)) throw new Error(`Không sửa được "${key}". Được phép: ${allowed.join(', ')}`);
    patch[key] = pair.slice(i + 1);
  }
  if (patch.status && !STATUS[patch.status]) throw new Error(`status phải là: ${Object.keys(STATUS).join(', ')}`);
  if (patch.refImage && !existsSync(path.join(productDir(p.slug), patch.refImage))) throw new Error(`Không thấy ${patch.refImage} trong products/${p.slug}/`);
  updateProduct(p.slug, patch);
  console.log(`✔ ${p.slug}: ${Object.keys(patch).join(', ')}`);
}

function cmdRemove() {
  const p = getProduct(positional[0]);
  removeProduct(p.slug);
  if (flags.files) rmSync(productDir(p.slug), {recursive: true, force: true});
  console.log(`✔ Đã xoá ${p.slug}${flags.files ? ' (cả thư mục)' : ''}`);
}

function cmdImages() {
  const p = getProduct(positional[0]);
  const photos = productPhotos(p.slug);
  if (!photos.length) return console.log(`${p.slug}: chưa có ảnh (chạy links.mjs fetch ${p.slug})`);
  for (const ph of photos) {
    const ref = p.refImage === `images/${ph.file}` ? ' · ảnh tham chiếu Flow' : '';
    console.log(`${ph.state === 'sach' ? '✔' : ph.state ? '·' : '?'} images/${ph.file.padEnd(24)} ${ph.state ? IMAGE_STATES[ph.state] : 'chưa phân loại'}${ph.crop ? ` · crop ${ph.crop}` : ''}${ph.from ? ` · từ ${ph.from}` : ''}${ph.note ? ` · ${ph.note}` : ''}${ref}`);
  }
  const clean = photos.filter((ph) => ph.state === 'sach').length;
  console.log(`${clean} ảnh sạch dùng làm B-roll được${clean ? '' : ': cắt (crop) hoặc làm sạch (clean-image) trước'}`);
}

function cmdImageSet() {
  const [slug, file, ...rest] = positional;
  const p = getProduct(slug);
  if (!file || !existsSync(path.join(productDir(p.slug), 'images', file))) throw new Error(`Không thấy images/${file ?? '?'} của ${p.slug}`);
  const patch = pairs(rest);
  for (const k of Object.keys(patch)) if (!['state', 'crop', 'note'].includes(k)) throw new Error(`Không ghi được "${k}" (state, crop, note)`);
  setImageState(p.slug, file, patch);
  console.log(`✔ ${p.slug}: images/${file} ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(' ')}`);
}

async function cmdCrop() {
  const [slug, file, crop] = positional;
  const p = getProduct(slug);
  const out = await cropPhoto(p.slug, file, crop);
  console.log(`✔ ${p.slug}: images/${out} (sạch) · xem lại ảnh: không dính chữ hay mép ảnh khác`);
}

/** One image of the product made on Google Flow (0 credits), marked "ai-chua-soat". Returns true when made. */
async function productImage(p, {src, out, prompt, aspect, from}) {
  const r = await flowImage({images: [src], outFile: path.join(productDir(p.slug), 'images', out), prompt, aspect, visible: Boolean(flags.visible), debugDir: productDir(p.slug)});
  if (!r) return false;
  setImageState(p.slug, out, {state: 'ai-chua-soat', from, ai: true, ...(aspect !== '1:1' ? {aspect} : {})});
  console.log(`  ✔ images/${out} (${r.width}x${r.height}${r.cost != null ? `, ${r.cost} credit` : ''}): so với images/${from} rồi image-set ${p.slug} ${out} state=sach`);
  return true;
}

async function cmdCleanImage() {
  const [slug, ...files] = positional;
  const p = getProduct(slug);
  const todo = files.length ? files : productPhotos(p.slug).filter((ph) => ph.state === 'ban').map((ph) => ph.file);
  if (!todo.length) return console.log(`${p.slug}: không có ảnh trạng thái "ban" cần làm sạch (links.mjs images ${p.slug})`);
  const failed = [];
  for (const file of todo) {
    const src = path.join(productDir(p.slug), 'images', file);
    if (!existsSync(src)) throw new Error(`Không thấy images/${file}`);
    if (!(await productImage(p, {src, out: `ai-clean-${path.parse(file).name}.jpg`, aspect: '1:1', from: file}))) failed.push(file);
  }
  if (failed.length) throw new Error(`Chưa làm sạch được: ${failed.join(', ')}`);
}

/** B-roll stills: the clean product in a scene, portrait 9:16 (fills the frame when zoomed). */
async function cmdSceneImage() {
  const [slug, ...scenes] = positional;
  const p = getProduct(slug);
  if (!scenes.length) throw new Error('Cần mô tả cảnh: node scripts/links.mjs scene-image <slug> "<cảnh>" ["<cảnh 2>"…]');
  const from = (flags.from ?? p.refImage ?? '').replace(/^images\//, '');
  const src = path.join(productDir(p.slug), 'images', from);
  if (!from || !existsSync(src)) throw new Error(`Không thấy ảnh gốc images/${from || '?'} (--from images/<ảnh sạch>)`);
  const taken = new Set(productPhotos(p.slug).map((ph) => ph.file));
  const failed = [];
  for (const scene of scenes) {
    let n = 1;
    while (taken.has(`scene-${n}.jpg`)) n++;
    const out = `scene-${n}.jpg`;
    taken.add(out);
    if (await productImage(p, {src, out, prompt: sceneImagePrompt(scene), aspect: '9:16', from})) setImageState(p.slug, out, {note: scene});
    else failed.push(scene);
  }
  if (failed.length) throw new Error(`Chưa tạo được ảnh cảnh: ${failed.join(' | ')}`);
}

const commands = {
  add: () => addLinks(positional),
  import: () => {
    const file = positional[0];
    if (!file || !existsSync(file)) throw new Error('import cần đường dẫn file .txt/.csv');
    return addLinks([...new Set(readFileSync(file, 'utf8').match(URL_RE) ?? [])]);
  },
  fetch: cmdFetch,
  list: cmdList,
  show: cmdShow,
  set: cmdSet,
  remove: cmdRemove,
  images: cmdImages,
  'image-set': cmdImageSet,
  crop: cmdCrop,
  'clean-image': cmdCleanImage,
  'scene-image': cmdSceneImage,
};

if (!commands[command]) {
  const header = readFileSync(new URL(import.meta.url), 'utf8').split('\n');
  console.log(header.slice(0, header.findIndex((l) => !l.startsWith('//'))).map((l) => l.slice(3)).join('\n'));
  process.exit(command ? 1 : 0);
}
main(commands[command]);
