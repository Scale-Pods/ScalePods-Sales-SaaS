export interface Env {
  APP_URL: string;
  CRON_SECRET: string;
}

export default {
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    const baseUrl = (env.APP_URL || '').replace(/\/+$/, '');
    if (!baseUrl || !env.CRON_SECRET) {
      console.error('[cloudflare-cron] Missing APP_URL or CRON_SECRET');
      return;
    }

    const run = async () => {
      const started = Date.now();
      try {
        const res = await fetch(`${baseUrl}/api/cron/tick`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.CRON_SECRET}`,
            'User-Agent': 'ScalePods-Cloudflare-Cron/1.0',
          },
          signal: AbortSignal.timeout(55_000),
        });
        const text = await res.text().catch(() => '');
        console.log(
          `[cloudflare-cron] status=${res.status} duration_ms=${Date.now() - started} body=${text.slice(0, 300)}`
        );
      } catch (err) {
        console.error(
          `[cloudflare-cron] tick failed after ${Date.now() - started}ms:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    };

    ctx.waitUntil(run());
  },
};
