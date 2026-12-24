"use client";

import { createActorContext } from "@xstate/react";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { DEFAULT_DESIGN, DESIGN_FIELDS, type Catalog, type Design } from "@atelier/domain";
import { clickSound } from "@/lib/sound";
import { useStage } from "@/stage/StageHost";
import { studioMachine, type Saved } from "./machine";

export const StudioActor = createActorContext(studioMachine);
const KEY = "atelier-design";
const SAVED_KEY = "atelier-saved";

/** The signed-in visitor, or null for a guest. */
const Person = createContext<{ name: string } | null>(null);
export const usePerson = () => useContext(Person);

/** The design this browser kept from last time. */
export function remembered(): { design: Design; saved: Saved | null } | null {
  try {
    const design = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Design> | null;
    if (!design || !DESIGN_FIELDS.every((field) => typeof design[field] === "string")) return null;
    return { design: design as Design, saved: JSON.parse(localStorage.getItem(SAVED_KEY) ?? "null") as Saved | null };
  } catch {
    // Unreadable or blocked storage.
    return null;
  }
}

/** Keeps one studio alive for all pages that share the canvas, and remembers the design in this browser. */
export function StudioProvider({
  catalog,
  person,
  children,
}: {
  catalog: Catalog;
  person: { name: string } | null;
  children: ReactNode;
}) {
  return (
    <Person value={person}>
      <StudioActor.Provider options={{ input: { catalog } }}>
        <Sync />
        {children}
      </StudioActor.Provider>
    </Person>
  );
}

function Sync() {
  const design = StudioActor.useSelector((s) => s.context.design);
  const saved = StudioActor.useSelector((s) => s.context.saved);
  // In someone else’s session, the design in this browser stays as you left it.
  const visiting = StudioActor.useSelector((s) => s.context.room !== null && s.context.room !== "owner");
  const { send } = StudioActor.useActorRef();
  const { show } = useStage();
  const last = useRef<Design | null>(null);

  useEffect(() => {
    const kept = remembered();
    if (kept && (kept.saved || JSON.stringify(kept.design) !== JSON.stringify(DEFAULT_DESIGN)))
      send({ type: "RESTORE", ...kept });
  }, [send]);

  useEffect(() => {
    if (last.current === design) return;
    const first = last.current === null;
    last.current = design;
    show(design, first);
    if (first) return;
    clickSound();
    if (visiting) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(design));
    } catch {
      // The design then lasts for this visit only.
    }
  }, [design, show, visiting]);

  const before = useRef(saved);
  useEffect(() => {
    if (before.current === saved) return;
    before.current = saved;
    if (visiting) return;
    try {
      if (saved) localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
      else localStorage.removeItem(SAVED_KEY);
    } catch {
      // The link to the saved copy then lasts for this visit only.
    }
  }, [saved, visiting]);
  return null;
}
