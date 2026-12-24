import type { Metadata } from "next";
import { openDesign } from "@/server/view";
import { Studio } from "@/studio/Studio";
import type { Start } from "@/studio/Arrival";

export const metadata: Metadata = {
  title: "Studio",
  description: "Choose the case, dial, hands, movement and strap of your watch, and see the price as you go.",
};

export default async function StudioPage({ searchParams }: PageProps<"/studio">) {
  const { design, from } = await searchParams;
  const slug = typeof design === "string" ? design : typeof from === "string" ? from : null;
  if (!slug) return <Studio alone />;
  const found = await openDesign(slug);
  const start: Start = found
    ? {
        key: `${slug}-${typeof design}`,
        name: found.design.name,
        design: found.revived.selection,
        reasons: found.revived.reasons,
        changes: found.revived.changes,
        // Only the owner continues the same design. Everyone else gets a copy.
        saved:
          typeof design === "string" && found.design.mine
            ? {
                slug,
                name: found.design.name,
                visibility: found.design.visibility,
                byline: found.design.byline,
                design: found.design.selection,
              }
            : null,
      }
    : { key: slug, missing: true };
  return <Studio alone start={start} />;
}
