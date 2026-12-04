// Checks a video's script.json against rules.config.mjs before anything is sent to Google Flow.
import {existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import config from '../../affiliate.config.mjs';
import rules from '../../rules.config.mjs';
import voiceConfig from '../../voice.config.mjs';
import {BROLL_KINDS, SALES_AXES, buildPrompts, keptDialogue, lookOf, clipCount, clipSecondsOf, durationsOf, isProductOnly, providerOf, spokenLines, tvcInsertsOf, usesVoiceover, wordCount} from './video.mjs';
import {imageSize, isPortrait, photoState} from './product-images.mjs';
import {priceLadderIssues, productPrices} from './price-ladder.mjs';
import {P, ROOT, fold, readJson} from './util.mjs';
import {productDir, productQualityIssues} from './products.mjs';
import {phraseInDialogue} from './speech.mjs';
import {isTvcSource, usedBy} from './tvc.mjs';
import {LAYOUTS, PALETTES} from './thumbnail-layouts.mjs';
import {recentLooks, varietyIssues} from './variety.mjs';

const LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|vn|net|org|shop|me|ly|io|co|link)\b|vt\.tiktok|vm\.tiktok|shope\.ee|bit\.ly)/i;
const CODE_RE = /\b(mã|code|voucher)\s*(giảm giá|giảm|khuyến mãi)?\s*:?\s*[A-Z0-9]{4,}\b/;
const ON_SCREEN_RE = /(dòng chữ|chữ hiện|hiện chữ|text overlay|on-screen text|tiêu đề trên màn hình|caption trên|chữ chạy|ghi chữ)/i;

/**
 * A TVC source clip (products/<slug>/tvc/draft): only what Flow needs. It is never posted on its
 * own, so there is no title, caption, narration, CTA or variety to check.
 */
function lintTvcSource(video) {
  const errors = [];
  const warnings = [];
  const {spec, product} = video;
  const need = (cond, msg) => cond || errors.push(msg);
  need(isProductOnly(spec), `Clip TVC nguồn phải dùng style chỉ quay sản phẩm (${(config.productOnlyStyles ?? []).join(', ')}), đang là "${spec.style}"`);
  need(Number.isInteger(spec.duration) && spec.duration >= 3 && spec.duration <= 15, `duration của clip TVC nguồn phải là số nguyên 3–15 giây (đang là ${spec.duration}); mặc định tvc.clipSeconds trong affiliate.config.mjs`);
  need(spec.clips?.length === 1, 'Clip TVC nguồn là đúng 1 clip');
  if (spec.kind != null) need(BROLL_KINDS[spec.kind], `kind "${spec.kind}" không có; chọn một trong ${Object.keys(BROLL_KINDS).join(', ')}`);
  need(product, 'Thiếu sản phẩm (product)');
  need(video.productImage && existsSync(video.productImage), 'Sản phẩm chưa có ảnh tham chiếu (refImage)');
  need(spec.productVisual?.trim() && !/^TODO/.test(spec.productVisual), 'Thiếu productVisual: mô tả ngoại hình sản phẩm cho Flow (màu, chất liệu, hình dáng)');
  if (rules.claimsOnlyFromProductPage) need(video.researchFile && existsSync(video.researchFile), `Chưa có research.md cho ${product?.slug}: hiệu ứng chỉ được minh hoạ công dụng có trong research`);
  const clip = spec.clips?.[0] ?? {};
  for (const key of ['scene', 'action', 'setting']) need(clip[key]?.trim() && !/^TODO/.test(clip[key]), `thiếu ${key}`);
  for (const t of [clip.hook, clip.scene, clip.action, clip.setting, clip.camera, spec.productVisual].filter(Boolean)) {
    if (rules.forbidOnScreenText && ON_SCREEN_RE.test(t)) errors.push(`Mô tả cảnh yêu cầu chữ trong khung hình (cấm): "${t.slice(0, 80)}"`);
    if (rules.forbidLinkInVideo && LINK_RE.test(t)) errors.push(`Có đường link/tên miền trong mô tả cảnh: "${t.match(LINK_RE)[0]}"`);
  }
  if (!spec.shots?.length) warnings.push('Chưa có shots[]: ghi từng cảnh {from, to, label} để video sau chọn đúng đoạn cần cắt');
  if (!errors.length) {
    try {
      buildPrompts(video);
    } catch (err) {
      errors.push(`Không dựng được prompt: ${err.message}`);
    }
  }
  return {errors, warnings};
}

/** Returns {errors: string[], warnings: string[]}. */
/**
 * Warnings about a weak hook: a greeting before the point, a first sentence that is too long or has no pull
 * (question, number, warning, contrast), and the big hookText line (missing, too long). Pure: spoken = spokenLines(spec).
 */
export function hookIssues(spec, spoken) {
  const cfg = rules.hook ?? {};
  const out = [];
  const first = (spoken[0] ?? '').trim();
  if (first) {
    const folded = fold(first);
    const opener = (cfg.weakOpeners ?? []).find((w) => folded.startsWith(fold(w)));
    if (opener) out.push(`Hook yếu: câu đầu mở bằng lời chào "${opener}": vào thẳng điều khiến người xem dừng lại (con số, câu hỏi, cảnh báo), chào để sau`);
    const sentence = first.split(/(?<=[.!?…])\s+/)[0];
    if (wordCount(sentence) > (cfg.maxWords ?? 12)) out.push(`Hook dài: câu đầu ${wordCount(sentence)} từ (nên ≤ ${cfg.maxWords ?? 12}), cắt cho nhanh`);
    const pull = /[?!]|\d/.test(sentence) || (cfg.triggers ?? []).some((t) => ` ${fold(sentence)} `.includes(` ${fold(t)} `)) || /\b(hai|ba|bốn|sáu|bảy|tám|chín|mười|trăm|nghìn|nửa)\b/i.test(sentence);
    if (!opener && !pull) out.push('Hook thiếu lực kéo: câu đầu chưa có câu hỏi, con số, lời cảnh báo hay mâu thuẫn; thử mở bằng kết quả, nỗi đau cụ thể hoặc một con số');
  }
  const text = (spec.hookText ?? '').trim();
  if (!text || /^TODO/i.test(text)) out.push('Thiếu hookText: dòng chữ to hiện 2–3 giây đầu (≤ 8 từ, *…* tô vàng), người lướt tắt tiếng sẽ đọc nó trước');
  else if (wordCount(text.replace(/\*/g, '')) > (cfg.maxHookTextWords ?? 8)) out.push(`hookText dài ${wordCount(text.replace(/\*/g, ''))} từ (nên ≤ ${cfg.maxHookTextWords ?? 8})`);
  return out;
}

export function lintVideo(video) {
  if (isTvcSource(video.spec)) return lintTvcSource(video);
  const errors = [];
  const warnings = [];
  const {spec, character, product} = video;
  const need = (cond, msg) => cond || errors.push(msg);

  // --- Structure -----------------------------------------------------------
  const durations = durationsOf(spec);
  need(durations.includes(spec.duration), `duration phải là một trong ${durations.join(', ')} (đang là ${spec.duration})${providerOf(spec) === 'muse' ? ' khi provider là muse (clip Muse dài 10 giây)' : ''}`);
  need(['flow', 'muse'].includes(providerOf(spec)), `provider phải là flow hoặc muse (đang là ${providerOf(spec)})`);
  if (providerOf(spec) === 'muse') need(!isProductOnly(spec), `Style ${spec.style} chỉ quay sản phẩm: Muse chỉ dùng cho video có nhân vật, hãy dùng provider flow`);
  need(config.styles.includes(spec.style), `style phải là một trong ${config.styles.join(', ')}`);
  need(Array.isArray(spec.clips) && spec.clips.length === clipCount(spec), `Video ${spec.duration}s cần đúng ${clipCount(spec)} clip (đang có ${spec.clips?.length ?? 0})`);
  if (isProductOnly(spec)) {
    // Nobody in frame: no portrait is sent to Flow and there is nothing to dress.
    if (spec.character || spec.concept || spec.outfit?.trim()) warnings.push(`Style ${spec.style} chỉ quay sản phẩm: character, concept và outfit bị bỏ qua (xoá khỏi script.json)`);
    if (!usesVoiceover(spec)) errors.push(`Style ${spec.style} không có nhân vật nói trong clip: phải lồng giọng (để voiceover.enabled là null hoặc true)`);
  } else {
    need(character, 'Thiếu nhân vật (character)');
    need(character?.portrait, `Nhân vật ${spec.character} chưa có ảnh chân dung portrait.jpg`);
    need(!character || !JSON.stringify(character).includes('[ĐIỀN'), `Nhân vật ${spec.character} còn mục [ĐIỀN …] chưa điền trong characters/${spec.character}/character.mjs`);
    const concepts = character?.concepts ?? {};
    if (spec.concept != null) need(concepts[spec.concept], `concept "${spec.concept}" không có trong characters/${spec.character}/character.mjs; chọn một trong ${Object.keys(concepts).join(', ')}`);
    else if (Object.keys(concepts).length) warnings.push(`Chưa chọn concept trang phục (concept): chọn một trong ${Object.keys(concepts).join(', ')}`);
    need(spec.concept != null || spec.outfit?.trim(), 'Thiếu trang phục: chọn concept hoặc mô tả outfit');
  }
  // Cuts pasted over the picture: `tvcInserts` (several, style chot_don) or the older `tvcInsert`.
  const inserts = tvcInsertsOf(video);
  const allDialogue = (spec.clips ?? []).map((c) => c.dialogue ?? '').join(' ');
  const total = spec.duration ?? config.duration;
  for (const insert of inserts) {
    const raw = (Array.isArray(spec.tvcInserts) ? spec.tvcInserts : [spec.tvcInsert])[insert.index] ?? {};
    const label = inserts.length > 1 ? `tvcInserts[${insert.index}]` : 'tvcInsert';
    if (isProductOnly(spec)) errors.push(`${label} chỉ dùng cho video có nhân vật (style ${spec.style} đã là video chỉ có sản phẩm)`);
    if (insert.image) {
      need(existsSync(insert.image), `${label}: không thấy ảnh ${path.relative(ROOT, insert.image)}`);
      const state = product ? photoState(product.slug, raw.image) : null;
      if (existsSync(insert.image) && !isPortrait(imageSize(insert.image))) warnings.push(`${label}: ảnh ${raw.image} không phải khung dọc 9:16, sẽ hiện thành ô ảnh trên nền mờ: tạo ảnh cảnh bằng node scripts/links.mjs scene-image ${product?.slug} "<cảnh>"`);
      if (existsSync(insert.image) && state !== 'sach') warnings.push(`${label}: ảnh ${raw.image} chưa được đánh dấu sạch (images.json: ${state ?? 'chưa phân loại'}); chỉ dùng ảnh "sach": node scripts/links.mjs images ${product?.slug}`);
    } else need(existsSync(insert.file), `${label}: không thấy clip TVC của sản phẩm (${path.relative(ROOT, insert.file)}); tạo bằng node scripts/tvc.mjs new/make ${product?.slug ?? '<slug>'}`);
    need(insert.on || insert.at != null, `${label} cần \`on\` (cụm từ trong lời thoại mà đoạn chèn che) hoặc \`at\` (giây bắt đầu)`);
    if (insert.on) {
      if (usesVoiceover(spec)) errors.push(`${label}.on chỉ dùng khi nhân vật nói trong clip Flow; video lồng SaydiVoice thì ghi at`);
      else need(phraseInDialogue(insert.on, allDialogue), `${label}.on "${insert.on}" không có nguyên văn trong lời thoại`);
    }
    need(insert.duration >= 1 && insert.duration <= 6, `${label}.duration phải từ 1 đến 6 giây (đang là ${raw.duration})`);
    if (!insert.image) need(Number.isFinite(insert.from) && insert.from >= 0, `${label}.from phải là số giây ≥ 0: giây bắt đầu cắt trong clip TVC`);
    // The same footage in two videos of a product is repeated content (duplicate-content risk).
    if (product && existsSync(insert.image ?? insert.file)) {
      const cut = insert.image ? {image: raw.image, zoom: insert.zoom} : {file: path.relative(productDir(product.slug), insert.file), from: insert.from, duration: insert.duration};
      for (const [other] of usedBy(product.slug, cut, video.slug)) {
        warnings.push(insert.image
          ? `${label}: ảnh ${cut.image} với zoom ${cut.zoom} đã dùng ở ${other}: đổi ảnh hoặc kiểu zoom (in, out, left, right)`
          : `${label}: đoạn giây ${cut.from}–${cut.from + cut.duration} của ${cut.file} đã dùng ở ${other}: chọn cảnh khác (node scripts/tvc.mjs list ${product.slug}), hết cảnh thì tạo clip mới`);
      }
    }
    // The video must open and close on the character: the cut sits strictly inside.
    if (insert.at != null) need(insert.at >= 2 && insert.at + insert.duration <= total - 2, `${label} phải nằm giữa video, cách đầu và cuối ít nhất 2 giây (at ${raw.at}, duration ${insert.duration}, video ${total}s)`);
  }

  // Sales-host video (style chot_don): talks from the first frame, 3–4 cuts, cart arrow on the CTA.
  if (spec.style === 'chot_don') {
    // Five axes rotated across videos (docs/kich-ban.md mục 8): pose, persona, opening (+ setting, hook).
    for (const axis of ['pose', 'persona', 'opening']) {
      const options = Object.keys(SALES_AXES[axis]);
      if (spec[axis] == null || /^TODO/.test(spec[axis])) warnings.push(`chot_don: chọn ${axis} (${options.join(' | ')}) cho khác các video gần đây`);
      else need(options.includes(spec[axis]), `${axis} "${spec[axis]}" không có; chọn một trong ${options.join(', ')}`);
    }
    if (!spec.clips?.[0]?.dialogue?.trim()) errors.push('chot_don: clip 1 phải có lời thoại, nhân vật nói câu hook ngay từ khung hình đầu');
    if (inserts.length < 3) warnings.push(`chot_don: nên có 3–4 đoạn chèn (tvcInserts: ảnh sạch hoặc clip B-roll), đang có ${inserts.length}`);
    if (inserts.length > 5) warnings.push(`chot_don: ${inserts.length} đoạn chèn là nhiều, mặt người dẫn bị che quá lâu (nên 3–4)`);
    const firstSentence = (spec.clips?.[0]?.dialogue ?? '').split(/(?<=[.!?…])\s+/)[0] ?? '';
    const cart = ['giỏ hàng', ...rules.allowedCta].map((c) => fold(c));
    for (const insert of inserts) {
      const label = `tvcInserts[${insert.index}]`;
      if (insert.durationSet && insert.duration > 4) warnings.push(`${label}: dài ${insert.duration}s, nên ≤ 4 giây`);
      if (insert.on && cart.some((c) => fold(insert.on).includes(c))) warnings.push(`${label}.on có câu chốt giỏ hàng: lúc chốt phải thấy mặt người dẫn (và mũi tên giỏ hàng), chọn câu khác`);
      if (insert.on && phraseInDialogue(insert.on, firstSentence)) warnings.push(`${label}.on nằm trong câu hook: 2–3 giây đầu phải thấy người dẫn, chọn câu sau`);
    }
    if (!video.outfitImage) warnings.push(`chot_don: chưa có ảnh bộ trang phục đã duyệt (node scripts/outfit.mjs ${video.slug} rồi --ok): bắt buộc trước khi tạo clip`);
    if (!spec.offerFormula?.trim() || /^TODO/.test(spec.offerFormula)) warnings.push('chot_don: ghi offerFormula (cách kể giá / ưu đãi) để lint so với các video gần đây');
    if (!spec.ctaFormula?.trim() || /^TODO/.test(spec.ctaFormula)) warnings.push('chot_don: ghi ctaFormula (kiểu câu chốt giỏ hàng) để lint so với các video gần đây');
  }
  need(product, 'Thiếu sản phẩm (product)');
  need(video.productImage && existsSync(video.productImage), 'Sản phẩm chưa có ảnh (chạy links.mjs fetch)');
  if (product && video.productImage && existsSync(video.productImage)) {
    const relImg = path.relative(productDir(product.slug), video.productImage);
    if (!relImg.startsWith('..') && photoState(product.slug, relImg) === 'ban') {
      warnings.push(`Ảnh sản phẩm tham chiếu (${relImg}) đang bị đánh dấu "ban" (có nhiều chữ/banner): nên cắt hoặc làm sạch ảnh rồi đánh dấu state=sach bằng links.mjs image-set để AI không vẽ nhầm chữ`);
    }
  }
  need(spec.productVisual?.trim(), 'Thiếu productVisual: mô tả ngoại hình sản phẩm cho Flow (màu, chất liệu, hình dáng)');
  need(spec.title?.trim(), 'Thiếu title');
  if (spec.title?.length > 100) errors.push(`title dài ${spec.title.length} ký tự (tối đa 100 cho YouTube)`);
  need(spec.caption?.trim(), 'Thiếu caption');
  const cover = spec.thumbnail ?? {};
  if (/^TODO/.test(cover.headline ?? '')) errors.push('thumbnail.headline còn TODO: ghi tiêu đề ảnh bìa (thường = title, *…* quanh cụm cần tô màu), hoặc xoá để dùng title');
  if (cover.layout != null) need(LAYOUTS[cover.layout], `thumbnail.layout "${cover.layout}" không có; chọn một trong ${Object.keys(LAYOUTS).join(', ')} (bỏ trống = tự xoay vòng)`);
  const coverPalette = cover.palette ?? cover.theme;
  if (coverPalette != null) need(PALETTES[coverPalette], `thumbnail.palette "${coverPalette}" không có; chọn một trong ${Object.keys(PALETTES).join(', ')} (bỏ trống = tự xoay vòng)`);
  if (product && product.status !== 'researched') warnings.push(`Sản phẩm ${product.slug} chưa ở trạng thái researched`);
  if (product) {
    const q = productQualityIssues(product);
    errors.push(...q.errors);
    warnings.push(...q.warnings);
  }
  if (rules.claimsOnlyFromProductPage) need(video.researchFile && existsSync(video.researchFile), `Chưa có research.md cho ${product?.slug}: phải tìm hiểu sản phẩm trước khi viết kịch bản`);

  for (const [i, clip] of (spec.clips ?? []).entries()) {
    for (const key of ['scene', 'action', 'setting']) need(clip[key]?.trim(), `clip ${i + 1}: thiếu ${key}`);
    if (i === 0) need(clip.hook?.trim(), 'clip 1: thiếu hook (2 giây đầu)');
    if (!usesVoiceover(spec) && !clip.dialogue?.trim()) warnings.push(`clip ${i + 1}: không có dialogue (nhân vật không nói gì)`);
  }
  if (usesVoiceover(spec)) need(spec.voiceover?.segments?.length, `Style ${spec.style} lồng giọng SaydiVoice: cần voiceover.segments`);
  if (spec.voiceover?.enabled === true && !voiceConfig.voiceoverStyles.includes(spec.style)) {
    warnings.push(`Style ${spec.style} là video thường: mặc định nhân vật nói bằng giọng Google Flow; voiceover.enabled=true đang ép dùng SaydiVoice (để null nếu không cố ý)`);
  }

  // --- Content rules -------------------------------------------------------
  const spoken = spokenLines(spec);
  const visual = (spec.clips ?? []).flatMap((c) => [c.hook, c.scene, c.action, c.setting, c.camera]).filter(Boolean);
  const texts = [
    ...spoken.map((t) => ['lời thoại', t]),
    ...visual.map((t) => ['mô tả cảnh', t]),
    ['productVisual', spec.productVisual ?? ''],
    ['title', spec.title ?? ''],
    ['caption', spec.caption ?? ''],
    ['hookText', /^TODO/i.test(spec.hookText ?? '') ? '' : spec.hookText ?? ''],
    ...(spec.hashtags ?? []).map((t) => ['hashtag', t]),
  ];

  if (rules.forbidLinkInVideo) {
    for (const [where, t] of texts) {
      if (LINK_RE.test(t)) errors.push(`Có đường link/tên miền trong ${where}: "${t.match(LINK_RE)[0]}" (link affiliate được tự thêm vào mô tả bài, không đặt trong video/caption)`);
      if (CODE_RE.test(t)) errors.push(`Có mã giảm giá trong ${where}: "${t.match(CODE_RE)[0]}"`);
    }
  }
  const words = [...rules.forbidWords.map((w) => ['từ cấm', w]), ...rules.bannedPhrases.map((w) => ['câu sáo rỗng', w])];
  for (const [where, t] of texts) {
    const f = ` ${fold(t)} `;
    for (const [kind, w] of words) {
      const fw = fold(w).trim();
      if (fw && f.includes(` ${fw} `)) errors.push(`${kind} "${w}" trong ${where}: "${t.slice(0, 80)}"`);
    }
    if (/100\s?%/.test(t) && rules.forbidWords.includes('100%')) errors.push(`từ cấm "100%" trong ${where}`);
  }
  // No wording that sends viewers off TikTok (other apps, bio links, phone numbers…).
  for (const [where, t] of texts.filter(([w]) => w !== 'mô tả cảnh' && w !== 'productVisual')) {
    const f = ` ${fold(t)} `;
    for (const w of rules.forbidOffPlatform ?? []) {
      const fw = fold(w).trim();
      if (fw && f.includes(` ${fw} `)) errors.push(`Dẫn người xem ra ngoài TikTok ("${w}") trong ${where}: "${t.slice(0, 80)}" — chỉ hướng tới giỏ hàng`);
    }
  }
  // Name badges on the character, "no profit" claims (rules.config.mjs forbidVisual / forbidClaims).
  const look = lookOf(spec, character);
  for (const t of [...visual, look.outfit, spec.productVisual ?? '']) {
    const low = t.toLowerCase();
    for (const w of rules.forbidVisual ?? []) if (low.includes(w)) errors.push(`Không dùng "${w}" trên nhân vật (dễ thành giả danh nhân viên của hãng): "${t.slice(0, 80)}"`);
  }
  for (const [where, t] of texts.filter(([w]) => w !== 'mô tả cảnh' && w !== 'productVisual')) {
    const low = t.toLowerCase();
    for (const w of rules.forbidClaims ?? []) if (low.includes(w)) errors.push(`Claim không kiểm chứng được ("${w}") trong ${where}: "${t.slice(0, 80)}"`);
  }
  if (rules.forbidOnScreenText) {
    for (const t of visual) if (ON_SCREEN_RE.test(t)) errors.push(`Mô tả cảnh yêu cầu chữ trong khung hình (cấm, phụ đề chèn sau): "${t.slice(0, 80)}"`);
  }

  // Claims must cite research.
  if (rules.claimsOnlyFromProductPage) {
    if (!spec.claims?.length) warnings.push('Không có claims[]: nếu lời thoại nói công dụng/thông số thì phải liệt kê kèm nguồn');
    for (const [i, c] of (spec.claims ?? []).entries()) {
      need(c.text?.trim() && c.source?.trim(), `claims[${i}]: cần cả text và source (dẫn từ research.md: mô tả, thông số, review…)`);
    }
  }

  // One cart line only (rules.maxCartMentions), counted on what stays after clips[].endAfter cuts.
  if (!usesVoiceover(spec)) {
    for (const [i, c] of (spec.clips ?? []).entries()) {
      if (c.endAfter && keptDialogue(c) == null) errors.push(`clip ${i + 1}: endAfter "${c.endAfter}" không có nguyên văn trong dialogue`);
    }
  }
  const kept = usesVoiceover(spec) ? spoken.join(' ') : (spec.clips ?? []).map((c) => keptDialogue(c) ?? '').join(' ');
  const cartMentions = (` ${fold(kept)} `.match(/ gio hang /g) ?? []).length;
  if (cartMentions > (rules.maxCartMentions ?? 1)) {
    errors.push(`Lời thoại nhắc "giỏ hàng" ${cartMentions} lần: chỉ chốt ${rules.maxCartMentions ?? 1} lần ở cuối video (bỏ câu giỏ hàng ở giữa, hoặc cắt bằng clips[].endAfter)`);
  }

  // CTA in the spoken text, near the end.
  const tail = fold(spoken.slice(-2).join(' '));
  const anyCta = rules.allowedCta.some((c) => fold(spoken.join(' ')).includes(fold(c)));
  need(anyCta, `Lời thoại chưa có CTA hợp lệ (${rules.allowedCta.join(' / ')})`);
  if (anyCta && !rules.allowedCta.some((c) => tail.includes(fold(c)))) warnings.push('CTA nên nằm ở câu cuối');

  // Price countdown ("không phải năm trăm… chưa tới một trăm ca"): against the real prices.
  if (product) {
    const ladder = priceLadderIssues(spoken.join(' '), productPrices(product), rules.priceLadder ?? {});
    errors.push(...ladder.errors);
    warnings.push(...ladder.warnings);
  }

  // Pace: words per second. SaydiVoice narration covers the whole video; Flow dialogue is spoken
  // by the character inside each clip, slower, so it is checked per clip.
  const pace = (label, words, seconds, [min, max], hint) => {
    const wps = words / seconds;
    if (wps > max * 1.15) errors.push(`${label} quá dài: ${words} từ cho ${seconds}s (${wps.toFixed(1)} từ/giây, tối đa ~${max})${hint}`);
    else if (wps > max) warnings.push(`${label} hơi dài: ${wps.toFixed(1)} từ/giây`);
    else if (words && wps < min) warnings.push(`${label} hơi ngắn: ${words} từ cho ${seconds}s`);
  };
  if (usesVoiceover(spec)) pace('Lời đọc SaydiVoice', wordCount(spoken.join(' ')), spec.duration || config.duration, rules.wordsPerSecond, '');
  else {
    for (const [i, c] of (spec.clips ?? []).entries()) {
      const range = rules.flowDialogueWordsPerSecondByStyle?.[spec.style] ?? rules.flowDialogueWordsPerSecondByProvider?.[providerOf(spec)] ?? rules.flowDialogueWordsPerSecond ?? [1.8, 3.2];
      pace(`Lời thoại clip ${i + 1} (giọng Flow)`, wordCount(c.dialogue ?? ''), clipSecondsOf(spec), range, ': Flow sẽ nói vội hoặc cắt câu');
    }
  }

  // Hook: the first sentence decides whether the viewer stays (docs/kich-ban.md, "Hook mạnh").
  warnings.push(...hookIssues(spec, spoken));

  // Variants of the same product must differ (hook, style+concept+outfit+setting), or platforms treat them
  // as duplicates and viewers see the same video twice. Hook formulas: varietyIssues below.
  if (product && existsSync(P.videos)) {
    for (const name of readdirSync(P.videos)) {
      if (name === video.slug || !name.includes(`-${product.slug}-`)) continue;
      const other = readJson(path.join(P.videos, name, 'script.json'));
      if (!other) continue;
      if (other.clips?.[0]?.hook && fold(other.clips[0].hook) === fold(spec.clips?.[0]?.hook ?? '')) errors.push(`Hook giống hệt ${name}`);
      if (other.style === spec.style && (other.concept ?? null) === (spec.concept ?? null) && (other.outfit ?? '') === (spec.outfit ?? '') && other.clips?.[0]?.setting === spec.clips?.[0]?.setting) warnings.push(`Cùng style, trang phục và bối cảnh với ${name}: nên đổi góc kể / bối cảnh`);
    }
  }

  // Not alike recent videos of any product (style run → error; hook, title opener, setting, CTA,
  // outfit, concept → warnings). Only before Flow: once clips exist, later videos would count as "recent".
  if (!existsSync(path.join(video.dir, 'clips', 'clip-1.mp4'))) {
    const cfg = rules.variety ?? {};
    const v = varietyIssues(spec, video.recent ?? recentLooks({exclude: video.slug, limit: cfg.recent ?? 6}), cfg, character?.concepts);
    errors.push(...v.errors);
    warnings.push(...v.warnings);
  }

  // Prompts must render.
  if (!errors.length) {
    try {
      for (const [i, p] of buildPrompts(video).entries()) if (p.length > 4000) warnings.push(`Prompt clip ${i + 1} dài ${p.length} ký tự`);
    } catch (err) {
      errors.push(`Không dựng được prompt: ${err.message}`);
    }
  }
  return {errors, warnings};
}
