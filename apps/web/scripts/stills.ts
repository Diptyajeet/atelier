/** Makes the still pictures from the 3D scene: pnpm --filter @atelier/web stills (with the app running). */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { openBrowser, openStage, scrollToScene, settle } from "./browser.ts";

const out = resolve(import.meta.dirname, "../public/stills");
await mkdir(out, { recursive: true });
const browser = await openBrowser();
try {
  for (const [shape, width, height, scale, target] of [
    ["wide", 1440, 900, 1.34, 1920],
    ["tall", 390, 844, 2, 780],
  ] as const) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    await page.addInitScript(() => localStorage.setItem("atelier-tier", "high"));
    const save = async (name: string) => {
      await page.addStyleTag({ content: "header,main{visibility:hidden!important}" });
      await settle(page);
      const png = await page.screenshot();
      const info = await sharp(png)
        .resize(target)
        .avif({ quality: 58, effort: 5 })
        .toFile(resolve(out, `${name}-${shape}.avif`));
      console.log(name, shape, `${Math.round(info.size / 1024)} KB`);
    };
    await openStage(page, "/");
    for (const [i, name] of ["hero", "crystal", "hands", "dial", "movement", "back", "studio"].entries()) {
      await scrollToScene(page, i);
      await save(name);
    }
    // The first frame of the intro, so the picture and the 3D scene meet without a jump.
    await scrollToScene(page, 0);
    await page.evaluate(() => {
      (window as unknown as { atelier: { watch: { studio: { reveal: number } } } }).atelier.watch.studio.reveal = 0.3;
    });
    await save("first-light");
    await openStage(page, "/movement");
    await save("works");
    await page.close();
  }
} finally {
  await browser.close();
}
