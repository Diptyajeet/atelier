/** Renders three sample drawings side by side. */
import { drawWatch } from "../src/drawing.ts";
import { DEFAULT_DESIGN } from "@atelier/domain";
import sharp from "sharp";
const a = { ...DEFAULT_DESIGN };
const b = {
  ...a,
  dialColour: "ivory",
  dialTexture: "enamel",
  markers: "printed",
  hands: "leaf",
  metal: "rose",
  strap: "black",
};
const c = {
  ...a,
  dialColour: "slate",
  dialTexture: "guilloche",
  markers: "wedge",
  hands: "baton",
  strap: "links",
  bezel: "coin",
  buckle: "folding",
};
const buf = await Promise.all(
  [a, b, c].map((d) =>
    sharp(Buffer.from(drawWatch(d)), { density: 300 })
      .resize(500, 580)
      .png()
      .toBuffer(),
  ),
);
await sharp({ create: { width: 1500, height: 580, channels: 3, background: "#cfc8bb" } })
  .composite(buf.map((input, i) => ({ input, left: i * 500, top: 0 })))
  .png()
  .toFile("../../.data/drawing.png");
