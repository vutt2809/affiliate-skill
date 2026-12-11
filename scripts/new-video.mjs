// Tạo thư mục video mới cho một sản phẩm, với script.json khung để Claude điền phần sáng tạo.
//
//   node scripts/new-video.mjs <product-slug> [--style motion] [--duration 15|30|20|16|24] [--character vukay] [--count N] [--tvc] [--provider flow|muse|veo|veo-fast|veo-lite] [--model veo-fast|veo-lite|omni] [--mode frames|ingredients]
//                              [--presenter auto|character|guest|faceless|hands|product] [--format <reviewFormat>] [--camera <cameraStyle>]
//       --presenter (mặc định auto): ai xuất hiện; auto chọn người đang thiếu so với variety.presenterMix. Cùng với --format /
//              --camera, máy gợi ý hook, kết bài, giọng lâu chưa dùng (in ra stderr, ghi 1 gợi ý đầu vào script.json).
//              --character chỉ có tác dụng khi presenter là character. Danh mục: scripts/lib/creative-catalog.mjs
//       in ra đường dẫn videos/<yyyy-mm-dd>-<product>-<n>/ (mỗi --count một thư mục)
//       --tvc: thêm khung tvcInsert (chèn 2–4 giây clip TVC của sản phẩm vào giữa video có nhân vật);
//              sản phẩm phải có clip TVC nguồn (node scripts/tvc.mjs new <product-slug>)
//   --style chot_don (skill lam-nhieu-video-chot-don): mặc định 30 giây = 3 clip 10 giây, có sẵn khung
//              tvcInserts (3 đoạn chèn: ảnh sạch của sản phẩm, clip B-roll), offerFormula, ctaFormula
import {existsSync, mkdirSync, readdirSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import {getProduct, productQualityIssues, updateProduct} from './lib/products.mjs';
import {P, main, parseArgs, withFileLock, writeJson} from './lib/util.mjs';
import {cleanPhotos, imageSize, isPortrait} from './lib/product-images.mjs';
import {tvcClips} from './lib/tvc.mjs';
import {pickConcept, recentLooks, wardrobeRotation} from './lib/variety.mjs';
import {planCreative} from './lib/creative-plan.mjs';
import rules from '../rules.config.mjs';
import {SALES_AXES, clipSecondsOf, defaultDurationOf, durationsOf, flowInputModeOf, isProductOnly, loadCharacter, normalizeFlowModel, providerOf, resolveCharacterId, styleOption} from './lib/video.mjs';

/**
 * Draft cuts for a sales-host video: two scene images (free) and one B-roll clip of the product,
 * three in all; TODO entries when there is not enough footage yet.
 */
function insertsDraft(slug) {
  const zooms = ['in', 'left', 'out', 'right'];
  // Only portrait scene images (links.mjs scene-image): a square packshot shows up as a white box.
  const photos = cleanPhotos(slug).filter((p) => isPortrait(imageSize(p.path))).map((p, i) => ({on: 'TODO: 6–12 từ nguyên văn trong dialogue, nói đúng điều ảnh này chiếu', image: p.file, zoom: zooms[i % zooms.length]}));
  const clips = tvcClips(slug).map((c) => ({on: 'TODO: 6–12 từ nguyên văn trong dialogue, nói đúng điều cảnh này chiếu', file: c.file, from: `TODO: giây bắt đầu (xem products/${slug}/tvc/clip-${c.n}.jpg${c.info?.kind ? `, cảnh ${c.info.kind}` : ''})`}));
  // One Flow B-roll clip per video (the newest), the other cuts are free scene images.
  const picks = [...photos.slice(0, 2), ...clips.slice(-1), ...photos.slice(2)].slice(0, 3);
  while (picks.length < 3) picks.push({on: 'TODO', image: `TODO: chưa đủ ảnh cảnh / clip B-roll (node scripts/links.mjs scene-image ${slug} "<cảnh>"; node scripts/tvc.mjs new ${slug} --kind dong-goi)`});
  return picks;
}

const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Ho_Chi_Minh'}).format(new Date());

main(async () => {
  const {flags, positional} = parseArgs(process.argv.slice(2), ['style', 'duration', 'character', 'count', 'provider', 'model', 'mode', 'presenter', 'format', 'camera']);
  const product = getProduct(positional[0]);
  const quality = productQualityIssues(product);
  if (quality.errors.length && !flags.force) {
    throw new Error(`Từ chối tạo video (sản phẩm không đạt chất lượng): ${quality.errors.join('; ')}. Dùng --force nếu vẫn muốn ép tạo.`);
  }
  for (const w of quality.warnings) console.warn(`⚠ ${w}`);
  const style = flags.style ?? (config.style === 'auto' ? null : config.style);
  let rawProvider = String(flags.provider ?? providerOf({})).trim().toLowerCase();
  let flowModel = flags.model ? normalizeFlowModel(flags.model) : null;
  if (flags.model && !flowModel) throw new Error('--model phải là veo-fast, veo-lite, omni hoặc keep');
  // Shorthand aliases: --provider veo / veo-fast / veo-lite / omni → provider=flow + corresponding flowModel
  if (['veo', 'veo-fast', 'veo-lite', 'omni'].includes(rawProvider)) {
    flowModel ??= normalizeFlowModel(rawProvider);
    rawProvider = 'flow';
  }
  const provider = rawProvider;
  if (!['flow', 'muse'].includes(provider)) throw new Error('--provider phải là flow, muse, veo, veo-fast hoặc veo-lite');
  let flowMode = null;
  if (flags.mode) {
    const m = String(flags.mode).trim().toLowerCase();
    if (['frames', 'frame', 'khung-hinh', 'khung_hinh'].includes(m)) flowMode = 'frames';
    else if (['ingredients', 'ingredient', 'thanh-phan', 'thanh_phan'].includes(m)) flowMode = 'ingredients';
    else throw new Error('--mode phải là frames (Khung hình) hoặc ingredients (Thành phần)');
  }
  const forProvider = {style, provider, ...(flowModel ? {flowModel} : {}), ...(flowMode ? {flowMode} : {})};
  const resolvedFlowMode = provider === 'flow' && (flowModel || flowMode) ? flowInputModeOf(forProvider) : null;
  const duration = Number(
    flags.duration ??
      (styleOption({style}, 'clipSeconds') && !(flowModel && flowModel.startsWith('veo')) ? 30 : defaultDurationOf(forProvider)),
  );
  if (!durationsOf(forProvider).includes(duration)) {
    throw new Error(`--duration phải là ${durationsOf(forProvider).join(' hoặc ')} khi provider là ${provider}${flowModel ? ` (${flowModel})` : ''}`);
  }
  const rawChar = flags.character ?? (config.character === 'auto' ? null : config.character);
  const character = rawChar ? await resolveCharacterId(rawChar) : null;
  if (rawChar && !character) throw new Error(`Không có nhân vật ${rawChar}`);
  // Product-only styles (tvc): no character, concept or outfit in the script.
  // The concept is picked by the machine, so the whole wardrobe keeps rotating: the freshest look
  // family that fits the product, a different family for each video of the batch. With several
  // characters and none chosen it stays a TODO listing one concept per family, freshest first.
  const clips = Math.round(duration / clipSecondsOf(forProvider));
  const salesHost = style === 'chot_don';
  let tvcInsert = null;
  if (flags.tvc) {
    if (isProductOnly({style: flags.style})) throw new Error('--tvc dành cho video có nhân vật, không dùng với style chỉ quay sản phẩm');
    const source = tvcClips(product.slug).at(-1);
    if (!source) throw new Error(`Sản phẩm ${product.slug} chưa có clip TVC nguồn: node scripts/tvc.mjs new ${product.slug}`);
    tvcInsert = {
      on: 'TODO: 8–14 từ nguyên văn trong dialogue, nói đúng điều đoạn TVC chiếu',
      file: source.file,
      from: `TODO: giây bắt đầu cảnh muốn cắt (xem products/${product.slug}/tvc/clip-${source.n}.jpg và shots trong clip-${source.n}.json; tránh đoạn đã dùng: node scripts/tvc.mjs list ${product.slug})`,
    };
  }
  const count = Number(flags.count ?? 1);
  mkdirSync(P.videos, {recursive: true});
  const created = await withFileLock('new-video', async () => {
    // Recompute wardrobe rotation inside the lock so parallel runs never pick the same slug or outfit family.
    const rotation = isProductOnly({style: flags.style}) ? [] : await wardrobeRotation(character ? [character] : []);
    const wearer = rotation.length === 1 ? rotation[0] : null;
    const picked = [];
    const lookFor = () => {
      if (isProductOnly({style: flags.style})) return {};
      if (!wearer) {
        const hint = rotation.map(({id, families}) => `${id}: ${families.slice(0, 12).join(', ')}`).join('; ');
        return {character: 'TODO: id nhân vật trong characters/', concept: `TODO: khoá trong character.concepts hợp sản phẩm, mỗi kiểu dáng một video, ưu tiên kiểu lâu chưa mặc (${hint})`, outfit: ''};
      }
      const productText = [product.shortName, product.title, product.category].filter(Boolean).join(' ');
      const concept = pickConcept(wearer.concepts, wearer.recent, {productText, exclude: picked, block: rules.variety?.familyBlock ?? 3});
      if (concept) picked.push(concept);
      return {character: wearer.id, concept: concept ?? 'TODO: nhân vật chưa có concepts trong character.mjs', outfit: ''};
    };
    const out = [];
    // Creative formula (presenter, review format, camera, hook, CTA, voice): only for ordinary character videos;
    // tvc (product only) and chot_don (sales host) keep their own looks.
    const allowFaceless = provider !== 'muse' || config.muse?.museFacelessOk === true;
    const creative = !isProductOnly({style: flags.style}) && !salesHost;
    const batch = [];
    const recentBase = creative ? recentLooks({limit: rules.variety?.recent ?? 12}) : [];
    const productText = [product.shortName, product.title, product.category].filter(Boolean).join(' ');
    for (let k = 0; k < count; k++) {
      const prefix = `${today()}-${product.slug}`;
      const used = new Set(readdirSync(P.videos));
      let n = 1;
      while (used.has(`${prefix}-${n}`)) n++;
      const slug = `${prefix}-${n}`;
      const dir = path.join(P.videos, slug);
      let plan = null;
      let planChar = null;
      if (creative) {
        // Videos of this batch count as recent for the next one (newest first), so a batch never repeats itself.
        const recentNow = [...batch, ...recentBase];
        const firstPass = planCreative({recent: recentNow, presenter: flags.presenter ?? 'auto', format: flags.format ?? null, camera: flags.camera ?? null, productText, allowFaceless});
        const charId = firstPass.presenter === 'character' ? (wearer?.id ?? character) : null;
        planChar = charId ? await loadCharacter(charId).catch(() => null) : null;
        plan = planCreative({recent: recentNow, presenter: flags.presenter ?? 'auto', format: flags.format ?? null, camera: flags.camera ?? null, productText, allowFaceless, deliveryProfiles: Object.keys(planChar?.deliveryProfiles ?? {})});
        batch.unshift({presenter: plan.presenter, reviewFormat: plan.reviewFormat, cameraStyle: plan.cameraStyle, hookFormula: plan.hookFormula, ctaFormula: plan.ctaFormula, voice: plan.voiceProfile ?? plan.poolVoice ?? null, deal: Boolean(plan.reviewFormat === 'san_deal')});
        console.error(`  ↳ ${slug}: người xuất hiện ${plan.presenter}${plan.forced ? ' (chỉ định)' : ''} · cách review ${plan.reviewFormat} · kiểu quay ${plan.cameraStyle ?? '-'}${plan.voiceProfile ? ` · cách nói ${plan.voiceProfile}` : ''}${plan.poolVoice ? ` · giọng lồng ${plan.poolVoice}` : ''}`);
        console.error(`    hook gợi ý: ${plan.hookChoices.join(', ')} · kết bài gợi ý: ${plan.ctaChoices.join(', ')} (ví dụ câu trong scripts/lib/creative-catalog.mjs; đã ghi gợi ý đầu tiên, đổi được)`);
      }
      const look = !plan || plan.presenter === 'character' ? lookFor() : {};
      mkdirSync(dir, {recursive: true});
      writeJson(path.join(dir, 'script.json'), {
        product: product.slug,
        ...(look.character ? {character: look.character} : {}),
        ...(plan ? {presenter: plan.presenter, ...(plan.forced ? {presenterForced: true} : {})} : {}),
        ...(plan?.presenter === 'guest' ? {guest: {gender: 'TODO: nam | nữ', age: 'TODO: số tuổi', look: 'TODO: dáng người, kiểu tóc, nét mặt (người thường, không giống người nổi tiếng)', outfit: 'TODO: đồ mặc thường ngày', dialect: 'nam', voice: 'TODO: giọng (mặc định miền Nam), tuổi, tốc độ nói, vd "giọng nữ miền Tây ngoài 30, nói chậm, ấm"'}} : {}),
        ...(plan?.presenter === 'faceless' ? {faceless: {outfit: 'TODO: đồ mặc của người không lộ mặt (chỉ thấy từ cổ trở xuống / từ phía sau)'}} : {}),
        ...(plan ? {reviewFormat: plan.reviewFormat, ...(plan.cameraStyle ? {cameraStyle: plan.cameraStyle} : {}), ...(plan.voiceProfile ? {voice: plan.voiceProfile} : {})} : {}),
        style: style ?? `TODO: ${config.styles.filter((s) => !(config.manualStyles ?? []).includes(s)).join('|')}`,
        provider,
        ...(provider === 'flow' && flowModel ? {flowModel} : {}),
        ...(provider === 'flow' && resolvedFlowMode ? {flowMode: resolvedFlowMode} : {}),
        duration,
        theme: 'affiliate',
        title: 'TODO: 6–13 từ (≤65 ký tự, cứng ≤75), nói thẳng vào sản phẩm + điểm hay/bất ngờ nhất (CẤM "Test…/Bóc thử…/Review…", CẤM "nhớ chọn…", KHÔNG ghi giá)',
        hookFormula: plan?.hookFormula ?? 'TODO',
        ...(plan?.ctaFormula ? {ctaFormula: plan.ctaFormula} : {}),
        hookText: 'TODO: ≤ 9 từ, *…* tô vàng — gọi thẳng tên sản phẩm + điểm hay/bất ngờ (KHÔNG "Test…/Coi chừng…", KHÔNG giá, KHÔNG điểm trừ/lưu ý)',
        ...(salesHost
          ? {
              offerFormula: 'TODO: cách nói giá mở / ưu đãi (phủ định 3 mốc + mỗi tài khoản 1 giá, quà kèm, freeship — KHÔNG chốt giá cố định)',
              ctaFormula: 'TODO: kiểu câu chốt giỏ hàng',
              pose: `TODO: ${Object.keys(SALES_AXES.pose).join(' | ')}`,
              persona: `TODO: ${Object.keys(SALES_AXES.persona).join(' | ')} (chọn concept hợp vai)`,
              opening: `TODO: ${Object.keys(SALES_AXES.opening).join(' | ')}`,
            }
          : {}),
        ...(look.concept ? {concept: look.concept, outfit: look.outfit} : {}),
        productVisual: product.visual ?? 'TODO: mô tả ngoại hình sản phẩm (màu, chất liệu, hình dáng) giống ảnh',
        clips: Array.from({length: clips}, (_, i) => ({
          ...(i === 0 ? {hook: salesHost ? 'TODO: câu hook nhân vật gọi rõ tên sản phẩm đời thường ngay khung hình đầu (kèm động tác cầm rõ sản phẩm)' : 'TODO: 0–3 giây đầu — giơ rõ sản phẩm trong bối cảnh dùng thật, gọi tên sản phẩm + tình huống/bài test lôi cuốn'} : {}),
          scene: 'TODO',
          action: 'TODO',
          setting: 'TODO',
          camera: '',
          dialogue: '',
        })),
        ...(tvcInsert ? {tvcInsert} : {}),
        ...(salesHost ? {tvcInserts: insertsDraft(product.slug)} : {}),
        voiceover: {enabled: null, voice: plan?.poolVoice ?? null, segments: []},
        claims: [],
        caption: 'TODO: ĐÚNG 1 câu ngắn ≤80 ký tự (cứng ≤100) nói thẳng vào sản phẩm + điểm hay/bất ngờ (CẤM "Test…/Review…", CẤM "nhớ chọn…", KHÔNG ghi giá, KHÔNG link)',
        thumbnail: {headline: 'TODO: ≤9 từ nói thẳng sản phẩm + điểm hay/bất ngờ (KHÔNG "Test…/Coi chừng…", KHÔNG ghi giá), *…* quanh cụm cần tô màu'},
        hashtags: [],
        music: null,
      });
      updateProduct(product.slug, {videos: [...new Set([...(product.videos ?? []), slug])]});
      product.videos = [...(product.videos ?? []), slug];
      out.push(path.relative(process.cwd(), dir));
    }
    return out;
  });
  for (const d of created) console.log(d);
});
