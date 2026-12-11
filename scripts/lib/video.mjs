// A video lives in videos/<yyyy-mm-dd>-<product>-<n>/: script.json (written by Claude), prompts/,
// clips/, audio/, video.mp4, render.json, check.jpg, thumbnail.png, caption.txt.
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import config from '../../affiliate.config.mjs';
import rules from '../../rules.config.mjs';
import voiceConfig from '../../voice.config.mjs';
import {getProduct, productDir, productImages} from './products.mjs';
import {cleanPhotos} from './product-images.mjs';
import {approvedOutfit, approvedWardrobe} from './outfit.mjs';
import {CAMERA_STYLES, DEFAULT_CAMERA_BY_PRESENTER, DEFAULT_CAMERA_STYLE, DIALECTS, PRESENTERS, FACELESS_PRESENTERS} from './creative-catalog.mjs';
import {museAttachments, museWrap} from './muse-prompt.mjs';
import {phraseTiming} from './speech.mjs';
import {P, readJson} from './util.mjs';

export function resolveVideoDir(arg) {
  if (!arg) throw new Error('Cần chỉ định video (videos/<slug> hoặc <slug>)');
  let dir = arg.endsWith('script.json') ? path.dirname(arg) : arg.replace(/\/+$/, '');
  if (!existsSync(dir) && existsSync(path.join(P.videos, dir))) dir = path.join(P.videos, dir);
  if (!existsSync(path.join(dir, 'script.json'))) throw new Error(`Không thấy ${dir}/script.json`);
  return path.resolve(dir);
}

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The folder id of a character from whatever the user called it: the id (`be-heo`), the name (`Bé Heo`), or any of
 * the `aliases` in character.mjs ("nữ", "nam"…), ignoring accents and case. null when nothing matches.
 */
export async function resolveCharacterId(input) {
  if (!input || !existsSync(P.characters)) return null;
  if (existsSync(path.join(P.characters, input, 'character.mjs'))) return input;
  const want = plain(input);
  for (const dir of readdirSync(P.characters)) {
    const file = path.join(P.characters, dir, 'character.mjs');
    if (!existsSync(file)) continue;
    const {default: c} = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
    if ([dir, c.id, c.name, ...(c.aliases ?? [])].some((n) => plain(n) === want)) return dir;
  }
  return null;
}

export async function loadCharacter(input) {
  const id = await resolveCharacterId(input);
  if (!id) throw new Error(`Không có nhân vật "${input}" (characters/${input}/character.mjs)`);
  const file = path.join(P.characters, id, 'character.mjs');
  const {default: c} = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
  const portrait = ['portrait.jpg', 'portrait.png', 'portrait.jpeg', 'portrait.webp'].map((f) => path.join(P.characters, id, f)).find(existsSync);
  return {...c, id, portrait};
}

/** Product-only styles (e.g. 'tvc'): no character in frame, no portrait sent to Flow, no outfit concept. */
export const isProductOnly = (spec) => (config.productOnlyStyles ?? []).includes(spec?.style);

/**
 * Who is in the frame (creative-catalog PRESENTERS): script.json `presenter`, else the channel's
 * character (older scripts). Product-only styles ignore it (nobody is in the frame at all).
 */
export const presenterOf = (spec) => (PRESENTERS[spec?.presenter] ? spec.presenter : 'character');

/** Hands / faceless / product presenters: nobody speaks on screen, SaydiVoice narrates, no portrait is sent. */
export const isFaceless = (spec) => !isProductOnly(spec) && FACELESS_PRESENTERS.includes(presenterOf(spec));

/** A one-time guest (no portrait): the description of script.json `guest`, string or {gender, age, look, outfit}. */
export function guestDescription(guest) {
  if (!guest) return '';
  if (typeof guest === 'string') return guest.trim();
  const bits = [guest.gender, guest.age ? `khoảng ${guest.age} tuổi` : '', guest.look, guest.outfit ? `mặc ${guest.outfit}` : '', guest.hair ? `tóc ${guest.hair}` : ''];
  return bits.map((b) => String(b ?? '').trim()).filter(Boolean).join(', ');
}

/** Speech region line for the voice of the person speaking (character.dialect, or guest.dialect, default 'nam' for guests). */
export function dialectLineOf(spec, character) {
  const key = character?.dialect ?? (presenterOf(spec) === 'guest' ? spec.guest?.dialect ?? 'nam' : null);
  return DIALECTS[key] ?? '';
}

/** How the person speaks: the character's delivery profile named by script.json `voice`, else the character's `delivery`. */
export function deliveryOf(spec, character) {
  const profile = spec?.voice && character?.deliveryProfiles?.[spec.voice];
  return (typeof profile === 'string' ? profile : profile?.describe) || character?.delivery || '';
}

/** Camera style `describe` of this video (script.json `cameraStyle`), else the default of a person filming themselves. */
export const cameraStyleOf = (spec) =>
  (CAMERA_STYLES[spec?.cameraStyle] ?? CAMERA_STYLES[DEFAULT_CAMERA_BY_PRESENTER[presenterOf(spec)]] ?? CAMERA_STYLES[DEFAULT_CAMERA_STYLE]).describe;

/** Who the clip of a faceless presenter shows (goes to the prompt in place of the character lines). */
export function presenceLineOf(spec) {
  const who = presenterOf(spec);
  if (who === 'hands') return 'Chỉ thấy đôi tay (góc nhìn ngôi thứ nhất), không thấy mặt ai, tay đủ 5 ngón tự nhiên.';
  if (who === 'faceless') {
    const outfit = typeof spec.faceless === 'string' ? spec.faceless : spec.faceless?.outfit;
    return `Một người không lộ mặt${outfit ? `, mặc ${outfit}` : ''}: chỉ thấy từ cổ trở xuống hoặc từ phía sau, tuyệt đối không thấy khuôn mặt.`;
  }
  return 'Không có người trong khung hình; đôi tay chỉ thoáng qua khi cần thao tác, không thấy mặt ai.';
}

export async function loadVideo(arg) {
  const dir = resolveVideoDir(arg);
  const spec = readJson(path.join(dir, 'script.json'));
  const product = spec.product ? getProduct(spec.product) : null;
  const character = spec.character && !isProductOnly(spec) && presenterOf(spec) === 'character' ? await loadCharacter(spec.character) : null;
  // Prefer an explicit clean product reference over raw 01.webp (which often has shop promo text/badges).
  const pDir = product ? productDir(product.slug) : '';
  const explicitImg = spec.productImage
    ? [path.resolve(ROOT_OR_DIR(pDir), spec.productImage), path.resolve(dir, spec.productImage)].find(existsSync)
    : product?.refImage && existsSync(path.resolve(pDir, product.refImage))
      ? path.resolve(pDir, product.refImage)
      : null;
  const productImage = explicitImg ?? (product ? cleanPhotos(product.slug)[0]?.path ?? productImages(product)[0] ?? null : null);
  const look = lookOf(spec, character);
  const outfitImage = approvedOutfit(dir) ?? (character && spec.concept ? approvedWardrobe(character.id, spec.concept, look.outfit) : null);
  return {
    dir,
    slug: path.basename(dir),
    spec,
    product,
    productImage,
    character,
    researchFile: product ? path.join(pDir, 'research.md') : null,
    // Approved clean outfit picture (outfit.mjs or character wardrobe), sent with every clip; null when none.
    outfitImage,
  };
}

const ROOT_OR_DIR = (pDir) => pDir || process.cwd();

/** A per-style option of config.styleOptions (e.g. chot_don: clipSeconds, subtitles, ctaArrow…), else `fallback`. */
export const styleOption = (spec, key, fallback = undefined) => config.styleOptions?.[spec?.style]?.[key] ?? fallback;

/** Burned-in subtitles: script.json `subtitles`, else the style's option, else assemble.subtitles. */
export const subtitlesOn = (spec) => spec.subtitles ?? styleOption(spec, 'subtitles', config.assemble.subtitles);

/** Cart arrow while the CTA is spoken: script.json `ctaArrow`, else the style's option, else assemble.ctaArrow.enabled. */
export const ctaArrowOn = (spec) => Boolean(spec.ctaArrow ?? styleOption(spec, 'ctaArrow', config.assemble.ctaArrow?.enabled ?? false));

/** Cut the silence at the start/end of each clip, timed by the speech check. */
export const trimsToSpeech = (spec) => Boolean(styleOption(spec, 'trimToSpeech', false));

const num = (v) => (v == null || v === '' ? null : Number(v));

/** Kind of a B-roll source clip (tvc.mjs --kind). HANDS_KINDS show hands / blurred people. */
export const BROLL_KINDS = {
  hero: 'sản phẩm một mình, ánh sáng và chuyển động máy quay (không người, không tay)',
  'hero-khong-gian': 'sản phẩm xoay chậm lơ lửng giữa nền tối như không gian, có đốm sáng li ti, không người, không tay',
  macro: 'cận cảnh macro từng chi tiết của sản phẩm (nút, khe, ống kính, đường may, bề mặt), máy lướt chậm, không người, không tay',
  'dong-goi': 'tay đeo găng đặt sản phẩm vào hộp carton, gấp nắp hộp',
  'cam-sat': 'bàn tay cầm sản phẩm đưa sát máy quay, nhãn sản phẩm rõ nét',
  'day-chuyen': 'băng chuyền / kệ kho xếp nhiều sản phẩm, nhân viên mờ ở hậu cảnh',
  'ung-dung': 'sản phẩm đang được dùng đúng công dụng trong nhà thật (chỉ thấy tay hoặc người mờ, không thấy rõ mặt)',
};
export const HANDS_KINDS = new Set(['dong-goi', 'cam-sat', 'day-chuyen', 'ung-dung']);

/**
 * Looks of a sales-host video (style chot_don), rotated across videos so a batch does not look
 * like one template: pose, host role (picks the outfit concept) and opening shot. The setting and
 * hook formula are the other two of the five axes lint compares (variety.mjs).
 */
export const SALES_AXES = {
  pose: {
    dung: 'Nhân vật đứng, khung hình từ đầu gối trở lên, cầm sản phẩm ngang ngực.',
    'ngoi-ban': 'Nhân vật ngồi sau một chiếc bàn, trước mặt xếp ngay ngắn nhiều hộp / sản phẩm giống hệt sản phẩm tham chiếu, cầm một chiếc lên giới thiệu.',
  },
  persona: {
    'nguoi-mau': 'người mẫu chốt đơn, trang phục ôm dáng nổi bật',
    'nhan-vien': 'nhân viên kho / xưởng, áo sơ mi trắng gọn gàng (không thẻ tên, không bảng tên, không logo)',
    'chu-shop': 'chủ shop thân thiện, trang phục thường ngày trẻ trung',
  },
  opening: {
    'trung-canh': '',
    'can-sat': '2–3 giây đầu: cận mặt nhân vật, nhân vật đưa sản phẩm sát ống kính cho thấy rõ chi tiết, rồi máy lùi dần ra trung cảnh.',
  },
};

/**
 * Footage pasted over the picture of a character video while the character's voice keeps running:
 * script.json `tvcInserts` [{…}] (several cuts, style chot_don), or the older single `tvcInsert` {…}.
 * Each cut:
 *   on        phrase of the dialogue the cut should cover: its real timing is read from `words`
 *             (audio/dialogue.json, written by dialogue.mjs once the clips exist)
 *   at        second where the cut starts; used when `on` is absent or cannot be timed yet
 *   duration  seconds; default = length of the `on` phrase kept within 2–4 s, else 3
 *   file      source clip, relative to the product folder (default tvc/clip-1.mp4: a product-only
 *             clip kept with the product, because video folders are deleted after posting)
 *   from      second where the cut starts in the source clip
 *   image     a clean product photo instead of a clip (relative to the product folder, e.g.
 *             images/clean-01.jpg): shown with a slow move, `zoom` in | out | left | right
 * Returns [] when unset; `at` is null when only `on` is given and it has no timing yet.
 */
export function tvcInsertsOf(video, words = null) {
  const {spec} = video;
  const list = Array.isArray(spec.tvcInserts) ? spec.tvcInserts : spec.tvcInsert ? [spec.tvcInsert] : [];
  if (!spec.product) return [];
  return list.filter(Boolean).map((t, index) => {
    let at = num(t.at);
    let duration = num(t.duration);
    const heard = t.on && words ? phraseTiming(t.on, words) : null;
    if (heard) {
      // Cut a breath before the first word and after the last one, so the cuts fall in the pauses.
      at = Number(Math.max(0, heard.start - 0.1).toFixed(2));
      duration ??= Number(Math.min(4, Math.max(2, heard.end + 0.1 - at)).toFixed(2));
    }
    const image = t.image ? path.resolve(productDir(spec.product), t.image) : null;
    return {
      index,
      source: image ? 'image' : 'clip',
      file: image ? null : path.resolve(productDir(spec.product), t.file ?? 'tvc/clip-1.mp4'),
      image,
      zoom: image ? (['in', 'out', 'left', 'right'].includes(t.zoom) ? t.zoom : 'in') : null,
      on: t.on ?? null,
      durationSet: num(t.duration) != null, // false: the length follows the phrase and may shrink to fit the source clip
      timedBySpeech: Boolean(heard),
      at,
      duration: duration ?? 3,
      from: image ? 0 : num(t.from) ?? 0,
    };
  });
}

/** The first cut of tvcInsertsOf (the single `tvcInsert` of older scripts). */
export const tvcInsertOf = (video, words = null) => tvcInsertsOf(video, words)[0] ?? null;

/** Whether this video's narration comes from SaydiVoice (vs. the character speaking inside the Flow clip). */
export const usesVoiceover = (spec) => spec.voiceover?.enabled ?? (voiceConfig.voiceoverStyles.includes(spec.style) || PRESENTERS[presenterOf(spec)].voiceover);

export const FLOW_MODEL_KEYS = Object.freeze(['veo-fast', 'veo-lite', 'omni', 'keep']);

/** Normalizes user/CLI/Telegram model names into canonical Flow model keys ('veo-fast' | 'veo-lite' | 'omni' | 'keep'). */
export function normalizeFlowModel(input) {
  if (input == null || input === '') return null;
  const s = String(input).trim().toLowerCase().replace(/[\s_-]+/g, '-');
  if (['veo', 'veo3', 'veo-3', 'veo3.1', 'veo-3.1', 'veo-fast', 'veofast', 'veo-3.1-fast', 'veo3.1-fast', 'fast'].includes(s)) return 'veo-fast';
  if (['veo-lite', 'veolite', 'veo-3.1-lite', 'veo3.1-lite', 'lite'].includes(s)) return 'veo-lite';
  if (['omni', 'omni-1.2', 'omni-1.2-flash', 'omni-flash'].includes(s)) return 'omni';
  if (s === 'keep') return 'keep';
  return null;
}

/** Flow model used for this video: script.json `flowModel`, else config.flow.model ('omni'). */
export function flowModelOf(spec) {
  return normalizeFlowModel(spec?.flowModel) ?? normalizeFlowModel(config.flow?.model) ?? 'omni';
}

/** Preset metadata for a Flow model ('veo-fast' | 'veo-lite' | 'omni'). */
export function flowModelConfig(specOrModel) {
  const key = typeof specOrModel === 'string' ? normalizeFlowModel(specOrModel) ?? 'omni' : flowModelOf(specOrModel);
  const preset = config.flow?.models?.[key];
  if (preset) return {key, ...preset};
  return {
    key,
    label: key === 'omni' ? 'Omni 1.2 Flash' : key,
    inputMode: 'ingredients',
    clipSeconds: config.clipSeconds ?? 15,
    durations: config.durations ?? [15, 30],
    duration: config.duration ?? 15,
    creditsPerClip: config.flow?.creditsPerClip ?? 60,
    fixedDuration: false,
  };
}

/** Flow reference input mode: 'frames' (Khung hình Start/End) or 'ingredients' (Thành phần). */
export function flowInputModeOf(spec) {
  const raw = String(spec?.flowMode ?? '').trim().toLowerCase();
  if (['frames', 'frame', 'khung-hinh', 'khung_hinh', 'khunghinh'].includes(raw)) return 'frames';
  if (['ingredients', 'ingredient', 'thanh-phan', 'thanh_phan', 'thanhphan'].includes(raw)) return 'ingredients';
  return flowModelConfig(spec).inputMode ?? 'ingredients';
}

/**
 * Length of each clip: a TVC source draft is one clip of its own (short) duration; fixed-duration
 * Flow models (Veo 3.1 Fast / Lite) always output 8 s clips; Muse always outputs 10 s clips; some
 * styles use shorter Omni clips (styleOptions.clipSeconds, e.g. chot_don: 10 s).
 */
export function clipSecondsOf(spec) {
  if (spec?.purpose === 'tvc-source' && Number(spec.duration) > 0) return Number(spec.duration);
  if (providerOf(spec) === 'muse') return styleOption(spec, 'clipSeconds', config.muse?.clipSeconds ?? 10);
  const model = flowModelConfig(spec);
  if (model.fixedDuration) return model.clipSeconds;
  return styleOption(spec, 'clipSeconds', model.clipSeconds ?? config.clipSeconds);
}

/**
 * Where this video's clips are made: script.json `provider`, else 'flow' for product-only / TVC source
 * clips (Muse only handles talking-character clips), else config.provider ('flow' | 'muse').
 */
export const providerOf = (spec) =>
  spec?.provider ?? (isProductOnly(spec) || isFaceless(spec) || spec?.purpose === 'tvc-source' ? 'flow' : config.provider ?? 'flow');

/** Video lengths allowed for the video's provider (and Flow model), and the default one. */
export function durationsOf(spec) {
  if (providerOf(spec) === 'muse') return config.muse?.durations ?? [10, 20, 30];
  return flowModelConfig(spec).durations ?? config.durations;
}
export function defaultDurationOf(spec) {
  if (providerOf(spec) === 'muse') return config.muse?.duration ?? 30;
  return flowModelConfig(spec).duration ?? config.duration;
}

export const clipCount = (spec) => Math.max(1, Math.round((spec.duration ?? defaultDurationOf(spec)) / clipSecondsOf(spec)));

const markerRe = /\[[^\]]+\]/g;
/** Spoken text, in order: voiceover segments (SFX markers removed) or the clips' dialogue. */
export function spokenLines(spec) {
  if (usesVoiceover(spec)) return (spec.voiceover?.segments ?? []).map((s) => s.replace(markerRe, '').trim()).filter(Boolean);
  return (spec.clips ?? []).map((c) => (c.dialogue ?? '').trim()).filter(Boolean);
}

/**
 * What stays in the video of a clip's dialogue: with `endAfter`, the lines after that phrase are cut
 * at assembly (they are still spoken in the Flow clip). null when endAfter is not in the dialogue.
 */
export function keptDialogue(clip) {
  const text = (clip?.dialogue ?? '').trim();
  if (!clip?.endAfter) return text;
  const at = text.toLowerCase().indexOf(clip.endAfter.trim().toLowerCase());
  return at < 0 ? null : text.slice(0, at + clip.endAfter.trim().length);
}

export const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;

/**
 * What the character wears in this video: the chosen concept of character.concepts (outfit + hair +
 * makeup), with `spec.outfit` replacing only the clothes (e.g. wearing the product itself).
 */
export function lookOf(spec, character) {
  const concept = spec.concept ? character?.concepts?.[spec.concept] : null;
  return {
    outfit: spec.outfit?.trim() || concept?.outfit || '',
    hair: spec.hair?.trim() || concept?.hair || '',
    makeup: concept?.makeup ?? '',
  };
}

function characterLine(character) {
  if (!character) return '';
  const traits = character.personality?.length ? `; tính cách ${character.personality.slice(0, 3).join(', ')}` : '';
  const body = character.body ? ` ${character.body.trim().replace(/\.?$/, '.')}` : '';
  return `${character.appearance.trim().replace(/\.?$/, '.')}${body} Nghề nghiệp: ${character.job}${traits}.`;
}

function render(template, vars) {
  return template
    .replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, key, body) => (vars[key] ? body : ''))
    .replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
}

/**
 * Builds the Google Flow prompt of every clip from templates/flow-prompt.md, or from
 * templates/flow-prompt-product.md (no character lines, its own CORE RULES) for product-only styles.
 */
/** The prompt of every clip for the video's provider (Flow: templates/flow-prompt.md; Muse: the same brief wrapped for a chat agent). */
export function buildPrompts(video) {
  const prompts = buildFlowPrompts(video);
  if (providerOf(video.spec) !== 'muse') return prompts;
  const {spec, character} = video;
  const base = {portrait: isProductOnly(spec) ? null : character?.portrait, product: video.productImage, outfit: video.outfitImage};
  const guest = presenterOf(spec) === 'guest' ? spec.guest : null;
  // Clips after the first also get the last frame of the clip before them (renderVideoMuse attaches the real file).
  return prompts.map((p, i) => museWrap(p, {
    seconds: clipSecondsOf(spec),
    attachments: museAttachments({...base, previous: i > 0 ? 'khung-hinh-cuoi-clip-truoc' : null}),
    talking: !usesVoiceover(spec),
    gender: character?.gender ?? guest?.gender,
    characterName: character?.name,
    faceLock: character?.faceLock ?? '',
    voiceStyle: character?.voiceStyle ?? guest?.voice,
    delivery: deliveryOf(spec, character),
    cameraStyle: cameraStyleOf(spec),
    guest: guestDescription(guest),
    dialect: dialectLineOf(spec, character),
    index: i + 1,
    total: prompts.length,
  }));
}

/**
 * Builds the 9:16 Nano Banana Start Frame prompt for Flow "Khung hình" (Frames) mode:
 * locks the character's exact face + outfit + exact product + setting into Frame 0 (0 credits),
 * so Veo 3.1 animates smoothly from it and Clip 2+ chains seamlessly from the previous last frame.
 */
export function buildStartFramePrompt(video) {
  const {spec, character} = video;
  const clip1 = spec.clips?.[0] ?? {};
  const productVisual = spec.productVisual ?? video.product?.visual ?? video.product?.title ?? 'sản phẩm';
  if (isProductOnly(spec)) {
    return [
      'Ảnh khung hình mở đầu video quảng cáo sản phẩm dọc 9:16, ảnh chụp camera thật sắc nét 4K.',
      `Sản phẩm chính (giữ giống hệt 100% ảnh sản phẩm tham chiếu về hình dáng, tỉ lệ, màu sắc, chất liệu và nhãn): ${productVisual}.`,
      `Bối cảnh & ánh sáng: ${clip1.setting ?? ''}.`,
      `Khung hình mở đầu: ${clip1.hook || clip1.scene || ''}.`,
      'Không có người, không có chữ, không có giá tiền, không có nhãn giá, không có icon hay watermark.',
    ].filter(Boolean).join(' ');
  }
  if (isFaceless(spec)) {
    return [
      'Ảnh khung hình mở đầu video review dọc 9:16, chụp như quay bằng điện thoại, sắc nét tự nhiên, ánh sáng cửa sổ hoặc đèn phòng bình thường.',
      `Sản phẩm chính (giữ giống hệt 100% ảnh sản phẩm tham chiếu về hình dáng, tỉ lệ, màu sắc, chất liệu và nhãn): ${productVisual}.`,
      presenceLineOf(spec),
      `Bối cảnh nhà thật, đồ đạc đời thường: ${clip1.setting ?? ''}.`,
      `Khoảnh khắc mở đầu: ${clip1.hook || clip1.scene || ''}.`,
      'TUYỆT ĐỐI không thấy khuôn mặt ai, không có chữ, không có giá tiền, không có nhãn giá, không có icon hay watermark trên ảnh.',
    ].filter(Boolean).join(' ');
  }
  const guest = presenterOf(spec) === 'guest' ? guestDescription(spec.guest) : '';
  const look = lookOf(spec, character);
  const outfitLine = video.outfitImage
    ? `mặc đúng bộ trang phục trong ảnh tham chiếu bộ đồ kèm theo (${look.outfit})`
    : look.outfit;
  return [
    'Ảnh khung hình mở đầu (Scroll-Stopping Opening Frame) cho video review dọc 9:16, chụp như quay bằng điện thoại, sắc nét tự nhiên, ánh sáng cửa sổ hoặc đèn phòng bình thường.',
    guest
      ? `Người trong khung hình (một người thường, không phải người nổi tiếng): ${guest}.`
      : `Nhân vật (giữ khuôn mặt, độ tuổi, kiểu tóc và phụ kiện kính giống hệt 100% ảnh chân dung tham chiếu): ${characterLine(character)} ${character?.faceLock ?? ''}`.trim(),
    outfitLine ? `Trang phục: ${outfitLine}.` : '',
    look.hair ? `Kiểu tóc: ${look.hair}.` : '',
    'Bố cục khung hình mở đầu BẮT BUỘC: khung trung cận (medium close-up) từ ngang eo/ngực trên đến đỉnh đầu, chừa thoáng khoảng không phía trên đỉnh đầu (~16% khung) để không bao giờ bị cắt trán; nhân vật NHÌN THẲNG TRỰC TIẾP VÀO ỐNG KÍNH (direct eye contact, TUYỆT ĐỐI không cúi mặt hay nhìn xuống kệ/bàn), gương mặt tươi tắn tự nhiên đầy tò mò, môi mỉm cười nhẹ vừa phải (không há miệng to, không trợn mắt).',
    `Sản phẩm là tâm điểm ngay giây đầu: nhân vật nâng rõ sản phẩm ở vùng ngang ngực đưa hơi tiến gần ống kính cho thấy to rõ chi tiết, ánh sáng bắt đẹp vào bề mặt sản phẩm (giữ giống hệt 100% ảnh sản phẩm tham chiếu về hình dáng, màu sắc, tỉ lệ, chi tiết; tay cầm tự nhiên đủ 5 ngón, không để sản phẩm bé tẹo ở góc thấp): ${productVisual}.`,
    `Bối cảnh nhà hoặc nơi ở thật: ${[SALES_AXES.pose[spec.pose] ?? '', clip1.setting ?? ''].filter(Boolean).join(' ')}.`,
    `Khoảnh khắc mở đầu: ${clip1.hook || clip1.scene || 'nhân vật nhìn thẳng ống kính mỉm cười tươi tắn, giơ rõ sản phẩm trước ngực sẵn sàng kiểm chứng'}.`,
    'TUYỆT ĐỐI không có chữ, không có phụ đề, không có giá tiền, không có nhãn giá, không có icon giỏ hàng, không có logo hay watermark trên ảnh.',
  ].filter(Boolean).join(' ');
}

function buildFlowPrompts(video) {
  const {spec, character} = video;
  const productOnly = isProductOnly(spec);
  const faceless = isFaceless(spec);
  const guestMode = !productOnly && !faceless && presenterOf(spec) === 'guest';
  const templateName = productOnly ? 'flow-prompt-product.md' : faceless ? 'flow-prompt-faceless.md' : guestMode ? 'flow-prompt-guest.md' : 'flow-prompt.md';
  const template = readFileSync(path.join(P.templates, templateName), 'utf8');
  const voiceover = usesVoiceover(spec);
  const dialect = dialectLineOf(spec, character);
  const profile = spec.voice ? deliveryOf(spec, character) : '';
  // Only an explicit cameraStyle (or a faceless presenter) adds the "Kiểu quay" line, so older prompts stay as they were.
  const cameraLine = spec.cameraStyle || faceless ? cameraStyleOf(spec) : '';
  // A B-roll source clip with hands / blurred people (tvc.mjs --kind) has its own rules.
  const broll = productOnly && HANDS_KINDS.has(spec.kind);
  const coreRules = ((broll && rules.coreRulesBroll) || (productOnly && rules.coreRulesProductOnly) || (faceless && rules.coreRulesFaceless) || rules.coreRules).map((r, i) => `${i + 1}. ${r}`).join('\n');
  // Sales-host style: talks from the first frame, fast and without pauses, like a livestream seller.
  const fastTalk = styleOption(spec, 'fastTalk', false);
  const total = spec.clips.length;
  const framesMode = providerOf(spec) === 'flow' && flowInputModeOf(spec) === 'frames';
  const sameAsBefore = productOnly || faceless ? 'cùng sản phẩm, cùng bối cảnh và ánh sáng' : guestMode ? 'cùng người đó, cùng trang phục và kiểu tóc, cùng bối cảnh và ánh sáng' : 'cùng nhân vật, cùng trang phục và kiểu tóc, cùng bối cảnh và ánh sáng';
  return spec.clips.map((clip, i) => {
    const dialogue = productOnly
      ? 'Không có lời thoại, không có giọng nói (giọng đọc được lồng sau). Chỉ có tiếng động tự nhiên của cảnh.'
      : voiceover
        ? faceless
          ? 'Không ai nói trong clip (giọng đọc được lồng sau). Chỉ có tiếng thao tác thật và âm thanh tự nhiên của căn phòng.'
          : 'Nhân vật không nói, không nhép miệng (giọng đọc được lồng sau). Chỉ có âm thanh môi trường tự nhiên của hành động.'
        : clip.dialogue
          ? // Without the closing instruction Flow keeps the mouth busy once the lines run out: it
            // repeats earlier words as garbled speech until the clip ends.
            fastTalk
            ? `Nhân vật nói bằng tiếng Việt${dialect ? `, ${dialect}` : ''}, giọng chốt đơn livestream: nhanh, vui vẻ hào hứng, rõ chữ, đáng tin: "${clip.dialogue.trim()}" Bắt đầu nói ngay từ khung hình đầu tiên, nói liền mạch không ngập ngừng, khẩu hình nói tự nhiên vừa tầm (TUYỆT ĐỐI không há miệng quá to, không trợn mắt, không chu môi lố), chỉ nói đúng lời thoại này một lần; không lặp lại, không nói thêm câu nào khác; nói hết thì khép môi mỉm cười nhẹ thân thiện, mắt giữ vững nhìn máy, rồi gật nhẹ hoặc nhướn mày hoặc đưa sản phẩm lại gần máy, không phát ra tiếng cười thừa.`
            : `Nhân vật nói bằng tiếng Việt${dialect ? `, ${dialect}` : ''} (${[character?.speakingStyle ?? 'nhanh gọn, vui vẻ, chân thật', profile].filter(Boolean).join('; ')}): "${clip.dialogue.trim()}" Bắt đầu nói ngay từ khung hình đầu tiên với nhịp gọn, tự nhiên như đang trò chuyện gần gũi với bạn thân, khẩu hình nói vừa tầm mềm mại (TUYỆT ĐỐI không há miệng quá to, không trợn mắt, không chu môi hay biểu cảm cường điệu lố), nhấn nhẹ vào chi tiết thật của sản phẩm; chỉ nói đúng lời thoại này một lần, không ngân nga rề rà, không lặp lại, không nói thêm câu nào khác; nói hết thì khép môi mỉm cười nhẹ thân thiện, mắt nhìn thẳng máy, rồi gật nhẹ hoặc nhướn mày hoặc đưa sản phẩm lại gần máy, không phát ra tiếng cười thừa.`
          : 'Không có lời thoại. Chỉ có âm thanh môi trường tự nhiên.';
    const frameContinuity = framesMode
      ? i === 0
        ? `Chuyển động tự nhiên ngay từ 0.0 giây từ khung hình đầu (Start Frame) kèm theo: giữ nguyên 100% ${faceless ? 'sản phẩm, đôi tay' : 'khuôn mặt, trang phục, sản phẩm'} và bối cảnh; một cú quay liền, mở đầu rõ sản phẩm rồi thao tác thật với sản phẩm bằng đôi tay (không đứng im một tư thế, không cắt cảnh).`
        : `Đây là clip ${i + 1}/${total}, chuyển động nối tiếp liền mạch ngay từ khung hình cuối của clip trước (Start Frame kèm theo): ${sameAsBefore}. Tiếp tục một cú quay liền: thao tác tay thật lên sản phẩm (đưa sát cho thấy chi tiết, xoay, thử rồi chốt gọn), KHÔNG đứng im một tư thế suốt clip.`
      : total > 1 && i > 0
        ? `Đây là clip ${i + 1}/${total}, nối tiếp liền mạch clip trước: ${sameAsBefore}.`
        : '';
    return render(template, {
      continuity: frameContinuity,
      intro: broll
        ? `Cảnh quay sản phẩm (B-roll): ${BROLL_KINDS[spec.kind] ?? spec.kind}. Chỉ thấy bàn tay và người mờ ở hậu cảnh, không thấy rõ mặt ai.`
        : spec.kind && spec.kind !== 'hero'
          ? `Quảng cáo sản phẩm, không có người: ${BROLL_KINDS[spec.kind] ?? spec.kind}.`
          : 'Quảng cáo sản phẩm, không có người.',
      character: characterLine(character),
      guest: guestDescription(spec.guest),
      presence_line: presenceLineOf(spec),
      camera_style: cameraLine,
      face_lock: character?.faceLock ?? '',
      ...((look) => (video.outfitImage
        // The outfit picture fixes colours and details; the words only name the pieces.
        ? {...look, outfit: `mặc đúng bộ trang phục trong ảnh tham chiếu bộ đồ kèm theo (giữ nguyên màu sắc, chất liệu, kiểu dáng và chi tiết của từng món): ${look.outfit}`}
        : look))(lookOf(spec, character)),
      // The character's presence line describes a standing pose; a seated host (pose ngoi-ban) would get
      // two contradicting instructions, so the posture words follow the pose.
      presence: spec.pose === 'ngoi-ban' ? (character?.presence ?? '').replace(/dáng đứng/g, 'dáng ngồi') : character?.presence ?? '',
      product_visual: spec.productVisual ?? video.product?.visual ?? video.product?.title ?? 'sản phẩm',
      // chot_don: the opening shot (can-sat) belongs to clip 1, the pose to every clip.
      hook: i === 0 ? [clip.hook, SALES_AXES.opening[spec.opening] ?? ''].filter(Boolean).join(' ') : '',
      scene: clip.scene,
      action: clip.action,
      setting: [SALES_AXES.pose[spec.pose] ?? '', clip.setting].filter(Boolean).join(' '),
      camera: clip.camera ?? '',
      dialogue,
      core_rules: coreRules,
    }).trim();
  });
}
