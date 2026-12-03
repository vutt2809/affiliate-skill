// TikTok Shop: resolve share links and capture a product page for research.
// The capture is deliberately generic (visible text, JSON-LD, embedded data, images, screenshot):
// Claude reads it and writes research.md, so a page layout change doesn't break the pipeline.
import {mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {sleep} from './util.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

export const isTikTokUrl = (u) => /(^|\.)(tiktok\.com|tiktokshop\.com|tiktokv\.com)$/i.test(safeHost(u));
const safeHost = (u) => {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
};

export const productIdOf = (u) => String(u).match(/\/product\/(\d{6,})/)?.[1] ?? String(u).match(/[?&]product_id=(\d{6,})/)?.[1] ?? null;

function ogInfoOf(u) {
  try {
    const raw = new URL(u).searchParams.get('og_info');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Follows redirects of a share link (vt.tiktok.com/…) without a browser. Returns {finalUrl, productId, ogInfo}. */
export async function resolveLink(url) {
  let current = url.trim();
  for (let hop = 0; hop < 6; hop++) {
    if (productIdOf(current)) break;
    let res;
    try {
      res = await fetch(current, {redirect: 'manual', headers: {'User-Agent': UA}, signal: AbortSignal.timeout(15000)});
    } catch {
      break;
    }
    const loc = res.headers.get('location');
    if (!loc || res.status < 300 || res.status >= 400) break;
    current = new URL(loc, current).toString();
  }
  return {finalUrl: current, productId: productIdOf(current), ogInfo: ogInfoOf(current) ?? ogInfoOf(url)};
}

/** Reads the JSON array that starts at text[start] ('['), honouring strings. */
function jsonArrayAt(text, start) {
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/** Full-size gallery URLs of product `pid` from TikTok's embedded state ("images":[{url_list:[…]}]). */
export function productGallery(embedded, pid) {
  if (!pid) return [];
  let at = embedded.indexOf(`"product_id":"${pid}"`);
  while (at >= 0) {
    const key = embedded.indexOf('"images":[', at);
    if (key >= 0 && key - at < 3000) {
      try {
        const arr = JSON.parse(jsonArrayAt(embedded, key + '"images":'.length));
        const urls = arr.map((img) => img.url_list?.[0]).filter(Boolean);
        if (urls.length) return urls;
      } catch {
        /* try the next occurrence */
      }
    }
    at = embedded.indexOf(`"product_id":"${pid}"`, at + 1);
  }
  return [];
}

function parseCompactCount(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().replace(/,/g, '.');
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([kKmM]|nghìn|tr|triệu)?$/i);
  if (!m) {
    const digits = s.replace(/[^\d]/g, '');
    return digits ? Number(digits) : null;
  }
  const n = Number(m[1]);
  const unit = (m[2] ?? '').toLowerCase();
  if (unit === 'k' || unit === 'nghìn') return Math.round(n * 1000);
  if (unit === 'm' || unit === 'tr' || unit === 'triệu') return Math.round(n * 1_000_000);
  return Math.round(n);
}

/**
 * Extracts {rating, reviewCount, soldCount} from TikTok Shop visible text, JSON-LD and embedded JSON.
 */
export function extractProductStats(text = '', jsonld = [], embedded = []) {
  let rating = null;
  let reviewCount = null;
  let soldCount = null;

  for (const d of jsonld ?? []) {
    const agg = d?.aggregateRating;
    if (agg) {
      const r = Number(agg.ratingValue);
      const rc = Number(agg.reviewCount ?? agg.ratingCount);
      if (Number.isFinite(r) && r > 0 && r <= 5 && rating == null) rating = r;
      if (Number.isFinite(rc) && rc >= 0 && reviewCount == null) reviewCount = rc;
    }
  }

  const head = String(text ?? '').slice(0, 4000);
  // Pattern 1: "4.5\n70\n2.1K sold" or "4.5\n·\n70 global reviews"
  const soldMatch = head.match(/(\d+(?:[.,]\d+)?\s*[kKmM]?)\s*(?:sold|đã bán)/i);
  if (soldMatch) soldCount = parseCompactCount(soldMatch[1]);

  const revMatch =
    head.match(/(\d[\d.,]*)\s*(?:global\s+)?(?:reviews?|đánh giá)/i) ??
    head.match(/(?:^|\n)([1-5](?:\.\d)?)\s*\n\s*(\d+)\s*\n\s*\d+(?:[.,]\d+)?\s*[kKmM]?\s*(?:sold|đã bán)/im);
  if (revMatch) {
    if (revMatch[2] != null) {
      rating ??= Number(revMatch[1]);
      reviewCount ??= Number(revMatch[2]);
    } else {
      reviewCount ??= parseCompactCount(revMatch[1]);
    }
  }

  const ratingMatch =
    head.match(/(?:Customer reviews|Đánh giá của khách hàng)\s*\n+\s*([1-5](?:\.\d)?)\b/i) ??
    head.match(/\b([1-5]\.\d)\s*(?:\/\s*5|★|\*|trên 5)\b/i) ??
    head.match(/(?:^|\n)([1-5]\.\d)\s*\n\s*(?:·\s*\n\s*)?\d+/m);
  if (ratingMatch) {
    const r = Number(ratingMatch[1]);
    if (Number.isFinite(r) && r > 0 && r <= 5) rating ??= r;
  }

  const blob = Array.isArray(embedded) ? embedded.join('\n') : String(embedded ?? '');
  if (blob) {
    if (rating == null) {
      const m = blob.match(/"(?:product_rating|rating_value|average_rating)"\s*:\s*"?([1-5](?:\.\d)?)"?/);
      if (m) rating = Number(m[1]);
    }
    if (reviewCount == null) {
      const m = blob.match(/"(?:review_count|total_review_count)"\s*:\s*(\d+)/);
      if (m) reviewCount = Number(m[1]);
    }
    if (soldCount == null) {
      const m = blob.match(/"(?:sold_count|sale_count)"\s*:\s*(\d+)/);
      if (m) soldCount = Number(m[1]);
    }
  }

  return {rating, reviewCount, soldCount};
}

const CAPTCHA = /Security Check|captcha_container|oec-ttweb-captcha|verify to continue|xác minh để tiếp tục|Drag the slider|Kéo thanh trượt/i;

/**
 * Opens the product page in `page` and writes into outDir:
 *   meta.json (title, prices, jsonld, og, embedded data keys), page.txt (visible text),
 *   data.txt (embedded JSON excerpts with reviews/specs), screenshot.jpg, images/NN.jpg
 * Returns {status: 'fetched' | 'captcha' | 'error', title, price, images, error}.
 */
/** Moves the page's Chrome window on screen and to the front (the shared profile may run off-screen). */
async function showWindow(page) {
  try {
    const session = await page.context().newCDPSession(page);
    const {windowId} = await session.send('Browser.getWindowForTarget');
    await session.send('Browser.setWindowBounds', {windowId, bounds: {windowState: 'normal'}});
    await session.send('Browser.setWindowBounds', {windowId, bounds: {left: 120, top: 80, width: 1100, height: 900}});
    await page.bringToFront();
  } catch {
    /* best effort */
  }
}

export async function captureProduct(page, url, outDir, {maxImages = 8, waitForCaptchaMs = 0, onCaptcha} = {}) {
  mkdirSync(path.join(outDir, 'images'), {recursive: true});
  await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 60000});
  await sleep(4000);

  if (/tiktok\.com\/login/i.test(page.url())) {
    return {status: 'error', error: 'TikTok bắt đăng nhập để xem trang sản phẩm (đăng nhập TikTok trong Chrome dùng để lấy thông tin)'};
  }
  // Judge by what is visible: the normal page ships captcha scripts/markup in its HTML too.
  const isBlocked = async () => {
    const b = await page.evaluate(() => {
      const box = document.querySelector('#captcha_container, .captcha_verify_container, [class*="captcha-verify"]');
      const r = box?.getBoundingClientRect();
      return {visibleBox: !!(r && r.width > 100 && r.height > 100), text: (document.body?.innerText ?? '').slice(0, 3000), title: document.title};
    }).catch(() => ({visibleBox: false, text: '', title: ''}));
    return b.visibleBox || CAPTCHA.test(b.title) || /Drag the slider|Drag the puzzle|Kéo thanh trượt|Kéo mảnh ghép|verify to continue|xác minh để tiếp tục/i.test(b.text);
  };
  if (await isBlocked()) {
    // --visible: bring this window on screen and wait for YOU to solve it (never solved by the script).
    if (waitForCaptchaMs > 0) {
      await showWindow(page);
      onCaptcha?.();
      const end = Date.now() + waitForCaptchaMs;
      while (Date.now() < end && (await isBlocked())) await sleep(2000);
      if (!(await isBlocked())) {
        await sleep(3000);
        if (/\/product\//.test(page.url()) === false) await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 60000}).catch(() => {});
        await sleep(3000);
      }
    }
    if (await isBlocked()) {
      await page.screenshot({path: path.join(outDir, 'screenshot.jpg'), quality: 70, type: 'jpeg'}).catch(() => {});
      return {status: 'captcha', error: 'TikTok hiện CAPTCHA / kiểm tra bảo mật'};
    }
    // After a CAPTCHA TikTok often sends a signed-out browser to its login page.
    if (/tiktok\.com\/login/i.test(page.url())) {
      return {status: 'error', error: 'Sau CAPTCHA TikTok bắt đăng nhập: Chrome dùng để lấy thông tin chưa đăng nhập TikTok'};
    }
  }

  // Dismiss the "open the app" popup.
  await page
    .evaluate(() => {
      for (const b of document.querySelectorAll('button, [role="button"], div, span')) {
        if (/^(not now|để sau|lúc khác)$/i.test((b.innerText || '').trim())) {
          b.click();
          break;
        }
      }
    })
    .catch(() => {});
  // Scroll to load gallery, specs and reviews; click "see more" style buttons once.
  for (let i = 0; i < 10; i++) {
    await page.mouse.wheel(0, 1400).catch(() => {});
    await sleep(700);
  }
  await page
    .evaluate(() => {
      const re = /^(xem thêm|xem tất cả|see more|view more|show more|xem thêm đánh giá)/i;
      for (const b of document.querySelectorAll('button, [role="button"], span, div')) {
        const t = (b.innerText || '').trim();
        if (t.length < 30 && re.test(t)) b.click?.();
      }
    })
    .catch(() => {});
  await sleep(1500);
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
  await sleep(500);
  await page.screenshot({path: path.join(outDir, 'screenshot.jpg'), quality: 70, type: 'jpeg', fullPage: false}).catch(() => {});

  const data = await page.evaluate(() => {
    const meta = (p) => document.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.getAttribute('content') ?? null;
    const jsonld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => {
      try {
        return JSON.parse(s.textContent);
      } catch {
        return null;
      }
    }).filter(Boolean);
    const text = (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n');
    const prices = [...new Set((text.match(/(?:₫\s?[\d.,]+|[\d.,]+\s?₫|[\d.,]+\s?đ\b)/g) ?? []).map((p) => p.replace(/\s+/g, "")).slice(0, 12))];
    const imgs = [...document.images]
      .filter((i) => i.naturalWidth >= 300 && i.naturalHeight >= 300 && /^https?:/.test(i.currentSrc || i.src))
      .map((i) => ({src: i.currentSrc || i.src, w: i.naturalWidth, h: i.naturalHeight, top: i.getBoundingClientRect().top + window.scrollY}))
      .sort((a, b) => a.top - b.top);
    // Embedded app state (TikTok renders data into <script> JSON): keep excerpts mentioning product facts.
    const embedded = [...document.querySelectorAll('script')]
      .map((s) => s.textContent || '')
      .filter((t) => t.length > 200 && t.length < 3_000_000 && /product|review|sku|specification|rating/i.test(t) && /[{[]/.test(t.trim()[0] ?? ''))
      .map((t) => t.slice(0, 400_000));
    return {
      title: document.querySelector('h1')?.innerText?.trim() || meta('og:title') || document.title,
      og: {title: meta('og:title'), description: meta('og:description'), image: meta('og:image')},
      jsonld,
      text: text.slice(0, 60_000),
      prices,
      imgs,
      embedded,
    };
  });

  // Images: the product's own gallery from the embedded data (the page also shows other products'
  // images: shop items, "you may also like"), then JSON-LD/og, and page images only as a last resort.
  const pid = productIdOf(page.url()) ?? productIdOf(url);
  const gallery = productGallery(data.embedded.join('\n'), pid);
  const ldImages = data.jsonld.flatMap((d) => [d.image].flat()).filter((x) => typeof x === 'string');
  const candidates = (gallery.length ? gallery : [...ldImages, data.og.image, ...data.imgs.slice(0, 3).map((i) => i.src)]).filter(Boolean);
  const seen = new Set();
  const images = [];
  for (const src of candidates) {
    const key = src.split('?')[0].replace(/~tplv-[^.]+/, '');
    if (seen.has(key) || images.length >= maxImages) continue;
    seen.add(key);
    try {
      const res = await page.context().request.get(src, {timeout: 20000});
      if (!res.ok()) continue;
      const body = await res.body();
      const type = res.headers()['content-type'] ?? '';
      if (body.length < 8000 || !/image/.test(type)) continue;
      const ext = /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : 'jpg';
      const file = `images/${String(images.length + 1).padStart(2, '0')}.${ext}`;
      writeFileSync(path.join(outDir, file), body);
      images.push({file, src});
    } catch {
      /* skip broken image */
    }
  }

  const price = data.jsonld.map((d) => d.offers?.price ?? d.offers?.lowPrice).find(Boolean) ?? data.prices[0] ?? null;
  const stats = extractProductStats(data.text, data.jsonld, data.embedded);
  writeFileSync(path.join(outDir, 'page.txt'), `${data.title}\n${page.url()}\n\n${data.text}\n`);
  writeFileSync(path.join(outDir, 'data.txt'), data.embedded.join('\n\n----- script -----\n\n'));
  const meta = {
    capturedAt: new Date().toISOString(),
    url: page.url(),
    title: data.title,
    price,
    ...stats,
    prices: data.prices,
    og: data.og,
    jsonld: data.jsonld,
    images,
  };
  writeFileSync(path.join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  if (!data.text.trim() && !images.length) return {status: 'error', error: 'Trang trống (có thể cần đăng nhập TikTok: node scripts/login.mjs tiktok)'};
  return {status: 'fetched', title: data.title, price, ...stats, images: images.map((i) => i.file)};
}
