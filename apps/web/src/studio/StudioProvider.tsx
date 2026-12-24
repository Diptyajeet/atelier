"use client";

import { createActorContext } from "@xstate/react";
import { useEffect, useRef, type ReactNode } from "react";
import { DEFAULT_DESIGN, SLOTS, type Catalog, type Design } from "@atelier/domain";
import { clickSound } from "@/lib/sound";
import { useStage } from "@/stage/StageHost";
import { studioMachine } from "./machine";

export const StudioActor = createActorContext(studioMachine);
const KEY = "atelier-design";

/** Keeps one studio alive for all pages that share the canvas, and remembers the design in this browser. */
export function StudioProvider({ catalog, children }: { catalog: Catalog; children: ReactNode }) {
  return (
    <StudioActor.Provider options={{ input: { catalog } }}>
      <Sync />
      {children}
    </StudioActor.Provider>
  );
}

function Sync() {
  const design = StudioActor.useSelector((s) => s.context.design);
  const { send } = StudioActor.useActorRef();
  const { show } = useStage();
  const last = useRef<Design | null>(null);

  useEffect(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Design> | null;
      if (kept && SLOTS.every((slot) => typeof kept[slot] === "string") && typeof kept.engraving === "string") {
        if (JSON.stringify(kept) !== JSON.stringify(DEFAULT_DESIGN)) send({ type: "RESTORE", design: kept as Design });
      }
    } catch {
      // Unreadable or blocked storage: start from the default design.
    }
  }, [send]);

  useEffect(() => {
    if (last.current === design) return;
    const first = last.current === null;
    last.current = design;
    show(design, first);
    if (first) return;
    clickSound();
    try {
      localStorage.setItem(KEY, JSON.stringify(design));
    } catch {
      // The design then lasts for this visit only.
    }
  }, [design, show]);
  return null;
}
