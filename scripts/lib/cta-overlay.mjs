// Cart call-to-action overlay (styleOptions.ctaArrow, style chot_don): a "Giỏ hàng" button in the
// bottom-left corner, where TikTok shows the product link, and a red arrow above it pointing down,
// shown while the character says the cart sentence. Drawn as PNGs in headless Chrome (this
// machine's ffmpeg has no drawtext); assemble.mjs overlays them, the arrow bouncing.
import path from 'node:path';
import {chromium} from 'playwright-core';
import config from '../../affiliate.config.mjs';
import {findChrome} from './browser.mjs';
import {CART} from './thumbnail-layouts.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Renders arrow.png and button.png into dir → {arrow: {file, width, height}, button: {file, width, height}}. */
export async function renderCtaImages(dir, {label = 'Giỏ hàng'} = {}) {
  const font = config.assemble.subtitleFont ?? 'Arial';
  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage({viewport: {width: 800, height: 600}, deviceScaleFactor: 1});
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:transparent}
      #arrow{display:inline-block;width:150px;height:200px;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45))}
      #button{display:inline-flex;align-items:center;gap:14px;padding:18px 34px;border-radius:999px;background:#fff;
        color:#111;font:900 56px/1 '${font}','Arial Black',sans-serif;box-shadow:0 8px 22px rgba(0,0,0,.45);border:6px solid #ee1d52}
      #button svg{color:#ee1d52;width:64px;height:64px;margin:0}
    </style></head><body>
      <div><svg id="arrow" viewBox="0 0 150 200"><path d="M50 0h50v110h45L75 200 5 110h45z" fill="#ee1d52" stroke="#fff" stroke-width="8" stroke-linejoin="round"/></svg></div>
      <div style="padding:20px"><div id="button">${CART}${esc(label)}</div></div>
    </body></html>`);
    const out = {};
    for (const id of ['arrow', 'button']) {
      const el = page.locator(`#${id}`);
      const box = await el.boundingBox();
      const file = path.join(dir, `cta-${id}.png`);
      await el.screenshot({path: file, omitBackground: true});
      out[id] = {file, width: Math.round(box.width), height: Math.round(box.height)};
    }
    return out;
  } finally {
    await browser.close();
  }
}
