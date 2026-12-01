// TVC / B-roll source clips of a product: short Flow clips kept in products/<slug>/tvc/, cut into
// 2–4 s inserts for character videos (script.json `tvcInsert` / `tvcInserts`, pasted by assemble.mjs).
//
//   tvc/draft/script.json   script of the next clip while it is being written and rendered
//   tvc/clip-N.mp4          the clip
//   tvc/clip-N.json         its script + `shots` [{from, to, label}]: what is on screen when
//   tvc/clip-N.jpg          contact sheet, one frame per second (5 per row: row 1 = seconds 0–4…)
//   tvc/uses.json           which video used which cut (and which clean photo), so the next video takes other footage
import {existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {productDir} from './products.mjs';
import {P, ROOT, readJson, writeJson} from './util.mjs';

export const tvcDir = (slug) => path.join(productDir(slug), 'tvc');
export const draftDir = (slug) => path.join(tvcDir(slug), 'draft');

/** A script that only produces a TVC source clip: no title, caption, narration or posting. */
export const isTvcSource = (spec) => spec?.purpose === 'tvc-source';

/** Clips of a product, oldest first: [{n, file (relative to the product folder), path, info}]. */
export function tvcClips(slug) {
  const dir = tvcDir(slug);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((f) => f.match(/^clip-(\d+)\.mp4$/))
    .filter(Boolean)
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b)
    .map((n) => ({n, file: `tvc/clip-${n}.mp4`, path: path.join(dir, `clip-${n}.mp4`), info: readJson(path.join(dir, `clip-${n}.json`))}));
}

export const overlaps = (a, b) => a.file === b.file && a.from < b.from + b.duration && b.from < a.from + a.duration;

/** Same footage: the same seconds of the same clip, or the same photo with the same move. */
export const sameFootage = (a, b) => (a.image || b.image ? a.image === b.image && (a.zoom ?? 'in') === (b.zoom ?? 'in') : overlaps(a, b));

/** A video's uses: one cut (older videos, `tvcInsert`) or a list (`tvcInserts`). */
export const asList = (u) => (Array.isArray(u) ? u : u ? [u] : []);

const usesFile = (slug) => path.join(tvcDir(slug), 'uses.json');

/**
 * Footage already used, by video: {<video slug>: [{file, from, duration} | {image, zoom}]} (older
 * entries hold one object). Videos that are neither on disk nor in the posting ledger (deleted
 * drafts) no longer count.
 */
export function readUses(slug, {videosDir = P.videos, ledgerFile = path.join(ROOT, 'lich-dang.json')} = {}) {
  const all = readJson(usesFile(slug), {});
  const ledger = readJson(ledgerFile, {videos: {}})?.videos ?? {};
  return Object.fromEntries(Object.entries(all).filter(([video]) => existsSync(path.join(videosDir, video)) || ledger[video]));
}

/** Records what a video shows: a cut {file, from, duration}, a photo {image, zoom}, or a list of them. */
export function recordUse(slug, video, uses) {
  const keep = (u) => (u.image ? {image: u.image, zoom: u.zoom ?? 'in'} : {file: u.file, from: u.from, duration: u.duration});
  writeJson(usesFile(slug), {...readUses(slug), [video]: asList(uses).map(keep)});
}

/** Other videos that show the same footage as `cut`: [[video, use]…]. */
export const usedBy = (slug, cut, exceptVideo) =>
  Object.entries(readUses(slug)).flatMap(([video, uses]) => (video === exceptVideo ? [] : asList(uses).filter((u) => sameFootage(u, cut)).map((u) => [video, u])));
