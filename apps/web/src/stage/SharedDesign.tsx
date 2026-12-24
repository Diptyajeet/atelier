"use client";

import Link from "next/link";
import { useEffect, ViewTransition, type ReactNode } from "react";
import type { Design } from "@atelier/domain";
import { TurnArea } from "@/studio/TurnArea";
import { StudioActor } from "@/studio/StudioProvider";
import { useStage, withDirector } from "./StageHost";

/** Shows someone's design on the shared stage. The visitor's own design comes back when they leave. */
export function SharedDesign({
  slug,
  design,
  label,
  picture,
  children,
}: {
  slug: string;
  design: Design;
  label: string;
  picture: string;
  children: ReactNode;
}) {
  const { show, setScene, live, tier } = useStage();
  const studio = StudioActor.useActorRef();

  useEffect(() => {
    setScene("shared");
    // After the studio has put its own design on the stage.
    const later = setTimeout(() => show(design, true));
    const wide = matchMedia("(min-width: 768px)");
    const fit = () => void withDirector().then((d) => d.setInset(wide.matches ? 0.29 : 0, wide.matches ? 0 : 0.46));
    fit();
    void withDirector().then((d) => d.setPose("studio"));
    wide.addEventListener("change", fit);
    return () => {
      clearTimeout(later);
      wide.removeEventListener("change", fit);
      show(studio.getSnapshot().context.design, true);
    };
  }, [design, show, setScene, studio]);

  return (
    <div className="relative min-h-svh">
      <div className="sticky top-0 h-[54svh] md:h-svh">
        {tier === "still" ? null : (
          // The picture made when the design was saved, until the watch itself is ready.
          <ViewTransition name={`watch-${slug}`} share="watch" default="none">
            <img
              src={picture}
              alt=""
              fetchPriority="high"
              className={`pointer-events-none absolute inset-x-0 top-16 mx-auto h-[calc(100%-4rem)] w-full object-contain transition-opacity duration-500 md:right-[26rem] md:w-auto md:max-w-[calc(100%-26rem)] ${live ? "opacity-0" : ""}`}
            />
          </ViewTransition>
        )}
        <TurnArea wheel={false} label={label} />
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label="About this design"
        className="relative bg-ground px-5 pb-12 pt-8 md:absolute md:inset-y-0 md:right-0 md:w-[26rem] md:overflow-y-auto md:border-l md:border-line md:px-8 md:pt-28"
      >
        {children}
      </div>
    </div>
  );
}

export const StudioLink = ({ slug, mine }: { slug: string; mine: boolean }) => (
  <Link href={mine ? `/studio?design=${slug}` : `/studio?from=${slug}`} className="btn btn-solid w-full">
    {mine ? "Open in the studio" : "Start from this design"}
  </Link>
);
