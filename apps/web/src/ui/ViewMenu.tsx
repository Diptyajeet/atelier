"use client";

import { useState } from "react";
import { useStage } from "@/stage/StageHost";
import { TIERS, type Tier } from "@/stage/tiers";
import { setSound } from "@/lib/sound";

/** Graphics quality and sound. */
export function ViewMenu() {
  const { tier, chooseTier, notice } = useStage();
  const [sound, setSoundState] = useState(false);
  return (
    <>
      <button
        type="button"
        popoverTarget="view-menu"
        className="min-h-11 px-3 text-[0.9375rem] underline-offset-8 decoration-1 hover:underline"
      >
        View
      </button>
      <div
        id="view-menu"
        popover="auto"
        className="fixed inset-auto right-3 top-16 m-0 w-[min(22rem,calc(100vw-1.5rem))] border border-line bg-raised p-5 text-ink shadow-2xl md:right-10 md:top-[4.75rem]"
      >
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Graphics</legend>
          {(Object.keys(TIERS) as Tier[]).map((id) => (
            <label key={id} className="flex gap-3 py-2">
              <input
                type="radio"
                name="tier"
                className="mt-1 size-4 accent-ink"
                checked={tier === id}
                onChange={() => chooseTier(id)}
              />
              <span>
                <span className="block text-[0.9375rem] leading-tight">{TIERS[id].name}</span>
                <span className="block text-sm text-soft">{TIERS[id].detail}</span>
              </span>
            </label>
          ))}
          <button type="button" className="link mt-1 min-h-8 text-sm" onClick={() => chooseTier(null)}>
            Choose for me
          </button>
        </fieldset>
        <label className="mt-4 flex items-center justify-between border-t border-line pt-4 text-[0.9375rem]">
          Ticking and clicks
          <input
            type="checkbox"
            className="size-5 accent-ink"
            checked={sound}
            onChange={async (e) => setSoundState(await setSound(e.target.checked))}
          />
        </label>
      </div>
      <p
        role="status"
        className={
          notice ? "fixed bottom-4 left-1/2 z-40 -translate-x-1/2 bg-raised px-4 py-2 text-sm shadow-xl" : "sr-only"
        }
      >
        {notice}
      </p>
    </>
  );
}
