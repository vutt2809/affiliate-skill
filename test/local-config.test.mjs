import assert from 'node:assert/strict';
import {test} from 'node:test';
import {deepMerge} from '../scripts/lib/local-config.mjs';

test('local config: objects merge key by key, plain arrays are replaced', () => {
  const base = {flow: {accounts: [], timeoutMinutes: 5, browser: 'auto-profile'}, a: 1};
  const out = deepMerge(base, {flow: {accounts: [{label: 'x', email: 'a@b.c'}]}});
  assert.deepEqual(out.flow.accounts, [{label: 'x', email: 'a@b.c'}]);
  assert.equal(out.flow.timeoutMinutes, 5);
  assert.equal(out.a, 1);
});

test('local config: arrays of objects with an id (channels) merge by id; new ids are added', () => {
  const base = {channels: [{id: 'k1', name: 'Kênh 1', accounts: []}, {id: 'k2', name: 'Kênh 2', accounts: []}]};
  const out = deepMerge(base, {channels: [{id: 'k1', accounts: [{platform: 'tiktok', accountId: 'z'}]}, {id: 'k3', name: 'Kênh 3'}]});
  assert.equal(out.channels.length, 3);
  assert.equal(out.channels[0].name, 'Kênh 1');
  assert.deepEqual(out.channels[0].accounts, [{platform: 'tiktok', accountId: 'z'}]);
  assert.deepEqual(out.channels[1], {id: 'k2', name: 'Kênh 2', accounts: []});
  assert.equal(out.channels[2].id, 'k3');
});

test('local config: the real config files load and pick up the local overrides when present', async () => {
  const {default: affiliate} = await import('../affiliate.config.mjs');
  const {default: channels} = await import('../channels.config.mjs');
  assert.ok(Array.isArray(affiliate.flow.accounts));
  assert.ok(channels.channels.some((c) => c.id === 'vukaykhampha'));
});
