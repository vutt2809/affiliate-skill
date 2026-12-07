// products.json: index of affiliate products. Details live in products/<slug>/
// (meta.json, page.txt, images/, screenshot.jpg, research.md).
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import rules from '../../rules.config.mjs';
import {P, readJson, withFileLockSync, writeJson} from './util.mjs';

export const STATUS = {
  new: 'mới nhập',
  fetched: 'đã lấy thông tin',
  researched: 'đã phân tích',
  rejected: 'không đạt',
  captcha: 'bị CAPTCHA',
  error: 'lỗi',
  archived: 'ngừng làm',
};

export const readIndex = () => readJson(P.productsIndex, {products: {}});

/** Re-reads before writing under a cross-process lock so parallel runs never drop each other's entries. */
export function updateProduct(slug, patch) {
  return withFileLockSync('products-index', () => {
    const index = readIndex();
    const current = index.products[slug] ?? {};
    index.products[slug] = {...current, ...patch, updatedAt: new Date().toISOString()};
    writeJson(P.productsIndex, index);
    return index.products[slug];
  });
}

export function removeProduct(slug) {
  return withFileLockSync('products-index', () => {
    const index = readIndex();
    delete index.products[slug];
    writeJson(P.productsIndex, index);
  });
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

/**
 * Checks a product's rating, review count and sold count against rules.productQuality.
 * Returns {errors: string[], warnings: string[]}.
 */
export function productQualityIssues(product) {
  const errors = [];
  const warnings = [];
  if (!product) return {errors, warnings};
  const cfg = rules.productQuality ?? {};
  const minRating = cfg.minRating ?? 4.3;
  const minReviews = cfg.minReviews ?? 10;
  const minSold = cfg.minSold ?? 50;
  const reject = cfg.rejectOnLowQuality !== false;
  const flag = (msg) => (reject ? errors : warnings).push(msg);

  if (product.status === 'rejected') {
    flag(`Sản phẩm ${product.slug} không đạt chất lượng (${product.qualityNote || 'sao thấp / ít đánh giá'})`);
    return {errors, warnings};
  }
  const {rating, reviewCount, soldCount} = product;
  if (rating != null && rating < minRating) {
    flag(`Sản phẩm ${product.slug} có sao thấp (${rating}★ < ${minRating}★): không đạt chất lượng để tạo video`);
  }
  if (reviewCount != null && reviewCount === 0 && (soldCount == null || soldCount < minSold)) {
    flag(`Sản phẩm ${product.slug} chưa có đánh giá nào (0 review, ${soldCount ?? '?'} đã bán): rủi ro chất lượng`);
  } else if (reviewCount != null && reviewCount < minReviews) {
    warnings.push(`Sản phẩm ${product.slug} ít đánh giá (${reviewCount} < ${minReviews})`);
  }
  if (soldCount != null && soldCount < minSold) {
    warnings.push(`Sản phẩm ${product.slug} ít lượt bán (${soldCount} < ${minSold})`);
  }
  if (rating == null && reviewCount == null && ['fetched', 'researched'].includes(product.status)) {
    warnings.push(`Sản phẩm ${product.slug} chưa trích được số sao/đánh giá (kiểm tra lại page.txt)`);
  }
  return {errors, warnings};
}
