// Checks a video's script.json against rules.config.mjs before anything is sent to Google Flow.
import {existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import config from '../../affiliate.config.mjs';
import rules from '../../rules.config.mjs';
import voiceConfig from '../../voice.config.mjs';
import {BROLL_KINDS, FLOW_MODEL_KEYS, SALES_AXES, buildPrompts, guestDescription, isFaceless, keptDialogue, lookOf, clipCount, clipSecondsOf, durationsOf, flowModelOf, isProductOnly, normalizeFlowModel, presenterOf, providerOf, spokenLines, tvcInsertsOf, usesVoiceover, wordCount} from './video.mjs';
import {CAMERA_STYLES, CAMERA_STYLE_IDS, PRESENTERS, PRESENTER_IDS, REVIEW_FORMATS, REVIEW_FORMAT_IDS, catalogId, isDealVideo} from './creative-catalog.mjs';
import {imageSize, isPortrait, photoState} from './product-images.mjs';
import {findPriceInDisplayText, priceLadderIssues, priceMentions, productPrices} from './price-ladder.mjs';
import {P, ROOT, fold, readJson} from './util.mjs';
import {productDir, productQualityIssues} from './products.mjs';
import {phraseInDialogue} from './speech.mjs';
import {isTvcSource, usedBy} from './tvc.mjs';
import {LAYOUTS, PALETTES} from './thumbnail-layouts.mjs';
import {recentLooks, varietyIssues} from './variety.mjs';

const LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|vn|net|org|shop|me|ly|io|co|link)\b|vt\.tiktok|vm\.tiktok|shope\.ee|bit\.ly)/i;
const CODE_RE = /\b(mã|code|voucher)\s*(giảm giá|giảm|khuyến mãi)?\s*:?\s*[A-Z0-9]{4,}\b/;
const ON_SCREEN_RE = /(dòng chữ|chữ hiện|hiện chữ|text overlay|on-screen text|tiêu đề trên màn hình|caption trên|chữ chạy|ghi chữ|nhãn giá|bảng giá|tem giá|hiện giá|ghi giá|giá tiền)/i;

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
    if (rules.forbidOnScreenText && ON_SCREEN_RE.test(t)) errors.push(`Mô tả cảnh yêu cầu chữ trong khung hình (cấm chữ/giá tiền): "${t.slice(0, 80)}"`);
    if (rules.forbidLinkInVideo && LINK_RE.test(t)) errors.push(`Có đường link/tên miền trong mô tả cảnh: "${t.match(LINK_RE)[0]}"`);
    if (rules.forbidPriceInText !== false) {
      const hits = findPriceInDisplayText(t);
      if (hits.length) errors.push(`Mô tả cảnh chứa giá tiền (${hits.join(', ')}): cấm hiển thị giá trong video`);
    }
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

const PRODUCT_NOISE_WORDS = new Set([
  'uu', 'dai', 'co', 'han', 'combo', 'live', 'doc', 'quyen', 'chinh', 'hang', 'sieu', 'hot', 'sale', 'moi',
  'nhat', 'cao', 'cap', 'tien', 'loi', 'thong', 'minh', 'da', 'nang', 'mini', 'gia', 're', 'free', 'ship',
  'freeship', 'tang', 'kem', 'cho', 'cua', 'va', 'voi', 'tai', 'nha', 'ngay', 'luon', 'date', 'drink',
  'bich', 'goi', 'ong', 'chai', 'tui', 'bo', 'set', 'cai', 'chiec', 'loai', 'mau', 'size', 'dung', 'lam',
  'sach', 'huong', 'vi', 'hoa', 'tan', 'kieu', 'de', 'ban', 'phong', 'khach', 'ngu', 'an', 'dinh',
  'tiet', 'kiem', 'nang', 'luong', 'x', 'in', 'new', 'pro', 'plus', 'max', 'vip',
]);

/**
 * Extracts core product-type keywords from `product.shortName` (preferred) or `product.title`
 * so `hookIssues` can verify the viewer immediately knows WHAT product the video is about.
 */
export function productClarityKeywords(product) {
  const source = (product?.shortName || product?.title || '').trim();
  if (!source) return [];
  const raw = fold(source).split(/\s+/).filter(Boolean);
  const out = [];
  for (const w of raw) {
    if (w.length < 2 && w !== 'o') continue; // keep "ổ" (ổ cắm)
    if (/^\d+[a-z0-9]*$/i.test(w) || /^[a-z]\d+$/i.test(w)) continue; // skip specs: 300g, 20w, 2in1, e27
    if (PRODUCT_NOISE_WORDS.has(w)) continue;
    if (!out.includes(w)) out.push(w);
    if (out.length >= 6) break;
  }
  return out;
}

/**
 * Warnings about a weak, confusing, generic or cliché hook:
 * - Greeting before the point ("anh em ơi", "xin chào"…)
 * - Opening / hookText failing to identify WHAT the product is (or relying on vague pronouns like "loại này", "chỗ này")
 * - First sentence too long (> maxWords, default 20), generic openers without concrete pull,
 *   generic praise ("rất tốt", "tiện lợi"…), missing curiosity/surprise pull, missing/long hookText.
 * Pure: spoken = spokenLines(spec); product = optional product record for product-clarity checks.
 */
export function hookIssues(spec, spoken, product = null) {
  const cfg = rules.hook ?? {};
  const out = [];
  const first = (spoken[0] ?? '').trim();
  const productWords = productClarityKeywords(product);
  const needProductMatches = productWords.length >= 3 ? 2 : productWords.length >= 1 ? 1 : 0;
  const countProductMatches = (text) => {
    if (!productWords.length) return 0;
    const tokens = new Set(fold(text).split(/\s+/).filter(Boolean));
    return productWords.filter((w) => tokens.has(w)).length;
  };
  const productHint = product?.shortName || product?.title || '';

  if (first) {
    const folded = fold(first);
    const opener = (cfg.weakOpeners ?? []).find((w) => folded.startsWith(fold(w)));
    if (opener) out.push(`Hook yếu: câu đầu mở bằng lời chào "${opener}": vào thẳng điều khiến người xem dừng lại (tên sản phẩm + tình huống/bài test lôi cuốn), chào để sau`);
    const sentence = first.split(/(?<=[.!?…])\s+/)[0];
    const foldedSentence = fold(sentence);
    const normAccented = ` ${sentence.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
    const maxWords = cfg.maxWords ?? 20;
    if (wordCount(sentence) > maxWords) out.push(`Hook dài: câu đầu ${wordCount(sentence)} từ (nên ≤ ${maxWords}), cắt cho gọn mà vẫn rõ tên sản phẩm`);

    const hasNumber = /\d/.test(sentence) || ['hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười', 'trăm', 'nghìn', 'nửa', 'chục', 'triệu'].some((w) => normAccented.includes(` ${w} `));
    const hasContrast = ['nhưng', 'mà lại', 'thay vì', 'so với', 'khác hẳn', 'trái ngược', 'tưởng', 'không ngờ', 'bất ngờ', 'ngỡ ngàng', 'hết hồn', 'giật mình'].some((t) => normAccented.includes(` ${t} `));
    const strongPull = /[?!]/.test(sentence) || hasNumber || hasContrast;
    const pull = strongPull || (cfg.triggers ?? []).some((t) => normAccented.includes(` ${t.toLowerCase()} `));
    const genericOpener = !opener && (cfg.genericOpeners ?? []).find((w) => {
      const fw = fold(w);
      return foldedSentence === fw || foldedSentence.startsWith(`${fw} `);
    });
    if (genericOpener && !strongPull) {
      out.push(`Hook chung chung: câu đầu mở bằng "${genericOpener}" mà thiếu con số, câu hỏi hay đối lập cụ thể; hãy gọi tên sản phẩm gắn với nỗi đau, tình huống đời thật hoặc bài test trực tiếp`);
    }

    // Product clarity in opening (first ~22 words of Clip 1): viewer must immediately know WHAT product this is.
    const openingSnippet = first.split(/\s+/).slice(0, 22).join(' ');
    const openingMatches = countProductMatches(openingSnippet);
    if (needProductMatches > 0 && openingMatches < needProductMatches) {
      out.push(`Mở đầu chưa rõ sản phẩm gì: câu mở đầu chưa gọi rõ tên/loại sản phẩm ("${productHint}"); hãy nhắc tên sản phẩm đời thường ngay trong câu đầu (giây 0–3) để người xem hiểu ngay đang nói món gì`);
    }
    const vagueList = cfg.vaguePronouns ?? ['loại này', 'cái này', 'chỗ này', 'cục này', 'món này', 'em này', 'sản phẩm này', 'đồ này', 'thứ này'];
    const vague = vagueList.find((w) => ` ${foldedSentence} `.includes(` ${fold(w)} `));
    const sentenceMatches = countProductMatches(sentence);
    const vagueMissingProduct = needProductMatches > 0
      ? sentenceMatches < needProductMatches
      : !genericOpener && vague && vague !== 'cái này';
    if (vague && vagueMissingProduct) {
      out.push(`Mở đầu mơ hồ: câu đầu dùng "${vague}" mà chưa gọi rõ tên sản phẩm; thay bằng tên sản phẩm đời thường cụ thể (vd: gel tẩy da chết, bột mãng cầu, đèn dầu pha lê…) để người xem hiểu ngay giây đầu`);
    }

    const praise = (cfg.genericPraise ?? []).find((w) => normAccented.includes(` ${w.toLowerCase()} `));
    if (praise) {
      out.push(`Hook sáo rỗng: câu đầu khen chung chung "${praise}"; thay bằng bằng chứng trực quan, tình huống đời thật hoặc bài test cụ thể`);
    }
    const brochure = (cfg.brochurePhrases ?? []).find((w) => normAccented.includes(` ${w.toLowerCase()} `));
    if (brochure) {
      out.push(`Hook nhạt kiểu quảng cáo: câu đầu dùng cụm rỗng "${brochure}"; hãy nói thẳng vào điểm hay hoặc điều bất ngờ nổi bật của sản phẩm`);
    }
    if (!opener && !pull) out.push('Hook thiếu lực kéo: câu đầu chưa có câu hỏi, tình huống đời thật, con số hay điều bất ngờ; hãy nói thẳng tên sản phẩm gắn điểm hay/bất ngờ gây tò mò');
  }

  const hasPunch = (cleanText) => {
    if (/[?!]/.test(cleanText)) return true;
    const norm = ` ${cleanText.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
    return (cfg.hookTextPull ?? []).some((t) => norm.includes(` ${t.toLowerCase()} `));
  };

  const text = (spec.hookText ?? '').trim();
  const maxHookWords = cfg.maxHookTextWords ?? 9;
  if (!text || /^TODO/i.test(text)) out.push(`Thiếu hookText: dòng chữ to hiện 2–3 giây đầu (≤ ${maxHookWords} từ, *…* tô vàng, gọi thẳng tên sản phẩm + điểm hay/bất ngờ), người lướt tắt tiếng sẽ đọc nó trước`);
  else {
    const cleanHookText = text.replace(/\*/g, '');
    if (wordCount(cleanHookText) > maxHookWords) out.push(`hookText dài ${wordCount(cleanHookText)} từ (nên ≤ ${maxHookWords})`);
    if (needProductMatches > 0 && countProductMatches(cleanHookText) < needProductMatches) {
      out.push(`hookText chưa rõ sản phẩm gì: dòng chữ to đầu video chưa nhắc tên/loại sản phẩm ("${productHint}"); người lướt tắt tiếng sẽ không biết món gì, hãy đưa từ khóa tên sản phẩm vào hookText`);
    }
    if (!hasPunch(cleanHookText)) {
      out.push(`hookText nhạt kiểu mô tả sản phẩm: "${cleanHookText}" chỉ đọc như tên/thông số hàng chứ chưa có lực kéo (?, !, điểm hay nổi bật hay điều bất ngờ)`);
    }
  }

  const thumbHeadline = (spec.thumbnail?.headline ?? '').trim();
  if (thumbHeadline && !/^TODO/i.test(thumbHeadline)) {
    const cleanThumb = thumbHeadline.replace(/\*/g, '');
    if (!hasPunch(cleanThumb)) {
      out.push(`thumbnail.headline nhạt kiểu nhãn hàng: "${cleanThumb}" chưa có câu hỏi, điểm hay nổi bật hay điều bất ngờ gây tò mò bấm xem (tránh lặp lại tên sản phẩm khô khan như Shopee)`);
    }
    if (needProductMatches > 0 && countProductMatches(cleanThumb) < needProductMatches) {
      out.push(`thumbnail.headline chưa rõ sản phẩm gì: ảnh bìa nên có từ khóa tên sản phẩm ("${productHint}") gắn với điểm tò mò`);
    }
  }

  const visualHook = (spec.clips?.[0]?.hook ?? '').trim();
  if (visualHook && !/^TODO/i.test(visualHook)) {
    const lowVisual = visualHook.toLowerCase();
    if (/(nhìn xuống|cúi mặt|cúi đầu|đứng xa|quay lưng)/.test(lowVisual) && !/(nhìn thẳng|cận cảnh|đưa sát)/.test(lowVisual)) {
      out.push('Hình mở đầu yếu (0–2.5s): tránh để nhân vật cúi mặt/nhìn xuống ở giây 0; khung hình đầu nên nhìn thẳng ống kính và giơ rõ sản phẩm sát ngực/camera để giữ mắt ngay lập tức');
    }
  }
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
  const fModel = providerOf(spec) === 'flow' ? flowModelOf(spec) : null;
  need(durations.includes(spec.duration), `duration phải là một trong ${durations.join(', ')} (đang là ${spec.duration})${providerOf(spec) === 'muse' ? ' khi provider là muse (clip Muse dài 10 giây)' : fModel?.startsWith('veo') ? ` khi dùng ${fModel} (clip Veo dài 8 giây)` : ''}`);
  need(['flow', 'muse'].includes(providerOf(spec)), `provider phải là flow hoặc muse (đang là ${providerOf(spec)})`);
  if (spec.flowModel != null) need(Boolean(normalizeFlowModel(spec.flowModel)), `flowModel "${spec.flowModel}" không hợp lệ (chọn: ${FLOW_MODEL_KEYS.join(', ')})`);
  if (spec.flowMode != null) need(['frames', 'frame', 'ingredients', 'ingredient', 'khung-hinh', 'thanh-phan'].includes(String(spec.flowMode).toLowerCase()), `flowMode "${spec.flowMode}" không hợp lệ (chọn: frames hoặc ingredients)`);
  if (providerOf(spec) === 'muse') need(!isProductOnly(spec), `Style ${spec.style} chỉ quay sản phẩm: Muse chỉ dùng cho video có nhân vật, hãy dùng provider flow`);
  // Who is in the frame (creative-catalog): an unknown id is an error, a mismatch with the format or camera a warning.
  const presenter = presenterOf(spec);
  if (spec.presenter != null) need(PRESENTERS[spec.presenter], `presenter "${spec.presenter}" không có; chọn một trong ${PRESENTER_IDS.join(', ')}`);
  if (providerOf(spec) === 'muse' && isFaceless(spec)) need(config.muse?.museFacelessOk === true, `Presenter ${presenter} (không có ai nói trong clip): Muse chưa bật cho kiểu này (muse.museFacelessOk trong affiliate.config.mjs, chỉ bật sau khi xem thử 1 video); dùng provider flow`);
  if (spec.reviewFormat != null) {
    if (/^TODO/i.test(spec.reviewFormat)) warnings.push(`reviewFormat còn TODO: chọn một trong ${REVIEW_FORMAT_IDS.join(', ')}`);
    else if (!REVIEW_FORMATS[spec.reviewFormat]) errors.push(`reviewFormat "${spec.reviewFormat}" không có; chọn một trong ${REVIEW_FORMAT_IDS.join(', ')}`);
    else if (!REVIEW_FORMATS[spec.reviewFormat].presenters.includes(presenter)) warnings.push(`reviewFormat "${spec.reviewFormat}" ít hợp presenter "${presenter}" (hợp: ${REVIEW_FORMATS[spec.reviewFormat].presenters.join(', ')})`);
  }
  if (spec.cameraStyle != null) {
    if (/^TODO/i.test(spec.cameraStyle)) warnings.push(`cameraStyle còn TODO: chọn một trong ${CAMERA_STYLE_IDS.join(', ')}`);
    else if (!CAMERA_STYLES[spec.cameraStyle]) errors.push(`cameraStyle "${spec.cameraStyle}" không có; chọn một trong ${CAMERA_STYLE_IDS.join(', ')}`);
    else if (!CAMERA_STYLES[spec.cameraStyle].presenters.includes(presenter)) warnings.push(`cameraStyle "${spec.cameraStyle}" ít hợp presenter "${presenter}" (hợp: ${CAMERA_STYLES[spec.cameraStyle].presenters.join(', ')})`);
  }
  if (typeof spec.hookFormula === 'string' && /^TODO/i.test(spec.hookFormula)) warnings.push('hookFormula còn TODO: chọn một id trong kho hook (scripts/lib/creative-catalog.mjs) hoặc ghi công thức của bạn');
  need(config.styles.includes(spec.style), `style phải là một trong ${config.styles.join(', ')}`);
  need(Array.isArray(spec.clips) && spec.clips.length === clipCount(spec), `Video ${spec.duration}s cần đúng ${clipCount(spec)} clip (đang có ${spec.clips?.length ?? 0})`);
  if (isProductOnly(spec)) {
    // Nobody in frame: no portrait is sent to Flow and there is nothing to dress.
    if (spec.character || spec.concept || spec.outfit?.trim()) warnings.push(`Style ${spec.style} chỉ quay sản phẩm: character, concept và outfit bị bỏ qua (xoá khỏi script.json)`);
    if (!usesVoiceover(spec)) errors.push(`Style ${spec.style} không có nhân vật nói trong clip: phải lồng giọng (để voiceover.enabled là null hoặc true)`);
  } else if (presenter === 'guest') {
    // A one-time person described in words: no portrait, no concept, no outfit picture.
    const guestText = guestDescription(spec.guest);
    need(guestText && !/^TODO/i.test(guestText), 'Presenter guest: ghi `guest` trong script.json (giới tính, tuổi, dáng, tóc, đồ mặc, giọng), ví dụ {"gender":"nữ","age":32,"look":"dáng gầy, tóc buộc đuôi thấp","outfit":"áo thun xám","voice":"giọng nữ miền Tây, nói chậm, ấm"}');
    if (spec.character || spec.concept || spec.outfit?.trim()) warnings.push('Presenter guest: character, concept và outfit bị bỏ qua (xoá khỏi script.json)');
  } else if (isFaceless(spec)) {
    // Hands / faceless / product: nobody speaks in the clip, SaydiVoice narrates.
    if (!usesVoiceover(spec)) errors.push(`Presenter ${presenter} không có ai nói trong clip: phải lồng giọng (để voiceover.enabled là null hoặc true)`);
    if (spec.character || spec.concept || spec.outfit?.trim()) warnings.push(`Presenter ${presenter}: character, concept và outfit bị bỏ qua (xoá khỏi script.json)`);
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
  const cw = rules.copywriting ?? {};
  const maxTitleChars = cw.maxTitleChars ?? 75;
  const warnTitleChars = cw.warnTitleChars ?? 65;
  const maxTitleWords = cw.maxTitleWords ?? 15;
  const maxCaptionChars = cw.maxCaptionChars ?? 100;
  const warnCaptionChars = cw.warnCaptionChars ?? 85;
  if (spec.title?.trim()) {
    const tTrim = spec.title.trim();
    if (tTrim.length > maxTitleChars) errors.push(`title quá dài (${tTrim.length} ký tự, tối đa ${maxTitleChars}): viết gọn 6–13 từ nói thẳng vào sản phẩm & điểm hay nhất`);
    else if (tTrim.length > warnTitleChars || wordCount(tTrim) > maxTitleWords) {
      warnings.push(`title hơi dài (${wordCount(tTrim)} từ, ${tTrim.length} ký tự — nên gọn ≤ ${warnTitleChars} ký tự, 6–13 từ)`);
    }
  }
  need(spec.caption?.trim(), 'Thiếu caption');
  if (spec.caption?.trim()) {
    const cTrim = spec.caption.trim();
    if (cTrim.length > maxCaptionChars) errors.push(`caption quá dài (${cTrim.length} ký tự, tối đa ${maxCaptionChars}): viết ĐÚNG 1 câu ngắn ≤ 80 ký tự nói thẳng vào sản phẩm, không lan man`);
    else if (cTrim.length > warnCaptionChars) {
      warnings.push(`caption hơi dài (${cTrim.length} ký tự — nên gọn ≤ ${warnCaptionChars} ký tự, đúng 1 câu sắc gọn)`);
    }
  }
  const cover = spec.thumbnail ?? {};
  if (rules.forbidPriceInText !== false && cover.price != null && String(cover.price).trim() !== '') {
    errors.push('Không đặt thumbnail.price: tool cấm hiển thị giá lên ảnh bìa và video (tránh gậy "Vi phạm về giá gây hiểu lầm" TikTok Shop)');
  }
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
  // Strictly positive & concise copywriting policy (accent-sensitive lowercase to avoid false positives like "mỗi tối" vs "mỗi tội").
  const normVietnamese = (s) => ` ${String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const caveatTargets = [
    ...spoken.map((t) => ['lời thoại', t]),
    ['title', spec.title ?? ''],
    ['caption', spec.caption ?? ''],
    ['hookText', /^TODO/i.test(spec.hookText ?? '') ? '' : spec.hookText ?? ''],
    ['thumbnail.headline', /^TODO/i.test(cover.headline ?? '') ? '' : cover.headline ?? ''],
    ['thumbnail.badge', cover.badge ?? ''],
    ['thumbnail.quote', cover.quote ?? ''],
    ...(cover.points ?? []).map((p) => ['thumbnail.points', p ?? '']),
  ];
  for (const [where, t] of caveatTargets) {
    if (!t) continue;
    const norm = normVietnamese(t);
    for (const w of rules.forbidNegativeCaveats ?? []) {
      const nw = normVietnamese(w).trim();
      if (nw && norm.includes(` ${nw} `)) {
        errors.push(`Cấm nêu điểm trừ / lưu ý ("${w}") trong ${where}: "${t.slice(0, 80)}" — chỉ nói cái hay, khen sản phẩm và điều bất ngờ tích cực`);
        break;
      }
    }
    for (const w of cw.forbidRamblingAdvice ?? []) {
      const nw = normVietnamese(w).trim();
      if (nw && norm.includes(` ${nw} `)) {
        errors.push(`Viết lan man / dặn dò mua hàng ("${w}") trong ${where}: "${t.slice(0, 80)}" — bỏ lời dặn chọn phân loại/cỡ, nói trực tiếp vào sản phẩm và điểm hay nhất`);
        break;
      }
    }
  }
  // Title & caption must speak directly about the product, never start with meta test/review narration ("Test lột dán...", "Bóc thử...", "Rót test...").
  for (const [where, raw] of [['title', spec.title ?? ''], ['caption', spec.caption ?? '']]) {
    const trimmed = normVietnamese(raw).trim();
    if (!trimmed) continue;
    for (const w of cw.forbidMetaOpeners ?? []) {
      const nw = normVietnamese(w).trim();
      if (nw && (trimmed === nw || trimmed.startsWith(`${nw} `))) {
        errors.push(`${where} mở bằng kiểu kể việc test/review ("${w}"): "${String(raw).slice(0, 80)}" — nói trực tiếp vào tên sản phẩm + điểm hay/điều bất ngờ nhất`);
        break;
      }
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
    for (const t of visual) if (ON_SCREEN_RE.test(t)) errors.push(`Mô tả cảnh yêu cầu chữ trong khung hình (cấm chữ/giá tiền, phụ đề chèn sau): "${t.slice(0, 80)}"`);
  }

  // No prices on video/thumbnail/title/caption/hookText/hashtags/prompts (TikTok Shop price-violation policy).
  if (rules.forbidPriceInText !== false) {
    const displayTexts = [
      ['title', spec.title ?? ''],
      ['caption', spec.caption ?? ''],
      ['hookText', /^TODO/i.test(spec.hookText ?? '') ? '' : spec.hookText ?? ''],
      ['thumbnail.headline', /^TODO/i.test(cover.headline ?? '') ? '' : cover.headline ?? ''],
      ['thumbnail.quote', cover.quote ?? ''],
      ['thumbnail.badge', cover.badge ?? ''],
      ['thumbnail.name', cover.name ?? ''],
      ...(cover.points ?? cover.bullets ?? []).map((p, i) => [`thumbnail.points[${i}]`, p]),
      ...(spec.hashtags ?? []).map((t) => ['hashtag', t]),
      ...visual.map((t) => ['mô tả cảnh', t]),
    ];
    for (const [where, t] of displayTexts) {
      const hits = findPriceInDisplayText(t);
      if (hits.length) {
        errors.push(`Không để giá tiền (${hits.join(', ')}) trong ${where}: "${String(t).slice(0, 80)}" — cấm hiển thị giá lên video, ảnh bìa, tiêu đề và caption để tránh gậy TikTok Shop`);
      }
    }
  }

  // Bargain-hunting wording ("giá hời", "deal hời") may only be SPOKEN, together with the line "each account sees its
  // own price"; on titles, captions, hookText and covers it reads as a price promise outside that context.
  if (isDealVideo(spec) && !priceMentions(spoken.join(' ')).hasDisclaimer) {
    errors.push('Video dùng hook / kết bài / cách review săn deal (hook "giá hời", "chốt kẻo mất deal"…) nhưng lời thoại thiếu câu "mỗi tài khoản sẽ thấy một mức giá khác nhau" (hoặc "bấm giỏ hàng xem giá thực tế của mình"): thêm câu đó trước câu chốt giỏ hàng');
  }
  const hypeTargets = [
    ['title', spec.title ?? ''],
    ['caption', spec.caption ?? ''],
    ['hookText', /^TODO/i.test(spec.hookText ?? '') ? '' : spec.hookText ?? ''],
    ['thumbnail.headline', /^TODO/i.test(cover.headline ?? '') ? '' : cover.headline ?? ''],
    ['thumbnail.quote', cover.quote ?? ''],
    ['thumbnail.badge', cover.badge ?? ''],
    ['thumbnail.name', cover.name ?? ''],
    ...(cover.points ?? cover.bullets ?? []).map((p, i) => [`thumbnail.points[${i}]`, p]),
  ];
  for (const [where, t] of hypeTargets) {
    if (!t) continue;
    const norm = normVietnamese(t);
    const hit = (rules.displayPriceHypeWords ?? []).find((w) => norm.includes(normVietnamese(w)));
    if (hit) errors.push(`Chữ hứa hẹn về giá ("${hit}") trong ${where}: "${String(t).slice(0, 80)}" — chỉ được NÓI trong lời thoại kèm câu "mỗi tài khoản một mức giá", không đặt lên tiêu đề, caption, hookText hay ảnh bìa (nguy cơ gậy "Vi phạm về giá gây hiểu lầm")`);
  }
  // Spoken lines in written / advertising style (people do not talk like that): warning only.
  for (const t of spoken) {
    const norm = normVietnamese(t);
    const hits = (rules.writtenStyleWords ?? []).filter((w) => norm.includes(normVietnamese(w)));
    if (hits.length) warnings.push(`Lời thoại giống văn viết / văn quảng cáo ("${hits.join('", "')}"): "${t.slice(0, 70)}…" — viết lại như người thật nói chuyện (nè, nha, á, luôn, thiệt…), xem docs/kich-ban.md mục 2i`);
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
  // Filmed like a real person on a phone (rules.coreRules): studio / film wording in the scene text pushes Flow and Muse
  // back to the glossy AI look. Exempt: style `tvc` (product advertising) and `cinematic` (chosen on purpose).
  if (!isProductOnly(spec) && spec.style !== 'cinematic') {
    const FILM_LOOK_RE = /(điện ảnh|cinematic|\b4k\b|ánh sáng studio|\bstudio\b|xoá phông|xóa phông|bokeh|máy quay chuyên nghiệp|dolly|crane)/i;
    for (const [i, c] of (spec.clips ?? []).entries()) {
      for (const key of ['hook', 'scene', 'action', 'setting', 'camera']) {
        if (c[key] && FILM_LOOK_RE.test(c[key])) warnings.push(`clip ${i + 1}.${key} có từ kiểu phim / studio ("${c[key].match(FILM_LOOK_RE)[0]}"): video nên trông như người thật quay bằng điện thoại; bỏ từ đó, chọn kiểu quay trong cameraStyle (scripts/lib/creative-catalog.mjs)`);
      }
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

  // Price policy in spoken dialogue: no fixed prices ("chỉ 57K", "57 nghìn") and no ceiling/floor
  // promises ("chưa tới 100K", "dưới 60K"); negated anchors ("không phải 100, không phải 60, cũng
  // không phải 50 nghìn đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau…") are validated against real prices.
  const ladder = priceLadderIssues(spoken.join(' '), product ? productPrices(product) : {sale: null, original: null}, rules.priceLadder ?? {});
  errors.push(...ladder.errors);
  warnings.push(...ladder.warnings);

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
      const range =
        rules.flowDialogueWordsPerSecondByStyle?.[spec.style] ??
        (providerOf(spec) === 'flow' ? rules.flowDialogueWordsPerSecondByModel?.[flowModelOf(spec)] : null) ??
        rules.flowDialogueWordsPerSecondByProvider?.[providerOf(spec)] ??
        rules.flowDialogueWordsPerSecond ?? [1.8, 3.2];
      pace(`Lời thoại clip ${i + 1} (giọng Flow)`, wordCount(c.dialogue ?? ''), clipSecondsOf(spec), range, ': Flow sẽ nói vội hoặc cắt câu');
    }
    // Muse fills any silence left at the end of the last clip with giggling: the closing line must
    // run close to the end (≥ 2.8 words/second, i.e. ≥ 28 words for a 10 s clip).
    const lastClip = (spec.clips ?? []).at(-1);
    if (providerOf(spec) === 'muse' && lastClip?.dialogue) {
      const minWords = Math.round(clipSecondsOf(spec) * (rules.museLastClipMinWordsPerSecond ?? 2.8));
      const n = wordCount(lastClip.dialogue);
      if (n < minWords) warnings.push(`Lời thoại clip cuối chỉ ${n} từ (nên ≥ ${minWords}): Muse hay lấp khoảng lặng cuối clip bằng cười khúc khích, viết thêm cho nói gần hết clip`);
    }
  }

  // Natural acting: friendly gentle smiling is welcome, while exaggerated acting or audible
  // giggling/chuckling triggers make Muse/Flow overact or giggle awkwardly at the end of a clip.
  const OVERACTING_LAUGH_RE = /(cười\s+(?:khúc khích|khặt khặt|khặc khặc|phá lên|toe toét|ha hả|hô hố|hố hố|khì khì|sằng sặc|nghiêng ngả|vỡ bụng|lố|thành tiếng)|khúc khích|khặt khặt|khặc khặc|toe toét|tiếng cười|haha|hihi|hehe|hoho|biểu cảm lố|làm mặt lố|tếu táo|lầy lội)/i;
  for (const [i, c] of (spec.clips ?? []).entries()) {
    for (const key of ['hook', 'action', 'camera', 'scene']) {
      if (c[key] && OVERACTING_LAUGH_RE.test(c[key])) {
        warnings.push(`clip ${i + 1}.${key} có từ kích cười lố/thành tiếng ("${c[key].match(OVERACTING_LAUGH_RE)[0]}"): Muse/Flow rất dễ biểu cảm lố hoặc cười khặt khặt cuối clip; thay bằng biểu cảm vui vẻ vừa phải (mỉm cười nhẹ, tươi tắn thân thiện, gật đầu khép môi)`);
      }
    }
  }

  // Hook: the first sentence and hookText must immediately identify WHAT the product is and pull viewers in (docs/kich-ban.md, mục 2b).
  warnings.push(...hookIssues(spec, spoken, product));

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
