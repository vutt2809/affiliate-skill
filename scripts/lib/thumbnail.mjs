// Cover image (thumbnail.jpg): a frame of the video + product photo and name + small channel logo
// (the clean layouts in rotation; older layouts add the post title, a product card, points, price), in one of the
// layouts/palettes of thumbnail-layouts.mjs, drawn as HTML in headless Chrome (this machine's
// ffmpeg has no drawtext).
//
// Layout for a 1080x1920 cover: TikTok's profile grid crops covers to 3:4 around the centre
// (y ≈ 240..1680), so every layout keeps its headline and product inside that band. The channel logo
// sits where the video has it (over Flow's Gemini sparkle, which the raw frame still shows).
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {findChrome} from './browser.mjs';
import {LAYOUTS, PALETTES} from './thumbnail-layouts.mjs';

const MIME = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'};
const dataUri = (file) => `data:${MIME[path.extname(file).toLowerCase()] ?? 'image/png'};base64,${readFileSync(file).toString('base64')}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "*chữ*" in the headline is highlighted; without any, the last two words are. */
export function headlineHtml(text) {
  const t = esc(text.trim());
  if (/\*[^*]+\*/.test(t)) return t.replace(/\*([^*]+)\*/g, '<b>$1</b>');
  const words = t.split(/\s+/);
  if (words.length < 4) return `<b>${t}</b>`;
  return `${words.slice(0, -2).join(' ')} <b>${words.slice(-2).join(' ')}</b>`;
}

/**
 * "₫\n54.000" / "54.000₫" → "54.000₫"; "28.000₫ (gốc 129.000₫)" → "28.000₫" (first amount only);
 * null when it does not look like a real price (< 1.000₫).
 */
export function formatPrice(raw) {
  const digits = (String(raw ?? '').match(/\d[\d.,]*/)?.[0] ?? '').replace(/[^\d]/g, '');
  const n = Number(digits);
  if (!digits || !Number.isFinite(n) || n < 1000) return null;
  return `${n.toLocaleString('de-DE')}₫`;
}

export {productFullName} from './products.mjs';

/**
 * Renders the cover. All images are inlined as data URIs (about:blank cannot load file://).
 * opts: {frame, frameAfter (truoc-sau only), productImage, logo: {file, size, x, y (top-left)},
 *        layout, palette (thumbnail-layouts.mjs), headline, quote, badge, name, category, price,
 *        points[], width, height, font, out}
 */
export async function renderThumbnail(opts) {
  const {width: W = 1080, height: H = 1920, font = 'Arial'} = opts;
  const s = W / 1080; // every size in the layouts is for 1080 wide
  const px = (n) => `${Math.round(n * s)}px`;
  const layout = LAYOUTS[opts.layout] ?? LAYOUTS['the-san-pham'];
  const colors = PALETTES[opts.palette] ?? PALETTES['vang-hong'];
  const logo = opts.logo;
  const o = {
    headline: opts.headline ?? '',
    quote: opts.quote ?? null,
    badge: opts.badge ?? null,
    name: opts.name ?? '',
    category: opts.category ?? null,
    price: opts.price ?? null,
    points: (opts.points ?? []).filter(Boolean).slice(0, 3),
    hasPicture: Boolean(opts.productImage),
  };
  const url = (file) => (file ? `url('${dataUri(file)}')` : 'none');

  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  :root{--accent:${colors.accent};--chip:${colors.chip};--panel:${colors.panel};--price:${colors.price};--soft:${colors.soft}}
  html,body{width:${W}px;height:${H}px;overflow:hidden;background:#111}
  body{position:relative;font-family:'${font}','Helvetica Neue',sans-serif;-webkit-font-smoothing:antialiased}
  .bg{position:absolute;inset:0;background:${url(opts.frame)} center 18%/cover no-repeat}
  ${layout.css(px)}
  /* Images as plain rules after the layout: multi-MB data URIs do not work inside CSS variables. */
  .pic{background-image:${url(opts.productImage)}}
  .bg2{background-image:${url(opts.frameAfter ?? opts.frame)}}
  .logo{position:absolute;width:${px(logo?.size ?? 240)};height:${px(logo?.size ?? 240)};left:${px(logo?.x ?? 780)};top:${px(logo?.y ?? 1620)};
     background:${url(logo?.file)} center/contain no-repeat;filter:drop-shadow(0 ${px(6)} ${px(12)} rgba(0,0,0,.45))}
  </style></head><body>
  ${layout.body(o, {esc, headline: headlineHtml})}
  ${logo?.file ? '<div class="logo"></div>' : ''}
  </body></html>`;

  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage({viewport: {width: W, height: H}, deviceScaleFactor: 1});
    await page.setContent(html, {waitUntil: 'load'});
    // Shrink the headline until it fits its band (long titles, 3+ lines); the clean layouts have none.
    await page.evaluate(() => {
      const el = document.getElementById('title');
      if (!el) return;
      const box = el.parentElement;
      let size = parseFloat(getComputedStyle(el).fontSize);
      const chip = box.querySelector('.chip');
      const cs = getComputedStyle(box);
      const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const room = () => box.clientHeight - pad - (chip ? chip.offsetHeight + 22 : 0);
      while (size > 48 && el.scrollHeight > room()) el.style.fontSize = `${(size -= 4)}px`;
    });
    await page.screenshot({path: opts.out, type: 'jpeg', quality: 90});
  } finally {
    await browser.close();
  }
  return opts.out;
}
