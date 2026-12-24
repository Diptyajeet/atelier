import { DEFAULT_DESIGN, FIRST_CATALOG, isValid, quote, SLOTS, SLOT_NAMES, type Design } from "@atelier/domain";
import { count } from "drizzle-orm";
import { seedOrders } from "./sample-orders.ts";
import type { Db } from "./index.ts";
import { writeCatalog } from "../catalog.ts";
import * as t from "./schema.ts";

/** Designs made by the workshop, so the collection is not empty at the start. */
const EXAMPLES: { slug: string; name: string; change: Partial<Design> }[] = [
  { slug: "harbour", name: "Harbour", change: {} },
  {
    slug: "almanac",
    name: "Almanac",
    change: {
      dialColour: "ivory",
      dialTexture: "enamel",
      markers: "printed",
      hands: "leaf",
      strap: "black",
      finish: "polished",
      movement: "a1",
    },
  },
  {
    slug: "slipway",
    name: "Slipway",
    change: {
      dialColour: "slate",
      dialTexture: "grain",
      strap: "links",
      buckle: "folding",
      hands: "baton",
      finish: "brushed",
      size: "41",
    },
  },
  {
    slug: "orchard",
    name: "Orchard",
    change: { metal: "bronze", dialColour: "moss", strap: "olive", hands: "leaf", markers: "wedge", finish: "brushed" },
  },
  {
    slug: "vesper",
    name: "Vesper",
    change: {
      metal: "rose",
      dialColour: "oxblood",
      markers: "roman",
      strap: "black",
      hands: "dauphine",
      buckle: "folding",
    },
  },
  {
    slug: "tidemark",
    name: "Tidemark",
    change: { dialTexture: "guilloche", markers: "wedge", strap: "navy", bezel: "coin", hands: "leaf" },
  },
  {
    slug: "kiln",
    name: "Kiln",
    change: {
      metal: "bronze",
      dialColour: "copper",
      dialTexture: "grain",
      markers: "baton",
      strap: "tan",
      movement: "a1",
      bezel: "stepped",
    },
  },
  {
    slug: "graphite",
    name: "Graphite",
    change: {
      metal: "titanium",
      dialColour: "slate",
      finish: "brushed",
      strap: "black",
      hands: "baton",
      markers: "printed",
      movement: "a1",
      size: "41",
    },
  },
  {
    slug: "first-light",
    name: "First light",
    change: {
      metal: "rose",
      dialColour: "ivory",
      dialTexture: "guilloche",
      markers: "baton",
      strap: "tan",
      crystal: "box",
      hands: "leaf",
    },
  },
  {
    slug: "observatory",
    name: "Observatory",
    change: {
      dialColour: "ivory",
      dialTexture: "grain",
      markers: "roman",
      hands: "dauphine",
      strap: "navy",
      crystal: "flat",
      bezel: "stepped",
    },
  },
  {
    slug: "fernway",
    name: "Fernway",
    change: { dialColour: "moss", dialTexture: "sunray", strap: "links", buckle: "folding", bezel: "coin", size: "41" },
  },
  {
    slug: "clay",
    name: "Clay",
    change: {
      metal: "titanium",
      dialColour: "oxblood",
      dialTexture: "grain",
      finish: "duo",
      strap: "olive",
      markers: "wedge",
      hands: "baton",
    },
  },
];

export const STAFF = [
  { id: "staff-owner", name: "Demo owner", email: "owner@atelier.test", role: "owner" },
  { id: "staff-manager", name: "Demo manager", email: "manager@atelier.test", role: "manager" },
  { id: "staff-maker", name: "Demo maker", email: "maker@atelier.test", role: "maker" },
  { id: "staff-viewer", name: "Demo viewer", email: "viewer@atelier.test", role: "viewer" },
] as const;

/** A few parts start low, so the warning can be seen. */
const LOW: Record<string, number> = { "metal/rose": 5, "dialTexture/enamel": 4 };

/** Fills an empty database. Safe to run again: it does nothing when a catalogue exists. */
export async function seed(db: Db, options: { people: boolean }) {
  const [found] = await db.select({ n: count() }).from(t.catalogVersion);
  if (found!.n > 0) return;
  await db.transaction(async (tx) => {
    await tx.insert(t.part).values(SLOTS.map((id, position) => ({ id, name: SLOT_NAMES[id], position })));
    const version = await writeCatalog(tx, { ...FIRST_CATALOG }, { status: "published", note: "First catalogue" });
    await tx.insert(t.stockItem).values(
      FIRST_CATALOG.options.map((o, i) => ({
        slot: o.slot,
        option: o.id,
        onHand: 24 + ((i * 7) % 30),
        lowAt: 6,
        ...(LOW[`${o.slot}/${o.id}`] ? { onHand: LOW[`${o.slot}/${o.id}`]! } : {}),
      })),
    );
    const year = new Date().getUTCFullYear();
    await tx.insert(t.coupon).values([
      {
        code: "BENCH10",
        kind: "percent",
        value: 1000,
        cap: 2_500_000,
        minimum: 0,
        startsAt: new Date(Date.UTC(year - 1, 0, 1)),
        endsAt: new Date(Date.UTC(year + 3, 0, 1)),
      },
      {
        code: "FIRST5000",
        kind: "amount",
        value: 500_000,
        minimum: 10_000_000,
        maxUses: 200,
        startsAt: new Date(Date.UTC(year - 1, 0, 1)),
        endsAt: new Date(Date.UTC(year + 3, 0, 1)),
      },
      {
        code: "LASTYEAR",
        kind: "percent",
        value: 2000,
        startsAt: new Date(Date.UTC(year - 2, 0, 1)),
        endsAt: new Date(Date.UTC(year - 1, 0, 1)),
      },
    ]);
    for (const [i, example] of EXAMPLES.entries()) {
      const selection = { ...DEFAULT_DESIGN, ...example.change };
      if (!isValid(selection, FIRST_CATALOG)) throw new Error(`Example ${example.name} breaks a rule`);
      const when = new Date(Date.now() - (i + 1) * 36 * 3600_000);
      const [row] = await tx
        .insert(t.design)
        .values({
          slug: example.slug,
          name: example.name,
          visibility: "public",
          byline: "the workshop",
          metal: selection.metal,
          dialColour: selection.dialColour,
          strap: selection.strap,
          price: quote(selection, FIRST_CATALOG).total,
          publishedAt: when,
          createdAt: when,
          updatedAt: when,
        })
        .returning();
      await tx.insert(t.designRevision).values({ designId: row!.id, number: 1, catalogVersion: version, selection });
    }
    if (options.people) await seedOrders(tx, version);
    if (options.people) await tx.insert(t.user).values(STAFF.map((s) => ({ ...s, emailVerified: true })));
  });
}
