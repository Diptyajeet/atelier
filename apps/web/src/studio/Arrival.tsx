"use client";

import { useEffect, useRef, useState } from "react";
import { SLOT_NAMES, type Change, type Design } from "@atelier/domain";
import { optionName, type Saved } from "./machine";
import { StudioActor } from "./StudioProvider";

export type Start =
  | { key: string; missing: true }
  | {
      key: string;
      missing?: false;
      name: string;
      design: Design;
      saved: Saved | null;
      reasons: string[];
      changes: Change[];
    };

/** Puts a saved or shared design on the bench, and says what had to change since it was saved. */
export function Arrival({ start }: { start: Start }) {
  const { send } = StudioActor.useActorRef();
  const catalog = StudioActor.useSelector((s) => s.context.catalog);
  const [closed, setClosed] = useState(false);
  const loaded = useRef("");

  useEffect(() => {
    if (start.missing || loaded.current === start.key) return;
    loaded.current = start.key;
    send({ type: "LOAD", design: start.design, saved: start.saved, message: `${start.name} is on the bench.` });
    // A reload should keep later changes instead of loading the saved design again.
    window.history.replaceState(window.history.state, "", "/studio");
  }, [start, send]);

  if (closed) return null;
  if (start.missing)
    return (
      <Note title="This design cannot be opened" onClose={() => setClosed(true)}>
        <p>It does not exist, or it is private. Your own design is still on the bench.</p>
      </Note>
    );
  if (!start.changes.length) return null;
  return (
    <Note title={`${start.name} was changed to fit today’s parts`} onClose={() => setClosed(true)}>
      {start.reasons.map((reason) => (
        <p key={reason}>{reason}</p>
      ))}
      <ul className="mt-2">
        {start.changes.map((c) => (
          <li key={c.slot} className="border-t border-line py-1.5">
            {c.slot === "engraving"
              ? "Engraving removed"
              : `${SLOT_NAMES[c.slot]}: ${optionName(catalog, c.slot, c.from)} is now ${optionName(catalog, c.slot, c.to)}`}
          </li>
        ))}
      </ul>
    </Note>
  );
}

function Note({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <section role="status" className="mb-7 border-b border-line pb-5 text-[0.9375rem]">
      <h2 className="mb-1.5 font-medium">{title}</h2>
      <div className="text-soft">{children}</div>
      <button type="button" className="link mt-2 min-h-8" onClick={onClose}>
        All right
      </button>
    </section>
  );
}
