// Subtitles & Hook Banner. This machine's ffmpeg has no libass/drawtext, so each caption chunk is
// rendered to a transparent PNG with headless Chrome and overlaid by ffmpeg with pop-in motion.
import path from 'node:path';
import {chromium} from 'playwright-core';
import config from '../../affiliate.config.mjs';
import {findChrome} from './browser.mjs';

/** Splits text into short on-screen chunks (≤ maxWords, breaking at punctuation first). */
export function chunkText(text, maxWords = 6) {
  const phrases = text.split(/(?<=[,.!?…;:])\s+/).map((s) => s.trim()).filter(Boolean);
  const chunks = [];
  for (const phrase of phrases) {
    const words = phrase.split(/\s+/);
    const n = Math.ceil(words.length / maxWords);
    const size = Math.ceil(words.length / n);
    for (let i = 0; i < words.length; i += size) chunks.push(words.slice(i, i + size).join(' '));
  }
  return chunks;
}

/**
 * Timed captions for spoken segments [{text, start, end}] → [{text, start, end}],
 * splitting each segment by character share. `maxWords` defaults to 5 for snappy TikTok pacing.
 */
export function timeChunks(segments, maxWords = 5) {
  const out = [];
  for (const seg of segments) {
    const chunks = chunkText(seg.text, maxWords);
    const total = chunks.reduce((s, c) => s + c.length, 0) || 1;
    let t = seg.start;
    for (const c of chunks) {
      const d = ((seg.end - seg.start) * c.length) / total;
      out.push({text: c.replace(/[,;:]$/, ''), start: Number(t.toFixed(2)), end: Number((t + d).toFixed(2))});
      t += d;
    }
  }
  return out;
}

/** A solid black outline from text-shadows all around (works for any HTML text). */
function outline(r = 5.5) {
  const parts = [];
  for (let a = 0; a < 360; a += 22.5) {
    const rad = (a * Math.PI) / 180;
    parts.push(`${(Math.cos(rad) * r).toFixed(1)}px ${(Math.sin(rad) * r).toFixed(1)}px 0 #000`);
  }
  return [...parts, '0 8px 18px rgba(0,0,0,.72)'].join(',');
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Words that naturally carry sensations, proof or CTAs — highlighted in gold/mint for visual punch
// (price/currency words excluded so on-screen captions never emphasize price figures).
const POWER_WORD_RE = /^(\d+|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|hời|freeship|ngay|liền|êm|thơm|sạch|ấm|mát|nhạy|dày|bền|xịn|ngon|sang|giỏ|hàng)[.!?,…]*$/i;

function highlightChunkHtml(text) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return `<b class="gold">${esc(text)}</b>`;
  let marked = false;
  const htmlWords = words.map((w) => {
    const clean = w.replace(/^[("'«]+|[)"'».,!?…]+$/g, '');
    if (POWER_WORD_RE.test(clean)) {
      marked = true;
      return `<b class="gold">${esc(w)}</b>`;
    }
    return esc(w);
  });
  if (!marked) {
    htmlWords[htmlWords.length - 1] = `<b class="mint">${esc(words.at(-1))}</b>`;
  }
  return htmlWords.join(' ');
}

/** Renders captions to PNG files in dir; returns [{...caption, file, width, height}]. */
export async function renderCaptionImages(captions, dir) {
  if (!captions.length) return [];
  const width = Math.round(config.output.width * 0.90);
  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage({viewport: {width, height: 600}, deviceScaleFactor: 1});
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:transparent}
      #w{width:${width}px;text-align:center;padding:8px 0}
      #c{
        display:inline-block;max-width:${width - 24}px;padding:12px 26px;text-align:center;
        background:rgba(12,14,22,.46);border-radius:24px;
        border:2px solid rgba(255,255,255,.16);
        font:900 64px/1.16 '${config.assemble.subtitleFont}', 'Arial Black', sans-serif;color:#fff;
        letter-spacing:-0.01em;
        text-shadow:${outline(5.5)};
        box-shadow:0 10px 24px rgba(0,0,0,.38);
      }
      #c b.gold{color:#ffe14d;text-shadow:${outline(5.5)},0 0 16px rgba(255,225,77,.48)}
      #c b.mint{color:#6efacc;text-shadow:${outline(5.5)},0 0 16px rgba(110,250,204,.42)}
    </style></head><body><div id="w"><div id="c"></div></div></body></html>`);
    const out = [];
    for (const [i, cap] of captions.entries()) {
      const html = highlightChunkHtml(cap.text);
      await page.evaluate((h) => (document.getElementById('c').innerHTML = h), html);
      const box = await page.locator('#c').boundingBox();
      const file = path.join(dir, `cap-${String(i).padStart(3, '0')}.png`);
      await page.locator('#c').screenshot({path: file, omitBackground: true});
      out.push({...cap, file, width: Math.round(box.width), height: Math.round(box.height)});
    }
    return out;
  } finally {
    await browser.close();
  }
}

function pickHookKicker(text, explicit) {
  if (explicit) return String(explicit).trim().toUpperCase();
  const low = String(text ?? '').toLowerCase();
  if (/(đừng|coi chừng|kẻo|cẩn thận|nhớ soi|nhớ coi|sai lầm|mất tiền|tiền oan|bị hớ|bẫy|khoan|tránh|thiếu)/.test(low)) {
    return 'LƯU Ý TRƯỚC KHI MUA';
  }
  if (/(test|thử|kỳ|đếm|bóc|đổ|cân|đo|lắc|bẻ|soi)/.test(low)) {
    return 'TEST THỰC TẾ';
  }
  if (/\?/.test(low)) {
    return 'KIỂM CHỨNG NGAY';
  }
  return 'SOI KỸ SẢN PHẨM';
}

/**
 * The hook line shown big at the top for the first seconds (script.json `hookText`): most people scroll with
 * the sound off, so the first line must be readable at a glance. `*…*` marks the words painted yellow.
 * Returns {file, width, height}.
 */
export async function renderHookBanner(text, dir, opts = {}) {
  const width = Math.round(config.output.width * 0.96);
  const kicker = pickHookKicker(text, opts.kicker);
  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage({viewport: {width, height: 780}, deviceScaleFactor: 1});
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:transparent}
      #w{width:${width}px;text-align:center;padding:8px 0}
      #pad{display:inline-block;padding:28px 28px 20px}
      .wrap{position:relative;display:inline-flex;flex-direction:column;align-items:center}
      .kicker{
        position:relative;z-index:2;margin-bottom:-16px;
        padding:6px 22px;border-radius:999px;
        background:linear-gradient(90deg,#ff2d55 0%,#ff6a00 100%);
        border:3px solid #ffe657;color:#fff;
        font:900 22px/1.1 '${config.assemble.subtitleFont}','Arial Black',sans-serif;
        letter-spacing:.07em;white-space:nowrap;
        box-shadow:0 6px 18px rgba(0,0,0,.55);
      }
      #c{
        display:inline-block;max-width:${width - 64}px;padding:24px 30px 16px;text-align:center;
        text-wrap:balance;
        background:linear-gradient(180deg,rgba(12,14,22,.92) 0%,rgba(20,22,34,.90) 100%) padding-box,
                   linear-gradient(120deg,#ffe657 0%,#ff8c1a 55%,#ff2d55 100%) border-box;
        border:4px solid transparent;border-radius:24px;
        box-shadow:0 14px 34px rgba(0,0,0,.62),0 0 24px rgba(255,140,26,.28);
        font:900 62px/1.12 '${config.assemble.subtitleFont}', 'Arial Black', sans-serif;color:#fff;text-transform:uppercase;
        letter-spacing:-.01em;
        text-shadow:${outline(5)}
      }
      #c b{color:#ffe657;text-shadow:${outline(5)},0 0 18px rgba(255,230,87,.70)}
    </style></head><body><div id="w"><div id="pad"><div class="wrap"><div class="kicker">${esc(kicker)}</div><div id="c"></div></div></div></div></body></html>`);
    const html = esc(text).replace(/\*([^*]+)\*/g, '<b>$1</b>');
    await page.evaluate((h) => (document.getElementById('c').innerHTML = h), html);
    const box = await page.locator('#pad').boundingBox();
    const file = path.join(dir, 'hook-banner.png');
    await page.locator('#pad').screenshot({path: file, omitBackground: true});
    return {file, width: Math.round(box.width), height: Math.round(box.height)};
  } finally {
    await browser.close();
  }
}
