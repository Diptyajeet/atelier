# Decisions

Each entry gives the choice, what was rejected, and why.

## Tools

- **TypeScript 6.0, not 7.** `typescript-eslint` 8 does not support 7 yet.
- **Port 4310.** Next's usual 3000 is often taken by another project on a developer's machine, and Next can lose the port when it restarts itself.
- **Installed Chrome for local pictures and tests on Windows.** This computer refuses to start Playwright's own Chromium. It is unsigned, which may be the reason, but that was not confirmed and the block was left alone. CI uses Playwright's Chromium. Set `ATELIER_BROWSER` to choose another.
- **sharp, esbuild and tsx** are development tools for scripts. They were agreed with the owner before the build.

## Graphics

- **Light is worked out in the shader from six soft panels, not from an environment picture.** Reflections stay sharp at any zoom, the panels can move for free, and WebGPU and WebGL 2 agree. The cost is that nothing else in the scene is reflected.
- **WebGL 2 on Intel graphics, WebGPU on graphics cards.** Both run through `WebGPURenderer`. On the owner's laptop WebGL 2 took 10.8 ms for a frame and WebGPU 14.8 ms, so the faster one is used. Numbers are in `BENCHMARKS.md`.
- **Brushed metal is lit per vertex, mirrors per pixel.** Moving this work to the vertices was the main part of a change that took a frame from 32 ms to 10.8 ms, and it looks the same on these dense meshes.
- **No post-processing.** The brief allows a trace of bloom at most. Soft panel edges and AgX tone mapping gave clean highlights without it.
- **No KTX2 or Meshopt.** Every shape and texture is generated in the browser, so there is nothing to compress or download.
- **Parts and shaders are kept after first use.** Making them again on each change caused pauses of up to 440 ms. New parts are now built one each frame while the old ones lift out.
- **No room view (AR).** The brief marks it optional. Without a phone to test on it could not be checked, so it is left out instead of shipped untested.

## Interface

- **The last scene of the story is the studio itself,** not a link to it. This is what allows a handover without a cut. `/studio` opens the same thing directly.
- **Choosing a part that needs other changes asks first.** It lists the reason and every change. Silent changes would surprise people, and disabled options would hide what is possible.
- **The Still tier uses pictures for the story and a drawing in the studio.** A picture cannot follow 12 choices, and the drawing uses the same dimensions as the 3D model.
