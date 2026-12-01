// Clean outfit picture of a video (videos/<video>/outfit.jpg): only the clothes, shoes and
// accessories on a white background, no person. It goes to Google Flow as a reference picture with
// the portrait and the product for every clip of the video, so the outfit keeps its colours and
// details from clip to clip (the text description alone drifts).
//
//   outfit.json  {file, ok, prompt, madeAt, account}: ok = checked by Claude (no person, right
//                colours and pieces); only an approved picture is sent to Flow.
//
// Wardrobe (characters/<id>/outfits/<concept>.jpg + .json): the same picture made once per concept
// and kept, so a video wearing a concept copies it instead of asking Flow again. A wardrobe picture
// is used only while the concept's outfit text is still the one it was made from.
import {copyFileSync, existsSync, mkdirSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {P, readJson, writeJson} from './util.mjs';

export const outfitFile = (videoDir) => path.join(videoDir, 'outfit.jpg');
const stateFile = (videoDir) => path.join(videoDir, 'outfit.json');

export const readOutfit = (videoDir) => readJson(stateFile(videoDir), null);
export const writeOutfit = (videoDir, state) => writeJson(stateFile(videoDir), state);

/** The approved outfit picture of the video, or null. */
export function approvedOutfit(videoDir) {
  const state = readOutfit(videoDir);
  return state?.ok && existsSync(outfitFile(videoDir)) ? outfitFile(videoDir) : null;
}

export const wardrobeDir = (characterId) => path.join(P.characters, characterId, 'outfits');
export const wardrobeFile = (characterId, concept) => path.join(wardrobeDir(characterId), `${concept}.jpg`);
const wardrobeStateFile = (characterId, concept) => path.join(wardrobeDir(characterId), `${concept}.json`);
export const readWardrobe = (characterId, concept) => readJson(wardrobeStateFile(characterId, concept), null);
export function writeWardrobe(characterId, concept, state) {
  mkdirSync(wardrobeDir(characterId), {recursive: true});
  writeJson(wardrobeStateFile(characterId, concept), state);
}

/** Concepts with a wardrobe picture (approved or not). */
export const wardrobeConcepts = (characterId) =>
  (existsSync(wardrobeDir(characterId)) ? readdirSync(wardrobeDir(characterId)) : []).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4));

/**
 * The approved wardrobe picture of a concept, or null: none, not approved yet, or made from an
 * outfit text that has since been edited in character.mjs.
 */
export function approvedWardrobe(characterId, concept, outfitText) {
  const state = readWardrobe(characterId, concept);
  return state?.ok && state.outfit === outfitText && existsSync(wardrobeFile(characterId, concept)) ? wardrobeFile(characterId, concept) : null;
}

/** Copies an approved wardrobe picture into the video as its approved outfit picture. */
export function useWardrobe(videoDir, characterId, concept, outfitText) {
  const src = approvedWardrobe(characterId, concept, outfitText);
  if (!src) return null;
  copyFileSync(src, outfitFile(videoDir));
  const state = readWardrobe(characterId, concept);
  writeOutfit(videoDir, {file: 'outfit.jpg', ok: true, okAt: new Date().toISOString(), outfit: outfitText, prompt: state.prompt, madeAt: state.madeAt, account: state.account, fromWardrobe: concept});
  return outfitFile(videoDir);
}

/** Keeps an approved video picture as the wardrobe picture of its concept (when it has none yet). */
export function keepInWardrobe(videoDir, characterId, concept, outfitText) {
  if (!concept || readWardrobe(characterId, concept)?.ok) return false;
  const state = readOutfit(videoDir);
  if (!state?.ok || state.outfit !== outfitText) return false;
  mkdirSync(wardrobeDir(characterId), {recursive: true});
  copyFileSync(outfitFile(videoDir), wardrobeFile(characterId, concept));
  writeWardrobe(characterId, concept, {file: `${concept}.jpg`, ok: true, okAt: state.okAt, outfit: outfitText, prompt: state.prompt, madeAt: state.madeAt, account: state.account});
  return true;
}

/** Prompt for the outfit alone: ghost mannequin on white, nothing of a person. */
export const outfitPrompt = (outfit) =>
  'Ảnh chụp sản phẩm thời trang kiểu ma-nơ-canh vô hình (ghost mannequin) trên nền trắng trơn, khung dọc 9:16. ' +
  `Trọn bộ trang phục: ${outfit}. ` +
  'Bộ đồ đứng dáng như đang được mặc nhưng KHÔNG có người: không đầu, không mặt, không tóc, không tay, không chân, không da người, không ma-nơ-canh. ' +
  'Đủ cả bộ từ trên xuống dưới; giày và phụ kiện có trong mô tả đặt gọn bên dưới hoặc bên cạnh bộ đồ. Chỉ vẽ đúng các món có trong mô tả, không thêm món nào khác (không túi, mũ, kính, trang sức nếu mô tả không nhắc). ' +
  'Đúng màu thật, thấy rõ chất liệu, kiểu dáng, đường may và chi tiết. Ánh sáng studio đều, không chữ, không logo.';
