# Decisions

Each entry gives the choice, what was rejected, and why.

## Tools

- **TypeScript 6.0, not 7.** `typescript-eslint` 8 does not support 7 yet.
- **Port 4310.** Next's usual 3000 is often taken by another project on a developer's machine, and Next can lose the port when it restarts itself.
- **Installed Chrome for local pictures and tests on Windows.** This computer refuses to start Playwright's own Chromium. It is unsigned, which may be the reason, but that was not confirmed and the block was left alone. CI uses Playwright's Chromium. Set `ATELIER_BROWSER` to choose another.
- **sharp, esbuild and tsx** are development tools for scripts.

## Graphics

- **Light is worked out in the shader from six soft panels, not from an environment picture.** Reflections stay sharp at any zoom, the panels can move for free, and WebGPU and WebGL 2 agree. The cost is that nothing else in the scene is reflected.
- **WebGL 2 on Intel graphics, WebGPU on graphics cards.** Both run through `WebGPURenderer`. On the laptop in `BENCHMARKS.md` WebGL 2 took 10.8 ms for a frame and WebGPU 14.8 ms, so the faster one is used. Numbers are in `BENCHMARKS.md`.
- **Brushed metal is lit per vertex, mirrors per pixel.** Moving this work to the vertices was the main part of a change that took a frame from 32 ms to 10.8 ms, and it looks the same on these dense meshes.
- **No post-processing.** Soft panel edges and AgX tone mapping gave clean highlights without it.
- **No KTX2 or Meshopt.** Every shape and texture is generated in the browser, so there is nothing to compress or download.
- **Parts and shaders are kept after first use.** Making them again on each change caused pauses of up to 440 ms. New parts are now built one each frame while the old ones lift out.
- **No room view (AR).** Without a phone to test on it could not be checked, so it is left out instead of shipped untested.

## Interface

- **The last scene of the story is the studio itself,** not a link to it. This is what allows a handover without a cut. `/studio` opens the same thing directly.
- **Choosing a part that needs other changes asks first.** It lists the reason and every change. Silent changes would surprise people, and disabled options would hide what is possible.
- **The Still tier uses pictures for the story and a drawing in the studio.** A picture cannot follow 12 choices, and the drawing uses the same dimensions as the 3D model.
- **Other people's pointers are places on a part,** sent about 14 times a second and turned back into screen positions on each side. Everyone may look from another angle.

## Accounts and shop

- **PGlite locally, Postgres when deployed.** Both speak the same SQL, so one schema serves both. PGlite has one connection, so tests about people buying at the same moment also run on a real Postgres in CI.
- **A design is saved as revisions that never change.** Orders and links keep pointing at what was agreed. The cost is more rows.
- **The simulator is a payment provider like any other.** It signs its messages, sends some twice and in the wrong order. Razorpay sits behind the same interface but was not tried, because that needs test keys.
- **Order links in mails carry a key.** Guests have no account, so the key is what lets them see the order.
- **Second step for staff has its own check.** Better Auth asks for the code when signing in with a password, not with a mail link or Google. The workshop therefore checks for itself that this session has confirmed a code.
- **uqr** draws the QR code for the second step. A service on the internet would have seen the secret.
- **Demo production moves on by itself,** 45 seconds a stage, so that a visitor can see a whole order. The workflow stops when staff move the order themselves.
- **Sample orders are marked "sample" everywhere** and are left out of mails. Without them the dashboard would be empty, and unmarked they would look like real sales.
- **The catalogue editor cannot invent parts.** Each part needs a 3D model, so the editor changes prices, words, rules and availability of the ones that exist.

## Designing together

- **Yjs shares 12 choices and the engraving, each under its own key.** Two people changing different parts never overwrite each other. Sharing the whole design as one value would lose work.
- **A clash is repaired by calculation, not by writing.** Every browser works out the same valid watch from the same choices, so there is no race about who writes the repair. The raw choices stay, so changing one of them back brings the other back too.
- **Durable Objects through PartyServer.** One room is one object in one place, which gives an order to messages without a lock. A server of our own would have to run all the time.
- **The pass for a room is in the address of the connection.** Browsers cannot send headers with a WebSocket. It lasts 60 seconds and works for one room, and the edge does not log it.
- **Only the owner can order the shared watch.** Guests can save a copy and order that.
- **The connection between tabs of one browser is off.** Two tabs may have different rights, so everything goes through the room.

## Release

- **Traces are a file on your own computer** and go to any OpenTelemetry address when deployed. This way the path of an order can be seen without an account. The edge passes the trace on but records no steps of its own.
- **Comparison pictures exist for Windows only.** Graphics drivers draw slightly differently, and there was no Linux computer to make a second set. CI skips them and runs everything else.
- **Page transitions use React's `<ViewTransition>` only in the shop** and from a collection picture to its page. The 3D pages share a watch that never leaves the screen, so there is nothing to bridge.
- **The demo is an animated WebP.** A GIF can only hold 256 colours for each frame, which shows as bands on metal.
- **Picking a part goes through the meshes from front to back** and stops at the first hit. Testing the whole watch took about 18 ms, this takes about 6 ms, both measured in the development build.
- **Tests that draw the watch form a group of their own,** `3d`. GitHub's computers have no graphics card, so there they run one at a time, in a smaller window and with more time. `ATELIER_SOFTWARE=1` does the same on any computer.
- **The question about WebGPU has a limit of 1.5 seconds.** Without a graphics card, Chrome sometimes never answered, and the page waited for it forever.
- **Planned work asks to be woken.** The edge used to look for due work every minute, which kept the hosted database awake all day and would use up a free plan before the end of the month. Now each planned job sends a delayed queue message, and a timer looks every half hour in case one is lost.
- **A deployed copy works without mail and picture storage.** Then the sign-in page says that links are off, and shared links show a drawing instead of a picture. Visitors need no account to design, save, share or order.
