// "Price countdown" lines of style chot_don ("giá không phải năm trăm đâu, không phải bốn trăm…
// chưa tới một trăm ca thì săn liền") checked against the product's real prices, so the video
// never implies a price the viewer will not find in the cart.
//
// Amounts are in thousand đồng, the way sellers say them: "500", "500K", "năm trăm", "một trăm ca",
// "chín mươi chín nghìn", "99.000".
import {existsSync} from 'node:fs';
import path from 'node:path';
import {productDir} from './products.mjs';
import {fold, readJson} from './util.mjs';

const DIGITS = {mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, lam: 5, sau: 6, bay: 7, tam: 8, chin: 9};
const UNITS = new Set(['k', 'ca', 'nghin', 'ngan']);

/** Reads an amount (thousand đồng) at tokens[i]; → {value, next} or null. */
function readAmount(tokens, i) {
  const t = tokens[i];
  if (t == null) return null;
  const unitAfter = (j) => (UNITS.has(tokens[j]) ? j + 1 : j);
  const num = t.match(/^(\d{1,3}(?:[.,]\d{3})+|\d+)(k)?$/);
  if (num) {
    const raw = num[1];
    const value = /[.,]\d{3}$/.test(raw) ? Number(raw.replace(/[.,]/g, '')) / 1000 : Number(raw);
    return {value, next: num[2] ? i + 1 : unitAfter(i + 1)};
  }
  // Words: [D] trăm [linh|lẻ D | D mươi [D] | mười [D]] | D mươi [D] | mười [D]
  let j = i;
  let value = 0;
  let any = false;
  const digit = (k) => (tokens[k] in DIGITS ? DIGITS[tokens[k]] : null);
  if (digit(j) != null && tokens[j + 1] === 'tram') {
    value += digit(j) * 100;
    j += 2;
    any = true;
    if ((tokens[j] === 'linh' || tokens[j] === 'le') && digit(j + 1) != null) return {value: value + digit(j + 1), next: unitAfter(j + 2)};
  }
  if (tokens[j] === 'muoi') {
    value += 10;
    j += 1;
    any = true;
    if (digit(j) != null) value += digit(j), (j += 1);
  } else if (digit(j) != null && tokens[j + 1] === 'muoi') {
    value += digit(j) * 10;
    j += 2;
    any = true;
    if (digit(j) != null) value += digit(j), (j += 1);
  } else if (any && digit(j) != null && tokens[j + 1] !== 'tram') {
    // "năm trăm năm" = 550 in casual speech
    value += digit(j) * 10;
    j += 1;
  }
  return any ? {value, next: unitAfter(j)} : null;
}

/**
 * Amounts after "không phải (là)" (the countdown) and after "chưa tới / chưa đến / dưới" (the
 * "under X" promise) in `text`. → {ladder: [thousands…], under: [thousands…]}
 */
export function priceMentions(text) {
  const tokens = fold(text).replace(/[^a-z0-9.,\s]/g, ' ').split(/\s+/).map((w) => w.replace(/^[.,]+|[.,]+$/g, '')).filter(Boolean);
  const ladder = [];
  const under = [];
  for (let i = 0; i < tokens.length; i++) {
    let into = null;
    let j = i;
    if (tokens[i] === 'khong' && tokens[i + 1] === 'phai') (into = ladder), (j = tokens[i + 2] === 'la' ? i + 3 : i + 2);
    else if (tokens[i] === 'chua' && ['toi', 'den'].includes(tokens[i + 1])) (into = under), (j = i + 2);
    else if (tokens[i] === 'duoi') (into = under), (j = i + 1);
    if (!into) continue;
    const amount = readAmount(tokens, j);
    if (amount && amount.value > 0) into.push(amount.value);
  }
  return {ladder, under};
}

/** "₫92.402" / "279.000₫" → 92.402 (thousand đồng); null when not a real price (< 1.000₫). */
export function thousands(raw) {
  const digits = String(raw ?? '').match(/\d[\d.,]*/)?.[0]?.replace(/[^\d]/g, '') ?? '';
  const n = Number(digits);
  return digits && n >= 1000 ? n / 1000 : null;
}

/**
 * The product's real prices in thousand đồng: {sale, original}. sale = products.json `price`;
 * original = the struck-through price of the shop page (meta.json `prices`, written "279.000₫"),
 * when higher than the sale price. Either may be null (e.g. a page read as "₫1").
 */
export function productPrices(product) {
  const sale = thousands(product?.price);
  const file = product ? path.join(productDir(product.slug), 'meta.json') : null;
  const meta = file && existsSync(file) ? readJson(file, {}) : {};
  const original = (meta.prices ?? []).filter((p) => /\d₫$/.test(String(p).trim())).map(thousands).find((v) => v && (!sale || v > sale)) ?? null;
  return {sale, original};
}

/**
 * Checks the countdown in `spoken` against {sale, original}. cfg = rules.config.mjs priceLadder.
 * Errors: an "under X" promise with X below the sale price. Warnings: a countdown that starts
 * above the original price (or above maxTimesPrice × sale when the page has no original price), or
 * a countdown while the real price is unknown.
 */
export function priceLadderIssues(spoken, {sale, original}, cfg = {}) {
  const errors = [];
  const warnings = [];
  const {ladder, under} = priceMentions(spoken);
  if (!ladder.length && !under.length) return {errors, warnings, ladder, under};
  const k = (v) => `${(v >= 100 ? Math.round(v) : Number(v.toFixed(1))).toLocaleString('de-DE')}K`;
  if (!sale) {
    warnings.push('Lời thoại kể giá nhưng chưa biết giá bán thật của sản phẩm (products.json price lỗi hoặc trống): kiểm tra giá trên trang rồi `links.mjs set <slug> price=…`, hoặc bỏ đoạn kể giá');
    return {errors, warnings, ladder, under};
  }
  for (const x of under) {
    if (x < sale) errors.push(`Lời thoại hứa giá "chưa tới / dưới ${k(x)}" nhưng giá bán thật là ${k(sale)}: người xem bấm vào sẽ thấy giá cao hơn lời nói. Đổi mốc thành ≥ ${k(Math.ceil(sale))}`);
  }
  const top = Math.max(0, ...ladder);
  const cap = original ?? sale * (cfg.maxTimesPrice ?? 5);
  if (top > cap) warnings.push(`Thang giá bắt đầu từ ${k(top)}, cao hơn ${original ? `giá gốc trên trang (${k(original)})` : `${cfg.maxTimesPrice ?? 5} lần giá bán (${k(sale)})`}: bắt đầu từ mốc ≤ ${k(cap)} cho khỏi bị coi là nói quá`);
  return {errors, warnings, ladder, under};
}
