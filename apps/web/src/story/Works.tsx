"use client";

import { useEffect, useState } from "react";
import { BEATS_PER_SECOND, ratios, TEETH } from "@atelier/watch/gears";
import { useStage, withDirector } from "@/stage/StageHost";
import { TurnArea } from "@/studio/TurnArea";

const SPEEDS = [
  { value: 1, name: "Real speed" },
  { value: 0.2, name: "Five times slower" },
  { value: 0.04, name: "25 times slower" },
];
const R = ratios();
const turn = (value: number) => {
  const minutes = 60 / value;
  if (minutes >= 60) return `${Number((minutes / 60).toFixed(1))} h`;
  if (minutes >= 1) return `${Number(minutes.toFixed(1))} min`;
  return `${Number((minutes * 60).toFixed(1))} s`;
};
const WHEELS = [
  { name: "Barrel", does: "Holds the mainspring", teeth: `${TEETH.barrel}`, time: turn(R.barrel) },
  {
    name: "Centre wheel",
    does: "Carries the minute hand",
    teeth: `${TEETH.centrePinion} and ${TEETH.centre}`,
    time: turn(R.centre),
  },
  {
    name: "Third wheel",
    does: "Joins the two around it",
    teeth: `${TEETH.thirdPinion} and ${TEETH.third}`,
    time: turn(R.third),
  },
  {
    name: "Fourth wheel",
    does: "Carries the seconds hand",
    teeth: `${TEETH.fourthPinion} and ${TEETH.fourth}`,
    time: turn(R.fourth),
  },
  {
    name: "Escape wheel",
    does: "Is let go one tooth at a time",
    teeth: `${TEETH.escapePinion} and ${TEETH.escape}`,
    time: turn(R.escape),
  },
];

export function Works() {
  const { setScene, reduced, tier } = useStage();
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    setScene("works");
    const wide = matchMedia("(min-width: 768px)");
    const fit = () => void withDirector().then((d) => d.setInset(wide.matches ? 0.34 : 0, wide.matches ? 0 : 0.46));
    fit();
    void withDirector().then((d) => d.setPose("movementView"));
    wide.addEventListener("change", fit);
    return () => {
      wide.removeEventListener("change", fit);
      void withDirector().then((d) => (d.movementSpeed = 1));
    };
  }, [setScene]);

  useEffect(() => {
    void withDirector().then((d) => {
      d.movementSpeed = speed;
      d.wake();
    });
  }, [speed]);

  return (
    <div className="relative">
      <div className="sticky top-0 h-[54svh] md:h-svh">
        <TurnArea wheel={false} label="Movement, seen from the back." right="md:right-[36vw]" />
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label="How the movement works"
        className="relative bg-ground px-5 pb-16 pt-8 md:absolute md:inset-y-0 md:right-0 md:w-[36vw] md:min-w-[25rem] md:overflow-y-auto md:border-l md:border-line md:px-10 md:pt-28"
      >
        <h1 className="display text-5xl md:text-6xl">How it keeps time</h1>
        <p className="mt-5 text-[1.0625rem]">
          The mainspring wants to unwind at once. The escapement stops it, {BEATS_PER_SECOND} times a second. At every
          swing the balance nudges the pallet fork, the fork frees one tooth of the escape wheel, and the hands move a
          little.
        </p>
        {tier === "still" || reduced ? null : (
          <fieldset className="mt-8">
            <legend className="mb-2 font-medium">Speed</legend>
            <div className="flex flex-wrap gap-x-5">
              {SPEEDS.map((s) => (
                <label key={s.value} className="flex min-h-11 items-center gap-2 text-[0.9375rem]">
                  <input
                    type="radio"
                    name="speed"
                    className="size-4 accent-ink"
                    checked={speed === s.value}
                    onChange={() => setSpeed(s.value)}
                  />
                  {s.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <h2 className="mt-10 font-medium">The wheels, in the order the force passes through them</h2>
        <table className="tabular mt-3 w-full text-[0.9375rem]">
          <thead className="text-left text-sm text-soft">
            <tr>
              <th className="py-2 font-normal">Wheel</th>
              <th className="py-2 font-normal">Teeth</th>
              <th className="py-2 text-right font-normal">One turn</th>
            </tr>
          </thead>
          <tbody>
            {WHEELS.map((w) => (
              <tr key={w.name} className="border-t border-line align-top">
                <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                  {w.name}
                  <span className="block text-sm text-soft">{w.does}</span>
                </th>
                <td className="py-2.5 pr-3">{w.teeth}</td>
                <td className="py-2.5 text-right">{w.time}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-soft">
          Where two numbers are given, the first is the small gear on the same axle.
        </p>
        <h2 className="mt-10 font-medium">What is simplified</h2>
        <p className="mt-2 text-[0.9375rem] text-soft">
          The ratios are exact and each tooth meets a gap. The tooth shape is rounded instead of a true clockmaker’s
          curve, the spring always pulls with the same force, the winding parts are left out, and the balance swings as
          a perfect wave.
        </p>
      </div>
    </div>
  );
}
