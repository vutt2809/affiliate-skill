// Caption hashtags of a post (scripts/publish.mjs), from channels.config.mjs:
//   hashtags             brand hashtags of the channel, always first (e.g. #vukaykhampha #vukayreview)
//   mergeScriptHashtags  true: then the product hashtags the script was written with (script.json `hashtags`)
//   maxHashtags          keep at most this many in all (brand ones are never dropped first)
// `hashtags` unset → only the script's hashtags; `hashtags: []` with merge off → no hashtag at all.

/** Comparison key of a hashtag: no leading #, lower case. */
export const tagKey = (t) => String(t ?? '').trim().replace(/^#+/, '').toLowerCase();

/** "#Vu Kay" / "vukay" → "#VuKay" / "#vukay"; empty → ''. */
export function normalizeTag(t) {
  const body = String(t ?? '').trim().replace(/^#+/, '').replace(/\s+/g, '');
  return body ? `#${body}` : '';
}

/** Hashtags that go into the caption, in order, without duplicates. */
export function postHashtags(ch = {}, scriptTags = []) {
  const brand = ch.hashtags;
  const list = brand == null ? scriptTags : ch.mergeScriptHashtags ? [...brand, ...(scriptTags ?? [])] : brand;
  const seen = new Set();
  const out = [];
  for (const raw of list ?? []) {
    const tag = normalizeTag(raw);
    const key = tagKey(tag);
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  const max = Number(ch.maxHashtags);
  return Number.isFinite(max) && max > 0 ? out.slice(0, max) : out;
}

/** Hashtags found in a caption that is already posted. */
export const hashtagsIn = (text) => String(text ?? '').match(/#[\p{L}\p{N}_]+/gu) ?? [];
