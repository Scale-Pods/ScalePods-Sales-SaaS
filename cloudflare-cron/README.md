# ScalePods Cloudflare Cron Pinger

Free-tier Cloudflare Worker that triggers `POST $APP_URL/api/cron/tick` every minute (`* * * * *`) with `Authorization: Bearer $CRON_SECRET` and a 55-second timeout.

## Setup & Deploy

```bash
cd cloudflare-cron
npx wrangler login
npx wrangler secret put APP_URL
# Paste your Vercel URL without trailing slash, e.g. https://scalepods-staging.vercel.app
npx wrangler secret put CRON_SECRET
# Paste the exact same CRON_SECRET configured in Vercel Environment Variables
npx wrangler deploy
```
