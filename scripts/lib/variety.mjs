// "Look" of recent videos, so a new video can be made to differ from them (TikTok flags a channel
// for "mass uploading duplicate videos" when posts look alike). Used by the cover picker
// (thumbnail-layouts.mjs), lint (style/hook/title/setting/CTA/outfit/concept/offer) and the scheduler.
//
// Sources: videos/*/script.json (+ render.json) for videos still on disk, and the `look` that
// publish.mjs stores in lich-dang.json, because a posted video's folder is deleted.
import {existsSync, readdirSync, statSync} from 'node:fs';
import path from 'node:path';
import {P, ROOT, fold, readJson} from './util.mjs';
import {isProductOnly, loadCharacter, presenterOf, spokenLines} from './video.mjs';
import {isDealVideo} from './creative-catalog.mjs';

const LEDGER = path.join(ROOT, 'lich-dang.json');
const CLOSED = new Set(['failed', 'cancelled']);

// Openers that make titles look alike whatever follows ("Đừng mang giày…", "Đừng tập tay…").
const ONE_WORD_OPENERS = new Set(['pov', 'dung', 'khoan', 'soi', 'review', 'top', 'het', 'mo']);

/** How a title starts, folded: a known opener ("soi", "pov", "dung"…) or its first two words. */
export function titleStart(title) {
  const words = fold(title ?? '').split(' ').filter(Boolean);
  if (!words.length) return null;
  return ONE_WORD_OPENERS.has(words[0]) ? words[0] : words.slice(0, 2).join(' ');
}

/** Last sentence of what is said: the CTA line. */
function lastSentence(spec) {
  const last = spokenLines(spec).at(-1) ?? '';
  const sentences = last.split(/[.!?…]+/).map((s) => s.trim()).filter(Boolean);
  return sentences.length ? fold(sentences.at(-1)) : null;
}

const foldOrNull = (s) => (s && String(s).trim() ? fold(s) : null);

/** The parts of a video that make it look like another one. */
export function fingerprint(spec, render = null) {
  return {
    style: spec.style ?? null,
    hookFormula: foldOrNull(spec.hookFormula),
    titleStart: titleStart(spec.title),
    setting: foldOrNull(spec.clips?.[0]?.setting),
    cta: lastSentence(spec),
    outfit: foldOrNull(spec.outfit),
    concept: spec.concept ?? null,
    offerFormula: foldOrNull(spec.offerFormula),
    pose: spec.pose ?? null,
    persona: spec.persona ?? null,
    opening: spec.opening ?? null,
    ctaFormula: foldOrNull(spec.ctaFormula),
    presenter: isProductOnly(spec) ? null : presenterOf(spec),
    reviewFormat: foldOrNull(spec.reviewFormat),
    cameraStyle: foldOrNull(spec.cameraStyle),
    voice: foldOrNull(spec.voice ?? spec.voiceover?.voice),
    deal: isDealVideo(spec),
    thumbLayout: render?.thumbnail?.layout ?? null,
    thumbPalette: render?.thumbnail?.palette ?? null,
  };
}

function safeJson(file) {
  try {
    return readJson(file);
  } catch {
    return null;
  }
}

/**
 * Looks of recent videos, newest first: [{slug, product, style, …}].
 * Order: videos with a post slot by that slot, then videos not scheduled yet (they will be posted
 * after) by when their script.json was last written. Old log entries without `look` only give
 * `titleStart` (from the title); missing fields are null and never count as a match.
 */
export function recentLooks({exclude = null, limit = 6, videosDir = P.videos, ledgerFile = LEDGER} = {}) {
  const all = new Map();
  const ledger = safeJson(ledgerFile) ?? {videos: {}};
  for (const [slug, entry] of Object.entries(ledger.videos ?? {})) {
    const slot = (entry.posts ?? []).filter((p) => !CLOSED.has(p.status)).map((p) => p.slot).sort().at(-1);
    if (!slot) continue;
    const look = entry.look ?? {titleStart: titleStart(entry.title)};
    all.set(slug, {...look, slug, product: entry.product ?? null, order: `0 ${slot}`});
  }
  if (existsSync(videosDir)) {
    for (const name of readdirSync(videosDir)) {
      const file = path.join(videosDir, name, 'script.json');
      const spec = existsSync(file) ? safeJson(file) : null;
      if (!spec) continue;
      const render = safeJson(path.join(videosDir, name, 'render.json'));
      const order = all.get(name)?.order ?? `1 ${statSync(file).mtime.toISOString()}`;
      all.set(name, {...fingerprint(spec, render), slug: name, product: spec.product ?? null, order});
    }
  }
  return [...all.values()]
    .filter((v) => v.slug !== exclude)
    .sort((a, b) => b.order.localeCompare(a.order))
    .slice(0, limit)
    .map(({order, ...v}) => v);
}

/**
 * Look-alike group of a concept: its `family` in character.mjs (one cut made in several colours,
 * e.g. every `tre-vai-om-*`), else the concept itself. Viewers see two colours of one cut as the
 * same outfit, so rotation and lint work on families.
 */
export const familyOf = (concepts, key) => (key ? concepts?.[key]?.family ?? key : null);

/**
 * Concept keys of a character ordered for the next video, `recent` newest first: families never
 * worn first, then families worn longest ago; inside a family the colour worn longest ago; ties in
 * wardrobe order.
 */
export function freshConcepts(concepts, recent) {
  const age = (same) => {
    const i = recent.findIndex((r) => r.concept && same(r.concept));
    return i < 0 ? Infinity : i;
  };
  return Object.keys(concepts ?? {})
    .map((key, order) => {
      const family = familyOf(concepts, key);
      return {key, order, familyAge: age((c) => familyOf(concepts, c) === family), conceptAge: age((c) => c === key)};
    })
    .sort((a, b) => b.familyAge - a.familyAge || b.conceptAge - a.conceptAge || a.order - b.order)
    .map((c) => c.key);
}

/** One concept per family (its freshest colour), freshest family first. */
export function freshFamilies(concepts, recent) {
  const seen = new Set();
  return freshConcepts(concepts, recent).filter((key) => {
    const family = familyOf(concepts, key);
    if (seen.has(family)) return false;
    seen.add(family);
    return true;
  });
}

const words = (s) => new Set(fold(s ?? '').split(' ').filter((w) => w.length > 2));

/**
 * The concept a new video should wear: among the `pool` freshest families (skipping the families in
 * `exclude`, e.g. the ones already picked in this batch, and the ones worn in the latest `block`
 * videos), the one whose `fits` shares most words with `productText`; ties go to the fresher one.
 * Null when the character has no concepts.
 */
export function pickConcept(concepts, recent, {productText = '', exclude = [], block = 3, pool = 8} = {}) {
  const skip = new Set(exclude.map((k) => familyOf(concepts, k)));
  for (const r of recent.slice(0, block)) if (r.concept) skip.add(familyOf(concepts, r.concept));
  const reps = freshFamilies(concepts, recent);
  const open = reps.filter((k) => !skip.has(familyOf(concepts, k)));
  const candidates = (open.length ? open : reps).slice(0, pool);
  const product = words(productText);
  const score = (key) => [...words(concepts[key]?.fits)].filter((w) => product.has(w)).length;
  let best = null;
  for (const key of candidates) if (best == null || score(key) > score(best)) best = key;
  return best;
}

/**
 * For each character (all of them when `ids` is empty): `concepts` = its wardrobe, `fresh` = its
 * concepts in rotation order, `families` = one concept per family in rotation order, `unworn` = the
 * concepts not worn in the latest `limit` videos. `recent` = the looks compared against.
 */
export async function wardrobeRotation(ids = [], {limit = 40} = {}) {
  const all = existsSync(P.characters) ? readdirSync(P.characters).filter((d) => existsSync(path.join(P.characters, d, 'character.mjs'))) : [];
  const recent = recentLooks({limit});
  const worn = new Set(recent.map((r) => r.concept));
  const out = [];
  for (const id of ids.length ? ids : all) {
    const {concepts} = await loadCharacter(id);
    const fresh = freshConcepts(concepts, recent);
    out.push({id, concepts, recent, fresh, families: freshFamilies(concepts, recent), unworn: fresh.filter((k) => !worn.has(k))});
  }
  return out;
}

/** Share of words two descriptions have in common (Jaccard over words longer than 2 letters). */
export function wordOverlap(a, b) {
  const words = (s) => new Set(String(s).split(' ').filter((w) => w.length > 2));
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / (A.size + B.size - common);
}

/**
 * Compares a script with recent videos. cfg = rules.config.mjs `variety`.
 * Error: the same style as each of the `maxSameStyleInRow` latest videos (one more would make a
 * run). Warnings: same hook formula, title opener, near-identical setting, CTA line, outfit or concept
 * within the latest N videos of each rule. `concepts` = the character's wardrobe, to tell concept
 * families (one cut in several colours) apart.
 */
export function varietyIssues(spec, recent, cfg = {}, concepts = {}) {
  const errors = [];
  const warnings = [];
  const fp = fingerprint(spec);

  const run = cfg.maxSameStyleInRow ?? 2;
  const latest = recent.slice(0, run);
  // Styles in `styleRunExempt` (chot_don) are made in same-style batches and rely on their own
  // per-axis rule instead.
  const exempt = (cfg.styleRunExempt ?? []).includes(fp.style);
  if (run > 0 && fp.style && !exempt && latest.length === run && latest.every((r) => r.style === fp.style)) {
    errors.push(`Style "${fp.style}" đã dùng ở ${run} video liền trước (${latest.map((r) => r.slug).join(', ')}): chọn style khác để video không bị coi là trùng lặp`);
  }

  const near = (key, n, same, label) => {
    if (!fp[key] || !n) return;
    const hit = recent.slice(0, n).find((r) => r[key] && same(fp[key], r[key]));
    if (hit) warnings.push(`${label} giống ${hit.slug} (một trong ${n} video gần nhất): đổi cho khác`);
  };
  const eq = (a, b) => a === b;
  near('hookFormula', cfg.hookFormula ?? 3, eq, 'Công thức hook');
  near('titleStart', cfg.titleStart ?? 4, eq, `Tiêu đề mở đầu kiểu "${fp.titleStart}"`);
  near('setting', cfg.setting ?? 4, (a, b) => wordOverlap(a, b) >= (cfg.settingOverlap ?? 0.5), 'Bối cảnh clip 1');
  near('cta', cfg.cta ?? 3, eq, 'Câu kết (CTA)');
  near('outfit', cfg.outfit ?? 3, eq, 'Trang phục');
  // Wearing the same concept again within the last `conceptBlock` videos is an error, within the
  // wider `concept` window a warning.
  const twin = fp.concept && recent.slice(0, cfg.conceptBlock ?? 0).find((r) => r.concept === fp.concept);
  if (twin) errors.push(`Concept trang phục "${fp.concept}" đã mặc ở ${twin.slug} (một trong ${cfg.conceptBlock} video gần nhất): chọn concept khác (node scripts/lint.mjs --recent in các concept lâu chưa mặc)`);
  else near('concept', cfg.concept ?? 4, eq, `Concept trang phục "${fp.concept}"`);
  // Another colour of the same cut reads as the same outfit: within `familyBlock` videos an error,
  // within the wider `family` window a warning.
  const family = familyOf(concepts, fp.concept);
  const sameCut = (r) => r.concept && r.concept !== fp.concept && familyOf(concepts, r.concept) === family;
  const cousin = !twin && family !== fp.concept ? recent.slice(0, cfg.familyBlock ?? 3).find(sameCut) : null;
  if (cousin) errors.push(`Concept "${fp.concept}" cùng kiểu dáng "${family}" với "${cousin.concept}" đã mặc ở ${cousin.slug} (một trong ${cfg.familyBlock ?? 3} video gần nhất): đổi màu chưa đủ, chọn kiểu dáng khác (node scripts/lint.mjs --recent)`);
  else if (!twin && family !== fp.concept) {
    const hit = recent.slice(0, cfg.family ?? 10).find(sameCut);
    if (hit) warnings.push(`Concept "${fp.concept}" cùng kiểu dáng "${family}" với ${hit.slug} (một trong ${cfg.family ?? 10} video gần nhất): nên chọn kiểu dáng khác`);
  }
  near('offerFormula', cfg.offerFormula ?? 3, eq, 'Cách kể giá / ưu đãi (offerFormula)');
  near('ctaFormula', cfg.ctaFormula ?? 3, eq, 'Kiểu câu chốt giỏ hàng (ctaFormula)');
  near('pose', cfg.pose ?? 1, eq, `Tư thế "${fp.pose}"`);
  near('persona', cfg.persona ?? 1, eq, `Vai người dẫn "${fp.persona}"`);
  near('opening', cfg.opening ?? 1, eq, `Kiểu mở đầu "${fp.opening}"`);
  near('reviewFormat', cfg.reviewFormat ?? 3, eq, `Cách review "${fp.reviewFormat}"`);
  near('cameraStyle', cfg.cameraStyle ?? 2, eq, `Kiểu quay "${fp.cameraStyle}"`);
  near('voice', cfg.voice ?? 2, eq, `Giọng "${fp.voice}"`);

  // Who is in the frame. Only videos that recorded a presenter count (older log entries have none).
  // Same presenter in the latest `presenterRunMax` videos: error, or a warning when the presenter was asked for
  // on purpose (script.json `presenterForced`, set by new-video.mjs --presenter / Telegram hashtags).
  const runMax = cfg.presenterRunMax ?? 3;
  const lastRun = recent.slice(0, runMax);
  if (fp.presenter && runMax > 0 && lastRun.length === runMax && lastRun.every((r) => r.presenter === fp.presenter)) {
    const msg = `Người xuất hiện "${fp.presenter}" đã dùng ở ${runMax} video liền trước (${lastRun.map((r) => r.slug).join(', ')}): đổi presenter (guest / hands / faceless / product) cho kênh không đơn điệu`;
    (spec.presenterForced ? warnings : errors).push(msg);
  }
  // Bargain-hunting hook / CTA / format: at most `dealHookMax` of the latest `dealHookWindow` videos.
  const dealMax = cfg.dealHookMax;
  if (fp.deal && dealMax != null) {
    const deals = recent.slice(0, cfg.dealHookWindow ?? 10).filter((r) => r.deal);
    if (deals.length >= dealMax) errors.push(`Đã có ${deals.length}/${cfg.dealHookWindow ?? 10} video gần nhất dùng kiểu săn deal (${deals.map((r) => r.slug).join(', ')}): đổi hook / kết bài / cách review sang kiểu khác để kênh không thành kênh rao giá`);
  }

  // Sales-host videos next to each other must differ on most of the five axes, else the batch reads
  // as one template (pose, host role, setting, opening shot, hook formula).
  const prev = recent[0];
  if (fp.pose && prev?.pose) {
    const axes = {pose: eq, persona: eq, opening: eq, hookFormula: eq, setting: (a, b) => wordOverlap(a, b) >= (cfg.settingOverlap ?? 0.5)};
    const same = Object.entries(axes).filter(([k, f]) => fp[k] && prev[k] && f(fp[k], prev[k])).map(([k]) => k);
    if (same.length > 5 - (cfg.minDifferentAxes ?? 3)) warnings.push(`Giống video liền trước ${prev.slug} ở ${same.length}/5 trục (${same.join(', ')}): đổi để khác ít nhất ${cfg.minDifferentAxes ?? 3} trục`);
  }
  return {errors, warnings};
}
