import { drawWatch } from "@atelier/watch/drawing";
import sharp from "sharp";
import { actorFor } from "@/server/auth";
import { getDb } from "@/server/db";
import { getDesign } from "@/server/designs";
import { answer } from "@/server/public-api";

/** A drawing for designs whose browser never sent a picture. */
export const GET = (request: Request, { params }: { params: Promise<{ slug: string }> }) =>
  answer(async () => {
    const db = await getDb();
    const design = await getDesign(db, await actorFor(db, request.headers), (await params).slug, "");
    const watch = await sharp(Buffer.from(drawWatch(design.selection, { id: "card" })), { density: 200 })
      .resize({ height: 560, width: 1100, fit: "inside" })
      .png()
      .toBuffer();
    const picture = await sharp({ create: { width: 1200, height: 630, channels: 3, background: "#171412" } })
      .composite([{ input: watch, gravity: "centre" }])
      .jpeg({ quality: 86 })
      .toBuffer();
    const cache = design.visibility === "private" ? "private, no-store" : "public, max-age=300";
    return new Response(new Uint8Array(picture), { headers: { "content-type": "image/jpeg", "cache-control": cache } });
  });
