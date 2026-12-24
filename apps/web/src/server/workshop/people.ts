import { asc, eq, ne } from "drizzle-orm";
import type { Role } from "@atelier/domain";
import { requireAction, type Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { audit } from "./audit.ts";

export async function staff(db: Db, actor: Actor) {
  requireAction(actor, "role.assign");
  return db
    .select({
      id: t.user.id,
      name: t.user.name,
      email: t.user.email,
      role: t.user.role,
      twoFactor: t.user.twoFactorEnabled,
    })
    .from(t.user)
    .where(ne(t.user.role, "customer"))
    .orderBy(asc(t.user.email));
}

/** Gives or takes a role. The person must have signed in once, so the address is known to be theirs. */
export async function setRole(db: Db, actor: Actor, input: { email: string; role: Role }) {
  requireAction(actor, "role.assign");
  await db.transaction(async (tx) => {
    // All owners are locked, so two owners cannot remove each other at the same moment.
    const owners = await tx
      .select({ id: t.user.id })
      .from(t.user)
      .where(eq(t.user.role, "owner"))
      .orderBy(asc(t.user.id))
      .for("update");
    const [person] = await tx.select().from(t.user).where(eq(t.user.email, input.email)).for("update");
    if (!person?.emailVerified)
      throw new AppError("invalid", "Nobody with this address has signed in yet. Ask them to sign in once first.");
    if (person.role === input.role) return;
    if (person.role === "owner" && owners.length < 2)
      throw new AppError("conflict", "The workshop needs at least one owner.");
    await tx.update(t.user).set({ role: input.role, updatedAt: new Date() }).where(eq(t.user.id, person.id));
    // Someone who loses rights also loses the second step they passed with them.
    await tx.update(t.session).set({ secondFactorAt: null }).where(eq(t.session.userId, person.id));
    await audit(tx, actor, "role.assign", person.name || person.id, { from: person.role, to: input.role });
  });
}
