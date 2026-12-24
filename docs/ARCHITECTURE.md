# Architecture

| Folder            | What it holds                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `packages/domain` | Rules, prices, orders, permissions, merging shared designs. Pure TypeScript, no framework, no database |
| `packages/watch`  | The watch: shapes, materials, light, gears, assembly, and a flat drawing                               |
| `packages/shared` | Signatures, passes and the messages that web and edge exchange                                         |
| `apps/web`        | Next.js: pages, API, database                                                                          |
| `apps/edge`       | Cloudflare Worker: queue, production workflow, timers, one room for each shared session                |

The browser and the server import the same `packages/domain`. The browser uses it to answer at once. The server uses it to decide.

## One click, through every layer

You press **Place order**.

1. **Form.** `apps/web/src/orders/Checkout.tsx` sends the form to a small state machine (`checkout-machine.ts`). The machine makes one key for this order and keeps it for every retry.
2. **Call.** `src/lib/api.ts` sends a typed oRPC call, with the start of a trace.
3. **Door.** `src/app/rpc/[[...rest]]/route.ts` accepts only POST from this site, up to 64 KB. `src/server/request.ts` finds out who is asking. Zod checks every field.
4. **Decision.** `placeOrder` in `src/server/orders/place.ts` looks for an earlier order with the same key, works out the price again from the catalogue, and compares it with what the visitor saw.
5. **One transaction.** The order, the held parts, the used coupon, the first event in the history and the follow-up messages are saved together or not at all.
6. **Payment.** `startPayment` asks the provider for a payment. The simulator later calls `/api/webhooks/simulator`, exactly as a real provider would.
7. **News.** `hearNews` in `orders/news.ts` checks the signature on the raw body, stores the event once, locks the order, and applies the news only if it outranks what is known.
8. **Outbox.** The "paid" transaction also wrote `production.start` into the `outbox` table. `src/server/outbox.ts` hands it over after the commit. If the process dies in between, the row is still there.
9. **Queue and workflow.** `apps/edge/src/index.ts` puts the job on a Cloudflare Queue. The consumer starts a Workflow named after the order, so a second message cannot start a second one. `production.ts` waits between stages and calls back with a signature.
10. **Back in the browser.** The order page asks again and lets the newly made part appear on the watch.

`pnpm --filter @atelier/web traces` prints this path for the last orders on your computer.

On your own computer the jobs run inside the web app, so `pnpm dev` needs no account. Set `JOBS=edge` to use the simulated queue and workflow instead.

## Designing together

```mermaid
sequenceDiagram
  participant A as Browser A
  participant W as Web app
  participant R as Room (Durable Object)
  participant B as Browser B
  A->>W: ticket for this room
  W-->>A: signed pass, 60 seconds, with name and right
  A->>R: WebSocket with the pass
  R-->>A: the shared choices
  A->>R: dial colour = moss
  R->>R: right to change? known part? small enough?
  R-->>B: dial colour = moss
  Note over A,B: both run settle() on the same choices<br/>and get the same valid watch
```

- Each choice is one key in a Yjs map, so different parts merge without conflict.
- `settle` in `packages/domain/src/together.ts` turns any set of choices into a watch that can be built. It uses no time and no chance, so every browser gets the same answer.
- The room checks an update on a copy before anyone sees it (`apps/edge/src/room.ts`).
- Undo takes back only your own choices: `rebase` carries what others changed into your earlier steps.

## The watch on the page

- One canvas lives in the layout of the `(stage)` pages. Moving from the story to the studio changes the camera, not the canvas.
- `src/stage/director.ts` owns everything that moves. React tells it what to show. No React state changes for each frame.
- The 3D code loads after the text and a picture are on the page.

## Data

The schema is in `apps/web/src/server/db/schema.ts`. Locally it runs on PGlite, a Postgres inside the Node process, in `.data/db`. Deployed it runs on Postgres. Rules worth knowing:

- Design revisions, catalogue versions and order events are only added, never changed.
- Locks are always taken in one order: the order, then stock sorted by part, then the coupon. This prevents two transactions from waiting for each other.
- Money is whole paise everywhere.
