// Inserts timed by speech (style chot_don): small overlaps at clip joins and the cart sentence are
// trimmed instead of stopping the render; large or hand-set overlaps are left for assemble to reject.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fitInserts} from '../scripts/lib/timeline.mjs';

const speech = (index, at, duration) => ({index, at, duration, timedBySpeech: true});
const manual = (index, at, duration) => ({index, at, duration, timedBySpeech: false});
const timings = (r) => r.inserts.map((x) => [x.index, x.at, x.duration]);

test('fitInserts: an insert running to the clip end is trimmed before the next one at the join', () => {
  const r = fitInserts([speech(1, 9.9, 3), speech(0, 6.76, 3.18)]);
  assert.deepEqual(timings(r), [[0, 6.76, 3.09], [1, 9.9, 3]]);
  assert.deepEqual(r.notes, [{index: 0, action: 'trim', reason: 'overlap', from: 3.18, to: 3.09}]);
});

test('fitInserts: large overlaps and hand-placed inserts are left alone', () => {
  const big = fitInserts([speech(0, 2, 3), speech(1, 4, 3)]);
  assert.deepEqual(timings(big), [[0, 2, 3], [1, 4, 3]]);
  assert.deepEqual(big.notes, []);
  const hand = fitInserts([manual(0, 2, 3), manual(1, 4.8, 3)]);
  assert.deepEqual(timings(hand), [[0, 2, 3], [1, 4.8, 3]]);
  assert.deepEqual(hand.notes, []);
});

test('fitInserts: an insert ends before the cart arrow, or is dropped when too little is left', () => {
  const arrow = [{start: 24, end: 27}];
  const r = fitInserts([speech(0, 21, 3.5)], arrow);
  assert.deepEqual(timings(r), [[0, 21, 2.85]]);
  assert.deepEqual(r.notes, [{index: 0, action: 'trim', reason: 'arrow', from: 3.5, to: 2.85}]);

  const short = fitInserts([speech(0, 23, 3), speech(1, 25, 2)], arrow);
  assert.deepEqual(timings(short), []);
  assert.deepEqual(short.notes.map((n) => [n.index, n.action]), [[0, 'drop'], [1, 'drop']]);

  // After the arrow, or set by hand: untouched.
  assert.deepEqual(timings(fitInserts([speech(0, 27.2, 2), manual(1, 22, 3)], arrow)), [[1, 22, 3], [0, 27.2, 2]]);
});

test('fitInserts: an overlap trim that would leave too little drops the earlier insert', () => {
  const r = fitInserts([speech(0, 9, 1.3), speech(1, 10, 3)]);
  assert.deepEqual(timings(r), [[1, 10, 3]]);
  assert.deepEqual(r.notes, [{index: 0, action: 'drop', reason: 'overlap', from: 1.3, to: 0.95}]);
});

test('fitInserts: does not change the inserts passed in', () => {
  const list = [speech(0, 6.76, 3.18), speech(1, 9.9, 3)];
  fitInserts(list, [{start: 12, end: 15}]);
  assert.deepEqual(list, [speech(0, 6.76, 3.18), speech(1, 9.9, 3)]);
});
