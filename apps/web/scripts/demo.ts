/**
 * Records docs/demo.webp: the opening of the watch, then a few changes in the studio.
 *   pnpm --filter @atelier/web demo
 * Every frame is drawn and photographed on its own, so the recording is smooth on any computer.
 */
import { resolve } from "node:path";
import sharp from "sharp";
import { BASE, openBrowser, openStage, scrollToScene, settle } from "./browser.ts";

const [width, height] = [960, 600];
const frames: Buffer[] = [];
const delay: number[] = [];
const browser = await openBrowser();
try {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.addInitScript(() => localStorage.setItem("atelier-tier", "high"));
  const shoot = async (ms: number) => {
    const shot = await page.screenshot({ type: "jpeg", quality: 95 });
    frames.push(await sharp(shot).resize(800).png().toBuffer());
    delay.push(ms);
  };
  await openStage(page, "/");
  await settle(page, 15);
  await shoot(900);
  const scenes = await page.locator("[data-scene]").count();
  const steps = 72;
  for (let i = 1; i <= steps; i++) {
    await scrollToScene(page, ((scenes - 1) * i) / steps);
    await settle(page, 3);
    await shoot(90);
  }
  await openStage(page, "/studio");
  for (const [tab, name] of [
    ["Dial", "Oxblood"],
    ["Case", "Rose gold"],
    ["Strap", "Black leather"],
    ["Dial", "Ivory"],
  ] as const) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await page.getByRole("radio", { name: new RegExp(`^${name}`) }).check();
    await settle(page, 25);
    await shoot(900);
  }
  const out = resolve(import.meta.dirname, "../../../docs/demo.webp");
  const { size } = await sharp(frames, { join: { animated: true } })
    .webp({ quality: 62, effort: 5, delay, loop: 0 })
    .toFile(out);
  console.log(`${out}: ${frames.length} frames, ${Math.round(size / 1024)} KB`);
  console.log(BASE);
} finally {
  await browser.close();
}
