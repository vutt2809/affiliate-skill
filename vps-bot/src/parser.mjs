// TikTok Shop message parser & lightweight redirect resolver (no browser required).

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCT_RE = /[),.;!?\]}>'"…]+$/;

function safeHost(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isTikTokUrl(url) {
  const host = safeHost(url);
  return /(^|\.)(tiktok\.com|tiktokshop\.com|tiktokv\.com)$/.test(host);
}

export function productIdOf(url) {
  const s = String(url ?? '');
  return (
    s.match(/\/product\/(\d{6,})/)?.[1] ??
    s.match(/[?&]product_id=(\d{6,})/)?.[1] ??
    null
  );
}

function ogInfoOf(url) {
  try {
    const raw = new URL(url).searchParams.get('og_info');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function cleanUrl(raw) {
  return String(raw ?? '')
    .trim()
    .replace(TRAILING_PUNCT_RE, '');
}

// Ai xuất hiện trong video và cách review (scripts/lib/creative-catalog.mjs). vps-bot chạy độc lập nên chép danh sách id
// sang đây; test/vps-bot.test.mjs so khớp với danh mục để hai nơi không lệch nhau.
export const PRESENTER_TAGS = {
  nhanvat: 'character',
  khach: 'guest',
  khongmat: 'faceless',
  tay: 'hands',
  sanpham: 'product',
};
export const REVIEW_FORMAT_IDS = [
  'test_nhanh', 'mo_hop', 'cu_vs_moi', 'mot_ngay_dung', 'san_deal', 'ba_ly_do', 'ke_chuyen', 'phan_ung', 'asmr', 'hoi_dap',
];

const DIRECTIVE_HASHTAGS_RE =
  /#(?:nu|nữ|beheo|be-heo|béheo|nam|vukay|vu-kay|vũkay|top|gap|gấp|uutien|ưu_tiên|force|forcequality|ep|ép|veo-fast|veofast|veo-lite|veolite|muse|flow|veo|omni|nhanvat|nhân_vật|khach|khách|khongmat|không_mặt|tay|sanpham|sản_phẩm|fmt-[a-z_]+)(?=$|[\s,.;:|/\-–—)\]])/giu;

const PRESENTER_TAG_RE =
  /(?:^|[\s,.;:|/\-–—(\[])#(nhanvat|nhân_vật|khach|khách|khongmat|không_mặt|tay|sanpham|sản_phẩm)(?=$|[\s,.;:|/\-–—)\]])/iu;

const FORMAT_TAG_RE =
  /(?:^|[\s,.;:|/\-–—(\[])#fmt-([a-z_]+)(?=$|[\s,.;:|/\-–—)\]])/iu;

const PRESENTER_ALIASES = {
  nhanvat: 'nhanvat', nhân_vật: 'nhanvat', khach: 'khach', khách: 'khach',
  khongmat: 'khongmat', không_mặt: 'khongmat', tay: 'tay', sanpham: 'sanpham', sản_phẩm: 'sanpham',
};

const AI_TAG_RE =
  /(?:^|[\s,.;:|/\-–—(\[])#(veo-fast|veofast|veo-lite|veolite|muse|flow|veo|omni)(?=$|[\s,.;:|/\-–—)\]])/iu;

const FEMALE_TAG_RE =
  /(?:^|[\s,.;:|/\-–—(\[])(?:#(?:nu|nữ|beheo|be-heo|béheo)|(?:bé\s*heo|be\s*heo|be-heo))(?=$|[\s,.;:|/\-–—)\]])/iu;

const MALE_TAG_RE =
  /(?:^|[\s,.;:|/\-–—(\[])(?:#(?:nam|vukay|vu-kay|vũkay)|(?:vũ\s*kay|vu\s*kay|vukay))(?=$|[\s,.;:|/\-–—)\]])/iu;

const PRIORITY_RE =
  /(?:^|[\s,.;:|/\-–—(\[])(?:#(?:top|gap|gấp|uutien)|gấp|ưu\s+tiên)(?=$|[\s,.;:|/\-–—)\]])/iu;

const FORCE_RE =
  /(?:^|[\s,.;:|/\-–—(\[])#(?:force|forcequality|ep|ép)(?=$|[\s,.;:|/\-–—)\]])/iu;

const PLAIN_FEMALE_WORD_RE = /(?:^|[\s,.;:|/\-–—(\[])(?:nữ|nu)(?=$|[\s,.;:|/\-–—)\]])/iu;
const PLAIN_MALE_WORD_RE = /(?:^|[\s,.;:|/\-–—(\[])nam(?=$|[\s,.;:|/\-–—)\]])/iu;

/**
 * Checks leading/trailing/post-URL directive zones for plain gender keywords ('nữ' / 'nam')
 * without false-triggering on product titles like "Áo khoác nữ mùa đông".
 */
function detectPlainCharacterHint(prefixText = '', suffixText = '') {
  // 1. Text right after the URL (almost always a user note: "nữ", "nam gấp", "nữ ưu tiên")
  if (suffixText) {
    if (PLAIN_FEMALE_WORD_RE.test(suffixText)) return 'be-heo';
    if (PLAIN_MALE_WORD_RE.test(suffixText)) return 'vukay';
  }

  // 2. Leading or trailing directive token in prefixText:
  //    e.g. "nữ - Đèn lồng...", "nữ gấp\nĐèn lồng...", "Đèn lồng... | nữ", "Đèn lồng...\nnữ gấp"
  const trimmed = String(prefixText ?? '').trim();
  if (!trimmed) return null;

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Check first line if it's purely short directive words or starts with "nữ:" / "nữ -" / "nữ |" / "nam -"
  const firstLine = lines[0] ?? '';
  if (/^(?:nữ|nu)(?:\s+(?:gấp|ưu\s+tiên|#\S+))*$/iu.test(firstLine) || /^(?:nữ|nu)\s*[:\-–—|/,]/iu.test(firstLine)) {
    return 'be-heo';
  }
  if (/^nam(?:\s+(?:gấp|ưu\s+tiên|#\S+))*$/iu.test(firstLine) || /^nam\s*[:\-–—|/,]/iu.test(firstLine)) {
    return 'vukay';
  }

  // Check last line if it's purely directive tokens or ends with delimiter + nữ/nam
  const lastLine = lines[lines.length - 1] ?? '';
  if (
    /^(?:(?:gấp|ưu\s+tiên|#\S+)\s+)*(?:nữ|nu)(?:\s+(?:gấp|ưu\s+tiên|#\S+))*$/iu.test(lastLine) ||
    /[:\-–—|/,]\s*(?:nữ|nu)(?:\s+(?:gấp|ưu\s+tiên|#\S+))*\s*$/iu.test(lastLine)
  ) {
    return 'be-heo';
  }
  if (
    /^(?:(?:gấp|ưu\s+tiên|#\S+)\s+)*nam(?:\s+(?:gấp|ưu\s+tiên|#\S+))*$/iu.test(lastLine) ||
    /[:\-–—|/,]\s*nam(?:\s+(?:gấp|ưu\s+tiên|#\S+))*\s*$/iu.test(lastLine)
  ) {
    return 'vukay';
  }

  return null;
}

function parseDirectives(prefixText = '', suffixText = '') {
  const combined = `${prefixText}\n${suffixText}`;
  let characterHint = null;

  if (FEMALE_TAG_RE.test(combined)) {
    characterHint = 'be-heo';
  } else if (MALE_TAG_RE.test(combined)) {
    characterHint = 'vukay';
  } else {
    characterHint = detectPlainCharacterHint(prefixText, suffixText);
  }

  const priority = PRIORITY_RE.test(combined) ? 1 : 0;
  const forceQuality = FORCE_RE.test(combined);
  const aiMatch = combined.match(AI_TAG_RE);
  const aiOverride = aiMatch ? aiMatch[1].toLowerCase() : null;
  const presenterMatch = combined.match(PRESENTER_TAG_RE);
  const presenterHint = presenterMatch ? PRESENTER_TAGS[PRESENTER_ALIASES[presenterMatch[1].toLowerCase()]] ?? null : null;
  const formatMatch = combined.match(FORMAT_TAG_RE);
  const formatId = formatMatch ? formatMatch[1].toLowerCase() : null;
  const formatHint = formatId && REVIEW_FORMAT_IDS.includes(formatId) ? formatId : null;

  return {characterHint, priority, forceQuality, aiOverride, presenterHint, formatHint};
}

function isDirectiveOnlyLine(line) {
  const stripped = String(line ?? '')
    .replace(DIRECTIVE_HASHTAGS_RE, ' ')
    .replace(/(?:^|[\s,.;:|/\-–—])(?:nữ|nu|nam|bé\s*heo|be\s*heo|be-heo|vũ\s*kay|vu\s*kay|vukay|gấp|ưu\s+tiên)(?=$|[\s,.;:|/\-–—])/giu, ' ')
    .replace(/[\s,.;:|/\-–—]+/g, '')
    .trim();
  return stripped.length === 0;
}

function cleanTitleHint(rawText) {
  if (!rawText) return '';
  const lines = String(rawText)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !isDirectiveOnlyLine(l));

  if (!lines.length) return '';

  // Prefer the first meaningful descriptive line (skip pure price/commission chatter if there's a title line)
  let candidate = lines[0];
  if (/^(?:hoa\s*hồng|giá\b|link\b|mua\s*ngay\b|sp\s*\d*\s*:?$)/iu.test(candidate) && lines.length > 1) {
    candidate = lines.find((l) => !/^(?:hoa\s*hồng|giá\b|link\b)/iu.test(l)) ?? candidate;
  }

  candidate = candidate
    .replace(DIRECTIVE_HASHTAGS_RE, ' ')
    // Strip leading numbering/bullets/label like "1.", "2)", "-", "•", "SP 1:", "nữ -"
    .replace(/^[\s•·▪▸►👉🔥✨🌟⚡🎯✅🛒🛍️\-–—*]+/u, '')
    .replace(/^(?:\d+\s*[.):\-–—]|(?:sản\s*phẩm|sp)\s*\d*\s*[:\-–—])\s*/iu, '')
    .replace(/^(?:nữ|nu|nam|bé\s*heo|be\s*heo|vũ\s*kay|vu\s*kay|gấp|ưu\s+tiên)\s*[:\-–—|/,]\s*/iu, '')
    // Strip trailing inline directives separated by punctuation
    .replace(/\s*[:\-–—|/,]\s*(?:(?:nữ|nu|nam|bé\s*heo|be\s*heo|vũ\s*kay|vu\s*kay|gấp|ưu\s+tiên)\s*)+$/iu, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (candidate.length > 120) {
    return `${candidate.slice(0, 119).trimEnd()}…`;
  }
  return candidate;
}

/**
 * Extracts all TikTok / TikTok Shop items from a Telegram message's text and/or caption.
 * Returns an array of `{ rawUrl, titleHint, characterHint, priority, forceQuality, productId }`.
 */
export function extractTikTokItems(text = '', caption = '') {
  const source = [text, caption].filter((s) => typeof s === 'string' && s.trim()).join('\n').trim();
  if (!source) return [];

  const matches = [];
  for (const m of source.matchAll(URL_RE)) {
    const raw = cleanUrl(m[0]);
    if (!isTikTokUrl(raw)) continue;
    matches.push({
      url: raw,
      start: m.index,
      end: m.index + m[0].length,
    });
  }

  if (!matches.length) return [];

  // Single link case: everything before the URL is prefix, everything after is suffix
  if (matches.length === 1) {
    const m = matches[0];
    const prefix = source.slice(0, m.start);
    const suffix = source.slice(m.end);
    const directives = parseDirectives(prefix, suffix);
    const titleHint = cleanTitleHint(prefix) || cleanTitleHint(suffix);
    return [
      {
        rawUrl: m.url,
        productId: productIdOf(m.url),
        titleHint,
        characterHint: directives.characterHint,
        priority: directives.priority,
        forceQuality: directives.forceQuality,
        ...(directives.aiOverride ? {aiOverride: directives.aiOverride} : {}),
        ...(directives.presenterHint ? {presenterHint: directives.presenterHint} : {}),
        ...(directives.formatHint ? {formatHint: directives.formatHint} : {}),
      },
    ];
  }

  // Multiple links case: slice segments cleanly per link, preserving trailing global tags if any
  const tailAfterLast = source.slice(matches[matches.length - 1].end);
  const tailLines = tailAfterLast.split(/\r?\n/);
  const lastSameLineSuffix = tailLines[0] ?? '';
  const trailingBlock = tailLines.slice(1).join('\n').trim();
  const trailingGlobalDirectives =
    trailingBlock && isDirectiveOnlyLine(trailingBlock) ? parseDirectives('', trailingBlock) : null;

  const seenUrls = new Set();
  const items = [];

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    if (seenUrls.has(cur.url)) continue;
    seenUrls.add(cur.url);

    // Find start of previous segment: after previous URL's same-line suffix
    let segStart = 0;
    if (i > 0) {
      const prevEnd = matches[i - 1].end;
      const between = source.slice(prevEnd, cur.start);
      const nlIdx = between.indexOf('\n');
      segStart = nlIdx >= 0 ? prevEnd + nlIdx + 1 : prevEnd;
    }

    const prefix = source.slice(segStart, cur.start);

    // Suffix on the same line after current URL (up to newline or next URL)
    const nextLimit = i + 1 < matches.length ? matches[i + 1].start : source.length;
    const afterCur = source.slice(cur.end, nextLimit);
    const nlIdx = afterCur.indexOf('\n');
    const sameLineSuffix = nlIdx >= 0 ? afterCur.slice(0, nlIdx) : afterCur;

    const effectiveSuffix =
      i === matches.length - 1 ? lastSameLineSuffix : sameLineSuffix;

    const directives = parseDirectives(prefix, effectiveSuffix);
    const characterHint = directives.characterHint ?? trailingGlobalDirectives?.characterHint ?? null;
    const priority = directives.priority || trailingGlobalDirectives?.priority || 0;
    const forceQuality = directives.forceQuality || Boolean(trailingGlobalDirectives?.forceQuality);
    const aiOverride = directives.aiOverride ?? trailingGlobalDirectives?.aiOverride ?? null;
    const presenterHint = directives.presenterHint ?? trailingGlobalDirectives?.presenterHint ?? null;
    const formatHint = directives.formatHint ?? trailingGlobalDirectives?.formatHint ?? null;

    const titleHint = cleanTitleHint(prefix) || cleanTitleHint(effectiveSuffix);

    items.push({
      rawUrl: cur.url,
      productId: productIdOf(cur.url),
      titleHint,
      characterHint,
      priority,
      forceQuality,
      ...(aiOverride ? {aiOverride} : {}),
      ...(presenterHint ? {presenterHint} : {}),
      ...(formatHint ? {formatHint} : {}),
    });
  }

  return items;
}

/**
 * Follows redirects of a TikTok share link (vt.tiktok.com / vm.tiktok.com / ...) up to 6 hops
 * without launching a browser, extracting finalUrl and productId.
 */
export async function resolveTikTokLink(url, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const maxHops = Math.max(1, Math.min(Number(options.maxHops ?? 6), 10));
  const timeoutMs = Number(options.timeoutMs ?? 15_000);

  const rawUrl = cleanUrl(url);
  let current = rawUrl;
  let hops = 0;

  for (let hop = 0; hop < maxHops; hop++) {
    if (productIdOf(current)) break;
    let res;
    try {
      res = await fetchImpl(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {'User-Agent': UA},
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      break;
    }
    const loc = res?.headers?.get?.('location');
    if (!loc || res.status < 300 || res.status >= 400) break;
    try {
      current = new URL(loc, current).toString();
      hops++;
    } catch {
      break;
    }
  }

  const og = ogInfoOf(current) ?? ogInfoOf(rawUrl);
  const ogTitle =
    typeof og?.title === 'string' && og.title.trim() ? og.title.trim().slice(0, 120) : null;

  return {
    rawUrl,
    finalUrl: current,
    productId: productIdOf(current) ?? productIdOf(rawUrl),
    ogTitle,
    hops,
  };
}
