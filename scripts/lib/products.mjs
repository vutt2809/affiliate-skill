// products.json: index of affiliate products. Details live in products/<slug>/
// (meta.json, page.txt, images/, screenshot.jpg, research.md).
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {P, readJson, writeJson} from './util.mjs';

export const STATUS = {
  new: 'mới nhập',
  fetched: 'đã lấy thông tin',
  researched: 'đã phân tích',
  captcha: 'bị CAPTCHA',
  error: 'lỗi',
  archived: 'ngừng làm',
};

export const readIndex = () => readJson(P.productsIndex, {products: {}});

/** Re-reads before writing so parallel runs don't drop each other's entries. */
export function updateProduct(slug, patch) {
  const index = readIndex();
  const current = index.products[slug] ?? {};
  index.products[slug] = {...current, ...patch, updatedAt: new Date().toISOString()};
  writeJson(P.productsIndex, index);
  return index.products[slug];
}

export function removeProduct(slug) {
  const index = readIndex();
  delete index.products[slug];
  writeJson(P.productsIndex, index);
}

export const productDir = (slug) => path.join(P.products, slug);

export function getProduct(slug) {
  const index = readIndex();
  const entry = index.products[slug] ?? Object.values(index.products).find((p) => p.productId === slug);
  if (!entry) throw new Error(`Không có sản phẩm "${slug}" trong products.json`);
  return entry;
}

/** Product images on disk (images/*), refImage first. */
export function productImages(entry) {
  const dir = path.join(productDir(entry.slug), 'images');
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort().map((f) => path.join(dir, f));
  const ref = entry.refImage ? path.resolve(productDir(entry.slug), entry.refImage) : null;
  return ref && existsSync(ref) ? [ref, ...files.filter((f) => f !== ref)] : files;
}

export function research(entry) {
  const file = path.join(productDir(entry.slug), 'research.md');
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

/** Full product name for captions and the cover: products.json `fullName`, else the shop title cleaned up. */
export function productFullName(product) {
  if (!product) return '';
  if (product.fullName) return product.fullName.trim();
  return (product.title ?? product.shortName ?? '')
    .normalize('NFD').replace(/\u0307/g, '').normalize('NFC') // stray dot-above from the shop page ("trùnġ")
    .replace(/\s*\[\d+\]\s*$/, '')
    .replace(/^["“”'\s]+|["“”'\s.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
