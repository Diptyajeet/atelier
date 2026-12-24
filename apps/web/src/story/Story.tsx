"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStage, withDirector } from "@/stage/StageHost";
import type { SceneId } from "@/stage/Still";

const SCENES: { id: SceneId; title: string; text: string; facts: [string, string][] }[] = [
  {
    id: "crystal",
    title: "Crystal",
    text: "Sapphire is the hardest part of the watch and the first to come off. The bezel under it holds it in place.",
    facts: [
      ["Material", "Sapphire"],
      ["Shapes", "Domed, flat or box"],
    ],
  },
  {
    id: "hands",
    title: "Hands",
    text: "Three hands share a few millimetres of height. Each one has a ridge or a bevel, so one side is always bright while the other is dark.",
    facts: [
      ["Hour and minute", "At the centre"],
      ["Seconds", "On their own small dial"],
    ],
  },
  {
    id: "dial",
    title: "Dial",
    text: "Fine lines brushed from the centre turn one colour into a moving band of light. The markers are separate pieces, set into the surface.",
    facts: [
      ["Colours", "Six"],
      ["Surfaces", "Sunray, grained, guilloché or enamel"],
    ],
  },
  {
    id: "movement",
    title: "Movement",
    text: "A coiled spring pushes a train of wheels. The balance swings back and forth and lets them move one tooth at a time.",
    facts: [
      ["Rate", "18,000 beats an hour"],
      ["Winding", "By hand"],
    ],
  },
  {
    id: "back",
    title: "Case back",
    text: "A window shows the movement at work. The metal ring around it has room for a name, a date or a few words.",
    facts: [
      ["Engraving", "Up to 24 characters at 38 mm"],
      ["Window", "Sapphire"],
    ],
  },
];

export function Story({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const { live, reduced, setScene, tier } = useStage();
  const [arrived, setArrived] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!live || started.current) return;
    started.current = true;
    if (window.scrollY < 40) void withDirector().then((d) => d.startIntro());
  }, [live]);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const sections = gsap.utils.toArray<HTMLElement>("[data-scene]", root.current);
    let stops: number[] = [];
    let scene = -1;
    const stage = document.getElementById("stage")!;

    const measure = () => {
      const view = window.innerHeight;
      stops = sections.map((el, i) => {
        const top = el.getBoundingClientRect().top + window.scrollY;
        // The first scene rests at the top of the page and the studio where its panel arrives.
        if (i === 0) return 0;
        if (i === sections.length - 1) return top;
        return top + (el.offsetHeight - view) / 2;
      });
    };
    const wide = matchMedia("(min-width: 768px)");
    const place = (position: number) => {
      const last = sections.length - 1;
      const next = Math.round(position);
      if (next !== scene) {
        const jump = reduced && scene !== -1;
        scene = next;
        setScene((sections[next]!.dataset.scene as SceneId) ?? "hero");
        if (jump) fade(() => apply(next));
      }
      setArrived(position > last - 0.45);
      if (!reduced) apply(position);
      else if (stage.getAnimations().length === 0) apply(next);
    };
    const apply = (position: number) =>
      void withDirector().then((d) => {
        const last = sections.length - 1;
        // Leaves room for the words, then for the studio's controls.
        const words = Math.min(1, position);
        const studio = Math.max(0, position - (last - 1));
        const side = -(0.36 - 0.06 * words) * (1 - studio) + 0.29 * studio;
        const under = 0.3 * (1 - studio) + 0.46 * studio;
        d.setInset(wide.matches ? side : 0, wide.matches ? 0 : under, true);
        d.setStory(position);
      });
    /** Reduced motion: the camera changes place while the picture is dark. */
    const fade = (change: () => void) => {
      const out = stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" });
      out.onfinish = () => {
        change();
        out.cancel();
        stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      };
    };
    const update = () => {
      const y = window.scrollY;
      let i = 0;
      while (i < stops.length - 2 && y >= stops[i + 1]!) i++;
      const from = stops[i]!;
      const to = stops[i + 1]!;
      place(i + Math.min(1, Math.max(0, (y - from) / (to - from))));
    };
    measure();
    const trigger = ScrollTrigger.create({
      trigger: root.current,
      start: "top top",
      end: "bottom bottom",
      onUpdate: update,
      onRefresh: () => {
        measure();
        update();
      },
    });
    update();
    return () => trigger.kill();
  }, [reduced, setScene]);

  return (
    <div ref={root}>
      <section data-scene="hero" className="relative h-[150svh]">
        <div className="before:absolute before:inset-x-0 before:bottom-0 before:-z-10 before:h-[58svh] before:bg-linear-to-t before:from-ground before:via-ground/75 before:to-transparent md:before:hidden relative flex h-svh flex-col justify-end px-5 pb-24 md:px-10 md:pb-12">
          <h1 className="display text-[clamp(3.5rem,8vw,8.5rem)] leading-[0.92] md:max-w-[7ch]">
            A watch made your way
          </h1>
          <p className="mt-5 max-w-[34ch] text-lg text-ink/85 md:max-w-[22ch]">
            Scroll to take it apart. Then choose every part of your own.
          </p>
        </div>
      </section>
      {SCENES.map((scene) => (
        <section
          key={scene.id}
          data-scene={scene.id}
          aria-labelledby={`scene-${scene.id}`}
          className="relative h-[180svh]"
        >
          <div className="before:absolute before:inset-x-0 before:bottom-0 before:-z-10 before:h-[58svh] before:bg-linear-to-t before:from-ground before:via-ground/75 before:to-transparent md:before:hidden sticky top-0 flex h-svh flex-col justify-end px-5 pb-24 md:justify-center md:px-10 md:pb-0">
            <div className="md:max-w-[23rem]">
              <h2 id={`scene-${scene.id}`} className="display text-[clamp(2.75rem,5.4vw,5rem)]">
                {scene.title}
              </h2>
              <p className="mt-4 max-w-[38ch] text-[1.0625rem] text-ink/90">{scene.text}</p>
              <dl className="mt-6 hidden border-t border-line text-[0.9375rem] md:block">
                {scene.facts.map(([name, value]) => (
                  <div key={name} className="flex justify-between gap-6 border-b border-line py-2.5">
                    <dt className="text-soft">{name}</dt>
                    <dd className="text-right">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
      ))}
      <section data-scene="studio" id="studio" aria-label="Studio" className="relative">
        {children}
      </section>
      <a
        href="#studio"
        data-tier={tier}
        className={`btn fixed bottom-6 right-5 z-20 bg-ground/70 transition-opacity md:right-10 ${arrived ? "pointer-events-none invisible opacity-0" : ""}`}
      >
        Skip to the studio
      </a>
    </div>
  );
}
