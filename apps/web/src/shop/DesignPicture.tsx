import { drawWatch } from "@atelier/watch/drawing";
import type { Design } from "@atelier/domain";

/** The saved picture, or a drawing when the browser of the owner never sent one. */
export function DesignPicture({
  slug,
  picture,
  selection,
  eager,
}: {
  slug: string;
  picture: string | null;
  selection: Design;
  eager?: boolean;
}) {
  if (picture)
    return (
      <img
        src={picture}
        alt=""
        width={1200}
        height={630}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="aspect-[1200/760] w-full bg-raised object-cover"
      />
    );
  return (
    <span
      aria-hidden
      className="flex aspect-[1200/760] w-full items-center justify-center bg-raised py-5 [&>svg]:h-full [&>svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: drawWatch(selection, { id: `pic-${slug}` }) }}
    />
  );
}
