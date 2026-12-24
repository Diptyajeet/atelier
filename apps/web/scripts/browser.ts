import { chromium, type Browser, type Page } from "playwright";

/** On Windows the installed Chrome is used, see docs/DECISIONS.md. */
export const openBrowser = (args: string[] = []): Promise<Browser> =>
  chromium.launch({
    channel: process.env.ATELIER_BROWSER ?? (process.platform === "win32" ? "chrome" : "chromium"),
    args: [
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
      ...args,
    ],
  });

export const BASE = process.env.ATELIER_URL ?? "http://localhost:4310";

/** Opens a page with the 3D scene running and, unless told otherwise, held still. */
export async function openStage(page: Page, path: string, freeze = true) {
  // tsx wraps named functions in a helper that does not exist inside the page.
  await page.addInitScript("globalThis.__name = (f) => f");
  await page.goto(BASE + path);
  await page.locator('#stage[data-live="true"]').waitFor({ timeout: 25_000 });
  if (!freeze) return;
  await page.evaluate(() => {
    const d = (
      window as unknown as {
        atelier: { frozen: boolean; introRunning: boolean; watch: { studio: { reveal: number } }; wake(): void };
      }
    ).atelier;
    d.frozen = true;
    d.introRunning = false;
    d.watch.studio.reveal = 1;
    d.wake();
  });
}

/** Puts a scene of the story in the middle of the screen. Halves lie between two scenes. */
export const scrollToScene = (page: Page, position: number) =>
  page.evaluate((p) => {
    const all = [...document.querySelectorAll<HTMLElement>("[data-scene]")];
    const stop = (i: number) => {
      const el = all[i]!;
      const top = el.getBoundingClientRect().top + scrollY;
      return i === 0 ? 0 : i === all.length - 1 ? top : top + (el.offsetHeight - innerHeight) / 2;
    };
    const i = Math.min(all.length - 2, Math.floor(p));
    scrollTo({ top: stop(i) + (stop(i + 1) - stop(i)) * (p - i), behavior: "instant" });
  }, position);

export const settle = (page: Page, frames = 10) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) {
      (window as unknown as { atelier?: { wake(): void } }).atelier?.wake();
      await new Promise((r) => requestAnimationFrame(r));
    }
  }, frames);
