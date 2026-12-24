/** Captures motion as a strip of frames: pnpm --filter @atelier/web motion <story|swap|intro> <out folder> */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { openBrowser, openStage, scrollToScene, settle } from "./browser.ts";

const what = process.argv[2] ?? "story";
const out = resolve(process.argv[3] ?? "../../.data/motion");
await mkdir(out, { recursive: true });
const browser = await openBrowser();
interface Stage {
  frozen: boolean;
  wake(): void;
  update: (dt: number, camera: unknown) => boolean;
  introRunning: boolean;
  startIntro(): void;
}
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  await page.addInitScript(() => localStorage.setItem("atelier-tier", "medium"));
  if (what === "story") {
    await openStage(page, "/");
    for (let i = 0; i <= 24; i++) {
      await scrollToScene(page, i / 4);
      await settle(page, 4);
      await page.screenshot({ path: resolve(out, `story-${String(i).padStart(2, "0")}.png`) });
    }
  } else {
    await openStage(page, what === "intro" ? "/" : "/studio", false);
    if (what === "swap") await page.getByRole("tab", { name: "Strap" }).click();
    // Time is driven by hand: each picture is a fixed step later.
    await page.waitForTimeout(what === "swap" ? 1600 : 0);
    await page.evaluate(() => {
      const d = (window as unknown as { atelier: Stage }).atelier;
      const real = d.update.bind(d);
      d.update = (_dt, camera) => real((window as unknown as { step?: number }).step ?? 0, camera);
      if (d.introRunning) d.startIntro();
    });
    if (what === "swap") await page.getByRole("radio", { name: /Navy/ }).check({ force: true });
    for (let i = 0; i < 16; i++) {
      await page.evaluate(
        async ([n, length]) => {
          const w = window as unknown as { atelier: Stage; step: number };
          for (let k = 0; k < n!; k++) {
            w.step = length!;
            w.atelier.wake();
            await new Promise((r) => requestAnimationFrame(r));
            w.step = 0;
          }
        },
        [1, what === "swap" ? 0.05 : 0.05] as [number, number],
      );
      if (what === "intro")
        for (let k = 0; k < 3; k++)
          await page.evaluate(async () => {
            const w = window as unknown as { atelier: Stage; step: number };
            w.step = 0.05;
            w.atelier.wake();
            await new Promise((r) => requestAnimationFrame(r));
            w.step = 0;
          });
      await page.screenshot({ path: resolve(out, `${what}-${String(i).padStart(2, "0")}.png`) });
    }
  }
} finally {
  await browser.close();
}
