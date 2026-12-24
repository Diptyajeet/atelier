import { getDb } from "@/server/db";
import { hearNews } from "@/server/orders/news";
import { providerById } from "@/server/payments";
import { drainSoon } from "@/server/work";

/** The signature covers the exact bytes, so the body is read as text before anything looks inside. */
export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  if (Number(request.headers.get("content-length")) > 100_000) return new Response(null, { status: 413 });
  const db = await getDb();
  const provider = providerById(db, (await params).provider);
  if (!provider) return new Response(null, { status: 404 });
  const raw = await request.text();
  const news = await provider.read(raw, request.headers).catch(() => null);
  if (!news) return new Response("Wrong signature", { status: 401 });
  if (news === "skip") return Response.json({ result: "skipped" });
  const result = await hearNews(db, provider.id, news);
  drainSoon();
  // A payment that is not known yet may still be on its way into the database. The provider should try again.
  return Response.json({ result }, { status: 200 });
}
