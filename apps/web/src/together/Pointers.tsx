"use client";

import { useEffect, useRef } from "react";
import { withDirector, useStage } from "@/stage/StageHost";
import type { Person, RoomLink } from "./link";

type Director = Awaited<ReturnType<typeof withDirector>>;
const EVERY = 70;
const AREA = '[aria-roledescription="3D view"]';

/** Others' pointers. They are kept as places on a part, so they sit on the same spot from any angle. */
export function Pointers({ link, people }: { link: RoomLink; people: Person[] }) {
  const { tier } = useStage();
  const layer = useRef<HTMLDivElement>(null);
  const director = useRef<Director | null>(null);
  const flat = tier === null || tier === "still";
  const pointing = people.filter((p) => p.pointing);

  // Sends where this person points, a few times a second at most.
  useEffect(() => {
    if (flat) return;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sent = "";
    const say = (value: Parameters<RoomLink["point"]>[0]) => {
      const text = JSON.stringify(value);
      if (text === sent) return;
      sent = text;
      link.point(value);
    };
    const send = (x: number, y: number) => {
      last = performance.now();
      say(director.current?.pick((x / window.innerWidth) * 2 - 1, 1 - (y / stageHeight()) * 2) ?? null);
    };
    const move = (e: PointerEvent) => {
      clearTimeout(timer);
      if (!(e.target as Element).closest?.(AREA)) return say(null);
      // While the watch is being turned, the hand is not pointing at anything.
      if (e.buttons) return;
      const { clientX: x, clientY: y } = e;
      timer = setTimeout(() => send(x, y), Math.max(0, EVERY - (performance.now() - last)));
    };
    const leave = () => say(null);
    void withDirector().then((d) => (director.current = d));
    window.addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      leave();
    };
  }, [link, flat]);

  const now = useRef(pointing);
  const place = useRef<(glide: boolean) => void>(() => {});
  useEffect(() => {
    if (flat) return;
    let looked = 0;
    place.current = (glide) => {
      const d = director.current;
      if (!d || !layer.current) return;
      const area = document.querySelector(AREA)?.getBoundingClientRect();
      const check = glide || performance.now() - looked > 200;
      if (check) looked = performance.now();
      for (const el of layer.current.children as HTMLCollectionOf<HTMLElement>) {
        const point = now.current.find((p) => String(p.id) === el.dataset.person)?.pointing;
        const spot = point && d.locate(point.part, point.at, check);
        if (!spot || !area) {
          el.style.opacity = "0";
          continue;
        }
        const x = ((spot.x + 1) / 2) * window.innerWidth;
        const y = ((1 - spot.y) / 2) * stageHeight();
        const inside = x > area.left && x < area.right && y > area.top && y < area.bottom;
        el.style.transition = glide ? "transform 90ms linear, opacity 0.2s" : "opacity 0.2s";
        el.style.transform = `translate(${x}px, ${y}px)`;
        if (!inside) el.style.opacity = "0";
        else if (spot.hidden !== null) el.style.opacity = spot.hidden ? "0.35" : "1";
      }
    };
    let off = () => {};
    let stopped = false;
    void withDirector().then((d) => {
      director.current = d;
      if (!stopped) off = d.onFrame(() => place.current(false));
    });
    return () => {
      stopped = true;
      off();
    };
  }, [flat]);

  useEffect(() => {
    now.current = pointing;
    place.current(true);
  }, [pointing]);

  if (flat) return null;
  return (
    <div ref={layer} aria-hidden className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {pointing.map((p) => (
        <div key={p.id} data-person={p.id} className="absolute top-0 left-0 opacity-0">
          <span className="absolute -top-[5px] -left-[5px] size-2.5 rounded-full border-2 border-ground bg-ink" />
          <span className="absolute top-2 left-2 bg-ink px-1.5 py-0.5 text-sm leading-tight whitespace-nowrap text-ground">
            {p.name}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The canvas is as tall as the largest viewport, which differs from the window on phones. */
const stageHeight = () => document.getElementById("stage")?.clientHeight ?? window.innerHeight;
