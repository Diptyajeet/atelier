import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Actor } from "./actor.ts";
import type { Db } from "./db/index.ts";
import * as t from "./db/schema.ts";
import { getDesign } from "./designs.ts";
import { AppError, notFound } from "./errors.ts";
import { limit } from "./limit.ts";
import type { ObjectStore } from "./storage.ts";

export const MAX_BYTES = 1_500_000;
export const uploadInput = z.object({
  slug: z.string().max(40),
  type: z.enum(["image/jpeg", "image/webp", "image/png"]),
  size: z.number().int().min(100).max(MAX_BYTES, "The picture is too large."),
});
const name = () => randomBytes(16).toString("hex");

export async function startUpload(db: Db, store: ObjectStore, actor: Actor, input: z.output<typeof uploadInput>) {
  await limit(db, `upload:${actor.userId ?? actor.guest ?? "none"}`, 20, 600);
  const design = await getDesign(db, actor, input.slug, "");
  if (!design.mine) throw notFound("design");
  const [row] = await db.select({ id: t.design.id }).from(t.design).where(eq(t.design.slug, input.slug));
  const [asset] = await db
    .insert(t.asset)
    .values({ designId: row!.id, revision: design.revision, upload: name() })
    .returning();
  return { id: asset!.id, url: await store.uploadLink(asset!.upload, input.type, input.size) };
}

/** What the file really is, read from its first bytes. */
export function sniff(b: Uint8Array): "jpeg" | "png" | "webp" | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a) return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

/** Checks an upload and draws it again from its pixels, which drops anything hidden in the file. */
export async function finishUpload(db: Db, store: ObjectStore, actor: Actor, id: string) {
  const [found] = await db
    .select({ asset: t.asset, design: t.design })
    .from(t.asset)
    .innerJoin(t.design, eq(t.design.id, t.asset.designId))
    .where(and(eq(t.asset.id, id), eq(t.asset.status, "pending")));
  const owns =
    found &&
    (found.design.ownerId
      ? found.design.ownerId === actor.userId
      : found.design.guest && found.design.guest === actor.guest);
  if (!found || !owns) throw notFound("picture");
  const bytes = await store.readIncoming(found.asset.upload);
  if (!bytes) throw new AppError("invalid", "The picture did not arrive.");
  const refuse = async (message: string): Promise<never> => {
    await db.update(t.asset).set({ status: "refused" }).where(eq(t.asset.id, id));
    await store.dropIncoming(found.asset.upload);
    throw new AppError("invalid", message);
  };
  const kind = sniff(bytes);
  if (!kind || bytes.length > MAX_BYTES) return refuse("This file is not a picture that can be used.");
  const { default: sharp } = await import("sharp");
  let picture: Buffer;
  try {
    const image = sharp(bytes, { limitInputPixels: 6_000_000, failOn: "warning" });
    const { format } = await image.metadata();
    if (format !== kind) return await refuse("This file is not a picture that can be used.");
    picture = await image.resize(1200, 630, { fit: "cover" }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  } catch (error) {
    if (error instanceof AppError) throw error;
    return refuse("This picture is damaged.");
  }
  const file = `${name()}.jpg`;
  await store.publish(file, picture, "image/jpeg");
  await db.update(t.asset).set({ status: "ready", file }).where(eq(t.asset.id, id));
  await store.dropIncoming(found.asset.upload);
  return { file };
}
