// Entrypoint for VPS Telegram Bot & Durable SQLite Job Queue.
// Loads .env (zero dependencies), boots SQLite queue, HTTP worker API, and Telegram polling/webhook.
import {createHmac} from 'node:crypto';
import dns from 'node:dns';
import {existsSync, readFileSync} from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {QueueDB} from './db.mjs';
import {createBotServer} from './server.mjs';
import {BOT_COMMANDS, TelegramBot} from './telegram.mjs';

// Avoid Node 22 Happy Eyeballs 250ms timeout -> unreachable IPv6 fallback when RTT to api.telegram.org > 250ms.
dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') net.setDefaultAutoSelectFamily(false);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!filePath || !existsSync(filePath)) return;
  const content = readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (process.env[key] !== undefined && process.env[key] !== '') continue;
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

async function main() {
  const envFile = process.env.ENV_FILE || path.join(APP_ROOT, '.env');
  loadEnvFile(envFile);

  const port = Number(process.env.PORT ?? 4174);
  const host = String(process.env.HOST ?? '127.0.0.1').trim() || '127.0.0.1';
  const dbPathRaw = String(process.env.DB_PATH ?? './data/affiliate-bot.sqlite').trim();
  const dbPath = dbPathRaw === ':memory:' ? ':memory:' : path.resolve(APP_ROOT, dbPathRaw);

  const botToken = String(process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const allowedUserIds = String(process.env.TELEGRAM_ALLOWED_USER_IDS ?? '').trim();
  const pairCode = String(process.env.TELEGRAM_PAIR_CODE ?? '').trim();
  const workerSecret = String(process.env.WORKER_SHARED_SECRET ?? '').trim();
  const telegramMode = String(process.env.TELEGRAM_MODE ?? 'polling').trim().toLowerCase();
  const publicBaseUrl = String(process.env.PUBLIC_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const webhookSecret =
    String(process.env.TELEGRAM_WEBHOOK_SECRET ?? '').trim() ||
    (workerSecret ? createHmac('sha256', workerSecret).update('telegram-webhook-v1').digest('hex').slice(0, 32) : '');

  if (!workerSecret) {
    console.error('[vps-bot] FATAL: WORKER_SHARED_SECRET is required in .env');
    process.exit(1);
  }
  if (!botToken) {
    console.error('[vps-bot] FATAL: TELEGRAM_BOT_TOKEN is required in .env');
    process.exit(1);
  }
  if (!allowedUserIds && !pairCode) {
    console.warn(
      '[vps-bot] WARNING: Both TELEGRAM_ALLOWED_USER_IDS and TELEGRAM_PAIR_CODE are empty. ' +
        'Only previously paired SQLite users will be accepted.',
    );
  }

  const db = new QueueDB(dbPath);
  const telegram = new TelegramBot({
    token: botToken,
    db,
    allowedUserIds,
    pairCode,
  });

  const botServer = createBotServer({
    db,
    telegram,
    workerSecret,
    webhookSecret,
  });

  const addr = await botServer.listen(port, host);
  console.log(`[vps-bot] HTTP listening on http://${addr.host}:${addr.port} (db: ${dbPath})`);

  if (telegramMode === 'webhook') {
    if (!publicBaseUrl) {
      console.error('[vps-bot] FATAL: PUBLIC_BASE_URL is required when TELEGRAM_MODE=webhook');
      await botServer.close();
      db.close();
      process.exit(1);
    }
    const webhookUrl = `${publicBaseUrl}/telegram/webhook/${encodeURIComponent(webhookSecret)}`;
    try {
      await telegram.setMyCommands(BOT_COMMANDS);
      await telegram.setWebhook(webhookUrl, {secret_token: webhookSecret});
      console.log(`[vps-bot] Telegram webhook registered on ${publicBaseUrl}/telegram/webhook/<redacted>`);
    } catch (err) {
      console.error('[vps-bot] Webhook setup failed, falling back to polling:', err.message);
      await telegram.startPolling();
    }
  } else {
    console.log('[vps-bot] Starting Telegram long-polling mode...');
    await telegram.startPolling();
  }

  // Periodic lease-reclaim sweep so dead-worker timeouts surface even if no new worker connects
  const sweepTimer = setInterval(async () => {
    try {
      const changes = db.reclaimExpiredLeases();
      for (const ch of changes) {
        if (ch.action === 'failed' && ch.job) {
          await telegram
            .notifyReport(ch.job, {
              status: 'failed',
              error: ch.job.error_message || 'Mất kết nối Laptop Worker',
            })
            .catch(() => {});
        }
      }
    } catch (err) {
      console.warn('[vps-bot] lease sweep error:', err.message);
    }
  }, 30_000);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[vps-bot] Received ${signal}, shutting down gracefully...`);
    clearInterval(sweepTimer);
    telegram.stopPolling();
    await botServer.close();
    db.close();
    process.exit(0);
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[vps-bot] Fatal startup error:', err);
  process.exit(1);
});
