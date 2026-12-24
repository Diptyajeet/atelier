/** Takes the pictures of the workshop's own designs: pnpm --filter @atelier/web examples (with the app running). */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { BASE, openBrowser, openStage, settle } from "./browser.ts";

const out = resolve(import.meta.dirname, "../public/collection-pictures");
await mkdir(out, { recursive: true });
const { designs } = (await (await fetch(`${BASE}/api/designs?limit=48`)).json()) as {
  designs: { slug: string; byline: string; parts: Record<string, { id: string }> }[];
};
const browser = await openBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  await page.addInitScript(() => localStorage.setItem("atelier-tier", "high"));
  // One page for all of them: starting the 3D scene takes far longer than changing the watch.
  await openStage(page, "/studio");
  for (const { slug, parts } of designs.filter((d) => d.byline === "the workshop")) {
    const design = { ...Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.id])), engraving: "" };
    await page.evaluate((d) => {
      (window as unknown as { atelier: { setDesign(design: unknown, immediate: boolean): void } }).atelier.setDesign(
        d,
        true,
      );
    }, design);
    await settle(page);
    const data = await page.evaluate(async () => {
      const { atelier } = window as unknown as { atelier: { snapshot(): Promise<Blob | null> } };
      const blob = await atelier.snapshot();
      return blob ? [...new Uint8Array(await blob.arrayBuffer())] : null;
    });
    if (!data) throw new Error(`No picture of ${slug}`);
    const info = await sharp(Buffer.from(data))
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(resolve(out, `${slug}.jpg`));
    console.log(slug, `${Math.round(info.size / 1024)} KB`);
  }
} finally {
  await browser.close();
}
