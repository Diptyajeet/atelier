import "server-only";
import { cache } from "react";
import { getActor, getCatalog } from "./context.ts";
import { getDb } from "./db/index.ts";
import { getDesign, revive } from "./designs.ts";
import { env } from "./env.ts";
import { AppError } from "./errors.ts";

/** A design together with what the current catalogue makes of it, or null when it cannot be shown. */
export const openDesign = cache(async (slug: string) => {
  try {
    const design = await getDesign(await getDb(), await getActor(), slug, env().ASSET_URL);
    return { design, revived: revive(design.selection, await getCatalog()) };
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") return null;
    throw error;
  }
});
