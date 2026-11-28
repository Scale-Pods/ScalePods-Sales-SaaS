# ScalePods Sales SaaS

Multi-tenant B2B outbound sales & AI operations platform built with Next.js App Router, Supabase Postgres/RLS, and multi-model AI routing.

## Stack Overview

- **Frontend & API:** Next.js `16.4.6` (App Router, Turbopack, Fluid Compute `maxDuration = 300`, `after()` background execution)
- **Database & Auth:** Supabase Postgres with Row-Level Security (RLS), `pg_cron`/advisory worker locks (`worker_locks`), and indexed Unibox RPCs
- **AI Operations & Reply Engine:**
  - `gemini-decision-1` — inbound reply triage, confidence scoring, and auto-suppression rules
  - `claude-haiku-5-5` — campaign copy, subsequence orchestration, and tool execution
  - `gpt-6-luna` — lead ops, deliverability diagnostics, and KB-grounded reply drafting
- **Background Workers:**
  - **Staging / Serverless:** `cloudflare-cron/` Cloudflare Worker (`* * * * *`) triggering `POST /api/cron/tick`
  - **Local / VPS:** `scripts/worker-runner.ts` (`npm run worker`)

## Local Development

1. Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```
2. Install dependencies and start the Next.js dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Run the autonomous background worker locally:
   ```bash
   npm run worker
   ```

## Staging / Production Deployment

### Iteration 1 — Vercel Hobby (Next.js UI + API Routes)
1. Import the repository into Vercel and configure all variables from `.env.example` (including `NEXT_PUBLIC_APP_URL` and `CRON_SECRET`).
2. Deploy with Fluid Compute enabled (`maxDuration = 300` configured on long-running routes).

### Iteration 2 — Cloudflare Workers Free (`cloudflare-cron/`)
```bash
cd cloudflare-cron
npx wrangler login
npx wrangler secret put APP_URL
npx wrangler secret put CRON_SECRET
npx wrangler deploy
```
