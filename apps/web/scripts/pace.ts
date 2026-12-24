/**
 * Measures real frames while the story scrolls and while parts change.
 *   pnpm --filter @atelier/web pace [tier] [width]x[height]
 * Runs in a visible window, because a hidden one is not tied to the display.
 */
import { BASE, openStage } from "./browser.ts";
import { chromium } from "playwright";

const tier = process.argv[2] ?? "medium";
const [width, height] = (process.argv[3] ?? "1440x900").split("x").map(Number) as [number, number];
const browser = await chromium.launch({
  channel: process.env.ATELIER_BROWSER ?? (process.platform === "win32" ? "chrome" : "chromium"),
  headless: false,
  args: [`--window-size=${width + 20},${height + 140}`],
});
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1.5 });
  await page.addInitScript((t) => localStorage.setItem("atelier-tier", t), tier);
  await openStage(page, "/", false);
  await page.waitForFunction(() => !(window as unknown as { atelier: { introRunning: boolean } }).atelier.introRunning);
  const record = (kind: "scroll" | "parts") =>
    page.evaluate(async (what) => {
      const gaps: number[] = [];
      const end = document.documentElement.scrollHeight - innerHeight;
      const start = performance.now();
      let last = start;
      const swatches = [
        ...document.querySelectorAll<HTMLInputElement>(
          'input[type="radio"][name="dialColour"], input[name="hands"], input[name="markers"]',
        ),
      ];
      let next = 0;
      await new Promise<void>((done) => {
        const step = (now: number) => {
          gaps.push(now - last);
          last = now;
          const t = (now - start) / (what === "scroll" ? 12000 : 8000);
          if (what === "scroll") scrollTo({ top: end * t, behavior: "instant" });
          else if (t * 8 > next && swatches.length) swatches[(next++ * 5) % swatches.length]!.click();
          if (t < 1) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      });
      const sorted = gaps.slice(2).sort((a, b) => a - b);
      const at = (q: number) => sorted[Math.floor(sorted.length * q)]!;
      const canvas = document.querySelector("canvas")!;
      return {
        frames: sorted.length,
        average: +(1000 / (sorted.reduce((a, b) => a + b) / sorted.length)).toFixed(1),
        medianMs: +at(0.5).toFixed(1),
        p95Ms: +at(0.95).toFixed(1),
        p99Ms: +at(0.99).toFixed(1),
        canvas: `${canvas.width}x${canvas.height}`,
      };
    }, kind);
  console.log(BASE, tier, `${width}x${height}`);
  console.log("story", JSON.stringify(await record("scroll")));
  await page.getByRole("tab", { name: "Dial" }).click();
  console.log("parts", JSON.stringify(await record("parts")));
} finally {
  await browser.close();
}
