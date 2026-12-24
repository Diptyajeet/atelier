# Atelier

[![Check](https://github.com/Diptyajeet/atelier/actions/workflows/check.yml/badge.svg)](https://github.com/Diptyajeet/atelier/actions/workflows/check.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-1f6f78)](LICENSE)

**[Open the live site → atelier-watches.vercel.app](https://atelier-watches.vercel.app)**

Take a mechanical watch apart in your browser, design your own, and follow it through the workshop.

![The watch opens while scrolling, then parts change in the studio](docs/demo.webp)

Atelier is a **fictional shop** and a portfolio project. Nothing is sold, charged or delivered.

**On the live site** you need no account to design, save, share or order. An order takes about seven minutes from payment to delivery. The live demo sends no mail, so signing in and the staff workshop only work on your own computer.

## What it does

- **A watch made in code.** Every part comes from sizes in millimetres. No 3D files are downloaded
- **A story you scroll through.** The watch opens part by part, and ends in the studio without a cut
- **A studio with 12 parts and an engraving.** If two parts do not fit, it says why and offers the smallest change
- **A working movement,** with speeds that follow from the teeth of its wheels
- **Designing together.** Several people change one watch and point at its parts. Work done offline is merged
- **A shop.** GST, coupons, held stock, and a payment simulator that also fails, repeats and delays
- **An order page** where your watch comes together stage by stage
- **A workshop for staff:** board, stock, price and rule drafts, roles, a log of every change
- **Usable without 3D,** with the keyboard alone, and with reduced motion

|                                                                                         |                                                                        |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ![Two people on one watch, one of them pointing at the dial](docs/images/together.webp) | ![The movement with its wheels and bridges](docs/images/movement.webp) |
| Designing together, with pointers that stay on the part                                 | The movement at work                                                   |
| ![The studio in daylight](docs/images/daylight.webp)                                    | ![The production board](docs/images/workshop.webp)                     |
| The studio in daylight                                                                  | The production board for staff                                         |

## Run it yourself

You need [Node 24](https://nodejs.org) and pnpm (`npm install -g pnpm`). No accounts, no Docker.

```
pnpm install
pnpm dev
```

Open http://localhost:4310. The first page takes a few seconds while the database is made in `.data`.

**The workshop:** sign in as `owner@atelier.test`. The link appears in the terminal. The workshop asks for an authenticator app. Without a phone at hand, use `pnpm --filter @atelier/web code <setup key>`. Also try `manager@`, `maker@` and `viewer@atelier.test`.

## How it is built

```mermaid
flowchart LR
  B["Browser<br/>3D studio"] -->|HTTPS| N["Next.js"]
  B <-->|WebSocket, Yjs| D["Durable Object<br/>one for each shared session"]
  N --> P[("Postgres")]
  N --> R[("R2: pictures")]
  S["Payment simulator<br/>or Razorpay test mode"] -->|signed message| N
  P -->|outbox| J["Cloudflare Queue<br/>and Workflow"]
  J -->|signed callback| N
```

The live site runs on Vercel, Neon and Cloudflare. On your computer, Postgres runs inside Node, pictures are files, and Cloudflare is simulated. [How to deploy a copy](docs/DEPLOYMENT.md)

TypeScript, Next.js, React Three Fiber, Three.js shaders, XState, Drizzle, oRPC, Better Auth, Yjs, Cloudflare Workers.

## Measured

On a laptop with Intel Core Ultra 5 125H and its built-in graphics, with the site running on the same laptop. All numbers and commands: [BENCHMARKS.md](docs/BENCHMARKS.md).

|                                                          | Result               | Goal               |
| -------------------------------------------------------- | -------------------- | ------------------ |
| Scrolling the story, Medium, 1440x900                    | 60 frames a second   | 60                 |
| Changing parts, same settings                            | 58.9 frames a second | 60, never under 45 |
| Main content on an imitated phone                        | 0.8 to 1.8 s         | under 2.5 s        |
| Page with 3D, downloaded                                 | under 0.85 MB        | under 4 MB         |
| Slowest answer to an input, imitated phone               | 200 ms               | under 200 ms       |
| A shared change reaches others, 100 people, one computer | 20 ms median         |                    |

## Tests

```
pnpm check                              # types, lint, unit and property tests
pnpm --filter @atelier/web build        # needed before the next one
pnpm --filter @atelier/web e2e          # browser tests
```

## Limitations

- The live site has no mail and no picture storage. Shared links show a drawing instead of a photo of the watch
- Not tried on a real phone
- Razorpay is built in but was never run, because it needs test keys
- On a slow phone the 3D watch needs about ten seconds. A picture is shown until then
- The movement is simplified. [GRAPHICS.md](docs/GRAPHICS.md) says where

## More

[Architecture](docs/ARCHITECTURE.md) · [Graphics](docs/GRAPHICS.md) · [Decisions](docs/DECISIONS.md) · [Security](docs/SECURITY.md) · [Study guide](docs/STUDY_GUIDE.md) · [Visual log](docs/visual-log/README.md) · [Credits](docs/CREDITS.md)

## Licence

[MIT](LICENSE) © Diptyajeet Kar. Fonts have their own licences, listed in [CREDITS.md](docs/CREDITS.md).
