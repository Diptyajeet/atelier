"use client";

import { useEffect, useState } from "react";
import type { MoodId } from "@atelier/watch";
import { useStage, withDirector } from "@/stage/StageHost";
import type { PoseId } from "@/stage/poses";
import { ClockIcon, CompareIcon, LightIcon, RedoIcon, UndoIcon } from "@/ui/icons";
import { isLocked } from "./machine";
import { StudioActor } from "./StudioProvider";
import { TogetherButton } from "./TogetherButton";

const VIEWS: { id: PoseId; name: string }[] = [
  { id: "studio", name: "Front" },
  { id: "hero", name: "Close" },
  { id: "case", name: "Side" },
  { id: "caseBack", name: "Back" },
];
const MOODS: { id: MoodId; name: string; detail: string }[] = [
  { id: "bench", name: "Bench", detail: "One large lamp in a dark room" },
  { id: "daylight", name: "Daylight", detail: "A bright window" },
  { id: "evening", name: "Evening", detail: "Low, warm light" },
];
const tool =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 px-2.5 text-[0.9375rem] hover:underline underline-offset-4 disabled:text-soft/60 disabled:no-underline aria-pressed:underline";

export function Toolbar({ pose, onLook }: { pose: PoseId; onLook: (pose: PoseId) => void }) {
  const { mood, setMood, tier } = useStage();
  const { past, future, other, room } = StudioActor.useSelector((s) => s.context);
  const { send } = StudioActor.useActorRef();
  const [local, setLocal] = useState(false);
  const flat = tier === "still";

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).matches("input:not([type=radio]), textarea")) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      send({ type: key === "y" || e.shiftKey ? "REDO" : "UNDO" });
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [send]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[46svh] z-10 flex items-end justify-between bg-linear-to-t from-ground/80 to-transparent px-2.5 pt-8 pb-1 *:pointer-events-auto md:bottom-0 md:right-[26rem] md:px-7 md:pb-5">
      <div role="toolbar" aria-label="Design" className="flex">
        <button
          type="button"
          className={tool}
          disabled={past.length === 0 || isLocked(room)}
          onClick={() => send({ type: "UNDO" })}
          aria-label="Undo"
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          className={tool}
          disabled={future.length === 0 || isLocked(room)}
          onClick={() => send({ type: "REDO" })}
          aria-label="Redo"
        >
          <RedoIcon />
        </button>
        <button
          type="button"
          className={tool}
          aria-pressed={other !== null}
          onClick={() => send({ type: other ? "DROP" : "KEEP" })}
        >
          <CompareIcon />
          <span className="max-lg:sr-only">Compare</span>
        </button>
        <TogetherButton className={tool} />
      </div>
      {flat ? null : (
        <div role="toolbar" aria-label="View" className="flex">
          <div className="hidden md:flex">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                className={tool}
                aria-pressed={pose === v.id}
                onClick={() => (pose === v.id ? void withDirector().then((d) => d.resetView()) : onLook(v.id))}
              >
                {v.name}
              </button>
            ))}
          </div>
          <button type="button" popoverTarget="light-menu" className={tool}>
            <LightIcon />
            <span className="max-lg:sr-only">Light</span>
          </button>
          <button
            type="button"
            className={tool}
            aria-pressed={local}
            onClick={() => {
              setLocal(!local);
              void withDirector().then((d) => d.setLocalTime(!local));
            }}
          >
            <ClockIcon />
            <span className="max-lg:sr-only">My time</span>
            <span className="sr-only lg:hidden">, show my local time</span>
          </button>
          <fieldset
            id="light-menu"
            popover="auto"
            className="fixed inset-auto bottom-[calc(46svh+3.5rem)] right-3 m-0 w-72 border border-line bg-raised p-5 text-ink shadow-2xl md:bottom-20 md:right-[27.75rem]"
          >
            <legend className="sr-only">Light</legend>
            {MOODS.map((m) => (
              <label key={m.id} className="flex gap-3 py-2">
                <input
                  type="radio"
                  name="mood"
                  className="mt-1 size-4 accent-ink"
                  checked={mood === m.id}
                  onChange={() => setMood(m.id)}
                />
                <span>
                  <span className="block leading-tight">{m.name}</span>
                  <span className="block text-sm text-soft">{m.detail}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  );
}
