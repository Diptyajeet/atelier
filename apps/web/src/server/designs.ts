import {
  check,
  findOption,
  quote,
  SLOTS,
  smallestRepair,
  type Catalog,
  type Change,
  type Design,
} from "@atelier/domain";
import { and, count, desc, eq, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { randomSlug, requireUser, type Actor } from "./actor.ts";
import { currentCatalog } from "./catalog.ts";
import type { Db } from "./db/index.ts";
import * as t from "./db/schema.ts";
import { AppError, notFound } from "./errors.ts";
import { limit } from "./limit.ts";
import { closeRoomsOf } from "./together.ts";

const choice = z.string().min(1).max(40);
export const selectionInput = z.strictObject({
  ...(Object.fromEntries(SLOTS.map((slot) => [slot, choice])) as Record<(typeof SLOTS)[number], typeof choice>),
  engraving: z.string().max(60),
});
export const nameInput = z.string().trim().min(1, "Give the design a name.").max(60);
export const visibilityInput = z.enum(["private", "link", "public"]);

const PER_GUEST = 20;
const PER_USER = 200;

export interface DesignView {
  slug: string;
  name: string;
  byline: string;
  visibility: "private" | "link" | "public";
  revision: number;
  mine: boolean;
  /** As it was saved, with the catalogue of that time. */
  selection: Design;
  price: number;
  updatedAt: Date;
  picture: string | null;
}

/** The condition for "belongs to this person". Matches nothing for strangers. */
export const mine = (actor: Actor): SQL => {
  if (actor.userId) return eq(t.design.ownerId, actor.userId);
  if (actor.guest) return and(isNull(t.design.ownerId), eq(t.design.guest, actor.guest))!;
  return sql`false`;
};
export const isMine = (actor: Actor, row: { ownerId: string | null; guest: string | null }) =>
  row.ownerId ? row.ownerId === actor.userId : Boolean(row.guest && row.guest === actor.guest);

const who = (actor: Actor) => {
  const key = actor.userId ?? actor.guest;
  if (!key) throw new AppError("invalid", "Cookies are needed to save a design without an account.");
  return key;
};

export function mustBeValid(selection: Design, catalog: Catalog) {
  const problems = check(selection, catalog);
  if (problems.length) throw new AppError("invalid", problems.map((p) => p.message).join(" "), { problems });
}

export async function saveDesign(
  db: Db,
  actor: Actor,
  input: { slug?: string; name: string; selection: Design },
): Promise<{ slug: string; revision: number; created: boolean }> {
  await limit(db, `save:${who(actor)}`, 40, 60);
  const catalog = await currentCatalog(db);
  mustBeValid(input.selection, catalog);
  const { selection } = input;
  const summary = {
    name: input.name,
    metal: selection.metal,
    dialColour: selection.dialColour,
    strap: selection.strap,
    price: quote(selection, catalog).total,
    updatedAt: new Date(),
  };
  return db.transaction(async (tx) => {
    if (input.slug) {
      const [row] = await tx
        .select()
        .from(t.design)
        .where(and(eq(t.design.slug, input.slug), mine(actor)))
        .for("update");
      if (!row) throw notFound("design");
      const [last] = await tx
        .select()
        .from(t.designRevision)
        .where(and(eq(t.designRevision.designId, row.id), eq(t.designRevision.number, row.revision)));
      const same =
        SLOTS.every((s) => last!.selection[s] === selection[s]) && last!.selection.engraving === selection.engraving;
      const revision = same ? row.revision : row.revision + 1;
      if (!same)
        await tx
          .insert(t.designRevision)
          .values({ designId: row.id, number: revision, catalogVersion: catalog.version, selection });
      await tx
        .update(t.design)
        .set({ ...summary, revision })
        .where(eq(t.design.id, row.id));
      return { slug: row.slug, revision, created: false };
    }
    const [total] = await tx.select({ n: count() }).from(t.design).where(mine(actor));
    const most = actor.userId ? PER_USER : PER_GUEST;
    if (total!.n >= most)
      throw new AppError("conflict", `You can keep up to ${most} designs${actor.userId ? "" : " without an account"}.`);
    const [row] = await tx
      .insert(t.design)
      .values({ ...summary, slug: randomSlug(), ownerId: actor.userId, guest: actor.userId ? null : actor.guest })
      .returning();
    await tx
      .insert(t.designRevision)
      .values({ designId: row!.id, number: 1, catalogVersion: catalog.version, selection });
    return { slug: row!.slug, revision: 1, created: true };
  });
}

type Row = typeof t.design.$inferSelect;
const picture = (base: string) =>
  sql<
    string | null
  >`(select ${base}::text || '/' || a.file from asset a where a.design_id = "design"."id" and a.revision = "design"."revision" and a.status = 'ready' order by a.created_at desc limit 1)`;

const read = (db: Db, assets: string) =>
  db
    .select({ row: t.design, selection: t.designRevision.selection, picture: picture(assets) })
    .from(t.design)
    .innerJoin(
      t.designRevision,
      and(eq(t.designRevision.designId, t.design.id), eq(t.designRevision.number, t.design.revision)),
    );

const view =
  (actor: Actor) =>
  (found: { row: Row; selection: Design; picture: string | null }): DesignView => ({
    slug: found.row.slug,
    name: found.row.name,
    byline: found.row.visibility === "public" ? found.row.byline : "",
    visibility: found.row.visibility,
    revision: found.row.revision,
    mine: isMine(actor, found.row),
    // An engraving is personal, so strangers do not see it on a public design.
    selection:
      found.row.visibility === "public" && !isMine(actor, found.row)
        ? { ...found.selection, engraving: "" }
        : found.selection,
    price: found.row.price,
    updatedAt: found.row.updatedAt,
    // Examples made by the workshop have pictures that come with the site.
    picture:
      found.picture ?? (!found.row.ownerId && !found.row.guest ? `/collection-pictures/${found.row.slug}.jpg` : null),
  });

/** Private designs answer exactly like missing ones. */
export async function getDesign(db: Db, actor: Actor, slug: string, assets: string): Promise<DesignView> {
  const [found] = await read(db, assets).where(eq(t.design.slug, slug));
  if (!found || (found.row.visibility === "private" && !isMine(actor, found.row))) throw notFound("design");
  return view(actor)(found);
}

export async function myDesigns(db: Db, actor: Actor, assets: string): Promise<DesignView[]> {
  const rows = await read(db, assets).where(mine(actor)).orderBy(desc(t.design.updatedAt)).limit(PER_USER);
  return rows.map(view(actor));
}

export const collectionInput = z.object({
  metal: choice.optional(),
  dialColour: choice.optional(),
  strap: choice.optional(),
  cursor: z.string().max(120).optional(),
  limit: z.number().int().min(1).max(48).default(24),
});

export async function collection(
  db: Db,
  actor: Actor,
  input: z.output<typeof collectionInput>,
  assets: string,
): Promise<{ designs: DesignView[]; next: string | null }> {
  const where: (SQL | undefined)[] = [eq(t.design.visibility, "public")];
  for (const key of ["metal", "dialColour", "strap"] as const)
    if (input[key]) where.push(eq(t.design[key], input[key]));
  if (input.cursor) {
    const [time, id] = input.cursor.split("_");
    const at = new Date(Number(time));
    if (!id || Number.isNaN(at.getTime())) throw new AppError("invalid", "This page link is damaged.");
    where.push(or(lt(t.design.publishedAt, at), and(eq(t.design.publishedAt, at), lt(t.design.id, id))));
  }
  const rows = await read(db, assets)
    .where(and(...where))
    .orderBy(desc(t.design.publishedAt), desc(t.design.id))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1)?.row;
  return {
    designs: page.map(view(actor)),
    next: rows.length > input.limit && last ? `${last.publishedAt!.getTime()}_${last.id}` : null,
  };
}

export async function changeDesign(
  db: Db,
  actor: Actor,
  input: { slug: string; name?: string; visibility?: "private" | "link" | "public"; byline?: string },
) {
  await limit(db, `save:${who(actor)}`, 40, 60);
  if (input.visibility === "public") {
    // Public work needs an account, so there is someone to ask about it.
    requireUser(actor);
  }
  const [row] = await db
    .update(t.design)
    .set({
      ...(input.name ? { name: input.name } : {}),
      ...(input.byline !== undefined ? { byline: input.byline } : {}),
      ...(input.visibility
        ? {
            visibility: input.visibility,
            publishedAt: input.visibility === "public" ? sql`coalesce(${t.design.publishedAt}, now())` : null,
          }
        : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(t.design.slug, input.slug), mine(actor)))
    .returning();
  if (!row) throw notFound("design");
  return { slug: row.slug, visibility: row.visibility, name: row.name };
}

/** Returns the names of pictures that now have to be deleted from storage. */
export async function removeDesign(db: Db, actor: Actor, slug: string): Promise<string[]> {
  const [row] = await db
    .select({ id: t.design.id })
    .from(t.design)
    .where(and(eq(t.design.slug, slug), mine(actor)));
  if (!row) throw notFound("design");
  const files = await db.select({ file: t.asset.file }).from(t.asset).where(eq(t.asset.designId, row.id));
  await db.transaction(async (tx) => {
    await closeRoomsOf(tx, [row.id]);
    await tx.delete(t.design).where(eq(t.design.id, row.id));
  });
  return files.flatMap((f) => (f.file ? [f.file] : []));
}

/** Moves everything a guest saved or ordered into an account. Running it twice changes nothing. */
export async function claimGuest(db: Db, userId: string, guest: string) {
  await db.transaction(async (tx) => {
    await tx
      .update(t.design)
      .set({ ownerId: userId, guest: null })
      .where(and(eq(t.design.guest, guest), isNull(t.design.ownerId)));
    await tx
      .update(t.order)
      .set({ userId, guest: null })
      .where(and(eq(t.order.guest, guest), isNull(t.order.userId)));
  });
}

export interface Revived {
  selection: Design;
  /** Why the saved design cannot be made as it was. Empty when nothing changed. */
  reasons: string[];
  changes: Change[];
}

/** Brings a design saved under an older catalogue to the current one, and explains every change. */
export function revive(saved: Design, catalog: Catalog): Revived {
  const problems = check(saved, catalog);
  if (!problems.length) return { selection: saved, reasons: [], changes: [] };
  // First take the nearest option the workshop named, then fix what that disturbs.
  const nearest = { ...saved };
  for (const slot of SLOTS) {
    const option = findOption(catalog, slot, saved[slot]);
    if (option?.status === "discontinued" && option.nearest) nearest[slot] = option.nearest;
  }
  const repaired = smallestRepair(nearest, catalog);
  if (!repaired) throw new AppError("conflict", "This design uses parts that can no longer be combined.");
  const changes: Change[] = [];
  for (const slot of [...SLOTS, "engraving"] as const)
    if (saved[slot] !== repaired.design[slot]) changes.push({ slot, from: saved[slot], to: repaired.design[slot] });
  return { selection: repaired.design, reasons: problems.map((p) => p.message), changes };
}
