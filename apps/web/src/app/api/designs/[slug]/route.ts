import { nobody } from "@/server/actor";
import { currentCatalog } from "@/server/catalog";
import { getDb } from "@/server/db";
import { getDesign } from "@/server/designs";
import { env } from "@/server/env";
import { notFound } from "@/server/errors";
import { answer, toPublic } from "@/server/public-api";

export const GET = (_: Request, { params }: { params: Promise<{ slug: string }> }) =>
  answer(async () => {
    const db = await getDb();
    const design = await getDesign(db, nobody, (await params).slug, env().ASSET_URL);
    // A link design is for people who were given the link, not for programs that list designs.
    if (design.visibility !== "public") throw notFound("design");
    return Response.json(toPublic(design, await currentCatalog(db)), {
      headers: { "cache-control": "public, max-age=30", "access-control-allow-origin": "*" },
    });
  });
