// Subtitles. This machine's ffmpeg has no libass/drawtext, so each caption chunk is rendered
// to a transparent PNG with headless Chrome and overlaid by ffmpeg at its time window.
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
 * splitting each segment by character share.
 */
export function timeChunks(segments) {
  const out = [];
  for (const seg of segments) {
    const chunks = chunkText(seg.text);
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
function outline(r = 5) {
  const parts = [];
  for (let a = 0; a < 360; a += 22.5) {
    const rad = (a * Math.PI) / 180;
    parts.push(`${(Math.cos(rad) * r).toFixed(1)}px ${(Math.sin(rad) * r).toFixed(1)}px 0 #000`);
  }
  return [...parts, '0 6px 14px rgba(0,0,0,.6)'].join(',');
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Renders captions to PNG files in dir; returns [{...caption, file, width, height}]. */
export async function renderCaptionImages(captions, dir) {
  if (!captions.length) return [];
  const width = Math.round(config.output.width * 0.88);
  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage({viewport: {width, height: 600}, deviceScaleFactor: 1});
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:transparent}
      #c{display:inline-block;max-width:${width}px;padding:10px 18px;text-align:center;
         font:900 66px/1.18 '${config.assemble.subtitleFont}', 'Arial Black', sans-serif;color:#fff;
         text-shadow:${outline()}}
      #c b{color:#ffe14d}
      #w{width:${width}px;text-align:center}
    </style></head><body><div id="w"><div id="c"></div></div></body></html>`);
    const out = [];
    for (const [i, cap] of captions.entries()) {
      // Highlight the last word of each chunk for rhythm.
      const words = esc(cap.text).split(' ');
      const html = words.length > 1 ? `${words.slice(0, -1).join(' ')} <b>${words.at(-1)}</b>` : words[0];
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

/**
 * The hook line shown big at the top for the first seconds (script.json `hookText`): most people scroll with
 * the sound off, so the first line must be readable at a glance. `*…*` marks the words painted yellow.
 * Returns {file, width, height}.
 */
export async function renderHookBanner(text, dir) {
  const width = Math.round(config.output.width * 0.9);
  const browser = await chromium.launch({executablePath: findChrome(), headless: true});
  try {
    const page = await browser.newPage({viewport: {width, height: 700}, deviceScaleFactor: 1});
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:transparent}
      #w{width:${width}px;text-align:center;padding:24px 0}
      #c{display:inline-block;max-width:${width - 32}px;padding:18px 34px;text-align:center;
         background:linear-gradient(135deg,rgba(15,17,26,.88),rgba(30,22,42,.82));
         border:5px solid #ffe14d;border-radius:28px;transform:rotate(-1.5deg);
         box-shadow:0 14px 36px rgba(0,0,0,.65),0 0 28px rgba(255,225,77,.42);
         font:900 78px/1.12 '${config.assemble.subtitleFont}', 'Arial Black', sans-serif;color:#fff;text-transform:uppercase;
         text-shadow:${outline(6)}}
      #c b{color:#ffe14d;text-shadow:${outline(6)},0 0 18px rgba(255,225,77,.65)}
    </style></head><body><div id="w"><div id="c"></div></div></body></html>`);
    const html = esc(text).replace(/\*([^*]+)\*/g, '<b>$1</b>');
    await page.evaluate((h) => (document.getElementById('c').innerHTML = h), html);
    const box = await page.locator('#c').boundingBox();
    const file = path.join(dir, 'hook-banner.png');
    await page.locator('#c').screenshot({path: file, omitBackground: true});
    return {file, width: Math.round(box.width), height: Math.round(box.height)};
  } finally {
    await browser.close();
  }
}
