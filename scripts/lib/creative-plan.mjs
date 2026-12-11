// Gợi ý "công thức sáng tạo" cho video mới từ các video gần đây (scripts/lib/variety.mjs recentLooks):
// ai xuất hiện (presenter), cách review, kiểu quay, hook, kết bài, giọng. new-video.mjs ghi kết quả vào
// script.json; `lint.mjs --recent` in cùng thông tin. Thuần tính toán, không đọc file.
import rules from '../../rules.config.mjs';
import {
  CAMERA_STYLES, CTAS, FACELESS_PRESENTERS, HOOKS, PRESENTER_IDS, REVIEW_FORMATS, catalogId, freshOrder, presenterFits,
} from './creative-catalog.mjs';
import {pickPoolVoice} from './voices.mjs';

const ids = (recent, axis, key = axis) => recent.map((r) => catalogId(axis, r[key])).filter(Boolean);

/** Presenters ordered by how far below `presenterMix` they are among the recent videos that recorded one. */
export function presenterDeficit(recent, mix = rules.variety?.presenterMix ?? {}) {
  const counted = recent.filter((r) => r.presenter);
  const total = counted.length;
  return Object.keys(mix)
    .filter((id) => PRESENTER_IDS.includes(id))
    .map((id) => ({id, want: mix[id], have: total ? counted.filter((r) => r.presenter === id).length / total : 0}))
    .sort((a, b) => b.want - b.have - (a.want - a.have));
}

/** How many of the latest `window` videos used bargain-hunting wording. */
export const dealCount = (recent, window = rules.variety?.dealHookWindow ?? 10) => recent.slice(0, window).filter((r) => r.deal).length;

/**
 * recent: fingerprints newest first. Options:
 *   presenter  'auto' | a presenter id (an explicit id is `forced`: the run-length rule only warns)
 *   format, camera   explicit ids (otherwise the freshest that fit)
 *   productText      name / category of the product (presenter fit)
 *   deliveryProfiles keys of character.deliveryProfiles (presenter character), to pick how the character speaks
 * Returns {presenter, forced, reviewFormat, cameraStyle, hookFormula, ctaFormula, hookChoices, ctaChoices, voiceProfile, poolVoice}.
 */
export function planCreative({recent = [], presenter = 'auto', format = null, camera = null, productText = '', deliveryProfiles = [], allowFaceless = true, cfg = rules.variety ?? {}} = {}) {
  const forced = presenter && presenter !== 'auto';
  if (forced && !PRESENTER_IDS.includes(presenter)) throw new Error(`presenter phải là ${PRESENTER_IDS.join(', ')} hoặc auto`);
  // Nobody speaks on screen for these presenters (SaydiVoice narrates): the provider must be able to run them (Muse is off by default).
  const allowed = (id) => allowFaceless || !FACELESS_PRESENTERS.includes(id);
  if (forced && !allowed(presenter)) throw new Error(`presenter ${presenter} cần provider flow (Muse chưa bật cho kiểu này: muse.museFacelessOk trong affiliate.config.mjs)`);

  // 1. Who is in the frame.
  const runMax = cfg.presenterRunMax ?? 3;
  const lastRun = recent.slice(0, runMax);
  const blocked = lastRun.length === runMax && lastRun.every((r) => r.presenter && r.presenter === lastRun[0].presenter) ? lastRun[0].presenter : null;
  let who = presenter;
  if (!forced) {
    const order = presenterDeficit(recent, cfg.presenterMix).map((d) => d.id);
    who = order.find((id) => id !== blocked && allowed(id) && presenterFits(id, productText)) ?? order.find((id) => id !== blocked && allowed(id)) ?? 'character';
  }

  // 2. Review format (săn deal only while the 3-in-10 cap is not reached).
  const dealBlocked = cfg.dealHookMax != null && dealCount(recent, cfg.dealHookWindow ?? 10) >= cfg.dealHookMax;
  if (format && !REVIEW_FORMATS[format]) throw new Error(`--format phải là một trong ${Object.keys(REVIEW_FORMATS).join(', ')}`);
  const formats = Object.keys(REVIEW_FORMATS).filter((f) => REVIEW_FORMATS[f].presenters.includes(who) && !(dealBlocked && REVIEW_FORMATS[f].deal));
  const reviewFormat = format ?? freshOrder(formats, ids(recent, 'reviewFormat'))[0] ?? 'test_nhanh';
  const dealFormat = Boolean(REVIEW_FORMATS[reviewFormat]?.deal);

  // 3. Camera.
  if (camera && !CAMERA_STYLES[camera]) throw new Error(`--camera phải là một trong ${Object.keys(CAMERA_STYLES).join(', ')}`);
  const cameras = Object.keys(CAMERA_STYLES).filter((c) => CAMERA_STYLES[c].presenters.includes(who));
  const cameraStyle = camera ?? freshOrder(cameras, ids(recent, 'cameraStyle'))[0] ?? null;

  // 4. Hook and CTA: bargain wording only in a săn-deal format (and never past the cap); asmr wording only in asmr.
  const asmr = reviewFormat === 'asmr';
  const hookPool = Object.keys(HOOKS).filter((id) => (dealFormat ? HOOKS[id].deal : !HOOKS[id].deal && (asmr || !id.startsWith('asmr'))));
  const ctaPool = Object.keys(CTAS).filter((id) => (dealFormat ? CTAS[id].deal : !CTAS[id].deal && (asmr || !id.startsWith('asmr'))));
  const hookChoices = freshOrder(hookPool, ids(recent, 'hookFormula')).slice(0, 3);
  const ctaChoices = freshOrder(ctaPool, ids(recent, 'ctaFormula')).slice(0, 3);

  // 5. How the person speaks / which narration voice.
  let voiceProfile = null;
  if ((who === 'character') && deliveryProfiles.length) {
    const usable = deliveryProfiles.filter((p) => dealFormat || p !== 'livestream');
    voiceProfile = freshOrder(usable.length ? usable : deliveryProfiles, recent.map((r) => r.voice).filter(Boolean))[0] ?? null;
  }
  const poolVoice = ['hands', 'faceless', 'product'].includes(who)
    ? pickPoolVoice({reviewFormat, recentVoices: recent.map((r) => r.voice).filter(Boolean)})
    : null;

  return {presenter: who, forced: Boolean(forced), reviewFormat, cameraStyle, hookFormula: hookChoices[0] ?? null, ctaFormula: ctaChoices[0] ?? null, hookChoices, ctaChoices, voiceProfile, poolVoice};
}

