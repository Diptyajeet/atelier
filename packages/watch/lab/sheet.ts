/** Joins pictures into one contact sheet: tsx lab/sheet.ts out.png columns 900x700 a.png b.png ... */
import sharp from "sharp";

const [out, columns, tile, ...files] = process.argv.slice(2) as [string, string, string, ...string[]];
const [w, h] = tile.split("x").map(Number) as [number, number];
const n = Number(columns);
const tiles = await Promise.all(
  files.map((f) => sharp(f).resize(w, h, { fit: "contain", background: "#000" }).toBuffer()),
);
await sharp({ create: { width: w * n, height: h * Math.ceil(files.length / n), channels: 3, background: "#000" } })
  .composite(tiles.map((input, i) => ({ input, left: (i % n) * w, top: Math.floor(i / n) * h })))
  .png()
  .toFile(out);
