// Local Dashboard HTTP server + REST & SSE APIs for affiliate-skill.
// Zero external dependencies: uses only Node.js built-ins.
//
//   node scripts/dashboard.mjs [--port 4173] [--host 127.0.0.1]
//
// Everything stays fresh from disk and every operational action executes a Skill in `.agents/skills/`.
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createReadStream, existsSync, readdirSync, readFileSync, rmSync, statSync} from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {postHashtags} from './lib/hashtags.mjs';

const execFileAsync = promisify(execFile);
import {productFullName, STATUS as PRODUCT_STATUS} from './lib/products.mjs';
import {
  buildScheduleGrid,
  findSkillCli,
  isValidSkillName,
  JobManager,
  listSkills,
  readSkill,
  safeMediaPath,
  saveSkill,
  wallClockInTz,
} from './lib/skill-runner.mjs';
import {parseArgs, readEnvVar, readJson, ROOT, withFileLockSync, writeJson} from './lib/util.mjs';

const UI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dashboard-ui');
const MAX_JSON_BODY = 2 * 1024 * 1024; // 2 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

// ---------------------------------------------------------------------------
// Fresh config & workspace state loaders
// ---------------------------------------------------------------------------

async function loadModuleFresh(filePath, extraWatchPath = null) {
  if (!existsSync(filePath)) return null;
  try {
    const m1 = Math.floor(statSync(filePath).mtimeMs);
    const m2 = extraWatchPath && existsSync(extraWatchPath) ? Math.floor(statSync(extraWatchPath).mtimeMs) : 0;
    const mod = await import(`${pathToFileURL(filePath).href}?m=${m1}-${m2}`);
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

function evaluateProductQuality(product, qualityCfg = {}) {
  const errors = [];
  const warnings = [];
  if (!product) return {errors, warnings, ok: true};
  const minRating = qualityCfg.minRating ?? 4.3;
  const minReviews = qualityCfg.minReviews ?? 10;
  const minSold = qualityCfg.minSold ?? 50;
  const reject = qualityCfg.rejectOnLowQuality !== false;
  const flag = (msg) => (reject ? errors : warnings).push(msg);

  if (product.status === 'rejected') {
    flag(product.qualityNote || 'Không đạt chuẩn chất lượng (sao thấp / ít đánh giá)');
    return {errors, warnings, ok: false, minRating};
  }
  const {rating, reviewCount, soldCount} = product;
  if (rating != null && rating < minRating) {
    flag(`Số sao thấp (${rating}★ < ${minRating}★)`);
  }
  if (reviewCount != null && reviewCount === 0 && (soldCount == null || soldCount < minSold)) {
    flag(`Chưa có đánh giá nào (0 review, ${soldCount ?? '?'} đã bán)`);
  } else if (reviewCount != null && reviewCount < minReviews) {
    warnings.push(`Ít đánh giá (${reviewCount} < ${minReviews})`);
  }
  if (soldCount != null && soldCount < minSold) {
    warnings.push(`Ít lượt bán (${soldCount} < ${minSold})`);
  }
  if (rating == null && reviewCount == null && ['fetched', 'researched'].includes(product.status)) {
    warnings.push('Chưa trích được số sao / số đánh giá');
  }
  return {errors, warnings, ok: errors.length === 0, minRating};
}

function loadProducts(rootDir, ledgerVideos, qualityCfg) {
  const index = readJson(path.join(rootDir, 'products.json'), {products: {}});
  const rawProducts = index?.products ?? {};
  const list = [];

  for (const [slug, prod] of Object.entries(rawProducts)) {
    const dir = path.join(rootDir, 'products', slug);
    const hasResearch = existsSync(path.join(dir, 'research.md'));
    const imagesMeta = readJson(path.join(dir, 'images.json'), {}) ?? {};
    const meta = readJson(path.join(dir, 'meta.json'), null);
    const imagesDir = path.join(dir, 'images');
    const imageFiles = existsSync(imagesDir)
      ? readdirSync(imagesDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort()
      : [];

    const cleanImages = imageFiles.filter((f) => imagesMeta[f]?.state === 'sach');
    const refRel = prod.refImage && existsSync(path.join(dir, prod.refImage))
      ? prod.refImage
      : (imageFiles[0] ? `images/${imageFiles[0]}` : null);
    const thumbUrl = refRel ? `/api/media/products/${encodeURIComponent(slug)}/${refRel.split('/').map(encodeURIComponent).join('/')}` : null;

    // Count videos from products.json + ledger
    const videoSlugs = new Set(prod.videos ?? []);
    for (const [vSlug, vEntry] of Object.entries(ledgerVideos)) {
      if (vEntry?.product === slug) videoSlugs.add(vSlug);
    }

    const quality = evaluateProductQuality(prod, qualityCfg);
    list.push({
      slug,
      productId: prod.productId ?? null,
      title: prod.title ?? slug,
      fullName: productFullName(prod) || prod.title || slug,
      shortName: prod.shortName || productFullName(prod) || slug,
      status: prod.status ?? 'new',
      statusLabel: PRODUCT_STATUS[prod.status] ?? prod.status ?? 'mới nhập',
      price: prod.price ?? meta?.price ?? null,
      originalPrice: meta?.originalPrice ?? null,
      shopName: meta?.shopName ?? null,
      rating: prod.rating ?? null,
      reviewCount: prod.reviewCount ?? null,
      soldCount: prod.soldCount ?? null,
      category: prod.category ?? null,
      visual: prod.visual ?? null,
      note: prod.note ?? null,
      qualityNote: prod.qualityNote ?? null,
      error: prod.error ?? null,
      affiliateUrl: prod.affiliateUrl ?? prod.url ?? null,
      url: prod.url ?? null,
      refImage: refRel,
      thumbUrl,
      hasResearch,
      totalImages: imageFiles.length,
      cleanImagesCount: cleanImages.length,
      videoCount: videoSlugs.size,
      videos: [...videoSlugs],
      addedAt: prod.addedAt ?? null,
      updatedAt: prod.updatedAt ?? null,
      fetchedAt: prod.fetchedAt ?? null,
      quality,
    });
  }

  list.sort((a, b) => String(b.updatedAt ?? b.addedAt ?? '').localeCompare(String(a.updatedAt ?? a.addedAt ?? '')));
  return {indexMap: rawProducts, list};
}

function loadVideos(rootDir, productsMap, ledgerVideos, defaultChannel) {
  const videosDir = path.join(rootDir, 'videos');
  if (!existsSync(videosDir)) return [];
  const entries = readdirSync(videosDir, {withFileTypes: true});
  const list = [];

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const slug = ent.name;
    const dir = path.join(videosDir, slug);
    const scriptFile = path.join(dir, 'script.json');
    if (!existsSync(scriptFile)) continue;

    let spec = null;
    try {
      spec = JSON.parse(readFileSync(scriptFile, 'utf8'));
    } catch {
      continue;
    }
    const render = readJson(path.join(dir, 'render.json'), null);
    const captionFile = path.join(dir, 'caption.txt');
    const captionText = existsSync(captionFile) ? readFileSync(captionFile, 'utf8').trim() : (spec.caption ?? '');

    const hasVideo = existsSync(path.join(dir, 'video.mp4'));
    const hasThumb = existsSync(path.join(dir, 'thumbnail.jpg'));
    const hasCheck = existsSync(path.join(dir, 'check.jpg'));
    const ready = Boolean(render && hasVideo);
    const dialogueIssues = render?.dialogue?.ok === false ? (render.dialogue.issues ?? ['Có lỗi lời thoại']) : [];

    const prodSlug = spec.product ?? slug.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/-\d+$/, '');
    const prod = productsMap[prodSlug] ?? null;

    const ledgerEntry = ledgerVideos[slug] ?? null;
    const activePost = (ledgerEntry?.posts ?? []).find((p) => !['failed', 'cancelled'].includes(p.status)) ?? null;
    const mergedTags = defaultChannel ? postHashtags(defaultChannel, spec.hashtags ?? []) : (spec.hashtags ?? []);

    const encSlug = encodeURIComponent(slug);
    list.push({
      slug,
      title: spec.title ?? slug,
      product: prodSlug,
      productName: prod?.shortName || productFullName(prod) || prodSlug,
      productLink: prod?.affiliateUrl ?? prod?.url ?? null,
      character: spec.character ?? null,
      style: spec.style ?? null,
      provider: spec.provider ?? 'flow',
      theme: spec.theme ?? 'affiliate',
      duration: spec.duration ?? null,
      seconds: render?.seconds ?? (render?.durationInFrames && render?.fps ? Math.round(render.durationInFrames / render.fps) : spec.duration ?? null),
      hookText: spec.hookText ?? '',
      hookFormula: spec.hookFormula ?? null,
      concept: spec.concept ?? null,
      caption: spec.caption ?? '',
      captionText,
      hashtags: spec.hashtags ?? [],
      mergedHashtags: mergedTags,
      ready,
      hasVideo,
      hasThumb,
      hasCheck,
      videoUrl: hasVideo ? `/api/media/videos/${encSlug}/video.mp4` : null,
      thumbnailUrl: hasThumb ? `/api/media/videos/${encSlug}/thumbnail.jpg` : null,
      checkUrl: hasCheck ? `/api/media/videos/${encSlug}/check.jpg` : null,
      dialogueIssues,
      assembledAt: render?.assembledAt ?? null,
      thumbnailLayout: render?.thumbnail?.layout ?? null,
      thumbnailPalette: render?.thumbnail?.palette ?? null,
      publishedStatus: activePost?.status ?? null,
      scheduledSlot: activePost?.slot ?? null,
      scheduledChannel: activePost?.channel ?? null,
    });
  }

  list.sort((a, b) => b.slug.localeCompare(a.slug, 'en', {numeric: true}));
  return list;
}

async function loadCharacters(rootDir) {
  const charsDir = path.join(rootDir, 'characters');
  if (!existsSync(charsDir)) return [];
  const entries = readdirSync(charsDir, {withFileTypes: true});
  const list = [];

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const id = ent.name;
    const dir = path.join(charsDir, id);
    const modFile = path.join(dir, 'character.mjs');
    if (!existsSync(modFile)) continue;
    const data = await loadModuleFresh(modFile);
    if (!data) continue;
    const portraitFile = ['portrait.png', 'portrait.jpg', 'portrait.jpeg', 'portrait.webp']
      .find((f) => existsSync(path.join(dir, f))) ?? null;
    list.push({
      id: data.id ?? id,
      name: data.name ?? id,
      gender: data.gender ?? null,
      age: data.age ?? null,
      job: data.job ?? null,
      personality: data.personality ?? [],
      logo: data.logo ?? null,
      conceptsCount: Object.keys(data.concepts ?? {}).length,
      portraitUrl: portraitFile ? `/api/media/characters/${encodeURIComponent(id)}/${encodeURIComponent(portraitFile)}` : null,
    });
  }
  list.sort((a, b) => a.id.localeCompare(b.id));
  return list;
}

function loadFlowAccounts(rootDir, affiliateCfg) {
  const cache = readJson(path.join(rootDir, '.cache', 'flow-accounts.json'), {}) ?? {};
  const configured = affiliateCfg?.flow?.accounts ?? [];
  const byLabel = new Map();

  for (const acc of configured) {
    if (!acc?.label) continue;
    byLabel.set(acc.label, {
      label: acc.label,
      email: acc.email ?? null,
      authuser: acc.authuser ?? null,
      enabled: acc.enabled !== false,
      configured: true,
      status: 'unknown',
      credits: null,
      creditsAt: null,
      cooldownUntil: null,
      lastError: null,
    });
  }

  for (const [label, info] of Object.entries(cache)) {
    if (label === '_meta' || !info || typeof info !== 'object') continue;
    const prev = byLabel.get(label) ?? {label, enabled: true, configured: false};
    byLabel.set(label, {
      ...prev,
      email: info.email ?? prev.email ?? null,
      authuser: info.authuser ?? prev.authuser ?? null,
      status: info.status ?? prev.status ?? 'unknown',
      credits: typeof info.credits === 'number' ? info.credits : null,
      creditsAt: info.creditsAt ?? null,
      cooldownUntil: info.cooldownUntil ?? null,
      lastError: info.lastError ?? null,
    });
  }

  const accounts = [...byLabel.values()];
  const creditsPerClip = affiliateCfg?.flow?.creditsPerClip ?? 60;
  const totalCredits = accounts.reduce((sum, a) => sum + (a.status === 'active' && typeof a.credits === 'number' ? a.credits : 0), 0);
  const activeAccounts = accounts.filter((a) => a.status === 'active' && a.enabled !== false).length;

  return {
    defaultProvider: affiliateCfg?.provider ?? 'flow',
    creditsPerClip,
    totalCredits,
    estimatedClips: creditsPerClip > 0 ? Math.floor(totalCredits / creditsPerClip) : 0,
    activeAccounts,
    totalAccounts: accounts.length,
    lastGenerationAt: cache._meta?.lastGenerationAt ?? null,
    muse: {
      durations: affiliateCfg?.muse?.durations ?? [10, 20, 30],
      defaultDuration: affiliateCfg?.muse?.duration ?? 30,
      clipSeconds: affiliateCfg?.muse?.clipSeconds ?? 10,
    },
    flow: {
      durations: affiliateCfg?.durations ?? [15, 30],
      defaultDuration: affiliateCfg?.duration ?? 15,
      clipSeconds: affiliateCfg?.clipSeconds ?? 15,
    },
    accounts,
  };
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function stripQuotes(val) {
  const s = String(val ?? '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

async function loadTelegramState(rootDir, env = process.env) {
  let raw = null;
  try {
    raw = readJson(path.join(rootDir, '.cache', 'worker-status.json'), null);
  } catch {
    raw = null;
  }

  const pidNum = Number(raw?.pid);
  const pidAlive = Boolean(raw?.online && isPidAlive(pidNum));
  const worker = {
    online: pidAlive,
    stale: Boolean(raw?.online && !pidAlive),
    pid: Number.isInteger(pidNum) && pidNum > 0 ? pidNum : null,
    workerId: raw?.workerId ?? null,
    startedAt: raw?.startedAt ?? null,
    lastPollAt: raw?.lastPollAt ?? null,
    stoppedAt: raw?.stoppedAt ?? null,
    vpsUrl: raw?.vpsUrl ?? null,
    effectiveUrl: raw?.effectiveUrl ?? null,
    mode: raw?.mode ?? null,
    paused: pidAlive ? Boolean(raw?.paused) : false,
    activeJob: pidAlive ? (raw?.activeJob ?? null) : null,
    lastError: raw?.lastError ?? null,
  };

  const envFile = path.join(rootDir, '.env');
  const vpsBotUrl = stripQuotes(env.VPS_BOT_URL ?? readEnvVar(envFile, 'VPS_BOT_URL') ?? '');
  const secret = stripQuotes(env.WORKER_SHARED_SECRET ?? readEnvVar(envFile, 'WORKER_SHARED_SECRET') ?? '');

  let targetUrl = null;
  if (worker.online && worker.effectiveUrl && /^https?:\/\//i.test(worker.effectiveUrl)) {
    targetUrl = worker.effectiveUrl;
  } else if (vpsBotUrl && /^https?:\/\//i.test(vpsBotUrl)) {
    targetUrl = vpsBotUrl;
  }

  let queue = null;
  if (targetUrl && secret) {
    try {
      const res = await fetch(`${targetUrl.replace(/\/+$/, '')}/api/worker/state`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        signal: AbortSignal.timeout(2_000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') queue = data;
      }
    } catch {
      // Fail silently so Dashboard stays instant when VPS is unreachable
    }
  }

  return {
    configured: Boolean((targetUrl || vpsBotUrl) && secret),
    worker,
    queue,
  };
}

export async function loadDashboardState({rootDir = ROOT, days = 7, jobManager = null, env = process.env} = {}) {
  const safeDays = Math.min(30, Math.max(1, Number(days) || 7));
  const [channelsCfg, affiliateCfg, rulesCfg, characters, telegram] = await Promise.all([
    loadModuleFresh(path.join(rootDir, 'channels.config.mjs'), path.join(rootDir, 'channels.local.mjs')),
    loadModuleFresh(path.join(rootDir, 'affiliate.config.mjs'), path.join(rootDir, 'affiliate.local.mjs')),
    loadModuleFresh(path.join(rootDir, 'rules.config.mjs')),
    loadCharacters(rootDir),
    loadTelegramState(rootDir, env),
  ]);

  const timezone = channelsCfg?.timezone ?? 'Asia/Ho_Chi_Minh';
  const channels = (channelsCfg?.channels ?? []).filter((c) => c && c.id);
  const defaultChannel = channels.find((c) => c.enabled !== false) ?? channels[0] ?? null;
  const ledger = readJson(path.join(rootDir, 'lich-dang.json'), {videos: {}}) ?? {videos: {}};
  const ledgerVideos = ledger.videos ?? {};

  const {indexMap: productsMap, list: products} = loadProducts(rootDir, ledgerVideos, rulesCfg?.productQuality);
  const videos = loadVideos(rootDir, productsMap, ledgerVideos, defaultChannel);
  const flowAccounts = loadFlowAccounts(rootDir, affiliateCfg);
  const skills = listSkills(rootDir);
  const jobs = jobManager ? jobManager.listJobs() : [];
  const cli = findSkillCli(env);

  const scheduleGrid = buildScheduleGrid({
    channels,
    ledger,
    products: productsMap,
    videos,
    days: safeDays,
    pastDays: 2,
    timezone,
    minLeadMinutes: channelsCfg?.minLeadMinutes ?? 20,
    productGapDays: channelsCfg?.productGapDays ?? 7,
  });

  // Compute overview KPIs
  const productCounts = {
    total: products.length,
    researched: products.filter((p) => p.status === 'researched').length,
    rejected: products.filter((p) => p.status === 'rejected').length,
    pending: products.filter((p) => ['new', 'fetched'].includes(p.status)).length,
    error: products.filter((p) => ['error', 'captcha'].includes(p.status)).length,
  };

  const videoCounts = {
    total: videos.length,
    ready: videos.filter((v) => v.ready).length,
    unscheduled: videos.filter((v) => v.ready && !v.publishedStatus).length,
    withIssues: videos.filter((v) => v.dialogueIssues.length > 0).length,
  };

  const primaryGrid = scheduleGrid.channels[0] ?? null;
  const todaySummary = primaryGrid?.todaySummary ?? {
    date: scheduleGrid.today,
    totalSlots: 0,
    videosPerDay: 0,
    published: 0,
    scheduled: 0,
    draft: 0,
    failed: 0,
    proposed: 0,
    empty: 0,
  };

  const allLedgerPosts = Object.values(ledgerVideos).flatMap((v) => v.posts ?? []);
  const wc = wallClockInTz(new Date(), timezone);

  return {
    overview: {
      channelName: defaultChannel?.name ?? 'Affiliate Skill',
      channelId: defaultChannel?.id ?? null,
      now: {
        iso: new Date().toISOString(),
        date: wc.date,
        time: wc.time,
        fullTime: wc.fullTime,
        clock: wc.clock,
        timezone,
      },
      cli,
      runningJobs: jobs.filter((j) => j.status === 'running').length,
      products: productCounts,
      videos: videoCounts,
      today: todaySummary,
      totals: {
        published: allLedgerPosts.filter((p) => p.status === 'published').length,
        scheduled: allLedgerPosts.filter((p) => p.status === 'scheduled').length,
        failed: allLedgerPosts.filter((p) => ['failed', 'partial'].includes(p.status)).length,
        needsCart: scheduleGrid.needsCart.length,
      },
      flow: {
        defaultProvider: flowAccounts.defaultProvider,
        totalCredits: flowAccounts.totalCredits,
        estimatedClips: flowAccounts.estimatedClips,
        activeAccounts: flowAccounts.activeAccounts,
        totalAccounts: flowAccounts.totalAccounts,
      },
    },
    config: {
      timezone,
      daysAhead: channelsCfg?.daysAhead ?? 3,
      productGapDays: channelsCfg?.productGapDays ?? 7,
      styles: affiliateCfg?.styles ?? ['drama', 'motion', 'hai_huoc', 'cinematic', 'cam_xuc', 'lifestyle', 'pov', 'tvc', 'chot_don'],
      defaultProvider: affiliateCfg?.provider ?? 'muse',
      museDurations: flowAccounts.muse.durations,
      flowDurations: flowAccounts.flow.durations,
      minRating: rulesCfg?.productQuality?.minRating ?? 4.3,
    },
    channels: scheduleGrid.channels.map((g) => g.channel),
    scheduleGrid,
    products,
    videos,
    characters,
    skills: skills.map(({body, content, ...summary}) => summary),
    flowAccounts,
    jobs,
    telegram,
  };
}

// ---------------------------------------------------------------------------
// HTTP Helpers
// ---------------------------------------------------------------------------

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendStaticFile(res, filePath, contentType) {
  if (!existsSync(filePath)) {
    sendJson(res, 404, {error: 'Không tìm thấy file tĩnh'});
    return;
  }
  const content = readFileSync(filePath);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Content-Length': content.length,
  });
  res.end(content);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_JSON_BODY) {
        const err = new Error('Payload vượt quá giới hạn 2MB');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('JSON body không hợp lệ');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function serveMediaFile(req, res, filePath) {
  if (!existsSync(filePath)) {
    sendJson(res, 404, {error: 'Không tìm thấy file media'});
    return;
  }
  let st;
  try {
    st = statSync(filePath);
  } catch {
    sendJson(res, 404, {error: 'Không đọc được file media'});
    return;
  }
  if (!st.isFile()) {
    sendJson(res, 403, {error: 'Không phải file media hợp lệ'});
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const total = st.size;
  const range = req.headers.range;

  if (range && typeof range === 'string') {
    const match = range.match(/^bytes=(\d*)-(\d*)$/);
    if (!match) {
      res.writeHead(416, {'Content-Range': `bytes */${total}`});
      res.end();
      return;
    }
    const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2] || 0));
    const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start < 0 || start >= total) {
      res.writeHead(416, {'Content-Range': `bytes */${total}`});
      res.end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(filePath, {start, end}).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': total,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(filePath).pipe(res);
}

// ---------------------------------------------------------------------------
// Server factory (exported for tests & CLI)
// ---------------------------------------------------------------------------

function isSafeSlug(val) {
  const s = String(val ?? '').trim();
  return Boolean(s && s.length <= 200 && /^[a-zA-Z0-9._-]+$/.test(s) && !s.includes('..'));
}

function isValidSlot(val) {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(val ?? '').trim());
}

async function defaultRunPublishScript(scriptArgs, {rootDir = ROOT, env = process.env, timeoutMs = 45_000} = {}) {
  const publishScript = path.join(rootDir, 'scripts', 'publish.mjs');
  try {
    const {stdout, stderr} = await execFileAsync(process.execPath, [publishScript, ...scriptArgs], {
      cwd: rootDir,
      env,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    });
    return {exitCode: 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '')};
  } catch (err) {
    return {
      exitCode: typeof err.code === 'number' ? err.code : 1,
      stdout: String(err.stdout ?? ''),
      stderr: String(err.stderr ?? err.message ?? ''),
    };
  }
}

export function createDashboardServer(options = {}) {
  const rootDir = options.rootDir ?? ROOT;
  const env = options.env ?? process.env;
  const jobManager = options.jobManager ?? new JobManager({rootDir, env});
  const runPublishScript = options.runPublishScript ?? defaultRunPublishScript;
  const sseClients = new Set();

  const server = http.createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const rawUrl = req.url ?? '/';
      const qIdx = rawUrl.indexOf('?');
      const rawPath = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
      const query = new URLSearchParams(qIdx >= 0 ? rawUrl.slice(qIdx + 1) : '');

      // 1. Media endpoint checked against rawPath BEFORE URL normalization so `..` never slips past
      if (rawPath === '/api/media' || rawPath.startsWith('/api/media/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          return sendJson(res, 405, {error: 'Method not allowed'});
        }
        const rest = rawPath.slice('/api/media/'.length);
        const slashIdx = rest.indexOf('/');
        if (slashIdx <= 0) {
          return sendJson(res, 403, {error: 'Đường dẫn media không hợp lệ'});
        }
        const rootName = rest.slice(0, slashIdx);
        const relPath = rest.slice(slashIdx + 1);
        const resolved = safeMediaPath(rootName, relPath, rootDir);
        if (!resolved) {
          return sendJson(res, 403, {error: 'Truy cập media bị từ chối'});
        }
        return serveMediaFile(req, res, resolved);
      }

      // 2. Static Dashboard UI assets
      if (method === 'GET' && (rawPath === '/' || rawPath === '/index.html')) {
        return sendStaticFile(res, path.join(UI_DIR, 'index.html'), MIME_TYPES['.html']);
      }
      if (method === 'GET' && rawPath === '/styles.css') {
        return sendStaticFile(res, path.join(UI_DIR, 'styles.css'), MIME_TYPES['.css']);
      }
      if (method === 'GET' && rawPath === '/app.js') {
        return sendStaticFile(res, path.join(UI_DIR, 'app.js'), MIME_TYPES['.js']);
      }

      // 3. Dashboard state snapshot
      if (method === 'GET' && rawPath === '/api/state') {
        const days = Number(query.get('days')) || 7;
        const state = await loadDashboardState({rootDir, days, jobManager, env});
        return sendJson(res, 200, state);
      }

      const recordSyntheticJob = ({id, skill, args, command, displayCommand, exitCode, startedAt, endedAt, output}) => {
        const logLines = [
          {ts: startedAt, stream: 'stdout', kind: 'system', text: `▶ [/${skill}] ${args}`},
          ...String(output ?? '').split(/\r?\n/).filter(Boolean).map((text) => ({
            ts: endedAt,
            stream: exitCode === 0 ? 'stdout' : 'stderr',
            kind: exitCode === 0 ? 'assistant' : 'error',
            text,
          })),
        ];
        jobManager.jobs.set(id, {
          id,
          skill,
          args,
          command,
          displayCommand,
          status: exitCode === 0 ? 'done' : 'error',
          exitCode,
          pid: null,
          startedAt,
          endedAt,
          logs: logLines,
        });
        jobManager.order.unshift(id);
        if (typeof jobManager._trimOldJobs === 'function') jobManager._trimOldJobs();
        if (typeof jobManager._persist === 'function') jobManager._persist();
      };

      const pushVpsSnapshotAsync = () => {
        if (options.runPublishScript) return;
        (async () => {
          try {
            const envFile = path.join(rootDir, '.env');
            const vpsUrl = stripQuotes(env.VPS_BOT_URL ?? readEnvVar(envFile, 'VPS_BOT_URL') ?? '');
            const secret = stripQuotes(env.WORKER_SHARED_SECRET ?? readEnvVar(envFile, 'WORKER_SHARED_SECRET') ?? '');
            if (!vpsUrl || !secret || !/^https?:\/\//i.test(vpsUrl)) return;
            const {buildSnapshotPayload} = await import('./worker.mjs');
            const snap = await buildSnapshotPayload({rootDir, env, syncZernio: false});
            await fetch(`${vpsUrl.replace(/\/+$/, '')}/api/worker/snapshot`, {
              method: 'POST',
              headers: {'Content-Type': 'application/json', Authorization: `Bearer ${secret}`},
              body: JSON.stringify({
                workerId: 'dashboard-ui',
                schedule: snap.schedule,
                products: snap.productsSummary,
                credits: snap.flowSummary,
                cart: {needsCart: snap.schedule?.needsCart ?? [], generatedAt: snap.generatedAt},
                summary: {products: snap.productsSummary, flow: snap.flowSummary, generatedAt: snap.generatedAt},
              }),
              signal: AbortSignal.timeout(5_000),
            });
          } catch {
            // Non-fatal
          }
        })();
      };

      // 3b. Schedule Drag-and-Drop move / swap / direct-slot schedule (runs publish.mjs per /dang-video skill)
      if (method === 'POST' && rawPath === '/api/schedule/move') {
        const body = await readJsonBody(req);
        const action = String(body.action ?? '').trim();
        const channel = String(body.channel ?? '').trim();
        const slug = String(body.slug ?? '').trim();
        const targetSlot = String(body.targetSlot ?? '').trim();
        const targetSlug = String(body.targetSlug ?? '').trim();
        const allowSameProduct = Boolean(body.allowSameProduct);

        if (!['reschedule', 'swap', 'schedule'].includes(action)) {
          return sendJson(res, 400, {error: `Hành động không hợp lệ: "${action}" (chỉ hỗ trợ reschedule, swap, schedule)`});
        }
        if (!isSafeSlug(channel)) {
          return sendJson(res, 400, {error: 'Thiếu hoặc sai tên kênh (channel)'});
        }
        if (!isSafeSlug(slug)) {
          return sendJson(res, 400, {error: 'Slug video không hợp lệ'});
        }

        let scriptArgs;
        let summaryLabel;
        if (action === 'reschedule') {
          if (!isValidSlot(targetSlot)) {
            return sendJson(res, 400, {error: 'Khung giờ đích phải có dạng "YYYY-MM-DD HH:mm"'});
          }
          scriptArgs = ['reschedule', slug, '--channel', channel, '--at', targetSlot];
          if (allowSameProduct) scriptArgs.push('--allow-same-product');
          summaryLabel = `dời lịch ${slug} → ${targetSlot} (${channel})`;
        } else if (action === 'swap') {
          if (!isSafeSlug(targetSlug) || targetSlug === slug) {
            return sendJson(res, 400, {error: 'Cần chọn 2 video khác nhau để hoán đổi'});
          }
          scriptArgs = ['swap', slug, targetSlug, '--channel', channel];
          if (allowSameProduct) scriptArgs.push('--allow-same-product');
          summaryLabel = `hoán đổi ${slug} ⇄ ${targetSlug} (${channel})`;
        } else {
          if (!isValidSlot(targetSlot)) {
            return sendJson(res, 400, {error: 'Khung giờ đích phải có dạng "YYYY-MM-DD HH:mm"'});
          }
          scriptArgs = ['schedule', slug, '--channel', channel, '--at', targetSlot];
          if (allowSameProduct) scriptArgs.push('--allow-same-product');
          summaryLabel = `lên lịch ${slug} → ${targetSlot} (${channel})`;
        }

        const startedAt = new Date().toISOString();
        const result = await runPublishScript(scriptArgs, {rootDir, env});
        const endedAt = new Date().toISOString();
        const combinedOut = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();

        // Log into JobManager history so Live Console reflects every drag-and-drop adjustment
        const jobId = `dnd-${Date.now().toString(36)}-${randomUUID().slice(0, 5)}`;
        const logLines = [
          {ts: startedAt, stream: 'stdout', kind: 'system', text: `▶ [/dang-video · kéo thả] ${summaryLabel}`},
          ...combinedOut.split(/\r?\n/).filter(Boolean).map((text) => ({
            ts: endedAt,
            stream: result.exitCode === 0 ? 'stdout' : 'stderr',
            kind: result.exitCode === 0 ? 'assistant' : 'error',
            text,
          })),
        ];
        const jobRecord = {
          id: jobId,
          skill: 'dang-video',
          args: summaryLabel,
          command: `node scripts/publish.mjs ${scriptArgs.join(' ')}`,
          displayCommand: `[Kéo thả] publish.mjs ${scriptArgs.join(' ')}`,
          status: result.exitCode === 0 ? 'done' : 'error',
          exitCode: result.exitCode,
          pid: null,
          startedAt,
          endedAt,
          logs: logLines,
        };
        jobManager.jobs.set(jobId, jobRecord);
        jobManager.order.unshift(jobId);
        if (typeof jobManager._trimOldJobs === 'function') jobManager._trimOldJobs();
        if (typeof jobManager._persist === 'function') jobManager._persist();

        if (result.exitCode !== 0) {
          const cleanErr = combinedOut.replace(/^✖\s*/gm, '').trim() || 'Không thể điều chỉnh lịch đăng';
          const isProductConflict = /cùng sản phẩm phải cách/i.test(cleanErr);
          return sendJson(res, isProductConflict ? 409 : 400, {
            ok: false,
            error: cleanErr,
            code: isProductConflict ? 'PRODUCT_CONFLICT' : 'SCHEDULE_MOVE_FAILED',
            canForce: isProductConflict,
            jobId,
          });
        }

        // Best-effort async snapshot push to VPS Telegram Bot so `/schedule` stays in sync
        pushVpsSnapshotAsync();

        return sendJson(res, 200, {
          ok: true,
          action,
          channel,
          slug,
          targetSlot: targetSlot || null,
          targetSlug: targetSlug || null,
          message: combinedOut.split(/\r?\n/).filter(Boolean).at(-1) || `Đã ${summaryLabel}`,
          output: combinedOut,
          jobId,
        });
      }

      // 3c. Instant cart attach / undo: POST /api/schedule/cart
      if (method === 'POST' && rawPath === '/api/schedule/cart') {
        const body = await readJsonBody(req);
        const slug = String(body.slug ?? '').trim();
        const channel = String(body.channel ?? '').trim();
        const undo = Boolean(body.undo);
        if (!slug || !channel) {
          return sendJson(res, 400, {ok: false, error: 'Thiếu slug video hoặc channel'});
        }
        const scriptArgs = ['cart', slug, '--channel', channel, ...(undo ? ['--undo'] : [])];
        const startedAt = new Date().toISOString();
        const execResult = await runPublishScript(scriptArgs, {rootDir, env});
        const endedAt = new Date().toISOString();
        const combinedOut = [execResult.stdout, execResult.stderr].filter(Boolean).join('\n').trim();
        const jobId = `cart-${Date.now().toString(36)}-${randomUUID().slice(0, 5)}`;
        recordSyntheticJob({
          id: jobId,
          skill: 'dang-video',
          args: `${undo ? 'bỏ đánh dấu' : 'đánh dấu'} gắn giỏ hàng ${slug} (${channel})`,
          command: `node scripts/publish.mjs ${scriptArgs.join(' ')}`,
          displayCommand: `[Gắn giỏ] publish.mjs ${scriptArgs.join(' ')}`,
          exitCode: execResult.exitCode,
          startedAt,
          endedAt,
          output: combinedOut,
        });
        if (execResult.exitCode !== 0) {
          const errLine = combinedOut.split(/\r?\n/).filter(Boolean).at(-1) || 'Không cập nhật được trạng thái gắn giỏ hàng';
          return sendJson(res, 400, {ok: false, error: errLine.replace(/^✖\s*/, ''), output: combinedOut, jobId});
        }
        pushVpsSnapshotAsync();
        return sendJson(res, 200, {
          ok: true,
          slug,
          channel,
          cartAttached: !undo,
          message: combinedOut.split(/\r?\n/).filter(Boolean).at(-1) || (undo ? 'Đã bỏ đánh dấu gắn giỏ' : 'Đã đánh dấu gắn giỏ hàng'),
          output: combinedOut,
          jobId,
        });
      }

      // 3d. Instant Zernio status sync: POST /api/schedule/sync
      if (method === 'POST' && rawPath === '/api/schedule/sync') {
        const body = await readJsonBody(req);
        const channel = String(body.channel ?? '').trim();
        const scriptArgs = ['status', ...(channel ? ['--channel', channel] : [])];
        const startedAt = new Date().toISOString();
        const execResult = await runPublishScript(scriptArgs, {rootDir, env});
        const endedAt = new Date().toISOString();
        const combinedOut = [execResult.stdout, execResult.stderr].filter(Boolean).join('\n').trim();
        const jobId = `sync-${Date.now().toString(36)}-${randomUUID().slice(0, 5)}`;
        recordSyntheticJob({
          id: jobId,
          skill: 'dang-video',
          args: `đồng bộ trạng thái từ Zernio${channel ? ` (${channel})` : ''}`,
          command: `node scripts/publish.mjs ${scriptArgs.join(' ')}`,
          displayCommand: `[Đồng bộ] publish.mjs ${scriptArgs.join(' ')}`,
          exitCode: execResult.exitCode,
          startedAt,
          endedAt,
          output: combinedOut,
        });
        if (execResult.exitCode !== 0) {
          const errLine = combinedOut.split(/\r?\n/).filter(Boolean).at(-1) || 'Đồng bộ Zernio thất bại';
          return sendJson(res, 400, {ok: false, error: errLine.replace(/^✖\s*/, ''), output: combinedOut, jobId});
        }
        pushVpsSnapshotAsync();
        const firstLine = combinedOut.split(/\r?\n/).find((l) => /Đồng bộ|khớp hoàn toàn/.test(l)) || 'Đã đồng bộ trạng thái từ Zernio';
        return sendJson(res, 200, {ok: true, message: firstLine, output: combinedOut, jobId});
      }

      // 4a. Delete product: DELETE /api/products/:slug
      const deleteProdMatch = rawPath.match(/^\/api\/products\/([^/]+)$/);
      if (method === 'DELETE' && deleteProdMatch) {
        let slug;
        try {
          slug = decodeURIComponent(deleteProdMatch[1]).trim();
        } catch {
          return sendJson(res, 400, {ok: false, error: 'Slug sản phẩm không hợp lệ'});
        }
        if (!slug || !/^[a-z0-9][a-z0-9._-]{0,120}$/i.test(slug) || slug.includes('..')) {
          return sendJson(res, 400, {ok: false, error: 'Slug sản phẩm không hợp lệ'});
        }
        const indexPath = path.join(rootDir, 'products.json');
        const productsBase = path.resolve(rootDir, 'products');
        const prodDir = path.resolve(productsBase, slug);
        if (!prodDir.startsWith(productsBase + path.sep)) {
          return sendJson(res, 400, {ok: false, error: 'Đường dẫn sản phẩm không hợp lệ'});
        }
        let existedInIndex = false;
        let deletedTitle = slug;
        withFileLockSync('products-index', () => {
          const index = readJson(indexPath, {products: {}});
          if (index?.products && Object.prototype.hasOwnProperty.call(index.products, slug)) {
            existedInIndex = true;
            deletedTitle = index.products[slug]?.shortName || index.products[slug]?.title || slug;
            delete index.products[slug];
            writeJson(indexPath, index);
          }
        }, {dir: path.join(rootDir, '.cache')});

        let deletedDir = false;
        if (existsSync(prodDir)) {
          rmSync(prodDir, {recursive: true, force: true});
          deletedDir = true;
        }
        if (!existedInIndex && !deletedDir) {
          return sendJson(res, 404, {ok: false, error: `Không tìm thấy sản phẩm "${slug}"`});
        }
        pushVpsSnapshotAsync();
        return sendJson(res, 200, {
          ok: true,
          slug,
          title: deletedTitle,
          deletedDir,
          message: `Đã xoá sản phẩm "${deletedTitle}"`,
        });
      }

      // 4. Product research.md viewer
      const researchMatch = rawPath.match(/^\/api\/products\/([^/]+)\/research$/);
      if (method === 'GET' && researchMatch) {
        let slug;
        try {
          slug = decodeURIComponent(researchMatch[1]);
        } catch {
          return sendJson(res, 400, {error: 'Slug sản phẩm không hợp lệ'});
        }
        const safeFile = safeMediaPath('products', `${slug}/research.md`, rootDir);
        if (!safeFile) return sendJson(res, 400, {error: 'Slug sản phẩm không hợp lệ'});
        const index = readJson(path.join(rootDir, 'products.json'), {products: {}});
        const product = index?.products?.[slug] ?? null;
        const exists = existsSync(safeFile);
        const content = exists ? readFileSync(safeFile, 'utf8') : '';
        return sendJson(res, 200, {slug, exists, content, product});
      }

      // 5. Skills list
      if (method === 'GET' && rawPath === '/api/skills') {
        const skills = listSkills(rootDir);
        return sendJson(res, 200, {
          cli: findSkillCli(env),
          skills: skills.map(({body, content, ...summary}) => summary),
        });
      }

      // 6. Skill run: POST /api/skills/:name/run
      const runMatch = rawPath.match(/^\/api\/skills\/([^/]+)\/run$/);
      if (method === 'POST' && runMatch) {
        let skillName;
        try {
          skillName = decodeURIComponent(runMatch[1]);
        } catch {
          return sendJson(res, 400, {error: 'Tên skill không hợp lệ'});
        }
        if (!isValidSkillName(skillName)) {
          return sendJson(res, 400, {error: `Tên skill không hợp lệ: "${skillName}"`});
        }
        const body = await readJsonBody(req);
        const args = typeof body.args === 'string' ? body.args : '';
        const job = jobManager.startJob(skillName, args);
        return sendJson(res, 202, {ok: true, job});
      }

      // 7. Skill read / update: GET|PUT /api/skills/:name
      const skillMatch = rawPath.match(/^\/api\/skills\/([^/]+)$/);
      if (skillMatch) {
        let skillName;
        try {
          skillName = decodeURIComponent(skillMatch[1]);
        } catch {
          return sendJson(res, 400, {error: 'Tên skill không hợp lệ'});
        }
        if (method === 'GET') {
          const skill = readSkill(skillName, rootDir);
          return sendJson(res, 200, {skill});
        }
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const skill = saveSkill(skillName, body.content, rootDir);
          return sendJson(res, 200, {ok: true, skill});
        }
      }

      // 8. Jobs list, detail, SSE stream, stop
      if (method === 'GET' && rawPath === '/api/jobs') {
        return sendJson(res, 200, {jobs: jobManager.listJobs()});
      }

      const streamMatch = rawPath.match(/^\/api\/jobs\/([^/]+)\/stream$/);
      if (method === 'GET' && streamMatch) {
        const jobId = decodeURIComponent(streamMatch[1]);
        const job = jobManager.getJob(jobId);
        if (!job) return sendJson(res, 404, {error: `Không tìm thấy job "${jobId}"`});

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });

        const sendEvent = (event, data) => {
          if (res.writableEnded) return;
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };

        // Initial snapshot + log replay
        const {logs, ...summary} = job;
        sendEvent('init', {job: summary, logs});

        if (summary.status !== 'running') {
          sendEvent('done', {job: summary});
          res.end();
          return;
        }

        const unsub = jobManager.subscribe(jobId, (evt) => {
          sendEvent(evt.type, evt);
          if (evt.type === 'done') {
            cleanup();
            if (!res.writableEnded) res.end();
          }
        });

        const heartbeat = setInterval(() => {
          if (!res.writableEnded) res.write(': ping\n\n');
        }, 15_000);
        heartbeat.unref();

        const cleanup = () => {
          clearInterval(heartbeat);
          unsub();
          sseClients.delete(cleanup);
        };
        sseClients.add(cleanup);
        req.on('close', cleanup);
        return;
      }

      const stopMatch = rawPath.match(/^\/api\/jobs\/([^/]+)\/stop$/);
      if (method === 'POST' && stopMatch) {
        const jobId = decodeURIComponent(stopMatch[1]);
        const job = jobManager.stopJob(jobId);
        if (!job) return sendJson(res, 404, {error: `Không tìm thấy job "${jobId}"`});
        return sendJson(res, 200, {ok: true, job});
      }

      const jobMatch = rawPath.match(/^\/api\/jobs\/([^/]+)$/);
      if (method === 'GET' && jobMatch) {
        const jobId = decodeURIComponent(jobMatch[1]);
        const job = jobManager.getJob(jobId);
        if (!job) return sendJson(res, 404, {error: `Không tìm thấy job "${jobId}"`});
        return sendJson(res, 200, {job});
      }

      return sendJson(res, 404, {error: `Không tìm thấy endpoint ${method} ${rawPath}`});
    } catch (err) {
      const code = Number(err.statusCode) || 500;
      if (!res.headersSent) {
        sendJson(res, code, {error: err.message || 'Lỗi máy chủ nội bộ'});
      }
    }
  });

  server.jobManager = jobManager;
  server.closeClean = () =>
    new Promise((resolve) => {
      for (const cleanup of [...sseClients]) cleanup();
      jobManager.stopAll();
      server.close(() => resolve());
    });

  return server;
}

// ---------------------------------------------------------------------------
// CLI entrypoint
// ---------------------------------------------------------------------------

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const envFile = path.join(ROOT, '.env');
  if (existsSync(envFile) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envFile);
    } catch {
      // Ignore malformed .env lines
    }
  }
  const {flags} = parseArgs(process.argv.slice(2), ['port', 'host']);
  const host = flags.host || process.env.DASHBOARD_HOST || '127.0.0.1';
  const port = Number(flags.port ?? process.env.DASHBOARD_PORT ?? 4173);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`✖ Cổng không hợp lệ: ${flags.port}`);
    process.exit(1);
  }

  const server = createDashboardServer();
  server.listen(port, host, () => {
    const addr = server.address();
    const url = `http://${addr.address}:${addr.port}`;
    const cli = findSkillCli();
    const skills = listSkills();
    console.log('');
    console.log(`🚀 Affiliate Skill Dashboard đang chạy tại: ${url}`);
    console.log(`   • Skills nạp từ .agents/skills/: ${skills.length} (${skills.map((s) => `/${s.name}`).join(', ')})`);
    console.log(`   • Skill CLI: ${cli.found ? `${cli.bin} (${cli.path})` : 'CHƯA TÌM THẤY (cài claude hoặc đặt SKILL_CLI)'}`);
    console.log('   • Nhấn Ctrl+C để dừng server.');
    console.log('');
  });

  const shutdown = async (sig) => {
    console.log(`\n${sig}: đang đóng Dashboard server…`);
    await server.closeClean();
    process.exit(0);
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}
