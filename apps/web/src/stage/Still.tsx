"use client";

import { useMemo } from "react";
import type { Design } from "@atelier/domain";
import { drawWatch } from "@atelier/watch/drawing";

export type SceneId = "hero" | "crystal" | "hands" | "dial" | "movement" | "back" | "studio" | "works" | "shared";

/** A picture taken from the 3D scene by `pnpm stills`, in a wide and a tall version. */
export function Picture({ scene, eager }: { scene: Exclude<SceneId, "shared"> | "first-light"; eager?: boolean }) {
  return (
    <picture>
      <source media="(max-width: 767px)" srcSet={`/stills/${scene}-tall.avif`} />
      <img
        src={`/stills/${scene}-wide.avif`}
        alt=""
        fetchPriority={eager ? "high" : "auto"}
        className="absolute inset-0 size-full object-cover"
      />
    </picture>
  );
}

/**
 * The Still tier. The story shows pictures of the 3D scene. The studio shows a
 * drawing, because a picture cannot follow every choice.
 */
export function Still({ scene, design }: { scene: SceneId; design: Design }) {
  const svg = useMemo(
    () => (scene === "studio" || scene === "shared" ? drawWatch(design, { id: "still" }) : ""),
    [scene, design],
  );
  if (scene !== "studio" && scene !== "shared") return <Picture key={scene} scene={scene} />;
  return (
    <div
      className="absolute inset-x-0 top-[4.5rem] flex h-[calc(54svh-5.5rem)] justify-center md:inset-y-0 md:right-[26rem] md:h-auto md:items-center md:py-24 [&>svg]:h-full [&>svg]:max-w-full"
      style={{
        background:
          "radial-gradient(60% 60% at 42% 40%, color-mix(in srgb, var(--raised) 90%, var(--ink) 6%), transparent)",
      }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
