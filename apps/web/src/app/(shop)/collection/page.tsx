import type { Metadata } from "next";
import Link from "next/link";
import { ViewTransition } from "react";
import { activeOptions, findOption, formatPaise, type SlotId } from "@atelier/domain";
import { getActor, getCatalog } from "@/server/context";
import { getDb } from "@/server/db";
import { collection, collectionInput } from "@/server/designs";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { DesignPicture } from "@/shop/DesignPicture";
import { Filters } from "@/shop/Filters";

export const metadata: Metadata = {
  title: "Collection",
  description: "Watches designed by visitors and by the workshop. Start your own from any of them.",
};

const KEYS = ["metal", "dialColour", "strap"] as const satisfies SlotId[];

export default async function CollectionPage({ searchParams }: PageProps<"/collection">) {
  const query = await searchParams;
  const parsed = collectionInput.safeParse({ ...query, limit: 12 });
  const input = parsed.success ? parsed.data : collectionInput.parse({ limit: 12 });
  const [db, actor, catalog] = await Promise.all([getDb(), getActor(), getCatalog()]);
  const page = await collection(db, actor, input, env().ASSET_URL).catch((error: unknown) => {
    if (error instanceof AppError) return { designs: [], next: null };
    throw error;
  });
  const chosen = Object.fromEntries(KEYS.map((k) => [k, input[k] ?? ""])) as Record<(typeof KEYS)[number], string>;
  const filtered = KEYS.some((k) => chosen[k]);
  const more = new URLSearchParams(Object.entries(chosen).filter(([, v]) => v));
  if (page.next) more.set("cursor", page.next);
  // The newest design leads the first page.
  const lead = !filtered && !input.cursor && page.designs.length > 5;
  const label = (slot: SlotId, id: string) => findOption(catalog, slot, id)?.name ?? id;

  return (
    <>
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <h1 className="display text-6xl md:text-8xl">Collection</h1>
        <Filters
          chosen={chosen}
          options={KEYS.map((slot) => ({
            slot,
            choices: activeOptions(catalog, slot).map((o) => ({ id: o.id, name: o.name })),
          }))}
        />
      </div>
      {page.designs.length ? (
        <ul className="mt-10 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {page.designs.map((d, i) => (
            <li key={d.slug} className={lead && i === 0 ? "sm:col-span-2 lg:row-span-2" : undefined}>
              <Link href={`/d/${d.slug}`} className="group block">
                <ViewTransition name={`watch-${d.slug}`} share="watch" default="none">
                  <DesignPicture slug={d.slug} picture={d.picture} selection={d.selection} eager={i < 3} />
                </ViewTransition>
                <span className="mt-3 flex items-baseline justify-between gap-4">
                  <span className="display text-[1.75rem] decoration-1 underline-offset-4 group-hover:underline">
                    {d.name}
                  </span>
                  <span className="tabular text-[0.9375rem]">{formatPaise(d.price)}</span>
                </span>
                <span className="mt-1 block text-[0.9375rem] text-soft">
                  {label("metal", d.selection.metal)}, {label("dialColour", d.selection.dialColour).toLowerCase()} dial
                  {d.byline ? `. By ${d.byline}` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-16 max-w-[46ch]">
          <p className="display text-3xl">No design matches</p>
          <p className="mt-3 text-soft">Nobody has shared a watch like this yet. Yours could be the first.</p>
          <p className="mt-6 flex gap-2">
            <Link href="/studio" className="btn btn-solid">
              Open the studio
            </Link>
            {filtered || input.cursor ? (
              <Link href="/collection" className="btn">
                Show all
              </Link>
            ) : null}
          </p>
        </div>
      )}
      {page.next ? (
        <p className="mt-14">
          <Link href={`/collection?${more}`} className="btn">
            Older designs
          </Link>
        </p>
      ) : null}
    </>
  );
}
