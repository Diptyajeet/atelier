import { nobody } from "@/server/actor";
import { currentCatalog } from "@/server/catalog";
import { getDb } from "@/server/db";
import { collection, collectionInput } from "@/server/designs";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { answer, toPublic } from "@/server/public-api";

export const GET = (request: Request) =>
  answer(async () => {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const input = collectionInput.safeParse({ ...query, ...(query.limit ? { limit: Number(query.limit) } : {}) });
    if (!input.success)
      throw new AppError("invalid", input.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(". "));
    const db = await getDb();
    const page = await collection(db, nobody, input.data, env().ASSET_URL);
    const catalog = await currentCatalog(db);
    return Response.json(
      { designs: page.designs.map((d) => toPublic(d, catalog)), next: page.next },
      {
        headers: {
          "cache-control": "public, max-age=30, stale-while-revalidate=300",
          "access-control-allow-origin": "*",
        },
      },
    );
  });
