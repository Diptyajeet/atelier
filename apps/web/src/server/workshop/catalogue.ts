import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { publishProblems, SLOTS, type Catalog, type Rule } from "@atelier/domain";
import { z } from "zod";
import { requireAction, type Actor } from "../actor.ts";
import { currentCatalog, readCatalog, writeCatalog, writeContents } from "../catalog.ts";
import type { Db } from "../db/index.ts";
import * as t from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { audit } from "./audit.ts";

const slot = z.enum(SLOTS);
const id = z.string().regex(/^[a-z0-9-]{1,40}$/, "Use small letters, digits and hyphens.");
const paise = z.number().int().min(0).max(1_000_000_000);
const days = z.number().int().min(0).max(365);
const text = z.string().trim().min(1).max(200);
const when = z
  .array(z.strictObject({ slot, in: z.array(id).min(1).max(30) }))
  .min(1)
  .max(4);
const rule = z.discriminatedUnion("kind", [
  z.strictObject({ id, when, kind: z.literal("requires"), slot, allowed: z.array(id).min(1).max(30), reason: text }),
  z.strictObject({ id, when, kind: z.literal("excludes"), slot, blocked: z.array(id).min(1).max(30), reason: text }),
  z.strictObject({
    id,
    when,
    kind: z.literal("limit"),
    field: z.literal("engraving"),
    max: z.number().int().min(0).max(60),
    reason: text,
  }),
  z.strictObject({
    id,
    when,
    kind: z.literal("price"),
    amount: z.number().int().min(-100_000_000).max(100_000_000),
    label: text,
  }),
]);
export const draftInput = z.object({
  basePrice: paise,
  baseDays: days,
  engravingPrice: paise,
  options: z
    .array(
      z.strictObject({
        id,
        slot,
        name: text.max(60),
        description: text,
        price: paise,
        days,
        status: z.enum(["active", "discontinued"]),
        nearest: id.optional(),
        swatch: z
          .string()
          .regex(/^#[0-9a-f]{6}$/i)
          .optional(),
      }),
    )
    .max(200),
  rules: z.array(rule).max(100),
});

const contents = ({ version: _, ...rest }: Catalog) => rest;
/** Changes when anything in a draft does. Whoever saves or publishes must have seen the newest one. */
const stampOf = (c: Catalog) =>
  createHash("sha256")
    .update(JSON.stringify(contents(c)))
    .digest("hex")
    .slice(0, 16);

async function draftOf(db: Db, lock = false): Promise<Catalog | null> {
  const query = db
    .select({ id: t.catalogVersion.id })
    .from(t.catalogVersion)
    .where(eq(t.catalogVersion.status, "draft"));
  const [row] = lock ? await query.for("update") : await query;
  return row ? readCatalog(db, row.id) : null;
}

export async function readCatalogue(db: Db, actor: Actor) {
  requireAction(actor, "workshop.view");
  const live = await currentCatalog(db);
  const draft = await draftOf(db);
  const versions = await db
    .select({ id: t.catalogVersion.id, note: t.catalogVersion.note, publishedAt: t.catalogVersion.publishedAt })
    .from(t.catalogVersion)
    .where(eq(t.catalogVersion.status, "published"))
    .orderBy(desc(t.catalogVersion.id))
    .limit(10);
  return {
    live,
    draft,
    stamp: draft ? stampOf(draft) : null,
    problems: draft ? publishProblems(draft) : [],
    changes: draft ? difference(live, draft) : [],
    versions,
  };
}

export async function startDraft(db: Db, actor: Actor) {
  requireAction(actor, "catalog.edit");
  await db.transaction(async (tx) => {
    if (await draftOf(tx)) throw new AppError("conflict", "There is already a draft. Reload to see it.");
    const version = await writeCatalog(tx, contents(await currentCatalog(tx)), {
      status: "draft",
      createdBy: actor.userId!,
    });
    await audit(tx, actor, "catalog.draft", `Version ${version}`);
  });
}

export async function saveDraft(db: Db, actor: Actor, input: { stamp: string; catalog: z.output<typeof draftInput> }) {
  requireAction(actor, "catalog.edit");
  return db.transaction(async (tx) => {
    const draft = await draftOf(tx, true);
    if (!draft || stampOf(draft) !== input.stamp)
      throw new AppError(
        "conflict",
        "Someone else changed this draft. Reload to see their changes, then make yours again.",
      );
    // The 3D model only knows the parts it was built with, so parts are changed or discontinued, never invented.
    const key = (o: { slot: string; id: string }) => `${o.slot}/${o.id}`;
    const known = new Set(draft.options.map(key));
    if (input.catalog.options.length !== known.size || !input.catalog.options.every((o) => known.delete(key(o))))
      throw new AppError("invalid", "Parts can be changed or discontinued, but not added or removed.");
    if (new Set(input.catalog.rules.map((r) => r.id)).size !== input.catalog.rules.length)
      throw new AppError("invalid", "Two rules have the same name.");
    const { basePrice, baseDays, engravingPrice } = input.catalog;
    await tx
      .update(t.catalogVersion)
      .set({ basePrice, baseDays, engravingPrice })
      .where(eq(t.catalogVersion.id, draft.version));
    await writeContents(tx, draft.version, input.catalog as Omit<Catalog, "version">);
    const saved = (await readCatalog(tx, draft.version))!;
    await audit(tx, actor, "catalog.edit", `Version ${draft.version}`, { changes: difference(draft, saved) });
    return { stamp: stampOf(saved), problems: publishProblems(saved) };
  });
}

export async function publishDraft(db: Db, actor: Actor, input: { stamp: string; note: string }) {
  requireAction(actor, "catalog.publish");
  return db.transaction(async (tx) => {
    const draft = await draftOf(tx, true);
    if (!draft || stampOf(draft) !== input.stamp)
      throw new AppError("conflict", "The draft changed since you looked at it. Reload and check it again.");
    const problems = publishProblems(draft);
    if (problems.length) throw new AppError("invalid", problems.join(" "), { problems });
    const changes = difference(await currentCatalog(tx), draft);
    await tx
      .update(t.catalogVersion)
      .set({ status: "published", publishedAt: new Date(), note: input.note })
      .where(eq(t.catalogVersion.id, draft.version));
    await audit(tx, actor, "catalog.publish", `Version ${draft.version}`, { note: input.note, changes });
    return { version: draft.version };
  });
}

export async function dropDraft(db: Db, actor: Actor) {
  requireAction(actor, "catalog.edit");
  await db.transaction(async (tx) => {
    const draft = await draftOf(tx, true);
    if (!draft) return;
    await tx.delete(t.catalogVersion).where(eq(t.catalogVersion.id, draft.version));
    await audit(tx, actor, "catalog.discard", `Version ${draft.version}`);
  });
}

/** What changed between two catalogues, in short lines for people. */
export function difference(a: Omit<Catalog, "version">, b: Omit<Catalog, "version">): string[] {
  const out: string[] = [];
  for (const key of ["basePrice", "baseDays", "engravingPrice"] as const)
    if (a[key] !== b[key]) out.push(`${key}: ${a[key]} → ${b[key]}`);
  for (const next of b.options) {
    const before = a.options.find((o) => o.slot === next.slot && o.id === next.id);
    for (const key of ["name", "description", "price", "days", "status", "nearest"] as const)
      if (before?.[key] !== next[key])
        out.push(`${next.slot}/${next.id} ${key}: ${before?.[key] ?? "none"} → ${next[key] ?? "none"}`);
  }
  const rules = (c: typeof a) => new Map(c.rules.map((r: Rule) => [r.id, JSON.stringify(r)]));
  const [ra, rb] = [rules(a), rules(b)];
  for (const [name, body] of rb)
    if (ra.get(name) !== body) out.push(`rule ${name} ${ra.has(name) ? "changed" : "added"}`);
  for (const name of ra.keys()) if (!rb.has(name)) out.push(`rule ${name} removed`);
  return out;
}
