# Deployment

The site runs on your own computer without any of this. These steps put a copy on the internet. Work from top to bottom.

## 1. Accounts

| Service                | What for                                     | Settings                                                                                        |
| ---------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Neon                   | Postgres                                     | `DATABASE_URL`                                                                                  |
| Cloudflare             | Queue, Workflow, rooms, picture storage (R2) | `EDGE_URL`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `ASSET_URL` |
| Vercel                 | The site                                     | all settings in `apps/web/.env.example`                                                         |
| Resend                 | Mail, with a domain of yours                 | `RESEND_API_KEY`, `MAIL_FROM`                                                                   |
| Google Cloud, optional | Sign in with Google                          | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                      |
| Razorpay, optional     | Test payments                                | three `RAZORPAY_*` settings, **test keys only**                                                 |

Check the prices of each service before you sign up. Queues, Workflows and Durable Objects may need a paid Cloudflare plan.

## 2. Deploy

- [ ] Make three secrets of at least 32 characters: `AUTH_SECRET`, `EDGE_SECRET`, `SIMULATOR_SECRET`
- [ ] Prepare the database: set `DATABASE_URL`, then `pnpm --filter @atelier/web db:deploy`
- [ ] R2: create a bucket and connect a domain that is **not** the site's own. Set `ASSET_URL` to that domain followed by `/public`
- [ ] R2: a connected domain shows the whole bucket, so add a Cloudflare rule that blocks addresses starting with `/incoming/`. Unchecked uploads wait there
- [ ] R2: allow PUT from the site's address in the CORS settings of the bucket
- [ ] Edge: in `apps/edge/wrangler.jsonc` under `production`, put your address in `SITE_URL`
- [ ] Edge: `npx wrangler queues create atelier-jobs` and `npx wrangler queues create atelier-jobs-dead`
- [ ] Edge: `npx wrangler secret put EDGE_SECRET --env production`, then `npx wrangler deploy --env production`
- [ ] Vercel: root folder `apps/web`, all settings, and `OWNER_EMAIL` with your address. Deploy
- [ ] Sign in with that address. You are the owner of the workshop
- [ ] Order something with the simulator and follow it to the end

## 3. Check

- [ ] Try Razorpay with test keys. That code follows its documents, but it was never run against Razorpay
- [ ] Open `/api/openapi` and one shared link in a chat app to see the preview picture
- [ ] Try the site on a real phone. So far, phones were only imitated in Chrome
- [ ] Put the address into `README.md`
- [ ] Run `measure` and `pace` again on the deployed copy and on a phone, and add the results to `BENCHMARKS.md`
- [ ] Set `OTEL_EXPORTER_OTLP_ENDPOINT` if you want to see traces of the deployed copy
