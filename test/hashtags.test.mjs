import assert from 'node:assert/strict';
import {test} from 'node:test';
import config from '../channels.config.mjs';
import {hashtagsIn, normalizeTag, postHashtags, tagKey} from '../scripts/lib/hashtags.mjs';

const brand = ['#vukaykhampha', '#vukayreview', '#daocaorau'];

test('hashtags: brand tags first, then the script tags, duplicates dropped', () => {
  const ch = {hashtags: brand, mergeScriptHashtags: true};
  assert.deepEqual(postHashtags(ch, ['#mangbocthucpham', '#VuKayReview', 'giadungtienich']), [
    '#vukaykhampha', '#vukayreview', '#daocaorau', '#mangbocthucpham', '#giadungtienich',
  ]);
});

test('hashtags: maxHashtags cuts the script tags, never the brand ones', () => {
  const ch = {hashtags: brand, mergeScriptHashtags: true, maxHashtags: 5};
  assert.deepEqual(postHashtags(ch, ['#a', '#b', '#c', '#d']), [...brand, '#a', '#b']);
});

test('hashtags: older settings keep working', () => {
  assert.deepEqual(postHashtags({hashtags: []}, ['#a']), []); // fixed empty list, no merge: no hashtag
  assert.deepEqual(postHashtags({hashtags: brand}, ['#a']), brand); // fixed list only
  assert.deepEqual(postHashtags({}, ['#a', 'b']), ['#a', '#b']); // no channel list: the script's
});

test('hashtags: normalising and reading back a posted caption', () => {
  assert.equal(normalizeTag(' Vu Kay '), '#VuKay');
  assert.equal(normalizeTag('##review'), '#review');
  assert.equal(normalizeTag('#'), '');
  assert.equal(tagKey('#VuKay'), 'vukay');
  assert.deepEqual(hashtagsIn('Caption.\n\n#vukaykhampha #màngbọc #a_b'), ['#vukaykhampha', '#màngbọc', '#a_b']);
});

test('hashtags: the real channel posts its brand hashtags', () => {
  const ch = config.channels.find((c) => c.id === 'vukaykhampha');
  const tags = postHashtags(ch, ['#sanpham']);
  for (const t of ch.hashtags) assert.ok(tags.includes(normalizeTag(t)));
});
