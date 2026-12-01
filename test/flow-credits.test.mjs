import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseCredits, parseReset} from '../scripts/lib/flow.mjs';

test('credits from the Flow account panel (vi/en, thousands separators)', () => {
  assert.equal(parseCredits('movie_filter_auto 233 tín dụng Google Flow Đặt lại lúc 16:17 vào 10 thg 11 Nâng cấp'), 233);
  assert.equal(parseCredits('1.050 tín dụng Google Flow'), 1050);
  assert.equal(parseCredits('1,050 Google Flow credits'), 1050);
  assert.equal(parseCredits('Nâng cấp'), null);
});

test('reset time → next occurrence in local time', () => {
  const now = new Date(2026, 10, 9, 21, 0);
  const vi = new Date(parseReset('Đặt lại lúc 16:17 vào 10 thg 11', now));
  assert.deepEqual([vi.getFullYear(), vi.getMonth() + 1, vi.getDate(), vi.getHours(), vi.getMinutes()], [2026, 11, 10, 16, 17]);
  const en = new Date(parseReset('Resets at 4:17 PM on Nov 10', now));
  assert.deepEqual([en.getMonth() + 1, en.getDate(), en.getHours()], [11, 10, 16]);
  // A date well in the past rolls to next year (e.g. reading "5 thg 1" in November).
  assert.equal(new Date(parseReset('Đặt lại lúc 08:00 vào 5 thg 1', now)).getFullYear(), 2027);
  assert.equal(parseReset('không có gì'), null);
});
