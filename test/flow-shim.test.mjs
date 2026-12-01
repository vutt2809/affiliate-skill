// The vendored Flow content scripts must load under the chrome.runtime shim and talk to Node
// through the bridge. Uses a local page (no Google account, no credit).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {findChrome} from '../scripts/lib/browser.mjs';
import {initScript} from '../scripts/lib/flow.mjs';

test('Flow script loads under the shim and reports through the bridge', async () => {
  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage();
    const messages = [];
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.exposeBinding('__aaBridge', async (_s, m) => {
      messages.push(m);
      return m.type === 'state' ? {state: {}} : {};
    });
    await page.addInitScript(initScript());
    await page.goto('data:text/html,<p>not flow</p>');
    const listeners = await page.evaluate(() => window.__aaListeners?.length ?? 0);
    assert.ok(listeners >= 1, 'flow.js registered its run listener');
    await page.evaluate(() =>
      window.__aaListeners.forEach((l) => l({type: 'run', job: {id: 'j1', kind: 'google_flow_video', payload: {prompt: 'test prompt'}}}, {}, () => {})),
    );
    await new Promise((r) => setTimeout(r, 3500));
    assert.deepEqual(errors, []);
    assert.ok(messages.some((m) => m.type === 'say'), 'progress messages reach Node');
  } finally {
    await browser.close();
  }
});
