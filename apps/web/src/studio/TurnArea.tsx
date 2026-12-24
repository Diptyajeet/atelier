"use client";

import { useEffect, useRef } from "react";
import { useStage, withDirector } from "@/stage/StageHost";
import { optionName } from "./machine";
import { describe } from "./describe";
import { StudioActor } from "./StudioProvider";

/** The part of the screen where the watch is turned by hand or with the arrow keys. */
export function TurnArea({
  wheel,
  label,
  right = "md:right-[26rem]",
}: {
  wheel: boolean;
  label?: string;
  right?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { tier } = useStage();
  const { design, catalog } = StudioActor.useSelector((s) => s.context);
  const flat = tier === "still";

  useEffect(() => {
    const el = ref.current;
    if (!el || flat) return;
    const fingers = new Map<number, { x: number; y: number }>();
    let spread = 0;
    const gap = () => {
      const [a, b] = [...fingers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      spread = gap();
    };
    const move = (e: PointerEvent) => {
      const last = fingers.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      void withDirector().then((d) => {
        if (fingers.size > 1) {
          const now = gap();
          if (spread > 0 && now > 0) d.zoomBy(spread / now);
          spread = now;
        } else d.drag(dx, dy);
      });
    };
    const up = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      spread = 0;
      void withDirector().then((d) => d.release());
    };
    const roll = (e: WheelEvent) => {
      // In the story the wheel belongs to the page. Pinching on a touchpad arrives with ctrlKey.
      if (!wheel && !e.ctrlKey) return;
      e.preventDefault();
      void withDirector().then((d) => d.zoomBy(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.001))));
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", roll, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", roll);
    };
  }, [wheel, flat]);

  const words = label ?? describe(design, (slot) => optionName(catalog, slot, design[slot]));
  const area = `absolute inset-x-0 top-0 h-[54svh] md:inset-y-0 md:h-auto ${right}`;
  if (flat) return <div role="img" aria-label={`Drawing of the watch. ${words}`} className={area} />;
  return (
    <div
      ref={ref}
      role="group"
      tabIndex={0}
      aria-roledescription="3D view"
      aria-label={`${label ? "" : "Watch. "}${words} Use the arrow keys to turn it, plus and minus to move closer or away.`}
      className={`${area} cursor-grab focus-visible:-outline-offset-4 active:cursor-grabbing ${wheel ? "touch-none" : "touch-pan-y"}`}
      onKeyDown={(e) => {
        const turns: Record<string, [number, number]> = {
          ArrowLeft: [-0.15, 0],
          ArrowRight: [0.15, 0],
          ArrowUp: [0, -0.12],
          ArrowDown: [0, 0.12],
        };
        const turn = turns[e.key];
        const zoom = e.key === "+" || e.key === "=" ? 0.9 : e.key === "-" ? 1.1 : 0;
        if (!turn && !zoom) return;
        e.preventDefault();
        void withDirector().then((d) => (turn ? d.turn(...turn) : d.zoomBy(zoom)));
      }}
    />
  );
}
