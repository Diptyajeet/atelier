import { FIRST_CATALOG, type Catalog, type Option, type SlotId } from "@atelier/domain";
import { and, asc, desc, eq } from "drizzle-orm";
import type { Db } from "./db/index.ts";
import * as t from "./db/schema.ts";

/** Published versions never change, so they can stay in memory. */
const kept = new Map<string, Catalog>();
const owner = new WeakMap<object, string>();
let next = 0;
const keyOf = (db: Db, version: number) => {
  if (!owner.has(db)) owner.set(db, `db${next++}`);
  return `${owner.get(db)}:${version}`;
};

export async function writeCatalog(
  tx: Db,
  catalog: Omit<Catalog, "version">,
  meta: { status: "draft" | "published"; note?: string; createdBy?: string },
): Promise<number> {
  const [row] = await tx
    .insert(t.catalogVersion)
    .values({
      status: meta.status,
      note: meta.note ?? "",
      createdBy: meta.createdBy,
      basePrice: catalog.basePrice,
      baseDays: catalog.baseDays,
      engravingPrice: catalog.engravingPrice,
      publishedAt: meta.status === "published" ? new Date() : null,
    })
    .returning({ id: t.catalogVersion.id });
  await writeContents(tx, row!.id, catalog);
  return row!.id;
}

export async function writeContents(tx: Db, version: number, catalog: Omit<Catalog, "version">) {
  await tx.delete(t.partOption).where(eq(t.partOption.version, version));
  await tx.delete(t.rule).where(eq(t.rule.version, version));
  await tx.insert(t.partOption).values(
    catalog.options.map((o, position) => ({
      ...o,
      version,
      position,
      nearest: o.nearest ?? null,
      swatch: o.swatch ?? null,
    })),
  );
  if (catalog.rules.length)
    await tx.insert(t.rule).values(catalog.rules.map((body, position) => ({ version, id: body.id, position, body })));
}

export async function readCatalog(db: Db, version: number): Promise<Catalog | null> {
  const key = keyOf(db, version);
  const found = kept.get(key);
  if (found) return found;
  const [head] = await db.select().from(t.catalogVersion).where(eq(t.catalogVersion.id, version));
  if (!head) return null;
  const options = await db
    .select()
    .from(t.partOption)
    .where(eq(t.partOption.version, version))
    .orderBy(asc(t.partOption.position));
  const rules = await db.select().from(t.rule).where(eq(t.rule.version, version)).orderBy(asc(t.rule.position));
  const catalog: Catalog = {
    version,
    basePrice: head.basePrice,
    baseDays: head.baseDays,
    engravingPrice: head.engravingPrice,
    options: options.map((o): Option => ({
      id: o.id,
      slot: o.slot as SlotId,
      name: o.name,
      description: o.description,
      price: o.price,
      days: o.days,
      status: o.status,
      ...(o.nearest ? { nearest: o.nearest } : {}),
      ...(o.swatch ? { swatch: o.swatch } : {}),
    })),
    rules: rules.map((r) => r.body),
  };
  if (head.status === "published") kept.set(key, catalog);
  return catalog;
}

export async function currentCatalog(db: Db): Promise<Catalog> {
  const [head] = await db
    .select({ id: t.catalogVersion.id })
    .from(t.catalogVersion)
    .where(and(eq(t.catalogVersion.status, "published")))
    .orderBy(desc(t.catalogVersion.publishedAt), desc(t.catalogVersion.id))
    .limit(1);
  const catalog = head && (await readCatalog(db, head.id));
  return catalog || FIRST_CATALOG;
}
