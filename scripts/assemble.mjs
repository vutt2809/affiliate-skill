// Ghép video hoàn chỉnh từ các clip Flow: nối clip, trộn giọng/nhạc, phụ đề, logo, ảnh bìa, ảnh soát.
//
//   node scripts/assemble.mjs <video>
//       clips/clip-N.mp4 (+ audio/voice.mp3) → video.mp4 (logo kênh đè logo Gemini), render.json,
//       thumbnail.jpg (khung hình + ảnh và tên sản phẩm + logo nhỏ, không tiêu đề; màu tự xoay vòng để khác các
//       video gần đây; chọn tay bằng thumbnail.layout / thumbnail.palette), check.jpg, caption.txt
//   node scripts/assemble.mjs <video> --thumbnail-only [--new-look]
//       chỉ vẽ lại ảnh bìa và caption.txt (không ghép lại video), giữ mẫu đã dùng;
//       --new-look: chọn lại mẫu/màu khác
import {existsSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import {renderCaptionImages, renderHookBanner, timeChunks} from './lib/captions.mjs';
import {duration, ffmpeg, probe} from './lib/media.mjs';
import {cleanPhotos, imageSize, isPortrait} from './lib/product-images.mjs';
import {productDir, productImages} from './lib/products.mjs';
import {AUTO_LAYOUTS, LAYOUTS, pickLook} from './lib/thumbnail-layouts.mjs';
import {formatPrice, productFullName, renderThumbnail} from './lib/thumbnail.mjs';
import {ROOT, expandHome, main, readJson, runDir, writeJson} from './lib/util.mjs';
import {phraseTiming, readDialogue} from './lib/speech.mjs';
import {recordUse} from './lib/tvc.mjs';
import {recentLooks} from './lib/variety.mjs';
import rules from '../rules.config.mjs';
import {renderCtaImages, renderProductSpotlight} from './lib/cta-overlay.mjs';
import {renderSfxTrack} from './lib/sfx.mjs';
import {ctaWindows, fitInserts, trimPlan} from './lib/timeline.mjs';
import {clipCount, clipSecondsOf, ctaArrowOn, isFaceless, isProductOnly, loadVideo, providerOf, styleOption, subtitlesOn, trimsToSpeech, tvcInsertsOf, usesVoiceover} from './lib/video.mjs';

const MUSIC_BY_STYLE = {
  motion: ['funny', 'upbeat'], hai_huoc: ['funny'], drama: ['mystery', 'epic'], cinematic: ['epic', 'chill'],
  cam_xuc: ['sad', 'chill'], lifestyle: ['chill', 'upbeat'], pov: ['upbeat', 'chill'], tvc: ['epic', 'chill'], chot_don: ['upbeat'],
};

function pickMusic(spec, seed) {
  const dir = config.assemble.musicDir ? path.resolve(ROOT, expandHome(config.assemble.musicDir)) : '';
  if (!dir || !existsSync(dir) || spec.music === false || spec.music === 'none') return null;
  const moods = spec.music ? [spec.music] : MUSIC_BY_STYLE[spec.style] ?? ['upbeat'];
  const files = readdirSync(dir).filter((f) => f.endsWith('.mp3') && moods.some((m) => f.startsWith(`${m}-`))).sort();
  if (!files.length) return null;
  const file = files[seed % files.length];
  const credits = readJson(path.join(dir, 'credits.json'), {});
  return {file: path.join(dir, file), credit: credits[file] ?? null};
}

/**
 * Logo placed over the Gemini sparkle Flow stamps on every clip. Each character brings its own (`logo` in
 * character.mjs: a path, or {file, size, x, y}); config.assemble.logo is the default for videos without a
 * character or a character without a logo, and gives the size / position the character's logo does not set.
 */
export function channelLogo(character = null) {
  const own = character?.logo;
  const logo = {...(config.assemble.logo ?? {}), ...(typeof own === 'string' ? {file: own} : own ?? {})};
  if (!logo?.file) return null;
  const file = path.resolve(ROOT, expandHome(logo.file));
  if (!existsSync(file)) throw new Error(`Không thấy logo ${logo.file} (${own ? `characters/${character.id}/character.mjs` : 'assemble.logo trong affiliate.config.mjs'})`);
  // x, y are the CENTRE (where the sparkle is); the video overlay and the cover both convert to top-left.
  return {file, size: logo.size ?? 240, x: logo.x ?? 900, y: logo.y ?? 1740};
}

/**
 * Text of caption.txt (what publish.mjs posts, minus the per-platform link and music credit).
 * Short on purpose: the caption line, then the product's full name. No title (it is the YouTube
 * title and the cover already carried it) and no hashtags unless the script has them.
 */
export function captionText(spec, product) {
  const name = productFullName(product);
  return [spec.caption, name ? `🛍️ Sản phẩm: ${name}` : '', (spec.hashtags ?? []).join(' ')].filter(Boolean).join('\n\n');
}

/** One frame at `at` seconds of the video (clips are clipSeconds long each), scaled to the cover size. */
async function grabFrame(clipFiles, at, out, len = config.clipSeconds) {
  const {width: W, height: H} = config.output;
  const vf = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
  const i = Math.min(clipFiles.length - 1, Math.floor(at / len));
  await ffmpeg(['-ss', String(Math.max(0, at - i * len)), '-i', clipFiles[i], '-frames:v', '1', '-vf', vf, out], {label: 'khung ảnh bìa'});
  return out;
}

/** Photo of the product on the cover: script thumbnail.productImage, else cardImage, else a clean photo, else the first image. */
function coverPhoto(product, specThumb = {}, videoDir = '') {
  const dir = product ? productDir(product.slug) : '';
  if (specThumb?.productImage) {
    const custom = [
      path.resolve(ROOT, specThumb.productImage),
      dir ? path.resolve(dir, specThumb.productImage) : '',
      videoDir ? path.resolve(videoDir, specThumb.productImage) : '',
    ].find((p) => p && existsSync(p));
    if (custom) return custom;
  }
  if (!product) return null;
  if (product.cardImage && existsSync(path.join(dir, product.cardImage))) return path.join(dir, product.cardImage);
  // A packshot reads better on the small card than a portrait scene image.
  const clean = cleanPhotos(product.slug);
  return (clean.find((p) => !isPortrait(imageSize(p.path))) ?? clean[0])?.path ?? productImages(product)[0] ?? null;
}

/** Cover layout + palette: script.json, else the one already used for this video, else rotated (thumbnail-layouts.mjs). */
function coverLook(video, {fresh = false} = {}) {
  const t = video.spec.thumbnail ?? {};
  const cfg = config.assemble.thumbnail ?? {};
  return pickLook({
    requested: {layout: t.layout, palette: t.palette ?? t.theme},
    previous: readJson(path.join(video.dir, 'render.json'))?.thumbnail ?? null,
    recent: recentLooks({exclude: video.slug, limit: 6}),
    seed: [...video.slug].reduce((s, c) => s + c.charCodeAt(0), 0),
    // A speech bubble needs someone to speak: not for product-only videos.
    rotation: isProductOnly(video.spec) || isFaceless(video.spec) ? (cfg.layouts ?? AUTO_LAYOUTS).filter((k) => k !== 'bong-thoai') : cfg.layouts,
    avoid: cfg.avoidRecent,
    fresh,
  });
}

/**
 * thumbnail.jpg: a sharp, representative frame (script.json thumbnail.at, else ffmpeg's
 * `thumbnail` pick over the first seconds of clip 1) with product and logo (and, in the older
 * layouts only, a headline), drawn in the layout/palette of coverLook(). Returns {out, look}.
 */
async function makeThumbnail(video, clipFiles, tmp, {fresh = false} = {}) {
  const {spec, dir, product} = video;
  const t = spec.thumbnail ?? {};
  const look = coverLook(video, {fresh});
  const frame = path.join(tmp, 'thumb-frame.png');
  const {width: W, height: H} = config.output;
  const vf = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
  const len = clipSecondsOf(spec);
  if (Number.isFinite(t.at)) await grabFrame(clipFiles, t.at, frame, len);
  else await ffmpeg(['-ss', '0.4', '-t', '6', '-i', clipFiles[0], '-vf', `thumbnail=60,${vf}`, '-frames:v', '1', frame], {label: 'khung ảnh bìa'});
  // Before/after cover: the "after" frame defaults to 2 s before the end of the video.
  let frameAfter = null;
  if (look.layout === 'truoc-sau') {
    const total = clipFiles.length * len;
    frameAfter = await grabFrame(clipFiles, Number.isFinite(t.atAfter) ? t.atAfter : total - 2, path.join(tmp, 'thumb-frame-after.png'), len);
  }
  const out = path.join(dir, 'thumbnail.jpg');
  await renderThumbnail({
    frame,
    frameAfter,
    out,
    width: W,
    height: H,
    font: config.assemble.subtitleFont,
    layout: look.layout,
    palette: look.palette,
    // renderThumbnail takes the logo's top-left corner; channelLogo(video.character) gives its centre. Clean
    // layouts use a smaller logo, still centred on Flow's Gemini sparkle so it hides it.
    logo: ((l) => {
      if (!l) return null;
      const size = LAYOUTS[look.layout]?.logoSize ?? l.size;
      return {...l, size, x: Math.round(l.x - size / 2), y: Math.round(l.y - size / 2)};
    })(channelLogo(video.character)),
    // Product photo: products.json `cardImage`, else the first photo marked clean in images.json, else
    // the Flow reference image (which may be cropped/masked for Flow and look odd on the cover).
    productImage: coverPhoto(product, t, dir),
    headline: t.headline ?? spec.title,
    quote: t.quote ?? null,
    badge: t.badge ?? null,
    // The product photo and its name (thumbnail.name to write it by hand).
    name: t.name ?? (product?.shortName || productFullName(product) || ''),
    category: t.category ?? t.eyebrow ?? product?.category ?? null,
    price: config.assemble.thumbnailPrice === true ? formatPrice(t.price ?? product?.price) : null,
    points: t.points ?? t.bullets ?? [],
  });
  rmSync(path.join(dir, 'thumbnail.png'), {force: true}); // old-style cover, replaced by thumbnail.jpg
  return {out, look};
}

export async function thumbnailOnly(arg, {fresh = false} = {}) {
  const video = await loadVideo(arg);
  const clips = Array.from({length: clipCount(video.spec)}, (_, i) => path.join(video.dir, 'clips', `clip-${i + 1}.mp4`));
  if (clips.some((f) => !existsSync(f))) throw new Error('Thiếu clip trong clips/ để lấy khung ảnh bìa');
  const {out, look} = await makeThumbnail(video, clips, runDir(), {fresh});
  const renderFile = path.join(video.dir, 'render.json');
  if (existsSync(renderFile)) writeJson(renderFile, {...readJson(renderFile), thumbnail: look});
  writeFileSync(path.join(video.dir, 'caption.txt'), `${captionText(video.spec, video.product)}\n`);
  console.log(`✔ ${video.slug}: ${path.relative(process.cwd(), out)} (mẫu ${look.layout}, màu ${look.palette})`);
  return out;
}

/**
 * Subtitle timeline: from the voice timings; else from audio/dialogue.json (dialogue.mjs: when the
 * character really says each caption in the Flow clips); else, when the clips were not checked, each
 * clip's dialogue spread evenly across its clip, which drifts when Flow speaks faster or slower than
 * the clip length. `map` moves untrimmed times onto the trimmed video.
 */
function subtitleSegments(video, voiceJson, dialogue, map = (t) => t, total = null) {
  const clampEnd = (t) => (total != null ? Math.min(total, t) : t);
  if (voiceJson) return voiceJson.segments;
  if (dialogue?.segments?.length) return dialogue.segments.map((s) => ({...s, start: map(s.start), end: clampEnd(map(s.end))})).filter((s) => s.end - s.start >= 0.2);
  const len = clipSecondsOf(video.spec);
  return video.spec.clips
    .map((c, i) => ({text: (c.dialogue ?? '').trim(), start: i * len + 0.6, end: clampEnd((i + 1) * len - 0.6)}))
    .filter((s) => s.text && s.end - s.start >= 0.2);
}

/**
 * Post-processing safety net against Muse trailing giggles on the last clip (when `trimToSpeech`
 * such as `chot_don` is not active and the video is not a voice-over).
 * - When `dialogue` (Whisper audio/dialogue.json) gives the last clip's speech end and the trailing
 *   gap is > `minTail` (0.4 s), trims right after `lastWordEnd + padAfterWord` (0.25 s), capped at
 *   `maxCut` (1.5 s) so we never clip into speech or shorten the clip excessively.
 * - Otherwise (no dialogue timing), trims the fixed `trimEndSeconds` (default `config.muse.trimEndSeconds`,
 *   e.g. 0.45 s) off the end of the last clip with a smooth 0.08 s audio fade-out.
 * - Set `"trimEndSeconds": 0` in `script.json` to disable for a specific video.
 */
export function museTailTrim(spec, {n = clipCount(spec), clipSeconds = clipSecondsOf(spec), dialogue = null, defaultTrimEnd = config.muse?.trimEndSeconds ?? 0.45, minTail = 0.4, padAfterWord = 0.25, maxCut = 1.5, fadeOut = 0.08} = {}) {
  const round2 = (x) => Number(x.toFixed(2));
  const baseTotal = round2(n * clipSeconds);
  const none = (reason = null) => ({trimmed: false, cutSeconds: 0, lastClipDuration: round2(clipSeconds), total: baseTotal, fadeOut: 0, reason});
  if (providerOf(spec) !== 'muse') return none(null);
  if (trimsToSpeech(spec)) return none('trim-to-speech');
  if (usesVoiceover(spec)) return none('voiceover');
  const configured = spec?.trimEndSeconds != null ? Number(spec.trimEndSeconds) : Number(defaultTrimEnd ?? 0);
  if (!Number.isFinite(configured) || configured <= 0) return none('disabled');

  const lastClipStart = (n - 1) * clipSeconds;
  const lastMeta = dialogue?.clips?.[n - 1] ?? null;
  let lastWordEnd = null;
  if (lastMeta && Number.isFinite(lastMeta.scriptEnd) && lastMeta.scriptEnd > 0) {
    lastWordEnd = lastMeta.scriptEnd;
  } else if (lastMeta && Number.isFinite(lastMeta.speechEnd) && lastMeta.speechEnd > 0) {
    lastWordEnd = lastMeta.speechEnd;
  } else if (Array.isArray(dialogue?.words)) {
    const lastWords = dialogue.words.filter((w) => Number.isFinite(w.end) && w.end > lastClipStart);
    if (lastWords.length) lastWordEnd = lastWords.at(-1).end - lastClipStart;
  }

  let cut = 0;
  let reason = null;
  if (lastWordEnd != null && Number.isFinite(lastWordEnd)) {
    const tail = clipSeconds - lastWordEnd;
    if (tail <= minTail) return none('speech-full');
    const desiredEnd = Math.min(clipSeconds, lastWordEnd + padAfterWord);
    cut = Math.min(maxCut, Math.max(0, clipSeconds - desiredEnd));
    reason = 'speech';
  } else {
    cut = Math.min(maxCut, Math.max(0, configured));
    reason = 'fixed';
  }

  cut = round2(Math.min(cut, Math.max(0, clipSeconds - 1)));
  if (cut <= 0.01) return none(reason);
  const lastClipDuration = round2(clipSeconds - cut);
  return {
    trimmed: true,
    cutSeconds: cut,
    lastClipDuration,
    total: round2((n - 1) * clipSeconds + lastClipDuration),
    fadeOut,
    reason,
  };
}

/** Video filter that brings any footage to the output frame (Flow/Muse clips are 720p: lanczos + sharpen + studio color polish). */
function frameFilter(height, {colorPolish = true} = {}) {
  const {width: W, height: H, fps} = config.output;
  const sharpen = height < H ? Number(config.assemble.upscaleSharpen ?? 0) : 0;
  const grade = colorPolish ? ',eq=contrast=1.035:saturation=1.075:brightness=0.008' : '';
  return `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}${sharpen > 0 ? `,cas=${Math.min(sharpen, 1)}` : ''}${grade},fps=${fps},setsar=1,format=yuv420p`;
}

/**
 * Computes mid-clip 1.11x punch-in zoom windows so the camera cuts closer onto the product/hands
 * during product demonstration, automatically avoiding B-roll inserts and the final cart CTA.
 */
export function punchZoomWindows(total, clipStarts, {bannerEnd = 2.9, avoid = []} = {}) {
  const out = [];
  for (let i = 0; i < clipStarts.length; i++) {
    const segStart = clipStarts[i];
    const segEnd = clipStarts[i + 1] ?? total;
    const segLen = segEnd - segStart;
    if (segLen < 6.5) continue;
    let start = i === 0 ? Math.max(segStart + 2.9, bannerEnd + 0.15) : segStart + 1.8;
    let end = Math.min(segEnd - 1.2, start + (i === 0 ? 3.2 : 2.8));
    for (const a of avoid) {
      if (a.start <= start && a.end >= end) {
        end = start;
        break;
      }
      if (a.start > start && a.start < end) end = a.start - 0.15;
      else if (a.end > start && a.end < end) start = a.end + 0.15;
    }
    if (end - start >= 1.4) out.push({start: Number(start.toFixed(2)), end: Number(end.toFixed(2))});
  }
  return out;
}

/**
 * A still product photo as B-roll, with a slow move: zoom in | out, or a pan left | right.
 * A portrait scene image (links.mjs scene-image, 9:16) fills the frame. Any other photo (a square
 * packshot) is shown whole on a blurred, darker copy of itself: it reads as a pasted picture, so
 * lint asks for a scene image instead.
 */
async function stillClip(image, seconds, zoom, out, tmp, n) {
  const {width: W, height: H, fps} = config.output;
  const still = path.join(tmp, `still-${n}.png`);
  const info = await probe(image);
  const portrait = info.height / Math.max(1, info.width) >= 1.5;
  await ffmpeg(['-i', image, '-filter_complex', portrait
    ? `[0]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`
    : `[0]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=40:2,eq=brightness=-0.08[bg];` +
      `[0]scale=${Math.round(W * 0.92)}:${Math.round(H * 0.7)}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`,
    '-frames:v', '1', still], {label: 'ảnh B-roll'});
  // zoompan on a still drawn at twice the output size: sub-pixel steps, so the move does not judder.
  const frames = Math.max(2, Math.round(seconds * fps));
  const p = `on/${frames - 1}`;
  const z = {in: `1+0.12*${p}`, out: `1.12-0.12*${p}`}[zoom] ?? '1.12';
  const x = zoom === 'left' ? `(iw-iw/zoom)*${p}` : zoom === 'right' ? `(iw-iw/zoom)*(1-${p})` : 'iw/2-(iw/zoom/2)';
  const big = path.join(tmp, `still-${n}-2x.png`);
  await ffmpeg(['-i', still, '-vf', `scale=${W * 2}:${H * 2}:flags=lanczos`, '-frames:v', '1', big], {label: 'ảnh B-roll'});
  await ffmpeg(['-i', big, '-vf', `zoompan=z='${z}':x='${x}':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${fps},setsar=1,format=yuv420p`, '-frames:v', String(frames), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', out], {label: 'chuyển động ảnh B-roll'});
  return out;
}

/**
 * Cuts pasted over the picture (tvcInserts / tvcInsert), placed on the final timeline: timed by the
 * speech check and moved by the trim plan, or at their script.json `at` (final-video seconds).
 * Inserts timed by speech are fitted around each other and end before the cart arrow (`avoid`:
 * arrow windows timed by speech), see fitInserts. Each is cut from its source clip or made from its
 * still photo. Returns [{…insert, at, duration, file: mp4}].
 */
async function prepareInserts(video, words, plan, total, tmp, avoid = []) {
  const labelOf = (insert) => `đoạn chèn ${insert.index + 1}${insert.on ? ` ("${insert.on}")` : ''}`;
  // 1. Timing on the final timeline.
  const timed = [];
  for (const insert of tvcInsertsOf(video, words)) {
    const label = labelOf(insert);
    if (insert.at == null) throw new Error(`${label}: chưa biết câu này được nói ở giây nào (chạy node scripts/dialogue.mjs <video>, hoặc ghi thêm at)`);
    if (insert.on && !insert.timedBySpeech) console.log(`  ⚠ ${label}: chưa căn được theo câu, dùng at ${insert.at}s trong script.json`);
    if (insert.timedBySpeech) {
      const end = plan.map(insert.at + insert.duration);
      insert.at = plan.map(insert.at);
      insert.duration = Number((end - insert.at).toFixed(2));
    }
    const source = insert.image ?? insert.file;
    if (!existsSync(source)) throw new Error(`${label}: không thấy ${path.relative(ROOT, source)}`);
    if (insert.duration < 0.8) {
      console.log(`  ⚠ ${label}: chỉ còn ${insert.duration}s sau khi cắt gọn, bỏ qua`);
      continue;
    }
    if (!insert.image) {
      insert.src = await probe(insert.file);
      // A short source clip may end before the phrase does: show what there is rather than fail,
      // unless the script fixed the length.
      const room = Number((insert.src.duration - insert.from - 0.05).toFixed(2));
      if (!insert.durationSet && insert.duration > room && room >= 1.5) {
        console.log(`  · ${label}: rút còn ${room}s (clip nguồn chỉ còn chừng đó từ giây ${insert.from})`);
        insert.duration = room;
      }
      if (insert.from + insert.duration > insert.src.duration + 0.05) throw new Error(`${label}: clip dài ${insert.src.duration.toFixed(1)}s, không đủ cho đoạn ${insert.from}–${insert.from + insert.duration}s`);
    }
    timed.push(insert);
  }

  // 2. Small overlaps at clip joins and the cart sentence: trim (or drop) inserts timed by speech.
  const fit = fitInserts(timed, avoid);
  for (const note of fit.notes) {
    const why = note.reason === 'arrow' ? 'để thấy người nói câu giỏ hàng' : 'để không chồng lên đoạn chèn sau';
    const label = labelOf(timed.find((x) => x.index === note.index));
    if (note.action === 'drop') console.log(`  ⚠ ${label}: bỏ, ${why} thì chỉ còn ${note.to}s`);
    else console.log(`  · ${label}: rút ${note.from}s → ${note.to}s ${why}`);
  }
  const out = fit.inserts;
  for (const [i, x] of out.entries()) {
    if (x.at + x.duration > total) throw new Error(`đoạn chèn ${x.index + 1} vượt quá cuối video (${x.at}+${x.duration}s > ${total}s)`);
    const next = out[i + 1];
    if (next && next.at < x.at + x.duration) throw new Error(`đoạn chèn ${x.index + 1} và ${next.index + 1} chồng lên nhau (giây ${x.at}–${(x.at + x.duration).toFixed(2)} và ${next.at})`);
  }

  // 3. Cut each one.
  for (const insert of out) {
    const file = path.join(tmp, `insert-${insert.index + 1}.mp4`);
    if (insert.image) await stillClip(insert.image, insert.duration, insert.zoom, file, tmp, insert.index + 1);
    else await ffmpeg(['-ss', String(insert.from), '-t', String(insert.duration), '-i', insert.file, '-vf', frameFilter(insert.src.height), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', file], {label: `cắt ${labelOf(insert)}`});
    insert.video = file;
    delete insert.src;
  }
  return out;
}

/**
 * Speech bounds of each clip for the trim plan, with `clips[].endAfter`: the clip ends right after
 * that phrase of its own dialogue and the lines said after it are cut (e.g. a second cart line).
 */
function clipEnds(spec, dialogue, len) {
  return dialogue.clips.map((c, i) => {
    const phrase = spec.clips?.[i]?.endAfter;
    if (!phrase) return c;
    const own = dialogue.words.filter((w) => w.start != null && w.start >= i * len && w.start < (i + 1) * len);
    const hit = phraseTiming(phrase, own);
    if (!hit) throw new Error(`clip ${i + 1}: endAfter "${phrase}" không nghe thấy trong lời thoại của clip (soát lại audio/dialogue.json)`);
    console.log(`  · clip ${i + 1}: cắt sau "${phrase}" (giây ${(hit.end - i * len).toFixed(1)})`);
    return {...c, scriptEnd: Number((hit.end - i * len).toFixed(2))};
  });
}

export async function assemble(arg) {
  const video = await loadVideo(arg);
  const {spec, dir} = video;
  const {width: W, height: H} = config.output;
  const n = clipCount(spec);
  const len = clipSecondsOf(spec);
  const tmp = runDir();
  const seed = [...video.slug].reduce((s, c) => s + c.charCodeAt(0), 0);

  const clips = Array.from({length: n}, (_, i) => path.join(dir, 'clips', `clip-${i + 1}.mp4`));
  const missing = clips.filter((f) => !existsSync(f));
  if (missing.length) throw new Error(`Thiếu clip: ${missing.map((f) => path.basename(f)).join(', ')} (chạy flow.mjs render)`);

  // 1. Normalize every clip: 9:16 1080x1920, fps, stereo 48 kHz audio with even loudness across clips.
  const fxCfg = spec.effects === false ? {} : {...(config.assemble.effects ?? {}), ...(typeof spec.effects === 'object' ? spec.effects : {})};
  const useFx = (k) => spec.effects !== false && fxCfg[k] !== false;
  const norm = [];
  const normSpeech = !usesVoiceover(spec);
  for (const [i, file] of clips.entries()) {
    const info = await probe(file);
    const out = path.join(tmp, `norm-${i}.mp4`);
    const args = ['-i', file];
    if (!info.hasAudio) args.push('-f', 'lavfi', '-t', String(info.duration), '-i', 'anullsrc=r=48000:cl=stereo');
    const af = info.hasAudio && normSpeech ? ['-af', 'highpass=f=70,dynaudnorm=f=150:g=11:p=0.92'] : [];
    args.push('-vf', frameFilter(info.height, {colorPolish: useFx('colorPolish')}), ...af, '-map', '0:v', '-map', info.hasAudio ? '0:a' : '1:a', '-ar', '48000', '-ac', '2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-shortest', out);
    await ffmpeg(args, {label: `chuẩn hoá clip ${i + 1}`});
    norm.push(out);
  }

  // What the character really says and when (null: SaydiVoice narration, or the clips were not checked).
  const dialogue = usesVoiceover(spec) ? null : readDialogue(video);
  // Trim plan: style chot_don keeps only the spoken part of each clip; other styles keep clips whole.
  const trim = trimsToSpeech(spec) && Boolean(dialogue?.clips?.length);
  if (trimsToSpeech(spec) && !trim) console.log('  ⚠ chưa soát lời thoại (audio/dialogue.json): không cắt gọn được, ghép nguyên các clip');
  const plan = trimPlan(n, len, trim ? clipEnds(spec, dialogue, len) : null, {trim, lead: config.assemble.trimLead ?? 0.15, tail: config.assemble.trimTail ?? 0.3});
  const museTail = trim ? {trimmed: false, cutSeconds: 0, lastClipDuration: len, total: plan.total, fadeOut: 0, reason: 'trim-to-speech'} : museTailTrim(spec, {n, clipSeconds: len, dialogue});
  if (museTail.trimmed) {
    console.log(`  · cắt đuôi Muse clip ${n} đi ${museTail.cutSeconds}s (${museTail.reason === 'speech' ? 'sau từ cuối + 0.25s' : 'mặc định muse.trimEndSeconds'}, còn ${museTail.lastClipDuration}s) để chặn tiếng cười cuối clip`);
  }
  const total = trim ? plan.total : museTail.trimmed ? museTail.total : spec.duration ?? config.duration;

  // Cart arrow while the cart sentence is spoken (else the last 3 seconds).
  // Never show price on video overlays unless explicitly opted in (`assemble.videoPrice: true`).
  const refCardPhoto = coverPhoto(video.product, spec.thumbnail, dir);
  const displayPrice = config.assemble.videoPrice === true ? formatPrice(spec.thumbnail?.price ?? video.product?.price) : null;
  let cta = null;
  if (ctaArrowOn(spec)) {
    const opts = config.assemble.ctaArrow ?? {};
    // Sentences cut out by the trim (clips[].endAfter) are not shown: at least half of it must stay.
    const heard = ctaWindows(dialogue?.words, ['giỏ hàng', ...rules.allowedCta], {minSeconds: opts.minSeconds ?? 3, clipSeconds: len}).filter((w) => plan.map(w.end) - plan.map(w.start) >= 0.5 * (w.end - w.start));
    const windows = heard.length
      ? heard.map((w) => ({start: plan.map(w.start), end: Math.min(total, Math.max(plan.map(w.end), plan.map(w.start) + (opts.minSeconds ?? 3)))}))
      : [{start: Math.max(0, total - 3.2), end: total}];
    const images = await renderCtaImages(tmp, {
      label: opts.label ?? 'Bấm Giỏ Hàng',
      productImage: refCardPhoto,
      price: displayPrice,
      badge: spec.thumbnail?.badge ?? null,
    });
    cta = {windows, images, x: opts.x ?? 28, y: opts.y ?? 1320, timedBySpeech: heard.length > 0};
  }

  // Cuts pasted over the picture (product-only clips, clean product photos). Only the picture: the
  // character's voice keeps running underneath. They end before the cart arrow shows up.
  const inserts = await prepareInserts(video, dialogue?.words, plan, total, tmp, cta?.timedBySpeech ? cta.windows : []);

  // 2. Cover image + inputs for the final pass. Generating thumbnail.jpg first lets us stamp it
  // onto the opening frames (0..coverIntroSeconds) of video.mp4 so TikTok (including Inbox Drafts,
  // which ignore cover API fields) picks up thumbnail.jpg automatically at t = 0.0s.
  const cover = await makeThumbnail(video, norm, tmp);
  const coverSec = Math.max(0, Number(config.assemble.thumbnail?.coverIntroSeconds ?? 0));
  const voiceFile = path.join(dir, 'audio', 'voice.mp3');
  const voiceJson = usesVoiceover(spec) ? readJson(path.join(dir, 'audio', 'voice.json')) : null;
  if (usesVoiceover(spec) && (!voiceJson || !existsSync(voiceFile))) throw new Error('Thiếu audio/voice.mp3 (chạy voice.mjs)');
  const music = pickMusic(spec, seed);
  const captions = subtitlesOn(spec) ? await renderCaptionImages(timeChunks(subtitleSegments(video, voiceJson, dialogue, plan.map, total)), tmp) : [];
  // Hook line big on top for the first seconds (script.json hookText; assemble.hookBanner in the config; hookBanner: false turns it off).
  const bannerCfg = config.assemble.hookBanner;
  const hookText = bannerCfg === false || /^TODO/i.test(spec.hookText ?? '') ? '' : (spec.hookText ?? '').trim();
  const banner = hookText ? {...(await renderHookBanner(hookText, tmp)), seconds: Math.min(total, bannerCfg?.seconds ?? 2.8), y: Math.round(H * (bannerCfg?.y ?? 0.11))} : null;
  const bannerEnd = banner ? coverSec + banner.seconds : coverSec + 2.2;

  // Floating "CẬN CẢNH SẢN PHẨM" spotlight card during Clip 1 showcase when there are no full-screen B-roll inserts.
  let spotlight = null;
  if (useFx('productSpotlight') && spec.productSpotlight !== false && !isProductOnly(spec) && inserts.length === 0 && refCardPhoto) {
    const spotStart = Number(Math.max(bannerEnd + 0.2, 3.1).toFixed(2));
    const ctaFirst = cta?.windows?.[0]?.start ?? total;
    const spotEnd = Number(Math.min(ctaFirst - 0.8, total - 2.5, spotStart + 3.1).toFixed(2));
    if (spotEnd - spotStart >= 2.0) {
      const card = await renderProductSpotlight(tmp, {
        productImage: refCardPhoto,
        name: spec.thumbnail?.name ?? video.product?.shortName ?? '',
        price: displayPrice,
        badge: 'SOI CẬN CẢNH',
      });
      if (card) spotlight = {...card, start: spotStart, end: spotEnd, x: W - card.width - 20, y: 260};
    }
  }

  // Clip start offsets on final timeline (for clip-join flash transitions & multi-cam punch-in zooms).
  const clipStarts = trim ? plan.segments.map((s) => s.offset) : Array.from({length: norm.length}, (_, i) => i * len);
  const joinTimes = useFx('clipTransition') ? clipStarts.slice(1).filter((t) => t > 0.5 && t < total - 0.5) : [];
  const avoidZoom = [
    ...inserts.map((x) => ({start: x.at, end: x.at + x.duration})),
    ...(cta?.windows ?? []),
  ];
  const zoomWins = useFx('punchZoom') && !isProductOnly(spec) ? punchZoomWindows(total, clipStarts, {bannerEnd, avoid: avoidZoom}) : [];

  // Studio micro-SFX track (hook pop, product card pop, clip-join whoosh, cart chime).
  const sfxEvents = [];
  if (useFx('sfx')) {
    if (banner) sfxEvents.push({kind: 'hook', at: coverSec + 0.02});
    if (spotlight) sfxEvents.push({kind: 'spotlight', at: spotlight.start});
    for (const jt of joinTimes) sfxEvents.push({kind: 'transition', at: jt});
    if (cta?.windows?.length) sfxEvents.push({kind: 'cta', at: cta.windows[0].start});
  }
  const sfxFile = useFx('sfx') ? renderSfxTrack(sfxEvents, total, path.join(tmp, 'sfx.wav')) : null;

  const inputs = norm.flatMap((f) => ['-i', f]);
  let idx = norm.length;
  const voiceIdx = voiceJson ? idx++ : null;
  if (voiceJson) inputs.push('-i', voiceFile);
  const musicIdx = music ? idx++ : null;
  if (music) inputs.push('-stream_loop', '-1', '-i', music.file);
  const sfxIdx = sfxFile ? idx++ : null;
  if (sfxFile) inputs.push('-i', sfxFile);
  const capStart = idx;
  for (const c of captions) inputs.push('-i', c.file), idx++;
  const logo = channelLogo(video.character);
  const logoIdx = logo ? idx++ : null;
  if (logo) inputs.push('-i', logo.file);
  const insertStart = idx;
  for (const x of inserts) inputs.push('-i', x.video), idx++;
  const ctaIdx = cta ? idx : null;
  if (cta) inputs.push('-i', cta.images.button.file, '-i', cta.images.arrow.file), (idx += 2);
  const spotIdx = spotlight ? idx++ : null;
  if (spotlight) inputs.push('-i', spotlight.file);
  const bannerIdx = banner ? idx++ : null;
  if (banner) inputs.push('-i', banner.file);
  const coverIdx = coverSec > 0 && existsSync(cover.out) ? idx++ : null;
  if (coverIdx != null) inputs.push('-i', cover.out);

  const f = [];
  if (trim) {
    // Each clip cut to its spoken part, with a few ms of fade so the cuts do not click.
    for (const [i, seg] of plan.segments.entries()) {
      const d = (seg.to - seg.from).toFixed(3);
      f.push(`[${i}:v]trim=${seg.from}:${seg.to},setpts=PTS-STARTPTS[tv${i}]`);
      f.push(`[${i}:a]atrim=${seg.from}:${seg.to},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, d - 0.04).toFixed(3)}:d=0.04[ta${i}]`);
    }
    f.push(`${norm.map((_, i) => `[tv${i}][ta${i}]`).join('')}concat=n=${norm.length}:v=1:a=1[cv][ca]`);
  } else {
    // Micro-fades on every clip's audio prevent clicks/pops at multi-clip joins (e.g. t = 10.0s).
    // When museTail is active, trim the end of the last clip cleanly with a smooth 0.08 s audio fade-out.
    for (let i = 0; i < norm.length; i++) {
      const isLast = i === norm.length - 1;
      if (isLast && museTail.trimmed) {
        const lastDur = Number(museTail.lastClipDuration.toFixed(3));
        const fadeOut = museTail.fadeOut || 0.08;
        f.push(`[${i}:v]trim=0:${lastDur},setpts=PTS-STARTPTS[cv${i}]`);
        f.push(`[${i}:a]atrim=0:${lastDur},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, lastDur - fadeOut).toFixed(3)}:d=${fadeOut}[ca${i}]`);
      } else {
        f.push(`[${i}:a]afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, len - 0.04).toFixed(3)}:d=0.04[ca${i}]`);
      }
    }
    f.push(`${norm.map((_, i) => `[${i === norm.length - 1 && museTail.trimmed ? `cv${i}` : `${i}:v`}][ca${i}]`).join('')}concat=n=${norm.length}:v=1:a=1[cv][ca]`);
  }
  // Opening punch flash + smooth optical flash pulses at clip joins so cuts feel snappy and seamless.
  const t0 = coverSec;
  const flashTerms = [`0.26*between(t,${t0},${(t0 + 0.22).toFixed(2)})*max(0,1-(t-${t0})/0.22)`];
  for (const jt of joinTimes) {
    const js = Number((jt - 0.06).toFixed(2));
    const je = Number((jt + 0.14).toFixed(2));
    const jc = Number((jt + 0.03).toFixed(2));
    flashTerms.push(`0.20*between(t,${js},${je})*max(0,1-abs(t-${jc})/0.11)`);
  }
  const flashExpr = flashTerms.join('+');
  // Remove Veo's small bottom-right "Veo" watermark cleanly on Flow clips (sits right below the channel logo).
  const veoClean =
    providerOf(spec) === 'flow'
      ? `,delogo=x=${Math.round(W * 0.878)}:y=${Math.round(H * 0.962)}:w=${Math.round(W * 0.118)}:h=${Math.round(H * 0.035)}`
      : '';
  f.push(`[cv]trim=0:${total},setpts=PTS-STARTPTS,eq=brightness='${flashExpr}':contrast='1+0.10*min(1,(${flashExpr})*3)':eval=frame${veoClean}[v0]`);
  const flowVol = voiceJson ? config.assemble.flowAudioUnderVoice : 1;
  f.push(`[ca]atrim=0:${total},asetpts=PTS-STARTPTS,volume=${flowVol}[fa]`);
  const mix = ['[fa]'];
  if (voiceJson) {
    f.push(`[${voiceIdx}:a]volume=1.0,apad=whole_dur=${total}[vo]`);
    mix.push('[vo]');
  }
  if (music) {
    const vol = voiceJson ? config.assemble.musicVolume : config.assemble.musicVolume * 0.7;
    f.push(`[${musicIdx}:a]atrim=0:${total},asetpts=PTS-STARTPTS,volume=${vol},afade=t=in:d=0.4,afade=t=out:st=${Math.max(0, total - 1)}:d=1[mu]`);
    mix.push('[mu]');
  }
  if (sfxIdx != null) {
    f.push(`[${sfxIdx}:a]atrim=0:${total},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=0.85[sfx]`);
    mix.push('[sfx]');
  }
  f.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=first,alimiter=limit=0.95[aout]`);
  let last = 'v0';
  // Multi-cam 1.11x punch-in zoom onto the product/hands during mid-clip showcase windows.
  if (zoomWins.length) {
    const zw = Math.round((W * 1.11) / 2) * 2;
    const zh = Math.round((H * 1.11) / 2) * 2;
    const zy = Math.round((zh - H) * 0.44);
    const zOn = zoomWins.map((w) => `between(t,${w.start},${w.end})`).join('+');
    f.push(`[${last}]split=2[vzbase][vzsrc]`);
    f.push(`[vzsrc]scale=${zw}:${zh}:flags=lanczos,crop=${W}:${H}:${Math.round((zw - W) / 2)}:${zy}[vzoom]`);
    f.push(`[vzbase][vzoom]overlay=x=0:y=0:enable='${zOn}'[vpz]`);
    last = 'vpz';
  }
  // Inserts go under the logo, the cart arrow and the subtitles, so those stay on screen across the
  // cut (a Flow B-roll clip carries the Gemini sparkle in the same corner as every other clip).
  inserts.forEach((x, i) => {
    f.push(`[${insertStart + i}:v]setpts=PTS-STARTPTS+${x.at}/TB[ins${i}]`);
    f.push(`[${last}][ins${i}]overlay=x=0:y=0:eof_action=pass:enable='between(t,${x.at},${x.at + x.duration})'[vi${i}]`);
    last = `vi${i}`;
  });
  // Floating product close-up spotlight card slides in smoothly on the mid-right during Clip 1 showcase.
  if (spotlight) {
    const inDt = `max(0,t-${spotlight.start})`;
    const outDt = `max(0,t-${(spotlight.end - 0.24).toFixed(2)})`;
    const sx = `${spotlight.x}+340*pow(max(0,1-${inDt}/0.26),3)+340*pow(min(1,${outDt}/0.24),3)`;
    f.push(`[${last}][${spotIdx}:v]overlay=x='${sx}':y=${spotlight.y}:enable='between(t,${spotlight.start},${spotlight.end})'[vsp]`);
    last = 'vsp';
  }
  if (logo) {
    f.push(`[${logoIdx}:v]scale=${logo.size}:${logo.size}:flags=lanczos,format=rgba[logo]`);
    f.push(`[${last}][logo]overlay=x=${Math.round(logo.x - logo.size / 2)}:y=${Math.round(logo.y - logo.size / 2)}:format=auto[vl]`);
    last = 'vl';
  }
  if (cta) {
    const on = cta.windows.map((w) => `between(t,${w.start},${w.end})`).join('+');
    const {arrow, button} = cta.images;
    const buttonY = Math.min(H - button.height - 150, cta.y + arrow.height - 6);
    const arrowBaseY = buttonY - arrow.height + 14;
    // Center the 3D pointer arrow directly above the left shopping-bag / product thumbnail of the CTA card.
    const arrowX = cta.x + Math.max(4, Math.round(62 - arrow.width / 2));
    const firstStart = cta.windows[0]?.start ?? 0;
    const btnX = `${cta.x}-560*pow(max(0,1-max(0,t-${firstStart})/0.28),3)`;
    f.push(`[${last}][${ctaIdx}:v]overlay=x='${btnX}':y=${buttonY}:enable='${on}'[vcb]`);
    // Smooth harmonic ease-in-out bounce (1.8 Hz) pointing down at the shopping bag badge.
    f.push(`[vcb][${ctaIdx + 1}:v]overlay=x=${arrowX}:y='${arrowBaseY}-24*0.5*(1-cos(2*PI*1.8*t))':enable='${on}'[vca]`);
    last = 'vca';
  }
  if (banner) {
    // Slide-in + bounce pop effect right after the cover frame so the hook banner lands with energy.
    const dt = `max(0,t-${coverSec})`;
    const bannerY = `${banner.y}-140*pow(max(0,1-${dt}/0.26),2)-18*sin(PI*min(1,max(0,(${dt}-0.26)/0.16)))`;
    f.push(`[${last}][${bannerIdx}:v]overlay=x=(W-w)/2:y='${bannerY}':enable='between(t,${coverSec},${Math.min(total, coverSec + banner.seconds)})'[vhb]`);
    last = 'vhb';
  }
  const popCap = useFx('captionPop');
  captions.forEach((c, i) => {
    // Lift captions well above the 3D bouncing cart arrow & card so they never collide.
    const hitsCta = cta?.windows?.some((w) => w.start < c.end && w.end > c.start);
    const baseY = Math.round(H * (hitsCta ? 0.54 : 0.70) - c.height / 2);
    const yExpr = popCap ? `'${baseY}+18*pow(max(0,1-max(0,t-${c.start})/0.09),2)'` : String(baseY);
    f.push(`[${last}][${capStart + i}:v]overlay=x=(W-w)/2:y=${yExpr}:enable='between(t,${c.start},${c.end})'[vc${i}]`);
    last = `vc${i}`;
  });
  if (coverIdx != null) {
    // Stamp thumbnail.jpg on top for the first ~0.1s (3 frames at 30fps) so t=0.0s is always the cover.
    f.push(`[${last}][${coverIdx}:v]overlay=x=0:y=0:enable='between(t,0,${coverSec})'[vcov]`);
    last = 'vcov';
  }

  const out = path.join(dir, 'video.mp4');
  await ffmpeg([
    ...inputs,
    '-filter_complex', f.join(';'),
    '-map', `[${last}]`, '-map', '[aout]',
    '-t', String(total),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-movflags', '+faststart',
    out,
  ], {label: 'ghép video'});

  // 3. Contact sheet for review, render info, caption text.
  await ffmpeg(['-i', out, '-vf', `fps=6/${total},scale=360:-1,tile=3x2`, '-frames:v', '1', '-q:v', '4', path.join(dir, 'check.jpg')], {label: 'ảnh soát'});
  const finalDur = await duration(out);
  const [minSec, maxSec] = styleOption(spec, 'seconds', []) ?? [];
  if (trim && minSec && (finalDur < minSec - 0.5 || finalDur > maxSec + 0.5)) {
    console.log(`  ⚠ video dài ${finalDur.toFixed(1)}s sau khi cắt gọn (mong muốn ${minSec}–${maxSec}s): lời thoại ${finalDur < minSec ? 'ngắn' : 'dài'} quá, viết lại cho lần sau`);
  }
  const cut = (x) => ({source: x.source, file: x.file ? path.relative(ROOT, x.file) : null, image: x.image ? path.relative(ROOT, x.image) : null, zoom: x.zoom, on: x.on, timedBySpeech: x.timedBySpeech, at: x.at, duration: x.duration, from: x.from});
  writeJson(path.join(dir, 'render.json'), {
    width: W, height: H, fps: config.output.fps,
    durationInFrames: Math.round(finalDur * config.output.fps),
    seconds: Number(finalDur.toFixed(2)),
    voice: voiceJson ? {voice: voiceJson.voice, speed: voiceJson.speed} : null,
    music: music ? path.basename(music.file) : null,
    musicCredit: music?.credit ?? null,
    captions: captions.length,
    logo: logo ? path.relative(ROOT, logo.file) : null,
    // Clip parts kept (style chot_don): seconds of each clip, and where it starts in video.mp4.
    trimmed: trim ? plan.segments : null,
    museTailTrim: museTail.trimmed ? {cutSeconds: museTail.cutSeconds, lastClipDuration: museTail.lastClipDuration, reason: museTail.reason} : null,
    tvcInsert: inserts[0] ? cut(inserts[0]) : null,
    tvcInserts: inserts.map(cut),
    ctaArrow: cta ? {windows: cta.windows, timedBySpeech: cta.timedBySpeech} : null,
    // Speech check of the Flow clips (dialogue.mjs). ok: false keeps the video out of the schedule
    // until it is fixed or explicitly allowed.
    dialogue: dialogue ? {ok: dialogue.ok, issues: dialogue.issues.map((i) => i.message)} : null,
    thumbnail: cover.look,
    assembledAt: new Date().toISOString(),
  });
  writeFileSync(path.join(dir, 'caption.txt'), `${captionText(spec, video.product)}\n`);
  // Remember which footage this video shows, so the next video of the product takes other shots.
  if (inserts.length) {
    recordUse(spec.product, video.slug, inserts.map((x) => (x.image ? {image: path.relative(productDir(spec.product), x.image), zoom: x.zoom} : {file: path.relative(productDir(spec.product), x.file), from: x.from, duration: x.duration})));
  }
  const extras = [
    voiceJson ? `giọng ${voiceJson.voice}` : '',
    music ? `nhạc ${path.basename(music.file)}` : '',
    `${captions.length} phụ đề`,
    logo ? 'logo' : '',
    inserts.length ? `${inserts.length} đoạn chèn` : '',
    cta ? `mũi tên giỏ hàng ${cta.windows.map((w) => `${w.start}–${w.end}s`).join(', ')}` : '',
    coverIdx != null ? `ảnh bìa đầu video (${coverSec}s)` : '',
    trim ? `cắt gọn từ ${n * len}s` : museTail.trimmed ? `cắt đuôi Muse -${museTail.cutSeconds}s` : '',
  ].filter(Boolean);
  console.log(`✔ ${video.slug}: video.mp4 ${finalDur.toFixed(1)}s ${W}x${H} · ${extras.join(' · ')}`);
  console.log(`  Soát lại: ${path.relative(process.cwd(), path.join(dir, 'check.jpg'))}`);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(() => (process.argv.includes('--thumbnail-only') ? thumbnailOnly(process.argv[2], {fresh: process.argv.includes('--new-look')}) : assemble(process.argv[2])));
}
