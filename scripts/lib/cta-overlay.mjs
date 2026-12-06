// Cart call-to-action overlay & floating product spotlight card.
// Drawn as high-contrast transparent PNGs in headless Chrome (this machine's ffmpeg has no drawtext);
// assemble.mjs animates them (slide-in card + smooth bouncing 3D chevron pointer).
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import config from '../../affiliate.config.mjs';
import {findChrome} from './browser.mjs';

const BOLT_SVG = `<svg viewBox="0 0 16 18" width="15" height="17" fill="currentColor" style="vertical-align:-2px;margin-right:4px"><path d="M9.5 1L2 10h5.2L6.2 17L14 7.8H8.6L9.5 1z"/></svg>`;
const LENS_SVG = `<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" style="vertical-align:-3px;margin-right:5px"><circle cx="8.8" cy="8.8" r="5.8"/><path d="M13.3 13.3L17.5 17.5"/></svg>`;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function toDataUrl(file) {
  if (!file || !existsSync(file)) return null;
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
}

// Glossy 3D TikTok Shop shopping bag SVG with handle, inner specular shine, and golden lightning star.
const SHOP_BAG_SVG = `<svg viewBox="0 0 64 64" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bagBg" x1="6" y1="6" x2="58" y2="60" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ff8a00"/>
      <stop offset="48%" stop-color="#ff3b5c"/>
      <stop offset="100%" stop-color="#d90448"/>
    </linearGradient>
    <linearGradient id="bagRim" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#fff4b8"/>
      <stop offset="50%" stop-color="#ff7a3d"/>
      <stop offset="100%" stop-color="#ff2d55"/>
    </linearGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="18" fill="url(#bagBg)" stroke="url(#bagRim)" stroke-width="2.8"/>
  <path d="M8 19C8 10.7 14.7 4 23 4H41C49.3 4 56 10.7 56 19V24C44 29 22 29 8 23V19Z" fill="rgba(255,255,255,0.22)"/>
  <path d="M23 24V20C23 15 27 11 32 11C37 11 41 15 41 20V24" stroke="#fff" stroke-width="4.2" stroke-linecap="round"/>
  <path d="M16.5 23.5H47.5L45 49.5C44.7 52.1 42.5 54 39.9 54H24.1C21.5 54 19.3 52.1 19 49.5L16.5 23.5Z" fill="#fff"/>
  <path d="M33.8 28.5L26.5 38.8H32.2L30.2 48.2L38.5 37.4H32.8L33.8 28.5Z" fill="#ee1d52"/>
</svg>`;

// Sleek 3D gradient cascading chevron pointer + glowing target ring at tip.
const POINTER_ARROW_SVG = `<svg viewBox="0 0 168 216" width="168" height="216" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="arrMain" x1="84" y1="14" x2="84" y2="188" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ffe96b"/>
      <stop offset="42%" stop-color="#ff6a1a"/>
      <stop offset="100%" stop-color="#ee1d52"/>
    </linearGradient>
    <linearGradient id="arrGloss" x1="56" y1="20" x2="96" y2="150" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="rgba(255,255,255,0.68)"/>
      <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
    </linearGradient>
    <filter id="arrShadow" filterUnits="userSpaceOnUse" x="0" y="0" width="168" height="216">
      <feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#000" flood-opacity="0.52"/>
      <feDropShadow dx="0" dy="0" stdDeviation="7" flood-color="#ff3b5c" flood-opacity="0.42"/>
    </filter>
  </defs>
  <!-- Cascading upper glow chevrons -->
  <path d="M52 16L84 44L116 16" stroke="#ffe14d" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" opacity="0.58" filter="url(#arrShadow)"/>
  <path d="M44 42L84 76L124 42" stroke="#ff922b" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" filter="url(#arrShadow)"/>
  <!-- Main 3D rounded pointer arrow -->
  <g filter="url(#arrShadow)">
    <path d="M64 70C64 64.5 68.5 60 74 60H94C99.5 60 104 64.5 104 70V122H127.5C134.8 122 138.9 130.5 134.1 136.1L90.6 186.8C87.1 190.9 80.9 190.9 77.4 186.8L33.9 136.1C29.1 130.5 33.2 122 40.5 122H64V70Z"
          fill="url(#arrMain)" stroke="#ffffff" stroke-width="5.5" stroke-linejoin="round"/>
    <path d="M71 67H86V129H50L81 174L68 129H71V67Z" fill="url(#arrGloss)"/>
  </g>
  <!-- Target pulse ring at tip -->
  <ellipse cx="84" cy="198" rx="34" ry="9" stroke="#ffe14d" stroke-width="4" opacity="0.88"/>
  <ellipse cx="84" cy="198" rx="18" ry="4.8" fill="#ffe14d" opacity="0.95"/>
</svg>`;

/**
 * Renders cta-arrow.png and cta-button.png into dir → {arrow: {file, width, height}, button: {file, width, height}}.
 * Supports optional productImage & price to render an authentic TikTok Shop mini product anchor card.
 */
export async function renderCtaImages(dir, {label = 'Giỏ hàng', productImage = null, price = null, badge = null} = {}) {
  const font = config.assemble.subtitleFont ?? 'Arial';
  const photoUrl = toDataUrl(productImage);
  const topTagHtml = badge
    ? esc(badge)
    : `${BOLT_SVG}${esc(price ? `DEAL CHỈ ${price}` : 'XEM GIÁ TRONG GIỎ')}`;
  const mainLabel = label === 'Giỏ hàng' ? 'Bấm Giỏ Hàng' : label;
  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage({viewport: {width: 960, height: 700}, deviceScaleFactor: 1});
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box}
      html,body{margin:0;background:transparent;font-family:'${font}','Arial Black',sans-serif}
      .pad{display:inline-block;padding:18px 24px}
      #arrow-wrap{display:inline-block;padding:8px 14px}
      #button{
        display:inline-flex;align-items:center;gap:16px;max-width:690px;
        padding:12px 20px 12px 12px;border-radius:28px;
        background:linear-gradient(135deg,rgba(17,19,28,.96) 0%,rgba(34,22,38,.95) 100%) padding-box,
                   linear-gradient(135deg,#ffe14d 0%,#ff6a00 48%,#ee1d52 100%) border-box;
        border:3.5px solid transparent;
        box-shadow:0 14px 30px rgba(0,0,0,.62),0 0 22px rgba(238,29,82,.42);
      }
      .visual{position:relative;width:88px;height:88px;flex:0 0 88px}
      .thumb{
        width:88px;height:88px;border-radius:20px;background:#fff;
        border:2.5px solid rgba(255,225,77,.9);overflow:hidden;
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 6px 16px rgba(0,0,0,.38);
      }
      .thumb img{width:100%;height:100%;object-fit:contain}
      .mini-bag{position:absolute;right:-7px;bottom:-7px;width:40px;height:40px;filter:drop-shadow(0 4px 8px rgba(0,0,0,.5))}
      .big-bag{width:86px;height:86px;flex:0 0 86px;filter:drop-shadow(0 6px 14px rgba(238,29,82,.45))}
      .info{display:flex;flex-direction:column;gap:7px;min-width:0}
      .tag-row{display:flex;align-items:center;gap:8px}
      .tag{
        display:inline-flex;align-items:center;padding:4px 12px;border-radius:999px;
        background:linear-gradient(90deg,#ffe14d 0%,#ffb703 100%);
        color:#151515;font-weight:900;font-size:19px;letter-spacing:.02em;line-height:1.1;
        box-shadow:0 3px 10px rgba(255,225,77,.35);white-space:nowrap;
      }
      .main-row{display:flex;align-items:center;gap:12px}
      .label{
        color:#fff;font-weight:900;font-size:35px;line-height:1.05;white-space:nowrap;
        overflow:hidden;text-overflow:ellipsis;max-width:340px;
        text-shadow:0 3px 10px rgba(0,0,0,.65);
      }
      .buy-pill{
        display:inline-flex;align-items:center;justify-content:center;
        padding:9px 16px;border-radius:16px;
        background:linear-gradient(135deg,#ff5e3a 0%,#ee1d52 100%);
        color:#fff;font-weight:900;font-size:23px;line-height:1;white-space:nowrap;
        box-shadow:inset 0 2px 2px rgba(255,255,255,.38),0 6px 14px rgba(238,29,82,.5);
      }
    </style></head><body>
      <div id="arrow-wrap">${POINTER_ARROW_SVG}</div>
      <br/>
      <div class="pad" id="button-wrap">
        <div id="button">
          ${photoUrl
            ? `<div class="visual"><div class="thumb"><img src="${photoUrl}" alt=""/></div><div class="mini-bag">${SHOP_BAG_SVG}</div></div>`
            : `<div class="big-bag">${SHOP_BAG_SVG}</div>`}
          <div class="info">
            <div class="tag-row"><span class="tag">${topTagHtml}</span></div>
            <div class="main-row">
              <span class="label">${esc(mainLabel)}</span>
              <span class="buy-pill">MUA NGAY ›</span>
            </div>
          </div>
        </div>
      </div>
    </body></html>`);
    const out = {};
    for (const [key, sel] of [['arrow', '#arrow-wrap'], ['button', '#button-wrap']]) {
      const el = page.locator(sel);
      const box = await el.boundingBox();
      const file = path.join(dir, `cta-${key}.png`);
      await el.screenshot({path: file, omitBackground: true});
      out[key] = {file, width: Math.round(box.width), height: Math.round(box.height)};
    }
    return out;
  } finally {
    await browser.close();
  }
}

/**
 * Renders a sleek floating "SOI CẬN CẢNH" product close-up card (`spotlight.png`) so the viewer gets
 * a crisp studio packshot view of the product right alongside the reviewer during the mid-clip showcase.
 */
export async function renderProductSpotlight(dir, {productImage, name = '', price = null, badge = null} = {}) {
  const photoUrl = toDataUrl(productImage);
  if (!photoUrl) return null;
  const font = config.assemble.subtitleFont ?? 'Arial';
  const topChipHtml = badge ? `${LENS_SVG}${esc(badge)}` : `${LENS_SVG}SOI CẬN CẢNH`;
  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage({viewport: {width: 520, height: 620}, deviceScaleFactor: 1});
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box}
      html,body{margin:0;background:transparent;font-family:'${font}','Arial Black',sans-serif}
      #spot-wrap{display:inline-block;padding:14px 16px}
      .card{
        width:264px;padding:12px;border-radius:26px;
        background:linear-gradient(160deg,rgba(18,20,30,.92) 0%,rgba(32,24,42,.90) 100%) padding-box,
                   linear-gradient(145deg,#ffe14d 0%,#ffffff 45%,#ff4d6d 100%) border-box;
        border:3px solid transparent;
        box-shadow:0 14px 30px rgba(0,0,0,.58),0 0 20px rgba(255,225,77,.26);
        display:flex;flex-direction:column;align-items:center;gap:8px;
      }
      .chip{
        padding:5px 12px;border-radius:999px;
        background:linear-gradient(90deg,#ffe14d,#ffb703);color:#111;
        font-weight:900;font-size:17px;letter-spacing:.03em;text-transform:uppercase;
        box-shadow:0 4px 10px rgba(0,0,0,.3);white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis;
      }
      .pic-box{
        width:234px;height:234px;border-radius:18px;
        background:radial-gradient(circle at 50% 42%,#ffffff 0%,#f3f4f8 100%);
        display:flex;align-items:center;justify-content:center;padding:8px;overflow:hidden;
        box-shadow:inset 0 0 0 2px rgba(255,255,255,.8);
      }
      .pic-box img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 6px 12px rgba(0,0,0,.16))}
      .foot{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:2px 4px 0}
      .foot.no-price{justify-content:center}
      .pname{
        flex:1;min-width:0;color:#fff;font-weight:800;font-size:21px;line-height:1.2;
        display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
      }
      .foot.no-price .pname{text-align:center}
      .pprice{
        padding:6px 12px;border-radius:12px;background:#ee1d52;color:#fff;
        font-weight:900;font-size:22px;white-space:nowrap;box-shadow:0 4px 10px rgba(238,29,82,.45);
      }
    </style></head><body>
      <div id="spot-wrap">
        <div class="card">
          <div class="chip">${topChipHtml}</div>
          <div class="pic-box"><img src="${photoUrl}" alt=""/></div>
          ${name || price ? `<div class="foot${price ? '' : ' no-price'}">${name ? `<div class="pname">${esc(name)}</div>` : ''}${price ? `<div class="pprice">${esc(price)}</div>` : ''}</div>` : ''}
        </div>
      </div>
    </body></html>`);
    const el = page.locator('#spot-wrap');
    const box = await el.boundingBox();
    const file = path.join(dir, 'product-spotlight.png');
    await el.screenshot({path: file, omitBackground: true});
    return {file, width: Math.round(box.width), height: Math.round(box.height)};
  } finally {
    await browser.close();
  }
}
