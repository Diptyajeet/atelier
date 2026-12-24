import { getDb } from "@/server/db";
import { edgeCall, refused } from "@/server/edge-call";
import { reconcile } from "@/server/orders/reconcile";
import { drainNow } from "@/server/work";

/** Called by the edge when work is due, and with `check` every half hour to compare orders, payments and stock. */
export async function POST(request: Request) {
  const body = (await edgeCall(request)) as { check?: boolean } | null;
  if (!body) return refused();
  const findings = body.check ? await reconcile(await getDb()) : [];
  for (const f of findings) console.warn(`Check: ${f.order}: ${f.problem}${f.repaired ? " (repaired)" : ""}`);
  await drainNow();
  return Response.json({ ok: true, findings: findings.length });
}
