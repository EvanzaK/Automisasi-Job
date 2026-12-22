import path from 'node:path';
import { serve } from '@hono/node-server';
import { drizzle } from 'drizzle-orm/d1';
import { createApp, type AppEnv } from './app';
import { createLocalD1 } from './db/d1-local';
import * as schema from './db/schema';
import { ensureWorkspaceSeeded } from './db/seed';
import { processPendingQueue } from './services/pipeline';

const PORT = Number(process.env.API_PORT || '8787');
const DB_PATH = path.resolve(process.cwd(), '.data', 'temu.sqlite');

async function start() {
  const localD1 = await createLocalD1(DB_PATH);
  const env: AppEnv = {
    DB: localD1,
    OWNER_PASSWORD: process.env.OWNER_PASSWORD || 'temu2026',
    SESSION_SECRET: process.env.SESSION_SECRET || 'temu-local-session-secret',
    IMPORT_WEBHOOK_SECRET: process.env.IMPORT_WEBHOOK_SECRET || 'temu-dev-import-secret',
    AI_DAILY_NEURON_LIMIT: process.env.AI_DAILY_NEURON_LIMIT || '10000',
    TIMEZONE: process.env.TIMEZONE || 'Asia/Jakarta',
  };

  const db = drizzle(localD1 as unknown as Parameters<typeof drizzle>[0], { schema });
  await ensureWorkspaceSeeded(db, 'demo');
  await ensureWorkspaceSeeded(db, 'private');

  const app = createApp(() => env);

  // Background recovery loop mirroring Cloudflare Cron Trigger (FR-15, FR-30)
  const recoveryTimer = setInterval(() => {
    void processPendingQueue(db, 'private', env);
  }, 60_000);

  serve(
    {
      fetch: app.fetch,
      port: PORT,
      hostname: '127.0.0.1',
    },
    (info) => {
      console.log(`[Temu API] berjalan di http://127.0.0.1:${info.port}`);
      console.log(`[Temu DB]  SQLite lokal (D1-compatible): ${DB_PATH}`);
      console.log(`[Temu Auth] Mode Demo terbuka langsung; Mode Pribadi sandi awal: temu2026`);
    }
  );

  const shutdown = () => {
    clearInterval(recoveryTimer);
    localD1.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Gagal memulai Temu API:', err);
  process.exit(1);
});
