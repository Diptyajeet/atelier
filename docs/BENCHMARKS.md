# Benchmarks

**Computer:** Intel Core Ultra 5 125H, Intel Arc graphics (integrated), 16 GB, Windows 11, 60 Hz screen, installed Chrome, on mains power.
**Date:** 24 December 2026. **Build:** production, served on the same computer.

To repeat, build, then keep this running: `node e2e/serve.ts 4320` in `apps/web`. Set `ATELIER_URL=http://localhost:4320`.

## Frame rate

`pnpm --filter @atelier/web pace medium 1440x900`, in a visible window with a device pixel ratio of 1.5.

| Tier, window      | Scene                        | Frames a second | 95% under | 99% under |
| ----------------- | ---------------------------- | --------------- | --------- | --------- |
| Medium, 1440x900  | Scrolling the whole story    | 60.0            | 16.8 ms   | 16.8 ms   |
| Medium, 1440x900  | Changing a part every second | 58.9            | 20.8 ms   | 20.9 ms   |
| Medium, 1920x1080 | Scrolling the whole story    | 60.0            | 16.8 ms   | 17.0 ms   |
| Medium, 1920x1080 | Changing a part every second | 59.0            | 20.7 ms   | 20.9 ms   |
| High, 1440x900    | Scrolling the whole story    | 60.0            | 16.8 ms   | 17.0 ms   |
| High, 1440x900    | Changing a part every second | 58.8            | 20.8 ms   | 20.9 ms   |

The screen stops at 60, so the story could be faster than this shows.

## Loading

`pnpm --filter @atelier/web measure loading`. A phone is imitated: 390x844, processor four times slower, 1.6 Mbit/s with 150 ms delay.

| Page       | Main content (LCP) | Shift (CLS) | Downloaded with 3D | 3D watch ready |
| ---------- | ------------------ | ----------- | ------------------ | -------------- |
| Story      | 1.16 s             | 0           | 826 KB             | 9.8 s          |
| Studio     | 0.84 s             | 0           | 798 KB             | 10.1 s         |
| Collection | 1.71 s             | 0           | 548 KB, no 3D      |                |
| One design | 1.77 s             | 0           | 839 KB             | 8.7 s          |

Slowest answer to an input while choosing parts: **200 ms**. The goal is under 200 ms, so this is a narrow miss.

The 3D watch takes about ten seconds on this imitated phone. A picture stands in its place until then, and every choice already works.

## Drawing and memory

`measure drawing` and `measure memory`.

| View             | Draw calls (goal: under 150) | Triangles |
| ---------------- | ---------------------------- | --------- |
| Story and studio | 44                           | 192,000   |
| Movement         | 23                           | 79,000    |

Memory after visiting every view and changing parts, round by round: 12.6, 15.5, 16.1, 16.5, 16.7 MB. Each step is smaller than the one before. Geometries move between 49 and 53, because parts are kept after their first use.

## Load

`pnpm --filter @atelier/edge load 25 4 15`, everything on the one computer, with PGlite and simulated Workers.

| What                                    | Result                                                   |
| --------------------------------------- | -------------------------------------------------------- |
| People in rooms                         | 100 in 25 rooms, no connection lost                      |
| Joining, all at once                    | median 526 ms, 99% under 694 ms                          |
| A change reaching the others            | median 20 ms, 99% under 34 ms, all 2,175 arrived         |
| Reading the collection at the same time | 291 a second, median 31 ms, 99% under 67 ms, none failed |

These numbers have no internet in them. A deployed copy will answer more slowly and carry more.

## Choosing WebGL 2 on Intel graphics

Measured during the first milestone on the style frame at Medium: WebGL 2 took 10.8 ms for a frame, WebGPU 14.8 ms.

## Not measured

- A real phone. Frame rate there is a goal (30), not a result.
- A deployed copy.
- WebGPU on a graphics card.
