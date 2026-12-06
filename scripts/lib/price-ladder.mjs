// Price policy enforcement to prevent TikTok Shop "Vi phạm về giá gây hiểu lầm" strikes:
//   - Zero prices allowed on video overlays, thumbnails, titles, captions, hookText, hashtags.
//   - In spoken dialogue: fixed prices ("chỉ 57 nghìn", "57K", "57.000đ") and ceiling/floor promises
//     ("chưa tới 60K", "dưới 100K", "chỉ từ 50K") are forbidden because TikTok Shop prices vary by
//     account, voucher, and flash sale.
//   - Pure negated price anchors ("không phải một trăm nghìn, không phải sáu mươi nghìn, cũng không
//     phải năm mươi nghìn đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau…") are allowed and checked
//     against the product's real prices so anchors never equal the sale price, never exaggerate above
//     the original price cap, and always include the per-account variable-price disclaimer.
//
// Amounts are normalized in thousand đồng: "500" / "500K" / "năm trăm" / "500.000đ" → 500.
import {existsSync} from 'node:fs';
import path from 'node:path';
import {productDir} from './products.mjs';
import {fold, readJson} from './util.mjs';

const DIGITS = {mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, lam: 5, sau: 6, bay: 7, tam: 8, chin: 9};
const VAGUE_CHUC = new Set(['may', 'vai']);

// Measurement & count followers that indicate a number is NOT a VND price.
const NON_PRICE_FOLLOWERS = new Set([
  'giay', 'phut', 'gio', 'ngay', 'tuan', 'thang', 'nam', 'tuoi',
  'cm', 'mm', 'm', 'km', 'phan', 'inch', 'lit', 'l', 'ml', 'g', 'gam', 'gram', 'kg', 'ky', 'can', 'mg', 'mcg',
  'w', 'kw', 'v', 'volt', 'hz', 'mah', 'ah', 'db', 'lm', 'lumen', 'do', 'o', 'cong', 'khay', 'tang',
  'cai', 'chiec', 'bo', 'hop', 'goi', 'vien', 'mieng', 'to', 'mang', 'tam', 'hat', 'giot', 'manh', 'la', 'canh',
  'lan', 'buoc', 'vong', 'cham', 'luot', 'nguoi', 'don', 'khach', 'review', 'follow', 'tim', 'view', 'like',
  'mau', 'loai', 'size', 'co', 'muc', 'che', 'cap', 'bac', 'diem', 'sao',
]);
const CA_NON_MONEY_FOLLOWERS = new Set(['nuoc', 'lam', 'truc', 'hoc', 'si', 'hat', 'mo', 'benh', 'nhac', 'khuc', 'dem', 'sang', 'chieu', 'toi', 'ngay']);
const CANH_NON_MONEY_FOLLOWERS = new Set(['cay', 'hoa', 'la', 'nhanh', 'kho', 'tuoi']);
const DONG_NON_MONEY_FOLLOWERS = new Set(['ho', 'bo', 'deu', 'nhat', 'y', 'cam', 'hanh', 'nghiep', 'phuc', 'bang', 'huong', 'tam', 'thoi', 'tinh', 'chi', 'minh', 'doi', 'mon', 'tu']);
const CU_NON_MONEY_FOLLOWERS = new Set(['sac', 'toi', 'gung', 'hanh', 'cai', 'nghe', 'sam', 'dau', 'khoai', 'nang', 'kieu', 'den', 'sen', 'lac', 'san', 'ma']);
const RESOLUTION_FOLLOWERS = new Set(['quality', 'hd', 'uhd', 'net', 'sac', 'camera', 'man', 'hinh', 'video', 'phim']);

const PRICE_CUE_SINGLE = new Set(['gia', 'chi', 'con', 'tam', 'khoang', 'tu', 'ban', 'giam', 'deal', 'sale']);
const VARIABLE_DISCLAIMER_RE =
  /(moi tai khoan|tuy tai khoan|tung tai khoan|theo tai khoan|tai khoan.*muc gia|tai khoan.*gia|moi nick|tuy nick|tung nick|muc gia khac nhau|gia uu dai khac nhau|tro gia khac nhau|gia khac nhau|muc gia rieng|gia thuc te|xem gia|kiem tra.*gia|check gia)/;

const NICE_ANCHORS = [20, 30, 40, 50, 60, 70, 80, 100, 120, 150, 180, 200, 250, 300, 350, 400, 500, 600, 700, 800, 1000, 1200, 1500, 2000, 2500, 3000, 5000];

/**
 * Tokenizes Vietnamese text while keeping both accented lowercase (`lower`) and accent-stripped
 * (`folded`) forms, and keeping `.` / `,` inside numbers (e.g. `57.000đ`, `1.5tr`) intact.
 * Preserving accents prevents false positives such as "cả phòng" (≠ "ca"), "4 cánh" (≠ "cành"),
 * "3 đồng hồ" (≠ "đồng"), "2 củ sạc" (≠ "củ"), or "3 ổ cũ" (≠ "củ").
 */
function tokenize(text) {
  const spaced = String(text ?? '')
    .replace(/₫/g, ' ₫ ')
    .replace(/([a-zA-ZÀ-ỹ0-9.,đĐ]+)|([^\s])/g, (_, word) => (word ? ` ${word} ` : ' '));
  const out = [];
  for (const part of spaced.split(/\s+/)) {
    const raw = part.replace(/^[.,]+|[.,]+$/g, '');
    if (!raw) continue;
    const lower = raw.toLowerCase();
    const folded = lower
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
    out.push({raw, lower, folded});
  }
  return out;
}

function isCountFollower(tokens, j) {
  const t = tokens[j];
  if (!t) return false;
  if (NON_PRICE_FOLLOWERS.has(t.folded)) return true;
  if (t.folded === 'danh' && tokens[j + 1]?.folded === 'gia') return true;
  if (t.folded === 'da' && tokens[j + 1]?.folded === 'ban') return true;
  if (t.folded === 'phan' && tokens[j + 1]?.folded === 'tram') return true;
  return false;
}

function isPrecededByPriceCue(tokens, i) {
  const prev = tokens[i - 1]?.folded;
  const prev2 = tokens[i - 2]?.folded;
  if (!prev) return false;
  if (PRICE_CUE_SINGLE.has(prev)) return true;
  if (prev === 'la' && PRICE_CUE_SINGLE.has(prev2)) return true;
  if (prev2 === 'gia' && ['chi', 'con', 'la', 'tu', 'tam', 'khoang', 'o', 'muc'].includes(prev)) return true;
  if (prev2 === 'muc' && prev === 'gia') return true;
  if (prev2 === 'co' && prev === 'gia') return true;
  return false;
}

/**
 * Checks whether tokens[j] is a currency unit following a numeric value `val` (in raw units before
 * multiplying for triệu/đồng). Returns `{multiplier, next, unit}` or null.
 */
function readUnitAfter(tokens, j, val, {hasPriceCue = false, isWordNumber = false} = {}) {
  const t = tokens[j];
  if (!t) return null;
  const next = tokens[j + 1];

  if (t.folded === 'nghin' || t.folded === 'ngan') {
    if (isCountFollower(tokens, j + 1)) return null;
    // "một trăm nghìn" → 100 (already in thousands); "57 nghìn" → 57.
    return {multiplier: 1, next: j + 1, unit: t.lower};
  }
  if (t.lower === 'đồng' || t.lower === 'vnd' || t.lower === 'vnđ' || t.lower === 'đ' || t.lower === '₫') {
    if (t.lower === 'đồng' && next && DONG_NON_MONEY_FOLLOWERS.has(next.folded)) return null;
    return {multiplier: val >= 1000 ? 0.001 : 1, next: j + 1, unit: t.lower};
  }
  if (t.lower === 'cành') {
    if (next && CANH_NON_MONEY_FOLLOWERS.has(next.folded)) return null;
    return {multiplier: 1, next: j + 1, unit: 'cành'};
  }
  if (t.lower === 'ca') {
    if (val < 10) return null; // avoid "một ca" (shift / cup)
    if (next && CA_NON_MONEY_FOLLOWERS.has(next.folded)) return null;
    return {multiplier: 1, next: j + 1, unit: 'ca'};
  }
  if (t.lower === 'k') {
    if (isWordNumber) return null;
    if (val >= 2000) return null; // Kelvin color temp (3000K..6500K)
    if ([2, 4, 8].includes(val) && (!hasPriceCue || (next && RESOLUTION_FOLLOWERS.has(next.folded)))) return null;
    if (isCountFollower(tokens, j + 1)) return null;
    return {multiplier: 1, next: j + 1, unit: 'k'};
  }
  if (t.lower === 'triệu' || t.lower === 'tr') {
    if (isCountFollower(tokens, j + 1)) return null;
    // Handle "một triệu rưỡi" (1500) or "một triệu năm trăm" (1500)
    if (next?.folded === 'ruoi') return {multiplier: 1000, extra: 500, next: j + 2, unit: t.lower};
    const d = next && next.folded in DIGITS ? DIGITS[next.folded] : null;
    if (d != null && tokens[j + 2]?.folded === 'tram') return {multiplier: 1000, extra: d * 100, next: j + 3, unit: t.lower};
    return {multiplier: 1000, next: j + 1, unit: t.lower};
  }
  if (t.lower === 'củ') {
    if (!hasPriceCue) return null;
    if (next && CU_NON_MONEY_FOLLOWERS.has(next.folded)) return null;
    return {multiplier: 1000, next: j + 1, unit: 'củ'};
  }
  return null;
}

/**
 * Reads an amount (in thousand đồng) starting at tokens[i].
 * Returns `{value, next, raw, hasCurrency, isDigit, vague}` or null.
 */
function readAmount(tokens, i, {requireCurrency = false, hasPriceCue = false} = {}) {
  const t = tokens[i];
  if (!t) return null;

  // 1. Leading currency symbol: "₫ 57.000" / "₫ 57000"
  if (t.lower === '₫' && tokens[i + 1]) {
    const nTok = tokens[i + 1];
    const m = nTok.lower.match(/^(\d{1,3}(?:[.,]\d{3})+|\d+)$/);
    if (m) {
      const n = Number(m[1].replace(/[.,]/g, ''));
      if (Number.isFinite(n) && n >= 1000) {
        return {value: n / 1000, next: i + 2, raw: `₫${nTok.raw}`, hasCurrency: true, isDigit: true, vague: false};
      }
    }
    return null;
  }

  // 2. Shorthand million digits: "1tr5" (= 1500), "2tr3" (= 2300)
  const trShort = t.lower.match(/^(\d+)tr(\d)$/);
  if (trShort) {
    const value = Number(trShort[1]) * 1000 + Number(trShort[2]) * 100;
    return {value, next: i + 1, raw: t.raw, hasCurrency: true, isDigit: true, vague: false};
  }

  // 3. Digit token with optional attached currency suffix: "57.000đ", "57k", "1.5tr", "57", "99.000"
  const num = t.lower.match(/^(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(đ|₫|vnđ|vnd|k|tr|triệu|cành)?$/);
  if (num) {
    const rawNum = num[1];
    const attached = num[2] ?? '';
    const isThousandsFormatted = /[.,]\d{3}$/.test(rawNum);
    const numericVal = isThousandsFormatted ? Number(rawNum.replace(/[.,]/g, '')) : Number(rawNum.replace(',', '.'));
    if (!Number.isFinite(numericVal) || numericVal <= 0) return null;

    if (attached) {
      if (attached === 'k') {
        if (numericVal >= 2000) return null; // Kelvin (3000K..6500K)
        if ([2, 4, 8].includes(numericVal) && (!hasPriceCue || (tokens[i + 1] && RESOLUTION_FOLLOWERS.has(tokens[i + 1].folded)))) return null;
        if (isCountFollower(tokens, i + 1)) return null;
        return {value: numericVal, next: i + 1, raw: t.raw, hasCurrency: true, isDigit: true, vague: false};
      }
      if (attached === 'đ' || attached === '₫' || attached === 'vnd' || attached === 'vnđ') {
        const value = numericVal >= 1000 ? numericVal / 1000 : numericVal;
        return {value, next: i + 1, raw: t.raw, hasCurrency: true, isDigit: true, vague: false};
      }
      if (attached === 'tr' || attached === 'triệu') {
        if (isCountFollower(tokens, i + 1)) return null;
        return {value: numericVal * 1000, next: i + 1, raw: t.raw, hasCurrency: true, isDigit: true, vague: false};
      }
      if (attached === 'cành') {
        return {value: numericVal, next: i + 1, raw: t.raw, hasCurrency: true, isDigit: true, vague: false};
      }
    }

    // No attached suffix: check the next token for a currency unit.
    const unit = readUnitAfter(tokens, i + 1, numericVal, {hasPriceCue, isWordNumber: false});
    if (unit) {
      const value = numericVal * unit.multiplier + (unit.extra ?? 0);
      const raw = tokens.slice(i, unit.next).map((x) => x.raw).join(' ');
      return {value, next: unit.next, raw, hasCurrency: true, isDigit: true, vague: false};
    }

    // Thousands-formatted number like "57.000" or "99.000" without follower count noun
    if (isThousandsFormatted && numericVal >= 10000 && numericVal <= 50_000_000 && !isCountFollower(tokens, i + 1)) {
      return {value: numericVal / 1000, next: i + 1, raw: t.raw, hasCurrency: true, isDigit: true, vague: false};
    }

    if (requireCurrency) return null;
    if (isCountFollower(tokens, i + 1)) return null;
    const value = isThousandsFormatted ? numericVal / 1000 : numericVal;
    return {value, next: i + 1, raw: t.raw, hasCurrency: false, isDigit: true, vague: false};
  }

  // 4. Vague tens + currency: "mấy chục nghìn", "vài chục nghìn", "vài trăm nghìn", "nửa triệu"
  if (t.folded === 'nua' && tokens[i + 1]?.lower === 'triệu' && !isCountFollower(tokens, i + 2)) {
    return {value: 500, next: i + 2, raw: tokens.slice(i, i + 2).map((x) => x.raw).join(' '), hasCurrency: true, isDigit: false, vague: true};
  }
  if (VAGUE_CHUC.has(t.folded) && (tokens[i + 1]?.folded === 'chuc' || tokens[i + 1]?.folded === 'tram')) {
    const unit = readUnitAfter(tokens, i + 2, 50, {hasPriceCue, isWordNumber: true});
    if (unit) {
      const base = tokens[i + 1].folded === 'tram' ? 200 : 50;
      const raw = tokens.slice(i, unit.next).map((x) => x.raw).join(' ');
      return {value: base, next: unit.next, raw, hasCurrency: true, isDigit: false, vague: true};
    }
    return null;
  }

  // 5. Vietnamese word numbers:
  //    [D] trăm [rưỡi | linh/lẻ D | D mươi [D] | mười [D] | D]
  //    D chục | D mươi [D] | mười [D] | D (when followed by currency)
  const digit = (k) => (tokens[k] && tokens[k].folded in DIGITS ? DIGITS[tokens[k].folded] : null);
  let j = i;
  let value = 0;
  let any = false;
  let singleDigitOnly = false;

  if (digit(j) != null && tokens[j + 1]?.folded === 'tram') {
    value += digit(j) * 100;
    j += 2;
    any = true;
  } else if (t.folded === 'tram') {
    // Bare "trăm nghìn", "trăm rưỡi", "trăm ca"
    value += 100;
    j += 1;
    any = true;
  }

  if (any) {
    if (tokens[j]?.folded === 'ruoi') {
      value += 50;
      j += 1;
    } else if ((tokens[j]?.folded === 'linh' || tokens[j]?.folded === 'le') && digit(j + 1) != null) {
      value += digit(j + 1);
      j += 2;
    } else if (tokens[j]?.folded === 'muoi' && tokens[j]?.lower === 'mười') {
      value += 10;
      j += 1;
      if (digit(j) != null) (value += digit(j)), (j += 1);
    } else if (digit(j) != null && tokens[j + 1]?.folded === 'muoi') {
      value += digit(j) * 10;
      j += 2;
      if (digit(j) != null) (value += digit(j)), (j += 1);
    } else if (digit(j) != null && tokens[j + 1]?.folded !== 'tram') {
      // Casual speech: "năm trăm năm" = 550, "trăm hai" = 120
      value += digit(j) * 10;
      j += 1;
    }
  } else if (tokens[j]?.lower === 'mười' || (tokens[j]?.folded === 'muoi' && !tokens[j]?.lower.includes('ư'))) {
    // "mười" (= 10) vs "mươi" (only after digit)
    if (tokens[j].folded === 'muoi') {
      value += 10;
      j += 1;
      any = true;
      if (digit(j) != null) (value += digit(j)), (j += 1);
    }
  } else if (digit(j) != null && (tokens[j + 1]?.folded === 'muoi' || tokens[j + 1]?.folded === 'chuc')) {
    value += digit(j) * 10;
    j += 2;
    any = true;
    if (tokens[j - 1].folded === 'muoi' && digit(j) != null) (value += digit(j)), (j += 1);
  } else if (digit(j) != null) {
    // Single digit ("hai triệu", "năm nghìn", "ba trăm" already handled above)
    value = digit(j);
    j += 1;
    any = true;
    singleDigitOnly = true;
  }

  if (!any) return null;

  const unit = readUnitAfter(tokens, j, value, {hasPriceCue, isWordNumber: true});
  if (unit) {
    // Bare "trăm" without digit needs explicit currency ("trăm nghìn", "trăm ca", "trăm cành", "trăm đồng").
    const finalValue = value * unit.multiplier + (unit.extra ?? 0);
    const raw = tokens.slice(i, unit.next).map((x) => x.raw).join(' ');
    return {value: finalValue, next: unit.next, raw, hasCurrency: true, isDigit: false, vague: false};
  }

  if (requireCurrency || singleDigitOnly) return null;
  // Bare "trăm" without digit or currency (e.g. "không phải trăm phần trăm" or "cả trăm loại") must not match.
  if (t.folded === 'tram' && j === i + 1) return null;
  if (isCountFollower(tokens, j)) return null;
  const raw = tokens.slice(i, j).map((x) => x.raw).join(' ');
  return {value, next: j, raw, hasCurrency: false, isDigit: false, vague: false};
}

/**
 * Parses price mentions in `text`:
 * - `ladder`: negated anchors after "không phải / chẳng phải / chả phải / đừng đoán / đừng nghĩ / không có giá"
 *   (including chained "hay / hoặc" amounts like "không phải sáu mươi hay năm mươi nghìn đâu").
 * - `under`: ceiling/floor promises ("chưa tới / chưa đến / chưa đầy / dưới / không tới / chỉ từ / giá từ").
 * - `fixed`: non-negated fixed price mentions ("chỉ 57K", "57.000đ", "sáu mươi sáu nghìn", "mấy chục nghìn").
 * - `digitMentions`: negated mentions that used digit+currency notation (e.g. "100K") instead of words.
 * - `hasDisclaimer`: whether the text includes the variable per-account price disclaimer.
 */
export function priceMentions(text) {
  const tokens = tokenize(text);
  const ladder = [];
  const under = [];
  const fixed = [];
  const digitMentions = [];

  for (let i = 0; i < tokens.length; i++) {
    const f0 = tokens[i].folded;
    const f1 = tokens[i + 1]?.folded;
    const f2 = tokens[i + 2]?.folded;

    // 1. Negated anchors: "không phải (là)", "chẳng phải (là)", "chả phải (là)", "không có giá", "đừng đoán (là)", "đừng nghĩ (là)"
    let negStart = -1;
    if ((f0 === 'khong' || f0 === 'chang' || f0 === 'cha') && f1 === 'phai') {
      negStart = f2 === 'la' ? i + 3 : i + 2;
    } else if (f0 === 'khong' && f1 === 'co' && f2 === 'gia') {
      negStart = i + 3;
    } else if (f0 === 'dung' && (f1 === 'doan' || f1 === 'nghi')) {
      negStart = f2 === 'la' ? i + 3 : i + 2;
    }
    if (negStart >= 0) {
      const amount = readAmount(tokens, negStart, {requireCurrency: false, hasPriceCue: true});
      if (amount && amount.value > 0) {
        ladder.push(amount.value);
        if (amount.isDigit && amount.hasCurrency) digitMentions.push(amount.raw);
        let cursor = amount.next;
        // Support chained negation: "không phải sáu mươi hay năm mươi nghìn đâu"
        while (tokens[cursor]?.folded === 'hay' || tokens[cursor]?.folded === 'hoac') {
          const chained = readAmount(tokens, cursor + 1, {requireCurrency: false, hasPriceCue: true});
          if (!chained || chained.value <= 0) break;
          ladder.push(chained.value);
          if (chained.isDigit && chained.hasCurrency) digitMentions.push(chained.raw);
          cursor = chained.next;
        }
        i = cursor - 1;
        continue;
      }
    }

    // 2. Ceiling / floor promises: "chưa tới", "chưa đến", "chưa đầy", "không tới", "dưới", "chỉ từ", "giá từ"
    let underStart = -1;
    if ((f0 === 'chua' && ['toi', 'den', 'day'].includes(f1)) || (f0 === 'khong' && f1 === 'toi') || ((f0 === 'chi' || f0 === 'gia') && f1 === 'tu')) {
      underStart = i + 2;
    } else if (f0 === 'duoi') {
      underStart = i + 1;
    }
    if (underStart >= 0) {
      const amount = readAmount(tokens, underStart, {requireCurrency: false, hasPriceCue: true});
      if (amount && amount.value > 0) {
        // Without a currency unit, require price context (e.g. "giá dưới 60", "chưa tới một trăm") so
        // non-price counts like "dưới 30" (without unit) do not trigger false positives.
        const nearbyGia = tokens.slice(Math.max(0, i - 3), i).some((x) => x.folded === 'gia');
        if (amount.hasCurrency || nearbyGia) {
          under.push(amount.value);
          i = amount.next - 1;
          continue;
        }
      }
    }

    // 3. Non-negated fixed price mentions (require currency unit or explicit "giá <amount>")
    const hasCue = isPrecededByPriceCue(tokens, i);
    const amount = readAmount(tokens, i, {requireCurrency: true, hasPriceCue: hasCue});
    if (amount && amount.value > 0) {
      fixed.push({value: amount.value, raw: amount.raw});
      i = amount.next - 1;
      continue;
    }
    // Explicit "giá 57" / "giá chỉ 57" / "giá tầm 60" without currency suffix (value >= 10, not a count)
    const explicitGiaCue =
      tokens[i - 1]?.folded === 'gia' ||
      (tokens[i - 2]?.folded === 'gia' && ['chi', 'con', 'la', 'tam', 'khoang', 'o'].includes(tokens[i - 1]?.folded));
    if (explicitGiaCue) {
      const bare = readAmount(tokens, i, {requireCurrency: false, hasPriceCue: true});
      if (bare && bare.value >= 10) {
        fixed.push({value: bare.value, raw: `giá ${bare.raw}`});
        i = bare.next - 1;
        continue;
      }
    }
  }

  const hasDisclaimer = VARIABLE_DISCLAIMER_RE.test(fold(text));
  return {ladder, under, fixed, digitMentions, hasDisclaimer};
}

/**
 * Finds ANY price mention (fixed, ceiling/floor, or negated, plus hashtag prices like `#deal57k`)
 * in display/metadata fields (`title`, `caption`, `hookText`, `thumbnail.*`, `hashtags`, scene prompts)
 * where zero price figures are permitted. Returns array of matched snippets.
 */
export function findPriceInDisplayText(text) {
  const s = String(text ?? '');
  if (!s.trim()) return [];
  const {ladder, under, fixed} = priceMentions(s);
  const hits = fixed.map((f) => f.raw);
  const k = (v) => `${(v >= 100 ? Math.round(v) : Number(v.toFixed(1))).toLocaleString('de-DE')}K`;
  for (const v of under) hits.push(`dưới/chưa tới ${k(v)}`);
  for (const v of ladder) hits.push(`không phải ${k(v)}`);
  // Also catch price digits glued inside hashtags like #deal57k, #chi57k, #gia99k, #57k
  for (const m of s.matchAll(/#[a-z0-9_]+/gi)) {
    const tag = m[0];
    const pm = tag.match(/(?:^#|gia|chi|deal|sale|con|duoi|tam|tu)(\d{2,3})k$/i) || tag.match(/(\d{2,3}\.?000)(?:d|đ|vnd)?$/i);
    if (pm) hits.push(tag);
  }
  return [...new Set(hits)];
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
 * Computes three clean descending negated anchor values [high, mid, low] (in thousand đồng) for a
 * real sale price so that:
 *   - low < sale < mid < high (brackets the real price cleanly without promising "< mid"),
 *   - none of the three anchors equals or sits right next to `sale`,
 *   - `high` stays reasonable (≤ original when known and higher than mid).
 * Example: sale = 57 → [100, 60, 50].
 */
export function suggestPriceAnchors(sale, original = null) {
  if (!Number.isFinite(sale) || sale <= 0) return [100, 60, 50];
  const step = sale < 100 ? 10 : sale < 200 ? 20 : sale < 1000 ? 50 : 100;
  const gap = step >= 50 ? 10 : 2;

  let low = Math.floor(sale / step) * step;
  if (low <= 0 || sale - low < gap) low = Math.max(step, low - step);
  if (low >= sale) low = Math.max(5, Math.floor(sale / 5) * 5);
  if (low >= sale) low = Math.max(1, Math.floor(sale) - 2);

  let mid = Math.ceil(sale / step) * step;
  if (mid - sale < gap) mid += step;

  const targetHigh = Math.max(mid + step, Math.ceil(sale * 1.6));
  let high = NICE_ANCHORS.find((n) => n >= targetHigh) ?? Math.ceil(targetHigh / 100) * 100;
  if (original && high > original) {
    const capped = [...NICE_ANCHORS].reverse().find((n) => n <= original && n > mid);
    if (capped) high = capped;
  }
  if (high <= mid) high = mid + step;
  return [high, mid, low];
}

function viNumberWord(n) {
  const ones = ['', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const v = Math.round(n);
  if (v >= 1000) {
    const tr = Math.floor(v / 1000);
    const rem = v % 1000;
    if (rem === 0) return `${viNumberWord(tr)} triệu`;
    if (rem === 500) return `${viNumberWord(tr)} triệu rưỡi`;
    return `${viNumberWord(tr)} triệu ${viNumberWord(rem)}`;
  }
  if (v >= 100) {
    const h = Math.floor(v / 100);
    const rem = v % 100;
    if (rem === 0) return `${ones[h]} trăm`;
    if (rem < 10) return `${ones[h]} trăm lẻ ${ones[rem]}`;
    return `${ones[h]} trăm ${viNumberWord(rem)}`;
  }
  if (v >= 20) {
    const t = Math.floor(v / 10);
    const o = v % 10;
    return o === 0 ? `${ones[t]} mươi` : `${ones[t]} mươi ${o === 5 ? 'lăm' : o === 1 ? 'mốt' : ones[o]}`;
  }
  if (v >= 10) {
    const o = v % 10;
    return o === 0 ? 'mười' : `mười ${o === 5 ? 'lăm' : ones[o]}`;
  }
  return ones[v] || String(v);
}

/** Builds a policy-safe Vietnamese spoken example for the product's price. */
export function suggestedNegatedLine(sale, original = null) {
  const [high, mid, low] = suggestPriceAnchors(sale, original);
  const unit = (v) => (v >= 1000 ? viNumberWord(v) : `${viNumberWord(v)} nghìn`);
  return `không phải ${unit(high)}, không phải ${unit(mid)}, cũng không phải ${unit(low)} đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau, bạn bấm vào giỏ hàng góc trái màn hình xem giá thực tế của mình nhé`;
}

/**
 * Checks spoken dialogue against TikTok Shop price policy and `{sale, original}`.
 * `cfg` = `rules.config.mjs` `priceLadder`.
 * Errors:
 *   - Any fixed price mention ("chỉ 57 nghìn", "57K", "57.000đ") when `forbidFixedPrice !== false`.
 *   - Any ceiling/floor promise ("chưa tới / dưới / chỉ từ X") when `forbidUnderPrice !== false`.
 *   - Any negated anchor that matches the real `sale` price.
 *   - Negated anchors used without the variable per-account price disclaimer.
 * Warnings:
 *   - Highest negated anchor > `original` (or `maxTimesPrice × sale`).
 *   - Negated anchors used while real `sale` price is unknown.
 *   - Negated anchors written with digits/symbols (e.g. `100K`) instead of Vietnamese words.
 */
export function priceLadderIssues(spoken, {sale, original} = {}, cfg = {}) {
  const errors = [];
  const warnings = [];
  const parsed = priceMentions(spoken);
  const {ladder, under, fixed, digitMentions, hasDisclaimer} = parsed;
  if (!ladder.length && !under.length && !fixed.length) return {errors, warnings, ...parsed};

  const k = (v) => `${(v >= 100 ? Math.round(v) : Number(v.toFixed(1))).toLocaleString('de-DE')}K`;
  const suggestion = suggestedNegatedLine(sale, original);

  if (cfg.forbidFixedPrice !== false) {
    for (const f of fixed) {
      errors.push(
        `Lời thoại nói giá cố định ("${f.raw}"): dễ bị TikTok Shop đánh gậy "Vi phạm về giá gây hiểu lầm" khi giá đổi theo tài khoản/voucher. Đổi sang dạng phủ định mở (vd: "${suggestion}") hoặc bỏ con số giá`,
      );
    }
  }

  if (cfg.forbidUnderPrice !== false) {
    for (const x of under) {
      errors.push(
        `Lời thoại hứa trần/sàn giá ("chưa tới / dưới / chỉ từ ${k(x)}"): dễ dính gậy "Vi phạm về giá gây hiểu lầm" khi giá trên shop tăng hoặc tài khoản không có voucher. Đổi sang dạng phủ định mở (vd: "${suggestion}")`,
      );
    }
  } else if (sale) {
    for (const x of under) {
      if (x < sale) errors.push(`Lời thoại hứa giá "chưa tới / dưới ${k(x)}" nhưng giá bán thật là ${k(sale)}: người xem bấm vào sẽ thấy giá cao hơn lời nói. Đổi mốc thành ≥ ${k(Math.ceil(sale))}`);
    }
  }

  if (ladder.length) {
    if (cfg.requireVariablePriceDisclaimer !== false && !hasDisclaimer) {
      errors.push(
        'Lời thoại kể giá phủ định ("không phải …") nhưng thiếu câu giải thích "mỗi tài khoản sẽ thấy một mức giá khác nhau" (hoặc "tùy tài khoản / bấm giỏ hàng xem giá thực tế"): thêm vào ngay trước câu CTA giỏ hàng',
      );
    }
    if (digitMentions.length) {
      warnings.push(
        `Lời thoại dùng số/ký hiệu tiền tệ (${digitMentions.join(', ')}): nên viết bằng chữ (vd: "một trăm nghìn", "sáu mươi nghìn") để AI đọc tự nhiên hơn và tránh hiện con số giá trên phụ đề`,
      );
    }
    if (!sale) {
      warnings.push('Lời thoại kể giá nhưng chưa biết giá bán thật của sản phẩm (products.json price lỗi hoặc trống): kiểm tra giá trên trang rồi `links.mjs set <slug> price=…`, hoặc bỏ đoạn kể giá');
    } else {
      for (const x of ladder) {
        if (Math.abs(x - sale) < 1) {
          const anchors = suggestPriceAnchors(sale, original);
          errors.push(`Mốc phủ định ${k(x)} trùng với giá bán thật (${k(sale)}): chọn các mốc tròn khác giá thật (gợi ý: ${anchors.map(k).join(' → ')})`);
        }
      }
      const top = Math.max(0, ...ladder);
      const cap = original ?? sale * (cfg.maxTimesPrice ?? 5);
      if (top > cap) {
        warnings.push(`Thang giá bắt đầu từ ${k(top)}, cao hơn ${original ? `giá gốc trên trang (${k(original)})` : `${cfg.maxTimesPrice ?? 5} lần giá bán (${k(sale)})`}: bắt đầu từ mốc ≤ ${k(cap)} cho khỏi bị coi là nói quá`);
      }
    }
  }

  return {errors, warnings, ...parsed};
}
