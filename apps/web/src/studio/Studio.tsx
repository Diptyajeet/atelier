"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useStage, withDirector } from "@/stage/StageHost";
import type { PoseId } from "@/stage/poses";
import { Arrival, type Start } from "./Arrival";
import { Compare } from "./Compare";
import { GROUPS, POSE_FOR, type Field } from "./groups";
import { optionName, isLocked } from "./machine";
import { Options } from "./Options";
import { PriceBar } from "./PriceBar";
import { StudioActor } from "./StudioProvider";
import { Toolbar } from "./Toolbar";
import { TurnArea } from "./TurnArea";

/** `alone` is the studio on its own page. Otherwise it is the last scene of the story. */
export function Studio({ alone = false, start, room }: { alone?: boolean; start?: Start; room?: ReactNode }) {
  const [group, setGroup] = useState(alone ? "case" : "");
  const [pose, setPose] = useState<PoseId>("studio");
  const { setScene } = useStage();
  const root = useRef<HTMLDivElement>(null);
  const watching = StudioActor.useSelector((s) => isLocked(s.context.room));
  const active = GROUPS.find((g) => g.id === group);
  const panel = useRef<HTMLDivElement>(null);

  const look = useCallback((next: PoseId) => {
    setPose(next);
    void withDirector().then((d) => d.setPose(next));
  }, []);

  useEffect(() => {
    if (!alone) return;
    setScene("studio");
    const wide = matchMedia("(min-width: 768px)");
    const fit = () => void withDirector().then((d) => d.setInset(wide.matches ? 0.29 : 0, wide.matches ? 0 : 0.46));
    fit();
    void withDirector().then((d) => d.setPose("studio"));
    wide.addEventListener("change", fit);
    return () => wide.removeEventListener("change", fit);
  }, [alone, setScene]);

  const open = (id: string) => {
    setGroup(id);
    look(GROUPS.find((g) => g.id === id)!.pose);
    panel.current?.scrollTo({ top: 0 });
  };
  const focus = (field: Field) => {
    if (active) look(POSE_FOR[field] ?? active.pose);
  };

  return (
    <div ref={root} className="relative h-svh overflow-hidden">
      <h1 className={alone ? "sr-only" : "hidden"}>Studio</h1>
      <TurnArea wheel={alone} />
      {room}
      <Toolbar pose={pose} onLook={look} />
      <div className="absolute inset-x-0 bottom-0 flex h-[46svh] flex-col border-t border-line bg-ground md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-[26rem] md:border-l md:border-t-0 md:pt-20">
        <div
          role="tablist"
          aria-label="Parts of the watch"
          className="flex shrink-0 border-b border-line px-3 md:px-6"
          onKeyDown={arrowTabs}
        >
          {GROUPS.map((g, i) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              id={`tab-${g.id}`}
              aria-controls="studio-panel"
              aria-selected={group === g.id}
              tabIndex={group === g.id || (!group && i === 0) ? 0 : -1}
              onClick={() => open(g.id)}
              className="-mb-px min-h-12 flex-1 border-b-2 border-transparent px-2 text-[0.9375rem] text-soft hover:text-ink aria-selected:border-ink aria-selected:text-ink"
            >
              {g.name}
            </button>
          ))}
        </div>
        <div
          ref={panel}
          id="studio-panel"
          role="tabpanel"
          tabIndex={-1}
          aria-labelledby={active ? `tab-${active.id}` : undefined}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 md:px-8 md:py-7"
        >
          {start ? <Arrival key={start.key} start={start} /> : null}
          <Compare />
          {active ? (
            <fieldset disabled={watching} className="grid min-w-0 gap-8">
              {active.fields.map((field) => (
                <Options key={field} field={field} onFocus={() => focus(field)} />
              ))}
            </fieldset>
          ) : (
            <Summary onOpen={open} />
          )}
        </div>
        <PriceBar />
      </div>
      <Announcer />
    </div>
  );
}

function arrowTabs(event: React.KeyboardEvent<HTMLElement>) {
  const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
  if (!step) return;
  const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const next = tabs[(tabs.indexOf(document.activeElement as HTMLButtonElement) + step + tabs.length) % tabs.length];
  next?.focus();
  next?.click();
  event.preventDefault();
}

/** What the watch is made of now. Shown when the story hands over. */
function Summary({ onOpen }: { onOpen: (group: string) => void }) {
  const { design, catalog } = StudioActor.useSelector((s) => s.context);
  return (
    <div>
      <h2 className="display text-4xl md:text-5xl">Now make it yours</h2>
      <p className="mt-3 text-soft">This is where it starts. Every part can change.</p>
      <dl className="mt-6">
        {GROUPS.map((g) => (
          <div key={g.id} className="border-t border-line py-3">
            <dt>
              <button type="button" onClick={() => onOpen(g.id)} className="link min-h-8 font-medium">
                {g.name}
              </button>
            </dt>
            <dd className="text-[0.9375rem] text-soft">
              {g.fields
                .map((f) => (f === "engraving" ? design.engraving : optionName(catalog, f, design[f])))
                .filter(Boolean)
                .join(", ")}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Announcer() {
  const message = StudioActor.useSelector((s) => s.context.message);
  return (
    <p role="status" className="sr-only">
      {message}
    </p>
  );
}
