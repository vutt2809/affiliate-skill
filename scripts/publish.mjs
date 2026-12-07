// Adapted from ~/Desktop/video-auto/scripts/publish.mjs for affiliate videos: adds the affiliate
// link to platforms that allow it (rules.config.mjs → captionLink) and the AI-content label.
//
// Schedules finished videos onto the channels in channels.config.mjs through the Zernio API.
// Every post is recorded in lich-dang.json (mirrored to lich-dang.md for people), which outlives
// the video files: a video posted once is never offered again, even after it is cleaned up.
//
//   node scripts/publish.mjs accounts
//       liệt kê tài khoản đã kết nối của mọi key ZERNIO_API_KEY* trong .env (dán vào accounts của kênh)
//   node scripts/publish.mjs plan [--channel <id>] [--days N]
//       lịch N ngày tới: slot đã có bài, slot trống, video đề xuất cho từng slot (đúng luật sản
//       phẩm), còn thiếu bao nhiêu video; viết lại lich-dang.md
//   node scripts/publish.mjs json [--channel <id>] [--days N]
//       xuất JSON sạch (lịch N ngày tới, các slot kèm đề xuất, bài đã đăng, vòng quay sản phẩm,
//       video sẵn sàng) cho Dashboard UI hoặc công cụ khác
//   node scripts/publish.mjs schedule <video>... --channel <id> [--at "YYYY-MM-DD HH:mm"] [--now]
//                                     [--max-days N] [--platforms tiktok,youtube] [--dry-run] [--json]
//                                     [--allow-same-product] [--allow-dialogue-issues]
//                                     (video bị bước soát lời thoại báo lỗi thì không lên lịch, --auto
//                                     cũng bỏ qua; cờ này cho đăng một video chỉ định. Không truyền
//                                     --at/--now/--days thì tự tràn ngày tìm slot trống tối đa 30 ngày
//                                     hoặc theo --max-days)
//   node scripts/publish.mjs schedule --auto --channel <id> [--days N] [--max-days N] [--dry-run] [--json]
//       tải video lên Zernio và lên lịch vào slot trống kế tiếp hợp luật sản phẩm (lần lượt theo
//       thứ tự video; --auto: đúng bảng đề xuất của plan), lên các nền tảng trong `platforms` của
//       kênh (--platforms: chỉ lần này). Luật sản phẩm: một ngày không có 2 video cùng sản phẩm,
//       sản phẩm đã đăng ngày D thì sớm nhất ngày D + productGapDays mới đăng lại
//   node scripts/publish.mjs md
//       viết lại lich-dang.md từ lich-dang.json
//   node scripts/publish.mjs sync [--channel <id>]
//       kéo toàn bộ bài đang lên lịch & đã đăng từ Zernio về đồng bộ vào lich-dang.json (tránh trùng slot với bài lên từ máy khác / Zernio Studio)
//   node scripts/publish.mjs status [--channel <id>] [--days N]
//       cập nhật trạng thái bài chưa xong từ Zernio; in bài N ngày qua (mặc định 7) và sắp tới;
//       video đã lên Zernio thành công thì dọn file trong máy (cleanupAfterPublish);
//       bài YouTube đã đăng mà chưa đặt ảnh bìa thì đặt lại ảnh bìa (YouTube hay bỏ qua ảnh gửi kèm)
//   node scripts/publish.mjs reschedule --channel <id> [--from YYYY-MM-DD] [--dry-run]
//       dời các bài đang chờ đăng sang slot theo cấu hình hiện tại (sau khi đổi videosPerDay,
//       postTimes, productGapDays), giữ thứ tự và luật sản phẩm; --from: slot sớm nhất là ngày này
//   node scripts/publish.mjs reschedule <video> --channel <id> --at "YYYY-MM-DD HH:mm" [--dry-run]
//       dời một bài đang chờ đăng sang đúng giờ đó (vẫn giữ luật sản phẩm)
//   node scripts/publish.mjs swap <videoA> <videoB> --channel <id> [--allow-same-product] [--dry-run]
//       hoán đổi khung giờ đăng giữa hai bài đang chờ đăng trên cùng kênh (cập nhật trực tiếp trên Zernio)
//   node scripts/publish.mjs sync-settings --channel <id> [--dry-run]
//       áp cấu hình kênh hiện tại (tiktok.draft: đăng nháp, hashtags: hashtag cố định) cho các bài đang chờ đăng
//   node scripts/publish.mjs cart <video> --channel <id> [--undo]
//       đánh dấu bài TikTok đã đăng là đã gắn giỏ hàng (record.cartAttached = true; --undo để đặt lại false)
//   node scripts/publish.mjs cancel <video> --channel <id>
//       xóa bài đã lên lịch mà chưa đăng (slot được trả lại)
//   node scripts/publish.mjs retry <video> --channel <id>
//       đăng lại các nền tảng bị lỗi của video đó
//
// <video> is videos/<slug>, its script.json, or just <slug>. A channel's accounts may sit
// under different Zernio keys; one Zernio post is created per key, all at the same slot.
import {randomUUID} from 'node:crypto';
import {existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import config from '../channels.config.mjs';
import rules from '../rules.config.mjs';
import {hashtagsIn, postHashtags, tagKey} from './lib/hashtags.mjs';
import {productFullName, readIndex} from './lib/products.mjs';
import {ROOT, withFileLock, withFileLockSync} from './lib/util.mjs';
import {fingerprint} from './lib/variety.mjs';

process.chdir(ROOT);

const API = 'https://zernio.com/api/v1';
const VIDEOS = 'videos';
const LEDGER = 'lich-dang.json';
const LEDGER_MD = 'lich-dang.md';
const HASHTAG_MD = 'hashtag-goi-y.md';
const DONE = new Set(['failed', 'cancelled']);
const FINAL = new Set(['published', 'partial', 'failed', 'cancelled']);
const UPLOAD_TTL_MS = 6 * 24 * 3600 * 1000; // Zernio keeps an unused upload 7 days
const FB_REEL_MAX_SECONDS = 60;
// What cleanupAfterPublish: 'media' removes; script.json, scenes/ and caption.txt stay.
const MEDIA_FILES = ['video.mp4', 'thumbnail.jpg', 'thumbnail.png', 'check.jpg', 'render.json', 'flow.json', 'clips', 'audio', 'prompts'];

const PLATFORM_DEFAULTS = {
  tiktok: {
    privacy_level: 'PUBLIC_TO_EVERYONE',
    allow_comment: true,
    allow_duet: true,
    allow_stitch: true,
    video_made_with_ai: rules.aiLabel,
    content_preview_confirmed: true,
    express_consent_given: true,
  },
  // categoryId 26 = Howto & Style
  youtube: {visibility: 'public', categoryId: '26', madeForKids: false, containsSyntheticMedia: rules.aiLabel},
  facebook: {reels: true},
  instagram: {},
};

if (existsSync('.env')) process.loadEnvFile('.env');

const [command, ...rest] = process.argv.slice(2);
const flags = {};
const positional = [];
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (!a.startsWith('--')) positional.push(a);
  else if (a.includes('=')) flags[a.slice(2, a.indexOf('='))] = a.slice(a.indexOf('=') + 1);
  else if (['channel', 'at', 'days', 'max-days', 'platforms', 'from'].includes(a.slice(2))) flags[a.slice(2)] = rest[++i];
  else flags[a.slice(2)] = true;
}

const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

// ---------------------------------------------------------------------------
// Posting log: lich-dang.json, {videos: {<slug>: {title, theme, uploads, posts, cleaned}}}
// ---------------------------------------------------------------------------

const readLedger = () => (existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, 'utf8')) : {videos: {}});
let ledger = readLedger();

const entryOf = (slug) => (ledger.videos[slug] ??= {uploads: {}, posts: []});

// Re-reads the log under a cross-process lock before writing so parallel runs never drop entries.
function saveEntry(slug, entry) {
  withFileLockSync('lich-dang', () => {
    const fresh = readLedger();
    fresh.videos[slug] = entry;
    writeAtomic(LEDGER, `${JSON.stringify(fresh, null, 2)}\n`);
    writeLedgerFiles(fresh);
    ledger = fresh;
  });
}

function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

const STATUS_VI = {
  scheduled: '⏳ Chờ đăng', publishing: '⏳ Đang đăng', published: '✅ Đã đăng', partial: '⚠️ Đăng một phần',
  failed: '❌ Lỗi', cancelled: '🚫 Đã hủy', pending: '⏳', draft: 'Nháp',
};
const PLATFORM_VI = {tiktok: 'TikTok', youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram'};
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

const WEEKDAY_VI = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const dayLabel = (day) => `${WEEKDAY_VI[new Date(`${day}T00:00:00Z`).getUTCDay()]}, ${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const shortDay = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

function platformCell(record, platform) {
  const subs = record.posts.flatMap((s) => s.platforms ?? []).filter((p) => p.platform === platform);
  if (!subs.length) return '—';
  const cartBadge = platform === 'tiktok' ? `<br>${record.cartAttached ? '🛒 đã gắn giỏ' : '🛒 chưa gắn giỏ'}` : '';
  return subs.map((p) => {
    if (p.url) return `[✅ Xem bài](${p.url})${cartBadge}`;
    if (p.error) return `❌ ${cell(p.error).slice(0, 60)}`;
    if (p.draft) return p.status === 'published' ? '📥 Trong nháp<br>mở app đăng' : '📥 Nháp';
    if (p.status === 'published') return `${STATUS_VI[p.status] ?? p.status}${cartBadge}`;
    return STATUS_VI[p.status] ?? p.status;
  }).join('<br>');
}

/** Handed to the TikTok inbox as a draft but not posted from the app yet. */
const awaitingDraft = (record) =>
  record.status === 'published' && record.posts.flatMap((s) => s.platforms ?? []).some((p) => p.draft && !p.url);
const statusLabel = (record) => (awaitingDraft(record) ? '📥 Chờ bạn đăng từ nháp' : STATUS_VI[record.status] ?? record.status);

// lich-dang.md: the same log for people to read. Per channel: today and the coming days slot by
// slot (posted, waiting, proposed video for an empty slot, or empty), the product rotation,
// then every past day. Rewritten from lich-dang.json on every change: never edited by hand.
function ledgerMarkdown(data) {
  const now = wallClock(new Date());
  const today = now.slice(0, 10);
  const index = readIndex().products;
  const rows = Object.entries(data.videos).flatMap(([slug, entry]) => entry.posts.map((record) => ({slug, entry, record})));
  const count = (pred) => rows.filter(pred).length;
  const out = [
    '# 📅 Lịch đăng video',
    '',
    `> Cập nhật **${now.slice(11)} ${dayLabel(today)}** (${config.timezone}). File do \`scripts/publish.mjs\` tự viết lại từ \`lich-dang.json\`: sửa tay sẽ bị ghi đè. Xem nhanh: \`node scripts/publish.mjs plan\`.`,
    '',
    '| ✅ Đã đăng | ⏳ Chờ đăng | ⚠️ Lỗi / một phần | 🚫 Đã hủy |',
    '|:---:|:---:|:---:|:---:|',
    `| **${count((r) => r.record.status === 'published' && !awaitingDraft(r.record))}** | **${count((r) => ['scheduled', 'publishing', 'pending'].includes(r.record.status) || awaitingDraft(r.record))}** | **${count((r) => ['failed', 'partial'].includes(r.record.status))}** | ${count((r) => r.record.status === 'cancelled')} |`,
  ];

  for (const ch of config.channels ?? []) {
    if (ch.enabled === false && !rows.some((r) => r.record.channel === ch.id)) continue;
    const platforms = ch.platforms ?? [];
    const gap = gapDays(ch);
    const taken = takenSlots(ch, data);
    const mine = rows.filter((r) => r.record.channel === ch.id);
    const daysAhead = config.daysAhead ?? 3;
    const free = freeSlots(ch, taken, today, daysAhead);
    const {plan} = propose(ch, taken, free, candidatesFor(ch, data));
    const proposed = new Map();
    for (const p of plan) proposed.set(p.slot, [...(proposed.get(p.slot) ?? []), p]);

    out.push('', '---', '', `## 📺 ${ch.name} \`${ch.id}\`${ch.enabled === false ? ' (đang tạm dừng)' : ''}`, '');
    out.push(`- **${ch.videosPerDay} video/ngày** lúc ${[...new Set(channelTimes(ch))].join(', ')} · ${platforms.map((p) => PLATFORM_VI[p] ?? p).join(' + ') || 'chưa chọn nền tảng'}`);
    out.push(`- Luật sản phẩm: một ngày không có 2 video cùng sản phẩm · cùng sản phẩm cách nhau ít nhất **${gap} ngày**`);
    if (platforms.includes('tiktok')) {
      out.push(ch.tiktok?.draft
        ? '- TikTok **nháp**: đến giờ video vào hộp thư nháp app TikTok. Mở app, dán caption ở mục 📝 bên dưới, kiểm tra hashtag, **gắn giỏ hàng**, bật nhãn nội dung AI rồi bấm Đăng.'
        : `- TikTok đăng công khai, caption chỉ có tên sản phẩm (không link): bài lên rồi thì **mở app gắn giỏ hàng**, sau đó đánh dấu bằng \`node scripts/publish.mjs cart <video> --channel ${ch.id}\`.`);
    }
    if (platforms.includes('youtube') && rules.captionLink?.youtube) out.push('- YouTube: mô tả có tên đầy đủ + link mua.');

    // Upcoming: today .. the later of daysAhead and the last scheduled post.
    const lastDay = [today, ...taken.map((t) => t.slot.slice(0, 10)), addDays(today, daysAhead - 1)].sort().at(-1);
    out.push('', '### 🗓️ Hôm nay và sắp tới');
    const head = `| Giờ | Sản phẩm | Video | Trạng thái | ${platforms.map((p) => PLATFORM_VI[p] ?? p).join(' | ')} |`;
    const sep = `|:---:|---|---|---|${platforms.map(() => ':---:').join('|')}|`;
    for (let day = today; day <= lastDay; day = addDays(day, 1)) {
      const dayRows = mine.filter((r) => r.record.slot.startsWith(day) && r.record.status !== 'cancelled').sort((a, b) => a.record.slot.localeCompare(b.record.slot));
      const dayFree = free.filter((sl) => sl.startsWith(day));
      const active = dayRows.filter((r) => !DONE.has(r.record.status)).length;
      out.push('', `#### ${day === today ? '👉 ' : ''}${dayLabel(day)} · ${active}/${ch.videosPerDay} video`, '', head, sep);
      const lines = [];
      for (const {slug, entry, record} of dayRows) {
        const product = productName(index, productOf(slug, entry), entry);
        lines.push([record.slot.slice(11), `| ${record.slot.slice(11)} | ${cell(product)} | **${cell(entry.title ?? slug)}**<br>\`${slug}\` | ${statusLabel(record)} | ${platforms.map((p) => platformCell(record, p)).join(' | ')} |`]);
      }
      const used = new Map();
      for (const slot of dayFree) {
        const k = used.get(slot) ?? 0;
        used.set(slot, k + 1);
        const p = proposed.get(slot)?.[k];
        const blank = platforms.map(() => '').join(' | ');
        lines.push([slot.slice(11), p?.video
          ? `| ${slot.slice(11)} | ${cell(productName(index, videoProduct(p.video)))} | 💡 *Đề xuất:* ${cell(p.video.spec.title ?? p.video.slug)}<br>\`${p.video.slug}\` | Chưa lên lịch | ${blank} |`
          : `| ${slot.slice(11)} | — | ⬜ *Trống: cần video của sản phẩm chưa đăng trong ${gap} ngày gần đây* | | ${blank} |`]);
      }
      lines.sort((a, b) => a[0].localeCompare(b[0]));
      out.push(...(lines.length ? lines.map((l) => l[1]) : [`| | | _Không có slot (đã qua giờ đăng)_ | | ${platforms.map(() => '').join(' | ')} |`]));
    }

    // Caption of every post not live yet: a preview for posts still scheduled, and the text to
    // paste for TikTok drafts (TikTok drops the caption of a draft).
    const upcoming = mine
      .filter(({record}) => record.caption && (record.status === 'scheduled' || awaitingDraft(record)))
      .sort((a, b) => a.record.slot.localeCompare(b.record.slot));
    if (upcoming.length) {
      out.push('', '### 📝 Caption sắp đăng', '', '> Đúng như sẽ lên TikTok. Cần sửa thì báo, hoặc sửa thẳng trong dashboard Zernio. Bài 📥 nháp: dán caption này khi đăng từ app.');
      for (const {slug, entry, record} of upcoming) {
        const draft = record.posts.flatMap((s) => s.platforms ?? []).some((p) => p.draft) ? ' · 📥 nháp' : '';
        out.push('', `#### ${shortDay(record.slot)} ${record.slot.slice(11)} · ${cell(entry.title ?? slug)}${draft}`, '', '```text', record.caption, '```');
      }
    }

    // Product rotation.
    const products = [...new Set([...mine.map((r) => productOf(r.slug, r.entry)), ...Object.values(index).filter((p) => p.status === 'researched').map((p) => p.slug)])];
    if (products.length) {
      out.push('', '### 🛍️ Vòng quay sản phẩm', '', '| Sản phẩm | Đã đăng | Lần gần nhất | Lịch tới | Đăng lại được từ | Video chờ | Link gắn giỏ |', '|---|:---:|:---:|:---:|:---:|:---:|---|');
      const ready = candidatesFor(ch, data);
      for (const slug of products) {
        const posts = mine.filter((r) => productOf(r.slug, r.entry) === slug && !DONE.has(r.record.status)).map((r) => r.record.slot).sort();
        const past = posts.filter((x) => x < now);
        const next = posts.find((x) => x >= now);
        const lastAny = posts.at(-1);
        const allowed = lastAny ? addDays(lastAny.slice(0, 10), gap) : today;
        const link = index[slug]?.affiliateUrl ?? index[slug]?.url;
        out.push(`| ${cell(productName(index, slug))} | ${past.length} | ${past.length ? `${shortDay(past.at(-1))} ${past.at(-1).slice(11)}` : '—'} | ${next ? `${shortDay(next)} ${next.slice(11)}` : '—'} | ${allowed <= today ? 'hôm nay' : dayLabel(allowed)} | ${ready.filter((v) => videoProduct(v) === slug).length} | ${link ? `[link](${link})` : '—'} |`);
      }
    }

    // Past days, newest first.
    const pastDays = [...new Set(mine.filter((r) => r.record.slot.slice(0, 10) < today).map((r) => r.record.slot.slice(0, 10)))].sort().reverse();
    if (pastDays.length) {
      out.push('', '### 📚 Đã qua');
      for (const day of pastDays) {
        out.push('', `#### ${dayLabel(day)}`, '', head, sep);
        for (const {slug, entry, record} of mine.filter((r) => r.record.slot.startsWith(day)).sort((a, b) => a.record.slot.localeCompare(b.record.slot))) {
          out.push(`| ${record.slot.slice(11)} | ${cell(productName(index, productOf(slug, entry), entry))} | **${cell(entry.title ?? slug)}**<br>\`${slug}\`${entry.cleaned ? ' · 🧹 đã dọn' : ''} | ${statusLabel(record)} | ${platforms.map((p) => platformCell(record, p)).join(' | ')} |`);
        }
      }
    }
    if (!mine.length) out.push('', '_Chưa có bài nào được lên lịch._');
  }
  return `${out.join('\n')}\n`;
}

// hashtag-goi-y.md: every post with the hashtags it went out with (brand hashtags of the channel
// + the script's product hashtags when mergeScriptHashtags is on) and the script's hashtags that
// did not fit, to add by hand when editing the post in the TikTok app.
function hashtagMarkdown(data) {
  const now = wallClock(new Date());
  const out = [
    '# #️⃣ Hashtag gợi ý',
    '',
    `> Cập nhật **${now.slice(11)} ${dayLabel(now.slice(0, 10))}**. File do \`scripts/publish.mjs\` tự viết lại từ \`lich-dang.json\` (sửa tay sẽ bị ghi đè).`,
    '> Bài đăng hashtag thương hiệu của kênh (\`hashtags\` trong channels.config.mjs) rồi tới hashtag sản phẩm của kịch bản (\`mergeScriptHashtags\`), tối đa \`maxHashtags\`. Cột **Thêm vào** là hashtag kịch bản không vừa: muốn thêm thì mở bài trong app TikTok → sửa mô tả → dán vào cuối. Bài 📥 nháp: TikTok bỏ caption, dán cả cột **Đang có**.',
    '> Nên giữ 4–6 hashtag mỗi bài, đúng sản phẩm và người xem; tránh hashtag câu view chung chung (#fyp, #xuhuong, #viral) và đừng dán y hệt một bộ cho mọi bài.',
  ];
  for (const ch of config.channels ?? []) {
    const rows = Object.entries(data.videos)
      .flatMap(([slug, entry]) => entry.posts.filter((r) => r.channel === ch.id && !DONE.has(r.status)).map((record) => ({slug, entry, record})))
      .sort((a, b) => b.record.slot.localeCompare(a.record.slot));
    if (!rows.length) continue;
    out.push('', `## 📺 ${ch.name} \`${ch.id}\``, '', '| Giờ đăng | Video | Trạng thái | Đang có | Thêm vào (copy) |', '|:---:|---|---|---|---|');
    for (const {slug, entry, record} of rows) {
      // What the post went out with (its caption), else what the current settings would post.
      const posted = record.caption ? hashtagsIn(record.caption) : postHashtags(ch, entry.hashtags ?? []);
      const has = new Set(posted.map(tagKey));
      const extra = (entry.hashtags ?? []).filter((t) => !has.has(tagKey(t)));
      const url = record.posts.flatMap((s) => s.platforms ?? []).find((p) => p.platform === 'tiktok' && p.url)?.url;
      const status = url ? `[✅ Mở bài](${url})` : statusLabel(record);
      out.push(`| ${shortDay(record.slot)} ${record.slot.slice(11)} | **${cell(entry.title ?? slug)}**<br>\`${slug}\` | ${status} | ${posted.join(' ') || '—'} | ${extra.length ? `\`${extra.join(' ')}\`` : '—'} |`);
    }
  }
  return `${out.join('\n')}\n`;
}

function writeLedgerFiles(data) {
  writeAtomic(LEDGER_MD, ledgerMarkdown(data));
  writeAtomic(HASHTAG_MD, hashtagMarkdown(data));
}

const ledgerRecords = () =>
  Object.entries(ledger.videos).flatMap(([slug, entry]) => entry.posts.map((record) => ({slug, entry, record})));

// ---------------------------------------------------------------------------
// Channels
// ---------------------------------------------------------------------------

function channelTimes(ch) {
  const n = ch.videosPerDay;
  if (!Number.isInteger(n) || n < 1) fail(`${ch.id}: videosPerDay phải là số nguyên ≥ 1`);
  if (ch.postTimes?.length) {
    // Fewer times than videos: the videos share them (['07:30'] with 4/day = four posts at 07:30).
    return Array.from({length: n}, (_, i) => fromMinutes(toMinutes(ch.postTimes[i % ch.postTimes.length])))
      .sort((a, b) => toMinutes(a) - toMinutes(b));
  }
  const [from, to] = (ch.postWindow ?? ['08:00', '21:30']).map(toMinutes);
  const step = (to - from) / n;
  return Array.from({length: n}, (_, i) => fromMinutes(Math.round((from + step * (i + 0.5)) / 5) * 5));
}

function selectChannels() {
  const all = config.channels ?? [];
  if (flags.channel) {
    const ch = all.find((c) => c.id === flags.channel);
    if (!ch) fail(`Không có kênh "${flags.channel}". Các kênh: ${all.map((c) => c.id).join(', ')}`);
    return [ch];
  }
  return all.filter((c) => c.enabled !== false);
}

const keyEnv = (ch, account) => account?.apiKeyEnv ?? ch.apiKeyEnv ?? 'ZERNIO_API_KEY';

function apiKey(env) {
  const key = process.env[env];
  if (!key) fail(`Thiếu ${env} trong .env (API key Zernio)`);
  return key;
}

// The accounts a post goes to: those on the chosen platforms, grouped by Zernio key.
function targets(ch) {
  const chosen = flags.platforms ? flags.platforms.split(',').map((p) => p.trim()).filter(Boolean) : ch.platforms ?? [];
  if (!chosen.length) fail(`Kênh ${ch.id} chưa chọn nền tảng đăng: đặt platforms trong channels.config.mjs`);
  const accounts = (ch.accounts ?? []).filter((a) => chosen.includes(a.platform));
  const missing = chosen.filter((p) => !accounts.some((a) => a.platform === p));
  if (missing.length) fail(`Kênh ${ch.id} chưa có tài khoản ${missing.join(', ')} trong accounts`);
  const groups = new Map();
  for (const a of accounts) {
    const env = keyEnv(ch, a);
    groups.set(env, [...(groups.get(env) ?? []), a]);
  }
  return groups;
}

// One status for a slot from the statuses of its Zernio posts (one per key).
function combine(statuses) {
  if (statuses.every((s) => s === statuses[0])) return statuses[0];
  if (statuses.some((s) => s === 'publishing')) return 'publishing';
  if (statuses.every((s) => FINAL.has(s))) return statuses.some((s) => s === 'published' || s === 'partial') ? 'partial' : 'failed';
  return 'scheduled';
}

// ---------------------------------------------------------------------------
// Time: slots are wall-clock "YYYY-MM-DD HH:mm" strings in config.timezone
// ---------------------------------------------------------------------------

const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!m) fail(`Giờ không hợp lệ "${hhmm}" (cần HH:mm)`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) fail(`Giờ không hợp lệ "${hhmm}" (00:00–23:59)`);
  return h * 60 + min;
};
const fromMinutes = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function wallClock(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const earliestSlot = () => wallClock(new Date(Date.now() + (config.minLeadMinutes ?? 20) * 60_000));

// ---------------------------------------------------------------------------
// Videos
// ---------------------------------------------------------------------------

function resolveVideoDir(arg) {
  let dir = arg.endsWith('script.json') ? path.dirname(arg) : arg;
  if (!existsSync(dir) && existsSync(path.join(VIDEOS, dir))) dir = path.join(VIDEOS, dir);
  dir = dir.replace(/\/+$/, '');
  if (!existsSync(path.join(dir, 'script.json'))) {
    if (ledger.videos[path.basename(dir)]?.cleaned) fail(`${path.basename(dir)} đã lên Zernio và đã dọn khỏi máy`);
    fail(`Không thấy ${dir}/script.json`);
  }
  return dir;
}

function loadVideo(dir) {
  const slug = path.basename(dir);
  const spec = JSON.parse(readFileSync(path.join(dir, 'script.json'), 'utf8'));
  const renderFile = path.join(dir, 'render.json');
  const render = existsSync(renderFile) ? JSON.parse(readFileSync(renderFile, 'utf8')) : null;
  return {
    dir,
    slug,
    spec,
    ready: Boolean(render) && existsSync(path.join(dir, 'video.mp4')),
    // dialogue.mjs heard the character repeat, drop or change lines (render.json, written by assemble.mjs).
    dialogueIssues: render?.dialogue?.ok === false ? render.dialogue.issues ?? [] : null,
    vertical: render ? render.height > render.width : null,
    seconds: render ? Math.round(render.durationInFrames / render.fps) : null,
    musicCredit: render?.musicCredit ?? null,
    render,
    publish: entryOf(slug),
  };
}

// `look` (style, hook, title opener, cover layout…) outlives the video folder, so later videos and
// the scheduler can still avoid looking like it (lib/variety.mjs).
// `hashtags`: the ones the script was written with, kept for hashtag-goi-y.md when the channel
// posts only its fixed hashtags.
const save = (video) =>
  saveEntry(video.slug, Object.assign(video.publish, {
    title: video.spec.title,
    theme: video.spec.theme,
    product: videoProduct(video),
    look: fingerprint(video.spec, video.render),
    hashtags: video.spec.hashtags ?? video.publish.hashtags ?? [],
  }));

function allVideos() {
  if (!existsSync(VIDEOS)) return [];
  return readdirSync(VIDEOS)
    .map((name) => path.join(VIDEOS, name))
    .filter((dir) => statSync(dir).isDirectory() && existsSync(path.join(dir, 'script.json')))
    .map(loadVideo);
}

const activePost = (entry, ch) => entry.posts.find((p) => p.channel === ch.id && !DONE.has(p.status));

function fitsChannel(video, ch) {
  if (ch.themes?.length && !ch.themes.includes(video.spec.theme)) return false;
  if (ch.format === 'short' && video.vertical === false) return false;
  if (ch.format === 'long' && video.vertical === true) return false;
  return true;
}

// Active posts of a channel, from the posting log: [{slot, slug, product}]. Several posts may
// share one slot time (postTimes: ['07:30'] with 4 videos a day).
function takenSlots(ch, data = ledger) {
  const taken = [];
  for (const [slug, entry] of Object.entries(data.videos)) {
    for (const record of entry.posts) {
      if (record.channel === ch.id && !DONE.has(record.status)) taken.push({slot: record.slot, slug, product: productOf(slug, entry), look: entry.look ?? null, record});
    }
  }
  return taken;
}

function freeSlots(ch, taken, fromDay, days, after = earliestSlot()) {
  const times = channelTimes(ch);
  const free = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(fromDay, i);
    const onDay = taken.filter((t) => t.slot.startsWith(day));
    let room = ch.videosPerDay - onDay.length;
    const seen = new Map();
    for (const t of times) {
      const slot = `${day} ${t}`;
      const k = (seen.get(slot) ?? 0) + 1;
      seen.set(slot, k);
      if (room <= 0) break;
      if (k <= onDay.filter((x) => x.slot === slot).length || slot < after) continue;
      free.push(slot);
      room--;
    }
  }
  return free;
}

// ---------------------------------------------------------------------------
// Product rule: no two videos of one product on the same day; a product posted on day D comes
// back on day D + productGapDays at the earliest (checked both ways, so a later post counts too).
// ---------------------------------------------------------------------------

/** Product slug of a logged video: recorded since this rule, else read from the video slug. */
const productOf = (slug, entry) => entry?.product ?? slug.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/-\d+$/, '');
const videoProduct = (video) => video.spec.product ?? productOf(video.slug);
const productName = (index, slug, entry = null) =>
  index[slug]?.shortName || productFullName(index[slug]) || entry?.productName || entry?.title || slug;
const gapDays = (ch) => ch.productGapDays ?? config.productGapDays ?? 2;
const dayDiff = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/** The post that keeps `product` out of `slot`, or undefined. */
const productConflict = (ch, taken, product, slot) =>
  product
    ? taken.find((t) => t.product === product && Math.abs(dayDiff(t.slot.slice(0, 10), slot.slice(0, 10))) < gapDays(ch))
    : undefined;

/**
 * Pure helper: finds the earliest free slot on channel `ch` within `maxDays` days from `from`
 * that respects `ch.videosPerDay`, `ch.postTimes`, and `productGapDays` for `productSlug`.
 * Returns `"YYYY-MM-DD HH:mm"`, or `null` if no valid slot exists in that window.
 */
function nextAvailableSlot(ch, taken, productSlug, {from, after, maxDays = 30, allowSameProduct = false} = {}) {
  const days = parsePositiveInt(maxDays, 'maxDays');
  let fromDay;
  let effectiveAfter;
  if (from instanceof Date) {
    const wc = wallClock(from);
    fromDay = wc.slice(0, 10);
    effectiveAfter = after ?? wc;
  } else if (typeof from === 'string' && from.trim()) {
    const trimmed = from.trim();
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(trimmed)) {
      fromDay = trimmed.slice(0, 10);
      effectiveAfter = after ?? trimmed;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      fromDay = trimmed;
      effectiveAfter = after ?? `${trimmed} 00:00`;
    } else {
      throw new RangeError(`from không hợp lệ "${from}" (cần YYYY-MM-DD hoặc YYYY-MM-DD HH:mm)`);
    }
  } else {
    fromDay = wallClock(new Date()).slice(0, 10);
    effectiveAfter = after ?? earliestSlot();
  }

  const slots = freeSlots(ch, taken, fromDay, days, effectiveAfter);
  return slots.find((slot) => allowSameProduct || !productConflict(ch, taken, productSlug, slot)) ?? null;
}

/** Ready videos for a channel that were never posted anywhere, oldest first. */
function candidatesFor(ch, data = ledger) {
  return allVideos()
    .filter((v) => v.ready && !v.dialogueIssues && fitsChannel(v, ch) && !(data.videos[v.slug]?.posts ?? []).some((p) => !DONE.has(p.status)))
    .sort((a, b) => a.slug.localeCompare(b.slug, 'en', {numeric: true}));
}

/** Two videos look alike when they share a style or a cover layout (unknown fields never match). */
const looksAlike = (a, b) => Boolean(a && b && ((a.style && a.style === b.style) || (a.thumbLayout && a.thumbLayout === b.thumbLayout)));

/**
 * Fills free slots in time order with the oldest video whose product the rule allows there,
 * preferring one that does not look like the post just before that slot (same style or cover).
 */
function propose(ch, taken, free, candidates) {
  const pool = [...candidates];
  const assigned = [...taken];
  const plan = free.map((slot) => {
    const allowed = pool.filter((v) => !productConflict(ch, assigned, videoProduct(v), slot));
    if (!allowed.length) return {slot, video: null};
    const prev = assigned.filter((t) => t.slot < slot).sort((a, b) => a.slot.localeCompare(b.slot)).at(-1);
    const video = allowed.find((v) => !looksAlike(fingerprint(v.spec, v.render), prev?.look)) ?? allowed[0];
    pool.splice(pool.indexOf(video), 1);
    assigned.push({slot, slug: video.slug, product: videoProduct(video), look: fingerprint(video.spec, video.render)});
    return {slot, video};
  });
  return {plan, left: pool};
}

// ---------------------------------------------------------------------------
// Cleanup after publishing
// ---------------------------------------------------------------------------

// Every post of the video was created on Zernio, which now holds the file and publishes it on
// time; a platform that fails later is retried from Zernio, so the local copy is no longer needed.
function onZernio(entry) {
  const active = entry.posts.filter((p) => !DONE.has(p.status));
  return active.length > 0 && active.every((r) => r.posts.every((s) => s.postId));
}

function cleanVideo(slug, entry) {
  const mode = config.cleanupAfterPublish ?? 'media';
  if (!mode || entry.cleaned || !onZernio(entry)) return;
  const dir = path.join(VIDEOS, slug);
  if (mode === 'all') rmSync(dir, {recursive: true, force: true});
  else for (const f of MEDIA_FILES) rmSync(path.join(dir, f), {recursive: true, force: true});
  entry.cleaned = {at: new Date().toISOString(), mode};
  saveEntry(slug, entry);
  console.log(`🧹 ${slug}: đã lên Zernio, đã dọn ${mode === 'all' ? 'cả thư mục video' : 'video và audio'} khỏi máy`);
}

// ---------------------------------------------------------------------------
// Zernio
// ---------------------------------------------------------------------------

async function zernio(key, method, pathname, body, headers = {}) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`${API}${pathname}`, {
        method,
        headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...headers},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      if (attempt < 2) { await sleep(3000); continue; }
      throw err;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await sleep((Number(res.headers.get('retry-after')) || 5) * 1000);
      continue;
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok && res.status !== 207) {
      const err = new Error(`Zernio ${method} ${pathname} → ${res.status}: ${data.error ?? text}${data.code ? ` (${data.code})` : ''}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Uploads a file through a presigned URL; reuses an upload made with the same key in the last 6 days.
async function upload(video, key, keyName, file, contentType) {
  const cacheKey = `${keyName}:${path.basename(file)}`;
  const cached = video.publish.uploads[cacheKey];
  if (cached && Date.now() - Date.parse(cached.at) < UPLOAD_TTL_MS) return cached.url;
  const body = readFileSync(file);
  const presigned = await zernio(key, 'POST', '/media/presign', {
    filename: `${video.slug}-${path.basename(file)}`, contentType, size: body.length,
  });
  const put = await fetch(presigned.uploadUrl, {method: 'PUT', headers: {'Content-Type': contentType}, body});
  if (!put.ok) throw new Error(`Tải ${file} lên Zernio thất bại: ${put.status}`);
  video.publish.uploads[cacheKey] = {url: presigned.publicUrl, at: new Date().toISOString()};
  save(video);
  return presigned.publicUrl;
}

/** The product's entry in products.json. */
const productEntry = (spec) => (spec.product ? readIndex().products[spec.product] ?? null : null);

/** The product's affiliate link (the link the user added), from products.json. */
function affiliateUrl(spec) {
  const product = productEntry(spec);
  return product?.affiliateUrl ?? product?.url ?? null;
}

// Caption hashtags: the channel's brand hashtags (channels.config.mjs → hashtags), then the
// script's product hashtags when mergeScriptHashtags is on (lib/hashtags.mjs).
const captionHashtags = (ch, spec) => postHashtags(ch, spec?.hashtags ?? []).join(' ');

/**
 * `content` brought to the current caption shape: its hashtag paragraph swapped for the channel's
 * hashtags (brand + the script's `scriptTags` when merged; none when that is empty), and the post
 * title dropped when it still opens the caption (posts scheduled before 25/11/2026 started with it).
 */
function channelCaption(content, ch, title, scriptTags = []) {
  let parts = content.split('\n\n');
  if (title && parts.length > 1 && parts[0].trim() === title.trim()) parts = parts.slice(1);
  if (ch.hashtags) {
    const tags = postHashtags(ch, scriptTags).join(' ');
    const i = parts.findIndex((p) => /^#[\p{L}\p{N}_]+(\s+#[\p{L}\p{N}_]+)*$/u.test(p.trim()));
    if (i >= 0) parts[i] = tags;
    else if (tags) parts.push(tags);
  }
  return parts.filter(Boolean).join('\n\n');
}

function buildPost(video, ch, accounts, {slot, now, videoUrl, thumbUrl, thumbTallUrl}) {
  const {spec} = video;
  const hashtags = captionHashtags(ch, spec);
  // CC BY music must be credited wherever the video is posted.
  const credit = video.musicCredit ? `Nhạc: ${video.musicCredit}` : '';
  const name = productFullName(productEntry(spec));
  // Every platform: the short caption, then the product's full name (the title is only the YouTube
  // title). The affiliate link only where the platform allows a link (rules.config.mjs captionLink:
  // YouTube yes, TikTok no: the cart is attached in the TikTok app once the post is live). Never
  // inside the video.
  const link = affiliateUrl(spec);
  const text = (withLink) => [
    spec.caption,
    [name ? `🛍️ Sản phẩm: ${name}` : '', withLink && link ? `🛒 Link mua: ${link}` : ''].filter(Boolean).join('\n'),
    hashtags,
    credit,
  ].filter(Boolean).join('\n\n');
  const content = text(false);
  const withLink = (platform) => text(Boolean(rules.captionLink?.[platform]));
  const sources = spec.sources?.length ? `\n\nNguồn:\n${spec.sources.map((s) => `- ${s}`).join('\n')}` : '';
  const settings = (platform) => ({...PLATFORM_DEFAULTS[platform], ...ch[platform]});

  const platforms = accounts.map(({platform, accountId}) => {
    const entry = {platform, accountId};
    if (platform === 'youtube') {
      entry.platformSpecificData = {...settings('youtube'), title: spec.title.slice(0, 100)};
      entry.customContent = `${withLink('youtube')}${sources}`.slice(0, 5000);
    } else if (platform === 'facebook') {
      const {reels, ...fb} = settings('facebook');
      const reel = reels && video.vertical && video.seconds <= FB_REEL_MAX_SECONDS;
      if (reel || Object.keys(fb).length) entry.platformSpecificData = {...fb, ...(reel ? {contentType: 'reel', title: spec.title} : {})};
      if (withLink('facebook') !== content) entry.customContent = withLink('facebook');
    } else if (platform === 'instagram' && Object.keys(settings('instagram')).length) {
      entry.platformSpecificData = settings('instagram');
    }
    return entry;
  });

  const body = {
    title: spec.title,
    content,
    mediaItems: [{type: 'video', url: videoUrl, ...(thumbUrl ? {thumbnail: thumbUrl} : {})}],
    platforms,
    tags: postHashtags(ch, spec.hashtags ?? []).map((h) => h.slice(1)),
    metadata: {slug: video.slug, channel: ch.id},
  };
  // TikTok ignores mediaItems[].thumbnail; its cover comes from video_cover_image_url, which
  // Zernio stitches in as the first frame (Business-app accounts get it passed as the cover).
  // A horizontal video ships a vertical cover (thumbnail-doc.png) for it.
  const cover = thumbTallUrl ?? thumbUrl;
  if (platforms.some((p) => p.platform === 'tiktok')) {
    body.tiktokSettings = {...(cover ? {video_cover_image_url: cover} : {}), ...settings('tiktok')};
  }
  if (now) body.publishNow = true;
  else {
    body.scheduledFor = slot.replace(' ', 'T') + ':00';
    body.timezone = config.timezone;
  }
  return body;
}

function summarize(post) {
  return (post.platforms ?? []).map((p) => ({
    platform: p.platform,
    status: p.status,
    ...(p.platformPostUrl ? {url: p.platformPostUrl} : {}),
    ...(p.errorMessage ? {error: p.errorMessage} : {}),
    // TikTok draft: "published" only means it reached the creator's inbox; the URL comes once they post it.
    ...(p.platformSpecificData?.tiktokSettings?.draft || p.platformSpecificData?.isDraft ? {draft: true} : {}),
  }));
}

function extractProductLabelFromContent(content, fallbackTitle = '') {
  const m = String(content ?? '').match(/🛍️\s*Sản phẩm:\s*([^\n]+)/u);
  if (m?.[1]?.trim()) return m[1].trim().slice(0, 140);
  const firstLine = String(fallbackTitle || content || '').split(/\r?\n/)[0]?.trim() ?? '';
  return firstLine.slice(0, 120);
}

/**
 * Pure reconciler: merges Zernio remote posts into a ledger object (`{videos: {...}}`).
 * - Updates status, slot (if rescheduled on Zernio), caption & platform URLs for posts already tracked by postId.
 * - Imports external/remote Zernio posts belonging to configured channel accounts so local scheduling never overlaps.
 */
function mergeZernioPostsIntoLedger(
  data,
  remotePosts,
  {channels, apiKeyEnv = 'ZERNIO_API_KEY', today = wallClock(new Date()).slice(0, 10), completeList = false} = {},
) {
  const fresh = data && typeof data === 'object' && data.videos ? data : {videos: {}};
  const byPostId = new Map();
  for (const [slug, entry] of Object.entries(fresh.videos)) {
    for (const record of entry.posts ?? []) {
      for (const sub of record.posts ?? []) {
        if (sub.postId) byPostId.set(`${record.channel}:${sub.postId}`, {slug, entry, record, sub});
      }
    }
  }

  const seenRemoteIds = new Set();
  let imported = 0;
  let updated = 0;

  for (const post of remotePosts ?? []) {
    const postId = post?._id ?? post?.id;
    if (!postId) continue;
    seenRemoteIds.add(String(postId));
    const remotePlatforms = Array.isArray(post.platforms) ? post.platforms : [];
    const slotIso = post.scheduledFor || post.publishedAt || post.createdAt;
    if (!slotIso) continue;
    const slotDate = new Date(slotIso);
    if (Number.isNaN(slotDate.getTime())) continue;
    const slot = wallClock(slotDate);

    for (const ch of channels ?? []) {
      const chAccIds = new Set(
        (ch.accounts ?? [])
          .filter((a) => keyEnv(ch, a) === apiKeyEnv)
          .map((a) => String(a.accountId)),
      );
      if (!chAccIds.size) continue;

      const matchedPlatforms = remotePlatforms.filter((p) => {
        const accId = String(p?.accountId?._id ?? p?.accountId ?? '');
        return accId && chAccIds.has(accId);
      });
      if (!matchedPlatforms.length) continue;

      const summarized = summarize({...post, platforms: matchedPlatforms});
      const existing = byPostId.get(`${ch.id}:${postId}`);

      if (existing) {
        const {entry, record, sub} = existing;
        const prevSnap = JSON.stringify({
          status: record.status,
          slot: record.slot,
          caption: record.caption,
          subStatus: sub.status,
          scheduledFor: sub.scheduledFor,
          platforms: sub.platforms,
        });
        sub.status = post.status ?? sub.status;
        if (post.scheduledFor) sub.scheduledFor = post.scheduledFor;
        sub.platforms = summarized;
        // Reflect slot changes made directly in Zernio Studio
        if (post.scheduledFor || !record.slot) record.slot = slot;
        if (post.content) record.caption = post.content;
        if (!entry.title && (post.title || post.content)) {
          entry.title = String(post.title || post.content.split(/\r?\n/)[0] || existing.slug).trim().slice(0, 140);
        }
        if (!entry.productName) {
          const prodLabel = extractProductLabelFromContent(post.content, entry.title);
          if (prodLabel) entry.productName = prodLabel;
        }
        record.status = combine(record.posts.map((s) => s.status));
        const nextSnap = JSON.stringify({
          status: record.status,
          slot: record.slot,
          caption: record.caption,
          subStatus: sub.status,
          scheduledFor: sub.scheduledFor,
          platforms: sub.platforms,
        });
        if (prevSnap !== nextSnap) updated++;
        continue;
      }

      // Skip historical failed/cancelled external posts so they do not clutter the local ledger
      if (DONE.has(post.status)) continue;

      const rawSlug = typeof post.metadata?.slug === 'string' && post.metadata.slug.trim()
        ? post.metadata.slug.trim()
        : `zernio-${slot.slice(0, 10)}-${String(postId).slice(-8)}`;
      let slug = rawSlug;
      if (fresh.videos[slug]?.posts?.some((r) => r.channel === ch.id && r.posts?.some((s) => s.postId && s.postId !== postId))) {
        slug = `${rawSlug}-${String(postId).slice(-6)}`;
      }

      const title = String(post.title || String(post.content ?? '').split(/\r?\n/)[0] || slug).trim().slice(0, 140);
      const productLabel = extractProductLabelFromContent(post.content, title);
      const inferredProduct = /^zernio-/.test(slug)
        ? `zernio-${String(postId).slice(-8)}`
        : slug.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/-\d+$/, '');
      const tags = Array.isArray(post.tags) && post.tags.length
        ? post.tags.map((t) => (String(t).startsWith('#') ? String(t) : `#${t}`))
        : hashtagsIn(post.content ?? '');

      const entry = (fresh.videos[slug] ??= {
        uploads: {},
        posts: [],
        title,
        theme: 'affiliate',
        product: inferredProduct,
        productName: productLabel || title,
        hashtags: tags,
        source: 'zernio',
        cleaned: {at: new Date().toISOString(), mode: 'zernio-sync'},
      });

      const sub = {
        apiKeyEnv,
        postId,
        status: post.status ?? 'scheduled',
        scheduledFor: post.scheduledFor ?? null,
        platforms: summarized,
      };
      const record = {
        channel: ch.id,
        slot,
        status: post.status ?? 'scheduled',
        posts: [sub],
        createdAt: post.createdAt ?? new Date().toISOString(),
        caption: post.content ?? '',
        external: true,
        // Historical external posts published before today are marked cartAttached so old days don't flood needsCart
        ...(post.status === 'published' && slot.slice(0, 10) < today ? {cartAttached: true} : {}),
      };
      entry.posts.push(record);
      byPostId.set(`${ch.id}:${postId}`, {slug, entry, record, sub});
      imported++;
    }
  }

  // If we fetched the complete Zernio list for apiKeyEnv, mark any local scheduled post missing remotely as cancelled
  if (completeList) {
    const channelIdSet = new Set((channels ?? []).map((c) => c.id));
    for (const entry of Object.values(fresh.videos)) {
      for (const record of entry.posts ?? []) {
        if (!channelIdSet.has(record.channel)) continue;
        let recChanged = false;
        for (const sub of record.posts ?? []) {
          if (sub.apiKeyEnv === apiKeyEnv && sub.postId && sub.status === 'scheduled' && !seenRemoteIds.has(String(sub.postId))) {
            sub.status = 'cancelled';
            recChanged = true;
          }
        }
        if (recChanged) {
          record.status = combine(record.posts.map((s) => s.status));
          updated++;
        }
      }
    }
  }

  return {imported, updated, changed: imported > 0 || updated > 0};
}

async function fetchAllZernioPosts(key, {limit = 100, maxPages = 20} = {}) {
  const all = [];
  let completeList = true;
  for (let page = 1; page <= maxPages; page++) {
    const data = await zernio(key, 'GET', `/posts?limit=${limit}&page=${page}`);
    const batch = Array.isArray(data.posts) ? data.posts : Array.isArray(data.data) ? data.data : [];
    all.push(...batch);
    const totalPages = Number(data.pagination?.pages ?? 1);
    if (!batch.length || page >= totalPages) break;
    if (page === maxPages && totalPages > maxPages) completeList = false;
  }
  return {posts: all, completeList};
}

async function syncFromZernio(channels, {quiet = false} = {}) {
  const envs = new Set();
  for (const ch of channels ?? []) {
    for (const acc of ch.accounts ?? []) {
      const env = keyEnv(ch, acc);
      if (process.env[env]) envs.add(env);
    }
  }
  if (!envs.size) return {imported: 0, updated: 0, changed: false, skipped: true};

  const fresh = readLedger();
  const today = wallClock(new Date()).slice(0, 10);
  let totalImported = 0;
  let totalUpdated = 0;

  for (const env of envs) {
    const {posts: remotePosts, completeList} = await fetchAllZernioPosts(process.env[env]);
    const res = mergeZernioPostsIntoLedger(fresh, remotePosts, {channels, apiKeyEnv: env, today, completeList});
    totalImported += res.imported;
    totalUpdated += res.updated;
  }

  if (totalImported > 0 || totalUpdated > 0) {
    writeAtomic(LEDGER, `${JSON.stringify(fresh, null, 2)}\n`);
    writeLedgerFiles(fresh);
    ledger = fresh;
    if (!quiet) {
      console.log(`🔄 Đồng bộ Zernio → lich-dang.json: +${totalImported} bài mới, cập nhật ${totalUpdated} bài.`);
    }
  } else if (!quiet) {
    console.log('✔ lich-dang.json đã khớp hoàn toàn với Zernio.');
  }

  return {imported: totalImported, updated: totalUpdated, changed: totalImported > 0 || totalUpdated > 0, skipped: false};
}

// YouTube ignores the thumbnail sent with a new post more often than not, and Zernio does not
// report it. So once a YouTube upload is live, set its thumbnail again through update-metadata.
// The result is kept on the sub-post (`youtubeThumbnail`) so each video is set only once.
// YouTube caps thumbnail uploads per channel (429 uploadRateLimitExceeded); after one, the rest
// wait for the next run, which retries them.
let thumbRateLimited = false;

async function ensureYoutubeThumbnail(slug, sub, post) {
  if (thumbRateLimited || !sub.postId || sub.youtubeThumbnail) return false;
  if (!(sub.platforms ?? []).some((p) => p.platform === 'youtube' && p.status === 'published')) return false;
  const key = apiKey(sub.apiKeyEnv);
  if (!post) ({post} = await zernio(key, 'GET', `/posts/${sub.postId}`));
  const thumbnailUrl = post.mediaItems?.find((m) => m.thumbnail)?.thumbnail;
  if (!thumbnailUrl) {
    sub.youtubeThumbnail = {status: 'none', at: new Date().toISOString()};
    return true;
  }
  const yt = post.platforms?.find((p) => p.platform === 'youtube');
  const accountId = yt?.accountId?._id ?? yt?.accountId;
  const res = await fetch(`${API}/posts/${sub.postId}/update-metadata`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({platform: 'youtube', thumbnailUrl, ...(accountId ? {accountId} : {})}),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.success) {
    sub.youtubeThumbnail = {status: 'set', at: new Date().toISOString()};
    console.log(`🖼  ${slug}: đã đặt ảnh bìa YouTube`);
    return true;
  }
  if (res.status === 429 || res.status >= 500) {
    if (res.status === 429) thumbRateLimited = true;
    console.log(`    ⚠ ${slug}: YouTube chưa nhận ảnh bìa (${res.status}), lần chạy status sau sẽ thử lại`);
    return false;
  }
  // 400: no custom-thumbnail permission on the channel, bad image, video not owned. Not retried.
  sub.youtubeThumbnail = {status: 'failed', at: new Date().toISOString(), error: `${res.status} ${data.error ?? data.message ?? ''}`.trim()};
  console.log(`    ✖ ${slug}: không đặt được ảnh bìa YouTube: ${sub.youtubeThumbnail.error}`);
  return true;
}

const printPlatforms = (record, onlyNotable = false) => {
  for (const p of record.posts.flatMap((x) => x.platforms ?? [])) {
    if (onlyNotable && !p.url && !p.error) continue;
    console.log(`    ${p.platform}: ${onlyNotable ? '' : `${p.status} `}${p.url ?? ''}${p.error ? ` ✖ ${p.error}` : ''}`);
  }
};

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

async function cmdAccounts() {
  const envs = Object.keys(process.env).filter((k) => /^ZERNIO_API_KEY/.test(k) && process.env[k]).sort();
  if (!envs.length) fail('Chưa có ZERNIO_API_KEY… nào trong .env');
  for (const env of envs) {
    console.log(`\n${env}`);
    let data;
    try {
      data = await zernio(process.env[env], 'GET', '/accounts');
    } catch (err) {
      console.log(`  ✖ ${err.message}`);
      continue;
    }
    for (const a of data.accounts ?? []) {
      const name = a.username ?? a.displayName ?? a.name ?? '';
      const profile = a.profileId?.name ?? a.profileName ?? '';
      console.log(`  {platform: '${a.platform}', accountId: '${a._id}', apiKeyEnv: '${env}'},  // ${name}${profile ? ` · profile ${profile}` : ''}${a.status && a.status !== 'connected' ? ` · ${a.status}` : ''}`);
    }
    if (!data.accounts?.length) console.log('  (chưa kết nối tài khoản nào: vào dashboard Zernio để kết nối)');
  }
}

function parsePositiveInt(raw, flagName) {
  if (raw === undefined || raw === null || raw === '' || typeof raw === 'boolean') {
    throw new RangeError(`${flagName} phải là số nguyên ≥ 1`);
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`${flagName} phải là số nguyên ≥ 1`);
  return n;
}

function parseDays(raw, fallback = config.daysAhead ?? 3, flagName = '--days') {
  if (raw === undefined) return fallback;
  try {
    return parsePositiveInt(raw, flagName);
  } catch (err) {
    fail(err.message);
  }
}

function resolveScheduleDays({
  days: rawDays,
  maxDays: rawMaxDays,
  hasDays = rawDays !== undefined,
  hasMaxDays = rawMaxDays !== undefined,
  auto = false,
  defaultDays = config.daysAhead ?? 3,
  defaultMaxDays = 30,
} = {}) {
  const days = hasDays ? parsePositiveInt(rawDays, '--days') : defaultDays;
  const maxDays = hasMaxDays ? parsePositiveInt(rawMaxDays, '--max-days') : defaultMaxDays;
  if (auto) {
    if (hasMaxDays) return hasDays ? Math.max(days, maxDays) : maxDays;
    return days;
  }
  if (hasDays && !hasMaxDays) return days;
  if (hasMaxDays && !hasDays) return maxDays;
  return Math.max(days, maxDays);
}

function cmdPlan() {
  const days = 'days' in flags ? parseDays(flags.days, config.daysAhead ?? 3, '--days') : (config.daysAhead ?? 3);
  const today = wallClock(new Date()).slice(0, 10);
  const index = readIndex().products;
  for (const ch of selectChannels()) {
    const taken = takenSlots(ch);
    const free = freeSlots(ch, taken, today, days);
    console.log(`\n■ ${ch.name} (${ch.id}): ${ch.videosPerDay} video/ngày lúc ${[...new Set(channelTimes(ch))].join(', ')} · cùng sản phẩm cách ≥ ${gapDays(ch)} ngày · chủ đề ${ch.themes?.join(', ') || 'mọi'} · ${ch.format ?? 'any'}`);
    if (!ch.accounts?.length) console.log('  ⚠ chưa có tài khoản nào trong accounts: chạy `node scripts/publish.mjs accounts`');
    console.log(ch.platforms?.length ? `  Nền tảng đăng: ${ch.platforms.join(', ')}` : '  ⚠ chưa chọn nền tảng đăng (platforms)');
    const upcoming = taken.filter((t) => t.slot >= today).sort((a, b) => a.slot.localeCompare(b.slot));
    for (const {slot, slug, record} of upcoming) console.log(`  ${slot}  ${record.status.padEnd(10)} ${slug}`);

    const candidates = candidatesFor(ch);
    const {plan, left} = propose(ch, taken, free, candidates);
    if (!free.length) console.log('  Không còn slot trống.');
    else {
      console.log(`  Slot trống (${free.length}) và video đề xuất (đúng luật sản phẩm):`);
      for (const {slot, video} of plan) {
        console.log(video
          ? `    ${slot}  ${video.slug} · ${productName(index, videoProduct(video))} · ${video.spec.title}`
          : `    ${slot}  — trống: cần video của sản phẩm chưa đăng trong ${gapDays(ch)} ngày quanh ngày này`);
      }
    }
    if (left.length) console.log(`  Video sẵn sàng còn dư (để các ngày sau): ${left.map((v) => v.slug).join(', ')}`);
    const missing = plan.filter((p) => !p.video).length;
    if (missing) {
      const needed = ch.videosPerDay * gapDays(ch);
      console.log(`  → Thiếu ${missing} video. Muốn đủ ${ch.videosPerDay} video/ngày mà cùng sản phẩm cách ${gapDays(ch)} ngày thì cần ít nhất ${needed} sản phẩm khác nhau xoay vòng, mỗi sản phẩm có video sẵn.`);
    }
  }
  writeLedgerFiles(readLedger());
  console.log(`\nĐã cập nhật ${LEDGER_MD}, ${HASHTAG_MD}`);
}

async function cmdSchedule() {
  if (!flags.channel) fail('schedule cần --channel <id>');
  if (!positional.length && !flags.auto) fail('schedule cần ít nhất một video (hoặc --auto)');
  if (flags.auto && positional.length) fail('--auto tự chọn video theo đề xuất của plan: không kèm danh sách video');
  const dryRun = Boolean(flags['dry-run']);
  const now = Boolean(flags.now);
  if (flags.at && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(flags.at)) fail('--at phải có dạng "YYYY-MM-DD HH:mm"');
  if ((flags.at || now) && positional.length > 1) fail('--at/--now chỉ dùng với một video');
  let searchDays;
  try {
    searchDays = resolveScheduleDays({
      days: flags.days,
      maxDays: flags['max-days'],
      hasDays: 'days' in flags,
      hasMaxDays: 'max-days' in flags,
      auto: Boolean(flags.auto),
      defaultDays: config.daysAhead ?? 3,
      defaultMaxDays: 30,
    });
  } catch (err) {
    fail(err.message);
  }
  const [rawCh] = selectChannels();
  const ch = flags.draft ? {...rawCh, tiktok: {...rawCh.tiktok, draft: true}} : rawCh;
  const groups = targets(ch);

  const runSchedule = async () => {
    // Re-read fresh ledger inside the lock so concurrent runs see slots just booked by each other.
    ledger = readLedger();
    // Pull latest Zernio posts before selecting slots so posts scheduled externally are never overwritten
    if (!flags['no-sync']) {
      try {
        await syncFromZernio([ch], {quiet: Boolean(flags.json)});
      } catch (err) {
        if (!flags.json) console.warn(`⚠ Không đồng bộ được lịch Zernio trước khi xếp slot (${err.message}), dùng lịch local.`);
      }
    }

    const taken = takenSlots(ch);
  const today = wallClock(new Date()).slice(0, 10);
  const allowSame = Boolean(flags['allow-same-product']);
  // --auto: exactly the slot → video table `plan` proposes (defaults to config.daysAhead, or spills
  // across up to --max-days days when requested).
  const auto = flags.auto
    ? propose(ch, taken, freeSlots(ch, taken, today, searchDays), candidatesFor(ch)).plan.filter((p) => p.video)
    : null;
  if (auto && !auto.length) fail(`Không có video nào đề xuất được trong ${searchDays} ngày tới (hết slot trống, hết video sẵn sàng, hoặc vướng luật sản phẩm): chạy plan để xem`);
  if (!dryRun) for (const env of groups.keys()) apiKey(env);
  let failures = 0;
  const results = [];

  for (const job of auto ?? positional.map((arg) => ({arg}))) {
    const video = job.video ?? loadVideo(resolveVideoDir(job.arg));
    const product = videoProduct(video);
    const existing = activePost(video.publish, ch);
    if (existing) {
      console.log(`• ${video.slug}: đã có bài trên ${ch.id} (${existing.status}, ${existing.slot}), bỏ qua`);
      results.push({slug: video.slug, product, channel: ch.id, slot: existing.slot, status: 'skipped', existingStatus: existing.status});
      continue;
    }
    if (!video.ready) fail(`${video.slug} chưa render xong (thiếu video.mp4 hoặc render.json)`);
    if (video.dialogueIssues && !flags['allow-dialogue-issues']) fail(`${video.slug}: lời thoại trong clip có lỗi (${video.dialogueIssues.join('; ')}). Tạo lại clip hoặc sửa rồi ghép lại; vẫn muốn đăng thì thêm --allow-dialogue-issues`);
    const elsewhere = video.publish.posts.filter((p) => !DONE.has(p.status)).map((p) => p.channel);
    if (elsewhere.length) console.log(`⚠ ${video.slug}: đã đăng/lên lịch ở kênh ${elsewhere.join(', ')}, vẫn đăng thêm lên ${ch.id}`);
    if (!fitsChannel(video, ch)) console.log(`⚠ ${video.slug}: theme "${video.spec.theme}"/khung hình không khớp cấu hình kênh ${ch.id}`);

    // Next free slot where the product rule allows this video's product (auto-spills across days up to searchDays).
    let slot = job.slot ?? (now ? wallClock(new Date()) : flags.at);
    if (!slot) {
      slot = nextAvailableSlot(ch, taken, product, {
        from: today,
        after: earliestSlot(),
        maxDays: searchDays,
        allowSameProduct: allowSame,
      });
      if (!slot) fail(`Hết slot trống hợp luật sản phẩm cho ${video.slug} trong ${searchDays} ngày tới`);
    }
    if (flags.at) {
      if (flags.at < earliestSlot()) fail(`--at ${flags.at} đã qua hoặc quá sát giờ (cần sau ${earliestSlot()})`);
      const used = taken.filter((t) => t.slot.startsWith(flags.at.slice(0, 10))).length;
      if (used >= ch.videosPerDay) console.log(`⚠ ngày ${flags.at.slice(0, 10)} đã đủ ${ch.videosPerDay} video, vẫn lên lịch theo --at`);
    }
    const clash = productConflict(ch, taken, product, slot);
    if (clash && !allowSame) {
      fail(`${video.slug}: sản phẩm ${product} đã có ${clash.slug} lúc ${clash.slot}; cùng sản phẩm phải cách ≥ ${gapDays(ch)} ngày (thêm --allow-same-product nếu vẫn muốn đăng)`);
    }
    if (clash) console.log(`⚠ ${video.slug}: cùng sản phẩm với ${clash.slug} (${clash.slot}), vẫn đăng theo --allow-same-product`);

    if (dryRun) {
      for (const [env, accounts] of groups) {
        const body = buildPost(video, ch, accounts, {slot, now, videoUrl: '<video.mp4 sau khi tải lên>', thumbUrl: '<thumbnail.jpg>'});
        console.log(`\n[dry-run] ${video.slug} → ${ch.id} ${now ? 'ngay bây giờ' : slot} qua ${env}\n${JSON.stringify(body, null, 2)}`);
      }
      taken.push({slot, slug: video.slug, product, look: fingerprint(video.spec, video.render), record: {status: 'dry-run'}});
      results.push({slug: video.slug, product, channel: ch.id, slot, status: 'dry-run', now});
      continue;
    }

    const record = {channel: ch.id, slot, status: 'scheduled', posts: [], createdAt: new Date().toISOString()};
    for (const [env, accounts] of groups) {
      const key = apiKey(env);
      const names = accounts.map((a) => a.platform).join(', ');
      try {
        console.log(`↑ ${video.slug}: tải video lên Zernio (${env}: ${names})…`);
        const videoUrl = await upload(video, key, env, path.join(video.dir, 'video.mp4'), 'video/mp4');
        // Cover: thumbnail.jpg (assemble.mjs, with headline/product card/logo); older videos have thumbnail.png.
        const thumbFile = ['thumbnail.jpg', 'thumbnail.png'].map((n) => path.join(video.dir, n)).find(existsSync);
        const thumbUrl = thumbFile ? await upload(video, key, env, thumbFile, thumbFile.endsWith('.jpg') ? 'image/jpeg' : 'image/png') : null;
        const tallFile = path.join(video.dir, 'thumbnail-doc.png');
        const thumbTallUrl = existsSync(tallFile) ? await upload(video, key, env, tallFile, 'image/png') : null;
        const body = buildPost(video, ch, accounts, {slot, now, videoUrl, thumbUrl, thumbTallUrl});
        record.caption ??= body.content;
        // zernio() retries with the same key, so a timed-out create is never posted twice.
        const data = await zernio(key, 'POST', '/posts', body, {'Idempotency-Key': randomUUID()});
        const {post} = data;
        const sub = {apiKeyEnv: env, postId: post._id, status: post.status, scheduledFor: post.scheduledFor ?? null, platforms: summarize(post)};
        record.posts.push(sub);
        for (const w of data.warnings ?? []) console.log(`    ⚠ ${typeof w === 'string' ? w : JSON.stringify(w)}`);
        // Posted right away: YouTube is often live already. Otherwise `status` sets it later.
        if (now) await ensureYoutubeThumbnail(video.slug, sub, post).catch((err) => console.log(`    ⚠ ảnh bìa YouTube: ${err.message}`));
      } catch (err) {
        failures++;
        const dup = err.status === 409 && err.data?.existingPostId ? ` (trùng nội dung trong 24h với bài ${err.data.existingPostId})` : '';
        record.posts.push({apiKeyEnv: env, postId: null, status: 'failed', platforms: accounts.map((a) => ({platform: a.platform, status: 'failed', error: `${err.message}${dup}`}))});
      }
    }
    record.status = combine(record.posts.map((p) => p.status));
    video.publish.posts.push(record);
    save(video);
    if (!DONE.has(record.status)) taken.push({slot, slug: video.slug, product, look: fingerprint(video.spec, video.render), record});
    console.log(`${DONE.has(record.status) ? '✖' : '✔'} ${video.slug} → ${ch.id} ${now ? 'đăng ngay' : slot} (${record.status})`);
    printPlatforms(record);
    cleanVideo(video.slug, video.publish);
    results.push({
      slug: video.slug,
      product,
      channel: ch.id,
      slot,
      status: record.status,
      now,
      platforms: record.posts.flatMap((s) => s.platforms ?? []),
    });
  }
  if (flags.json) {
    console.log(JSON.stringify({channel: ch.id, dryRun, maxDays: searchDays, scheduled: results, failures}));
  }
  if (failures) process.exit(1);
  };

  if (dryRun) {
    await runSchedule();
  } else {
    await withFileLock(`publish-schedule-${ch.id}`, runSchedule, {
      pollMs: 400,
      log: flags.json ? undefined : (msg) => console.log(msg),
    });
  }
}

// Refreshes every unfinished post, cleans up fully published videos, then prints the
// last `--days` days (default 7) and everything ahead.
async function cmdStatus() {
  const channels = selectChannels();
  const since = addDays(wallClock(new Date()).slice(0, 10), -Number(flags.days ?? 7));
  if (!flags['no-sync']) {
    try {
      await syncFromZernio(channels, {quiet: false});
    } catch (err) {
      console.warn(`⚠ Chưa kéo được danh sách bài từ Zernio (${err.message}), tiếp tục kiểm tra từng bài đã lưu.`);
    }
  }
  for (const [slug, entry] of Object.entries(ledger.videos)) {
    let changed = false;
    for (const record of entry.posts) {
      if (!channels.some((c) => c.id === record.channel)) continue;
      for (const sub of record.posts) {
        // A published platform can still lack its link: TikTok's URL arrives after publishing.
        const missingUrl = (sub.platforms ?? []).some((p) => p.status === 'published' && !p.url);
        if (!sub.postId) continue;
        let post;
        if (!FINAL.has(sub.status) || missingUrl) {
          try {
            ({post} = await zernio(apiKey(sub.apiKeyEnv), 'GET', `/posts/${sub.postId}`));
            Object.assign(sub, {status: post.status, scheduledFor: post.scheduledFor ?? sub.scheduledFor, platforms: summarize(post)});
            if (post.content) record.caption = post.content; // edited in the Zernio dashboard
          } catch (err) {
            if (err.status !== 404) throw err;
            sub.status = 'cancelled';
          }
          changed = true;
        }
        try {
          if (await ensureYoutubeThumbnail(slug, sub, post)) changed = true;
        } catch (err) {
          console.log(`    ⚠ ${slug}: ảnh bìa YouTube: ${err.message}`);
        }
      }
      record.status = combine(record.posts.map((p) => p.status));
    }
    if (changed) saveEntry(slug, entry);
    cleanVideo(slug, entry);
  }
  const rows = ledgerRecords()
    .filter(({record}) => channels.some((c) => c.id === record.channel) && record.slot >= since)
    .sort((a, b) => a.record.slot.localeCompare(b.record.slot));
  for (const {slug, record} of rows) {
    console.log(`${record.slot}  ${record.channel.padEnd(14)} ${record.status.padEnd(10)} ${slug}`);
    printPlatforms(record, true);
  }
  if (!rows.length) console.log('Chưa có bài nào trong khoảng này.');
}

// Moves the channel's posts still waiting on Zernio onto the slots the current config gives
// (after videosPerDay, postTimes or productGapDays change). Slots fill in time order with the
// earliest waiting post the product rule allows there; published posts count for the rule.
async function cmdReschedule() {
  if (!flags.channel) fail('reschedule cần --channel <id>');
  if (positional.length > 1) fail('reschedule chỉ dời một video theo --at, hoặc mọi bài khi không kèm video');
  if (positional.length && !flags.at) fail('dời một video cần --at "YYYY-MM-DD HH:mm"');
  if (flags.at && !positional.length) fail('--at cần đúng một video');
  const [rawCh] = selectChannels();
  const ch = flags.draft ? {...rawCh, tiktok: {...rawCh.tiktok, draft: true}} : rawCh;
  const dryRun = Boolean(flags['dry-run']);
  const fromDay = flags.from ?? wallClock(new Date()).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDay)) fail('--from phải có dạng YYYY-MM-DD');
  const videos = ledger.videos;
  const after = earliestSlot();
  const taken = takenSlots(ch);
  // Movable: every sub-post sits on Zernio, still scheduled, and its time has not come yet.
  const movable = taken
    .filter(({record}) => record.status === 'scheduled' && record.slot >= after && record.posts.every((s) => s.postId && s.status === 'scheduled'))
    .sort((a, b) => a.slot.localeCompare(b.slot));
  const moves = [];

  if (flags.at) {
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(flags.at)) fail('--at phải có dạng "YYYY-MM-DD HH:mm"');
    if (flags.at < after) fail(`--at ${flags.at} đã qua hoặc quá sát giờ (cần sau ${after})`);
    const slug = path.basename(positional[0].replace(/\/script\.json$/, '').replace(/\/+$/, ''));
    const t = movable.find((m) => m.slug === slug);
    if (!t) fail(`${slug} không có bài nào đang chờ đăng trên ${ch.id} để dời`);
    const others = taken.filter((x) => x !== t);
    const clash = productConflict(ch, others, t.product, flags.at);
    if (clash && !flags['allow-same-product']) {
      fail(`${slug}: sản phẩm ${t.product} đã có ${clash.slug} lúc ${clash.slot}; cùng sản phẩm phải cách ≥ ${gapDays(ch)} ngày (thêm --allow-same-product nếu vẫn muốn)`);
    }
    const used = others.filter((x) => x.slot.startsWith(flags.at.slice(0, 10))).length;
    if (used >= ch.videosPerDay) console.log(`⚠ ngày ${flags.at.slice(0, 10)} đã đủ ${ch.videosPerDay} video, vẫn dời theo --at`);
    moves.push({...t, to: flags.at});
    movable.length = 0;
  }

  if (!moves.length && !movable.length) fail(`${ch.id}: không có bài nào đang chờ đăng để dời`);
  const assigned = taken.filter((t) => !movable.includes(t));
  for (const slot of movable.length ? freeSlots(ch, assigned, fromDay, 90) : []) {
    const i = movable.findIndex((t) => !productConflict(ch, assigned, t.product, slot));
    if (i < 0) continue;
    const [t] = movable.splice(i, 1);
    assigned.push({...t, slot});
    moves.push({...t, to: slot});
    if (!movable.length) break;
  }
  if (movable.length) fail(`Hết slot hợp luật sản phẩm trong 90 ngày cho: ${movable.map((t) => t.slug).join(', ')}`);

  for (const m of moves) console.log(`${m.slot} → ${m.to}${m.slot === m.to ? ' (giữ nguyên)' : ''}  ${m.slug}`);
  if (dryRun) return console.log('\n[dry-run] chưa dời bài nào');
  for (const m of moves) {
    if (m.slot === m.to) continue;
    for (const sub of m.record.posts) {
      const data = await zernio(apiKey(sub.apiKeyEnv), 'PUT', `/posts/${sub.postId}`, {scheduledFor: `${m.to.replace(' ', 'T')}:00`, timezone: config.timezone});
      const post = data.post ?? data;
      Object.assign(sub, {status: post.status ?? sub.status, scheduledFor: post.scheduledFor ?? sub.scheduledFor});
    }
    m.record.slot = m.to;
    saveEntry(m.slug, videos[m.slug]);
    console.log(`✔ ${m.slug} → ${m.to}`);
  }
}

/**
 * Pure validator/planner for swapping the scheduled slots of two waiting posts on a channel.
 * Returns `{ok: true, first, second, moves}` or `{ok: false, code, error}`.
 */
function planSwap(ch, taken, slugA, slugB, {after = earliestSlot(), allowSameProduct = false} = {}) {
  const cleanA = path.basename(String(slugA ?? '').replace(/\/script\.json$/, '').replace(/\/+$/, ''));
  const cleanB = path.basename(String(slugB ?? '').replace(/\/script\.json$/, '').replace(/\/+$/, ''));
  if (!cleanA || !cleanB || cleanA === cleanB) {
    return {ok: false, code: 'INVALID_ARGS', error: 'swap cần hai video khác nhau'};
  }
  const movable = taken.filter(
    ({record}) => record.status === 'scheduled' && record.slot >= after && record.posts.every((s) => s.postId && s.status === 'scheduled'),
  );
  const first = movable.find((m) => m.slug === cleanA);
  if (!first) return {ok: false, code: 'NOT_MOVABLE', error: `${cleanA} không có bài đang chờ đăng trên ${ch.id} để hoán đổi (hoặc đã quá sát giờ)`};
  const second = movable.find((m) => m.slug === cleanB);
  if (!second) return {ok: false, code: 'NOT_MOVABLE', error: `${cleanB} không có bài đang chờ đăng trên ${ch.id} để hoán đổi (hoặc đã quá sát giờ)`};
  if (first.slot === second.slot) {
    return {ok: false, code: 'SAME_SLOT', error: 'Hai bài đang nằm cùng khung giờ, không cần hoán đổi'};
  }

  const others = taken.filter((x) => x !== first && x !== second);
  if (!allowSameProduct) {
    const clashA = productConflict(ch, [...others, {...second, slot: first.slot}], first.product, second.slot);
    if (clashA) {
      return {
        ok: false,
        code: 'PRODUCT_CONFLICT',
        error: `${first.slug}: sản phẩm ${first.product} trùng gần ${clashA.slug} (${clashA.slot}); cùng sản phẩm phải cách ≥ ${gapDays(ch)} ngày (thêm --allow-same-product nếu vẫn muốn hoán đổi)`,
      };
    }
    const clashB = productConflict(ch, [...others, {...first, slot: second.slot}], second.product, first.slot);
    if (clashB) {
      return {
        ok: false,
        code: 'PRODUCT_CONFLICT',
        error: `${second.slug}: sản phẩm ${second.product} trùng gần ${clashB.slug} (${clashB.slot}); cùng sản phẩm phải cách ≥ ${gapDays(ch)} ngày (thêm --allow-same-product nếu vẫn muốn hoán đổi)`,
      };
    }
  }

  return {
    ok: true,
    first,
    second,
    moves: [
      {...first, from: first.slot, to: second.slot},
      {...second, from: second.slot, to: first.slot},
    ],
  };
}

async function cmdSwap() {
  if (!flags.channel) fail('swap cần --channel <id>');
  if (positional.length !== 2) fail('swap cần đúng hai video: swap <videoA> <videoB> --channel <id>');
  const [ch] = selectChannels();
  const dryRun = Boolean(flags['dry-run']);
  const videos = ledger.videos;
  const plan = planSwap(ch, takenSlots(ch), positional[0], positional[1], {
    after: earliestSlot(),
    allowSameProduct: Boolean(flags['allow-same-product']),
  });
  if (!plan.ok) fail(plan.error);

  for (const m of plan.moves) console.log(`${m.from} → ${m.to}  ${m.slug}`);
  if (dryRun) return console.log('\n[dry-run] chưa hoán đổi bài nào');

  for (const m of plan.moves) {
    for (const sub of m.record.posts) {
      const data = await zernio(apiKey(sub.apiKeyEnv), 'PUT', `/posts/${sub.postId}`, {
        scheduledFor: `${m.to.replace(' ', 'T')}:00`,
        timezone: config.timezone,
      });
      const post = data.post ?? data;
      Object.assign(sub, {status: post.status ?? sub.status, scheduledFor: post.scheduledFor ?? sub.scheduledFor});
    }
    m.record.slot = m.to;
    saveEntry(m.slug, videos[m.slug]);
  }
  console.log(`✔ Đã hoán đổi: ${plan.first.slug} (${plan.first.slot}) ⇄ ${plan.second.slug} (${plan.second.slot})`);
}

// Re-applies the channel's current settings (channels.config.mjs → tiktok, e.g. draft, and the
// fixed caption hashtags) and the current caption shape (no title) to its posts still waiting on
// Zernio, and keeps each caption in the log.
async function cmdSyncSettings() {
  if (!flags.channel) fail('sync-settings cần --channel <id>');
  const [rawCh] = selectChannels();
  const ch = flags.draft ? {...rawCh, tiktok: {...rawCh.tiktok, draft: true}} : rawCh;
  const dryRun = Boolean(flags['dry-run']);
  const tiktok = {draft: false, ...ch.tiktok};
  // saveEntry swaps `ledger` for a fresh read: keep the entries the records below belong to.
  const videos = ledger.videos;
  const waiting = takenSlots(ch).filter(({record}) => record.status === 'scheduled' && record.posts.every((s) => s.postId && s.status === 'scheduled'));
  if (!waiting.length) fail(`${ch.id}: không có bài nào đang chờ đăng`);
  for (const {slug, record} of waiting.sort((a, b) => a.slot.localeCompare(b.slot))) {
    for (const sub of record.posts) {
      const key = apiKey(sub.apiKeyEnv);
      const {post} = await zernio(key, 'GET', `/posts/${sub.postId}`);
      record.caption ??= post.content;
      if (!post.platforms.some((p) => p.platform === 'tiktok')) continue;
      const platforms = post.platforms.map((p) => ({
        platform: p.platform,
        accountId: p.accountId?._id ?? p.accountId,
        platformSpecificData: p.platform === 'tiktok'
          ? {...p.platformSpecificData, tiktokSettings: {...p.platformSpecificData?.tiktokSettings, ...tiktok}}
          : p.platformSpecificData,
      }));
      const content = channelCaption(post.content, ch, videos[slug]?.title, videos[slug]?.hashtags ?? []);
      if (dryRun) {
        if (content !== post.content) console.log(`    caption mới:\n${content.replace(/^/gm, '      ')}`);
        continue;
      }
      const data = await zernio(key, 'PUT', `/posts/${sub.postId}`, {platforms, ...(content !== post.content ? {content} : {})});
      record.caption = data.post?.content ?? content;
      const updated = data.post ?? post;
      Object.assign(sub, {status: updated.status ?? sub.status, scheduledFor: updated.scheduledFor ?? sub.scheduledFor, platforms: summarize(updated)});
    }
    if (!dryRun) saveEntry(slug, videos[slug]);
    console.log(`${dryRun ? '[dry-run] ' : '✔ '}${record.slot}  ${slug}: TikTok ${tiktok.draft ? 'nháp' : 'đăng thẳng'}`);
  }
}

async function cmdCancel() {
  if (!flags.channel || positional.length !== 1) fail('cancel cần đúng một video và --channel <id>');
  const [rawCh] = selectChannels();
  const ch = flags.draft ? {...rawCh, tiktok: {...rawCh.tiktok, draft: true}} : rawCh;
  const slug = path.basename(positional[0].replace(/\/script\.json$/, '').replace(/\/+$/, ''));
  const entry = ledger.videos[slug];
  const record = entry && activePost(entry, ch);
  if (!record) fail(`${slug} không có bài nào đang chờ trên ${ch.id}`);
  const live = [];
  for (const sub of record.posts) {
    if (sub.status === 'cancelled') continue;
    if (sub.status === 'published' || sub.status === 'partial') {
      live.push(...(sub.platforms ?? []).filter((p) => p.status === 'published').map((p) => p.platform));
      continue;
    }
    // A sub-post whose upload failed never reached Zernio; mark it too, or the slot keeps
    // reading as failed once `status` recombines the sub-posts.
    if (sub.postId && sub.status !== 'failed') await zernio(apiKey(sub.apiKeyEnv), 'DELETE', `/posts/${sub.postId}`);
    sub.status = 'cancelled';
  }
  record.status = live.length ? 'partial' : 'cancelled';
  saveEntry(slug, entry);
  console.log(live.length
    ? `✔ Đã hủy phần chưa đăng của ${slug}; đã lên ${live.join(', ')} nên giữ nguyên (gỡ trong dashboard Zernio nếu cần)`
    : `✔ Đã hủy ${slug} trên ${ch.id} (slot ${record.slot} trống lại)`);
}

// Asks Zernio to publish again the Zernio posts of a slot that failed on some platform.
async function cmdRetry() {
  if (!flags.channel || positional.length !== 1) fail('retry cần đúng một video và --channel <id>');
  const [rawCh] = selectChannels();
  const ch = flags.draft ? {...rawCh, tiktok: {...rawCh.tiktok, draft: true}} : rawCh;
  const slug = path.basename(positional[0].replace(/\/script\.json$/, '').replace(/\/+$/, ''));
  const entry = ledger.videos[slug];
  const record = entry?.posts.findLast((p) => p.channel === ch.id && p.status !== 'cancelled');
  if (!record) fail(`${slug} chưa có bài nào trên ${ch.id}`);
  const failed = record.posts.filter((s) => s.postId && (s.platforms ?? []).some((p) => p.status === 'failed'));
  if (!failed.length) fail(`${slug} không có nền tảng nào lỗi để đăng lại${record.posts.some((s) => !s.postId) ? ' (bài tạo hỏng từ đầu: cancel rồi schedule lại)' : ''}`);
  for (const sub of failed) {
    const {post, error} = await zernio(apiKey(sub.apiKeyEnv), 'POST', `/posts/${sub.postId}/retry`);
    Object.assign(sub, {status: post.status, platforms: summarize(post)});
    if (error) console.log(`  ⚠ ${error}`);
  }
  record.status = combine(record.posts.map((p) => p.status));
  saveEntry(slug, entry);
  console.log(`${record.status === 'published' ? '✔' : '•'} ${slug} trên ${ch.id}: ${record.status}`);
  printPlatforms(record);
  cleanVideo(slug, entry);
}

function buildScheduleJson({days = config.daysAhead ?? 3, channels = selectChannels(), data = readLedger()} = {}) {
  const generatedAt = new Date().toISOString();
  const now = wallClock(new Date());
  const today = now.slice(0, 10);
  const index = readIndex().products;
  const rows = Object.entries(data.videos).flatMap(([slug, entry]) => entry.posts.map((record) => ({slug, entry, record})));
  const diskVideos = allVideos();
  const isPostedActive = (v) => (data.videos[v.slug]?.posts ?? []).some((p) => !DONE.has(p.status));

  const channelList = channels.map((ch) => {
    const gap = gapDays(ch);
    const times = channelTimes(ch);
    const taken = takenSlots(ch, data);
    const free = freeSlots(ch, taken, today, days);
    const candidates = diskVideos
      .filter((v) => v.ready && !v.dialogueIssues && fitsChannel(v, ch) && !isPostedActive(v))
      .sort((a, b) => a.slug.localeCompare(b.slug, 'en', {numeric: true}));
    const {plan} = propose(ch, taken, free, candidates);
    const proposed = new Map();
    for (const p of plan) proposed.set(p.slot, [...(proposed.get(p.slot) ?? []), p]);

    const mine = rows.filter((r) => r.record.channel === ch.id);
    const slots = [];
    for (let i = 0; i < days; i++) {
      const day = addDays(today, i);
      const dayRows = mine
        .filter((r) => r.record.slot.startsWith(day) && !DONE.has(r.record.status))
        .sort((a, b) => a.record.slot.localeCompare(b.record.slot));
      const dayFree = free.filter((sl) => sl.startsWith(day));
      const daySlots = [];

      for (const {slug, entry, record} of dayRows) {
        const product = productOf(slug, entry);
        const tiktokPlatform = record.posts.flatMap((s) => s.platforms ?? []).find((p) => p.platform === 'tiktok');
        daySlots.push({
          slot: record.slot,
          day,
          time: record.slot.slice(11),
          state: 'occupied',
          status: record.status,
          slug,
          title: entry.title ?? slug,
          product,
          productName: productName(index, product, entry),
          cartAttached: Boolean(record.cartAttached),
          url: tiktokPlatform?.url ?? null,
          draft: awaitingDraft(record),
          proposed: null,
        });
      }

      const used = new Map();
      for (const slot of dayFree) {
        const k = used.get(slot) ?? 0;
        used.set(slot, k + 1);
        const p = proposed.get(slot)?.[k];
        const v = p?.video ?? null;
        const prod = v ? videoProduct(v) : null;
        daySlots.push({
          slot,
          day,
          time: slot.slice(11),
          state: v ? 'proposed' : 'empty',
          status: v ? 'proposed' : 'empty',
          slug: v?.slug ?? null,
          title: v ? (v.spec.title ?? v.slug) : null,
          product: prod,
          productName: prod ? productName(index, prod) : null,
          cartAttached: false,
          url: null,
          draft: false,
          proposed: v ? {
            slug: v.slug,
            title: v.spec.title ?? v.slug,
            product: prod,
            productName: productName(index, prod),
            style: v.spec.style ?? null,
            provider: v.spec.provider ?? null,
            seconds: v.seconds,
          } : null,
        });
      }

      daySlots.sort((a, b) => a.time.localeCompare(b.time));
      slots.push(...daySlots);
    }

    const posts = mine
      .slice()
      .sort((a, b) => b.record.slot.localeCompare(a.record.slot))
      .map(({slug, entry, record}) => {
        const product = productOf(slug, entry);
        return {
          slug,
          title: entry.title ?? slug,
          product,
          productName: productName(index, product, entry),
          channel: record.channel,
          slot: record.slot,
          day: record.slot.slice(0, 10),
          time: record.slot.slice(11),
          status: record.status,
          awaitingDraft: awaitingDraft(record),
          cartAttached: Boolean(record.cartAttached),
          cartAttachedAt: record.cartAttachedAt ?? null,
          caption: record.caption ?? null,
          hashtags: record.caption ? hashtagsIn(record.caption) : postHashtags(ch, entry.hashtags ?? []),
          cleaned: Boolean(entry.cleaned),
          createdAt: record.createdAt ?? null,
          platforms: record.posts.flatMap((s) => (s.platforms ?? []).map((p) => ({
            platform: p.platform,
            status: p.status,
            url: p.url ?? null,
            error: p.error ?? null,
            draft: Boolean(p.draft),
            postId: s.postId ?? null,
          }))),
        };
      });

    const products = [...new Set([
      ...mine.map((r) => productOf(r.slug, r.entry)),
      ...Object.values(index).filter((p) => p.status === 'researched').map((p) => p.slug),
    ])];
    const rotation = products.map((slug) => {
      const productSlots = mine
        .filter((r) => productOf(r.slug, r.entry) === slug && !DONE.has(r.record.status))
        .map((r) => r.record.slot)
        .sort();
      const past = productSlots.filter((x) => x < now);
      const next = productSlots.find((x) => x >= now) ?? null;
      const lastAny = productSlots.at(-1) ?? null;
      const allowedFrom = lastAny ? addDays(lastAny.slice(0, 10), gap) : today;
      const link = index[slug]?.affiliateUrl ?? index[slug]?.url ?? null;
      return {
        product: slug,
        productName: productName(index, slug),
        postedCount: past.length,
        lastPostedSlot: past.at(-1) ?? null,
        nextScheduledSlot: next,
        allowedFrom,
        eligibleToday: allowedFrom <= today,
        readyVideoCount: candidates.filter((v) => videoProduct(v) === slug).length,
        affiliateUrl: link,
      };
    });

    return {
      id: ch.id,
      name: ch.name,
      enabled: ch.enabled !== false,
      platforms: ch.platforms ?? [],
      videosPerDay: ch.videosPerDay,
      postTimes: times,
      draft: Boolean(ch.tiktok?.draft),
      productGapDays: gap,
      hashtags: ch.hashtags ?? [],
      mergeScriptHashtags: Boolean(ch.mergeScriptHashtags),
      maxHashtags: ch.maxHashtags ?? null,
      accountsConfigured: Boolean(ch.accounts?.length),
      slots,
      posts,
      rotation,
    };
  });

  const readyVideos = diskVideos
    .filter((v) => v.ready && !isPostedActive(v))
    .sort((a, b) => a.slug.localeCompare(b.slug, 'en', {numeric: true}))
    .map((v) => {
      const product = videoProduct(v);
      return {
        slug: v.slug,
        title: v.spec.title ?? v.slug,
        product,
        productName: productName(index, product),
        theme: v.spec.theme ?? null,
        style: v.spec.style ?? null,
        provider: v.spec.provider ?? null,
        seconds: v.seconds,
        vertical: v.vertical,
        hasThumbnail: ['thumbnail.jpg', 'thumbnail.png'].some((n) => existsSync(path.join(v.dir, n))),
        dialogueOk: !v.dialogueIssues,
        dialogueIssues: v.dialogueIssues ?? [],
        eligibleChannels: channels.filter((ch) => !v.dialogueIssues && fitsChannel(v, ch)).map((ch) => ch.id),
      };
    });

  return {
    generatedAt,
    timezone: config.timezone,
    daysAhead: days,
    channels: channelList,
    readyVideos,
  };
}

async function cmdJson() {
  const days = 'days' in flags ? parseDays(flags.days, config.daysAhead ?? 3, '--days') : (config.daysAhead ?? 3);
  const channels = selectChannels();
  if (flags.sync) {
    try {
      await syncFromZernio(channels, {quiet: true});
    } catch {
      // Fall back to local ledger if Zernio is temporarily unreachable
    }
  }
  const data = buildScheduleJson({days, channels, data: readLedger()});
  console.log(JSON.stringify(data, null, 2));
}

function cmdCart() {
  if (!flags.channel || positional.length !== 1) fail('cart cần đúng một video và --channel <id>');
  const [ch] = selectChannels();
  const slug = path.basename(positional[0].replace(/\/script\.json$/, '').replace(/\/+$/, ''));
  const entry = ledger.videos[slug];
  const record = entry?.posts.findLast((p) => p.channel === ch.id && p.status !== 'cancelled');
  if (!record) fail(`${slug} chưa có bài nào trên ${ch.id}`);
  const tiktokSubs = record.posts.flatMap((s) => s.platforms ?? []).filter((p) => p.platform === 'tiktok');
  if (!tiktokSubs.length) fail(`${slug} trên ${ch.id} không có bài TikTok`);
  const undo = Boolean(flags.undo);
  if (!undo && !tiktokSubs.some((p) => p.status === 'published')) {
    fail(`${slug} trên ${ch.id} chưa đăng lên TikTok (${record.status}): chỉ đánh dấu gắn giỏ sau khi bài đã lên`);
  }
  record.cartAttached = !undo;
  if (undo) delete record.cartAttachedAt;
  else record.cartAttachedAt = new Date().toISOString();
  saveEntry(slug, entry);
  console.log(undo
    ? `✔ ${slug} (${ch.id}): đã bỏ đánh dấu gắn giỏ (🛒 chưa gắn giỏ)`
    : `✔ ${slug} (${ch.id}): đã đánh dấu 🛒 đã gắn giỏ`);
}

function cmdMd() {
  writeLedgerFiles(readLedger());
  console.log(`✔ Đã viết lại ${LEDGER_MD}, ${HASHTAG_MD}`);
}

async function cmdSync() {
  const channels = selectChannels();
  await syncFromZernio(channels, {quiet: false});
}

const commands = {accounts: cmdAccounts, plan: cmdPlan, json: cmdJson, schedule: cmdSchedule, status: cmdStatus, sync: cmdSync, reschedule: cmdReschedule, swap: cmdSwap, 'sync-settings': cmdSyncSettings, cart: cmdCart, cancel: cmdCancel, retry: cmdRetry, md: cmdMd};

export {buildScheduleJson, channelTimes, freeSlots, mergeZernioPostsIntoLedger, nextAvailableSlot, planSwap, platformCell, productConflict, propose, resolveScheduleDays};

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  if (!commands[command]) {
    const header = readFileSync(new URL(import.meta.url), 'utf8').split('\n');
    console.log(header.slice(4, header.findIndex((l) => !l.startsWith('//'))).map((l) => l.slice(3)).join('\n'));
    process.exit(command ? 1 : 0);
  }
  try {
    await commands[command]();
  } catch (err) {
    fail(err.message);
  }
}
