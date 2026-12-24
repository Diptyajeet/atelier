# Deployment

**Live:** https://atelier-watches.vercel.app

| Part                   | Runs on                                   | Name              |
| ---------------------- | ----------------------------------------- | ----------------- |
| Site                   | Vercel, functions in Singapore            | `atelier-watches` |
| Database               | Neon through Vercel, free plan, Singapore | `atelier-db`      |
| Queue, Workflow, rooms | Cloudflare, free plan                     | `atelier-edge`    |

Your own computer needs none of this. The steps below make a copy like it.

## 1. Required

You need free accounts at Vercel and Cloudflare. Run the commands in the main folder unless a step says otherwise.

1. `npx vercel link`, then set the root folder of the project to `apps/web` and the function region to the one of your database
2. `npx vercel integration add neon --billing-plan free_v3 -e production`
3. Prepare the database: set `DATABASE_URL` to the direct address (`DATABASE_URL_UNPOOLED`), then `pnpm --filter @atelier/web db:deploy`. Run this again whenever `apps/web/drizzle` changes
4. In `apps/edge/wrangler.jsonc`, put your address in `SITE_URL` under `production`
5. In `apps/edge`:
   - `npx wrangler login`
   - `npx wrangler queues create atelier-jobs` and `npx wrangler queues create atelier-jobs-dead`
   - `npx wrangler deploy --env production`
   - `npx wrangler secret put EDGE_SECRET --env production`
6. In Vercel, set for production:
   - `AUTH_SECRET`, `EDGE_SECRET` (the same as at Cloudflare) and `SIMULATOR_SECRET`, at least 32 random characters each
   - `SITE_URL` and, until there is picture storage, `ASSET_URL` with the same address
   - `EDGE_URL` with the address that Wrangler printed
7. `npx vercel deploy --prod`

To publish a change, repeat step 7, and `npx wrangler deploy --env production` if `apps/edge` or `packages` changed.

## 2. Optional

- [ ] **Mail and signing in:** a Resend account with a domain of yours. Set `RESEND_API_KEY`, `MAIL_FROM`, and `OWNER_EMAIL` with your address. Sign in with that address and you own the workshop
- [ ] **Sign in with Google:** `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
- [ ] **Pictures in shared links:** a Cloudflare R2 bucket and the four `R2_*` settings
  - Connect a domain that is **not** the site's own, and set `ASSET_URL` to it followed by `/public`
  - A connected domain shows the whole bucket. Add a Cloudflare rule that blocks addresses starting with `/incoming/`, where unchecked uploads wait
  - Allow PUT from the site's address in the CORS settings of the bucket
- [ ] **Razorpay:** three `RAZORPAY_*` settings, **test keys only**. That code follows its documents, but it was never run against Razorpay
- [ ] **Traces:** `OTEL_EXPORTER_OTLP_ENDPOINT`

## 3. Still to check

- [ ] A real phone. So far, phones were only imitated in Chrome
- [ ] Speed of the live site. `BENCHMARKS.md` has only one computer in it

## Free plan limits

Neon gives 100 compute hours a month and sleeps after five quiet minutes, so the first visitor after a pause waits a little longer. When the hours are used up, the site stops until the next month. Cloudflare limits requests, queue messages and workflow steps for each day.
