import { desc, lt } from "drizzle-orm";
import { requireAction, type Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";

/** Written in the transaction of the change itself, so neither can exist without the other. */
export async function audit(
  tx: Db,
  actor: Actor,
  action: string,
  subject: string,
  detail: Record<string, unknown> = {},
) {
  await tx
    .insert(t.auditLog)
    .values({ actorId: actor.userId, actor: actor.name ?? "Unknown", action, subject, detail });
}

export async function readAudit(db: Db, actor: Actor, before?: number) {
  requireAction(actor, "audit.view");
  const rows = await db
    .select()
    .from(t.auditLog)
    .where(before ? lt(t.auditLog.id, before) : undefined)
    .orderBy(desc(t.auditLog.id))
    .limit(51);
  return { entries: rows.slice(0, 50), next: rows.length > 50 ? rows[49]!.id : null };
}
