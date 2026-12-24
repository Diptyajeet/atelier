/** Joins pictures into one contact sheet: tsx lab/sheet.ts out.png columns a.png b.png ... */
import sharp from "sharp";
const [out, columns, ...files] = process.argv.slice(2) as [string, string, ...string[]];
const meta = await sharp(files[0]!).metadata();
const [w, h] = [meta.width!, meta.height!];
const n = Number(columns);
await sharp({ create: { width: w * n, height: h * Math.ceil(files.length / n), channels: 3, background: "#000" } })
  .composite(files.map((input, i) => ({ input, left: (i % n) * w, top: Math.floor(i / n) * h })))
  .png()
  .toFile(out);
