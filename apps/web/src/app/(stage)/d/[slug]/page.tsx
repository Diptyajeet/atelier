import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findOption, formatPaise, quote, SLOT_NAMES, SLOTS } from "@atelier/domain";
import { getCatalog } from "@/server/context";
import { openDesign } from "@/server/view";
import { SharedDesign, StudioLink } from "@/stage/SharedDesign";

type Props = PageProps<"/d/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const found = await openDesign(slug);
  if (!found) return { title: "Design not found", robots: { index: false } };
  const { design } = found;
  const picture = {
    url: design.picture ?? `/api/designs/${slug}/card`,
    width: 1200,
    height: 630,
    alt: `The watch ${design.name}`,
  };
  const description = design.byline
    ? `A mechanical watch designed by ${design.byline}.`
    : "A mechanical watch designed in Atelier.";
  return {
    title: design.name,
    description,
    robots: design.visibility === "public" ? undefined : { index: false },
    openGraph: { title: design.name, description, images: [picture], type: "website" },
    twitter: { card: "summary_large_image", images: [picture] },
  };
}

export default async function DesignPage({ params }: Props) {
  const { slug } = await params;
  const found = await openDesign(slug);
  if (!found) notFound();
  const { design, revived } = found;
  const catalog = await getCatalog();
  const name = (slot: (typeof SLOTS)[number]) =>
    findOption(catalog, slot, design.selection[slot])?.name ?? design.selection[slot];
  const price = quote(revived.selection, catalog);
  return (
    <SharedDesign
      slug={slug}
      design={design.selection}
      picture={design.picture ?? `/api/designs/${slug}/card`}
      label={`${design.name}. ${name("metal")} case, ${name("dialColour")} dial, ${name("strap")}.`}
    >
      <h1 className="display text-5xl">{design.name}</h1>
      <p className="mt-2 text-soft">
        {design.mine
          ? {
              private: "Only you can see this.",
              link: "Anyone with the link can see this.",
              public: "Shown in the collection.",
            }[design.visibility]
          : design.byline
            ? `Designed by ${design.byline}`
            : "Shared with you"}
      </p>
      <p className="display tabular mt-6 text-4xl">{formatPaise(price.total)}</p>
      <p className="mt-1 text-sm text-soft">With GST. About {price.days} working days.</p>
      {revived.changes.length ? (
        <p className="mt-3 text-[0.9375rem] text-soft">
          Some of these parts are no longer offered. The price is for the nearest ones, and the studio shows what
          changes.
        </p>
      ) : null}
      <div className="mt-6">
        <StudioLink slug={slug} mine={design.mine} />
      </div>
      <dl className="mt-8 text-[0.9375rem]">
        {SLOTS.map((slot) => (
          <div key={slot} className="flex justify-between gap-6 border-t border-line py-2">
            <dt className="text-soft">{SLOT_NAMES[slot]}</dt>
            <dd className="text-right">{name(slot)}</dd>
          </div>
        ))}
        {design.selection.engraving ? (
          <div className="flex justify-between gap-6 border-t border-line py-2">
            <dt className="text-soft">Engraving</dt>
            <dd className="text-right">{design.selection.engraving}</dd>
          </div>
        ) : null}
      </dl>
    </SharedDesign>
  );
}
