import { drizzle } from 'drizzle-orm/d1';
import { createApp, type AppEnv } from './app';
import * as schema from './db/schema';
import { runActiveDiscovery } from './services/discovery';
import { loadProfile, processPendingQueue } from './services/pipeline';

interface WorkerBindings extends AppEnv {
  ASSETS?: {
    fetch(request: Request): Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerBindings, ctx: unknown): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const app = createApp(() => env);
      return app.fetch(request, env, ctx as never);
    }

    // Serve static React dashboard via Cloudflare Workers Static Assets
    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status === 404 && !url.pathname.includes('.')) {
        return env.ASSETS.fetch(new Request(new URL('/index.html', url.origin), request));
      }
      return assetRes;
    }

    return new Response('Temu API is running.', { status: 200 });
  },

  // Cloudflare Cron Trigger (every 15 minutes):
  // 1. Recover pending & deferred queue items safely (FR-15, FR-30)
  // 2. Run Active Internet Job Discovery on private workspace when monitoring is active (throttled to every 120 minutes for Rp0 quota safety)
  async scheduled(_event: unknown, env: WorkerBindings): Promise<void> {
    const db = drizzle(env.DB as unknown as Parameters<typeof drizzle>[0], { schema });
    await processPendingQueue(db, 'private', env);
    await processPendingQueue(db, 'demo', env);

    const privateProfile = await loadProfile(db, 'private');
    if (privateProfile.monitoringEnabled) {
      await runActiveDiscovery(db, 'private', env, {
        maxImportPerRun: 10,
        onlyIfStaleMinutes: 120,
      });
    }
  },
};
