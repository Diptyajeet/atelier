import { expect, type Page } from "@playwright/test";
import { test } from "./tools";
import { scrollToScene, settle } from "../scripts/browser.ts";

/**
 * Compares the look with pictures that were checked by eye. The camera, the time
 * and all random values are fixed. Graphics drivers draw a little differently, so
 * the pictures belong to one kind of computer: here Windows with Chrome.
 *   Renew them after a wanted change: playwright test pictures --update-snapshots
 */
test.skip(process.platform !== "win32", "The pictures were made on Windows");
test.use({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1 });

async function hold(page: Page, path: string) {
  await page.addInitScript(() => {
    localStorage.setItem("atelier-tier", "medium");
    (globalThis as { __name?: unknown }).__name = (f: unknown) => f;
  });
  await page.goto(path);
  await expect(page.locator("#stage")).toHaveAttribute("data-live", "true", { timeout: 45_000 });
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
  await settle(page, 20);
}
const same = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`, { maxDiffPixelRatio: 0.01, threshold: 0.15, animations: "disabled" });

test("the watch in the studio, in each light", { tag: "@3d" }, async ({ page }) => {
  await hold(page, "/studio");
  await same(page, "studio-bench");
  for (const mood of ["Daylight", "Evening"]) {
    await page.getByRole("button", { name: /^Light/ }).click();
    await page.getByRole("radio", { name: new RegExp(`^${mood}`) }).check();
    await page.keyboard.press("Escape");
    await settle(page, 20);
    await same(page, `studio-${mood.toLowerCase()}`);
  }
});

test("the opened watch in the story", { tag: "@3d" }, async ({ page }) => {
  await hold(page, "/");
  for (const [scene, name] of [
    [0, "story-hero"],
    [3, "story-open"],
  ] as const) {
    await scrollToScene(page, scene);
    await settle(page, 20);
    await same(page, name);
  }
});

test("the movement", { tag: "@3d" }, async ({ page }) => {
  await hold(page, "/movement");
  await same(page, "movement");
});
