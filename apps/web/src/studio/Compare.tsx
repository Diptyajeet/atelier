"use client";

import { useMemo } from "react";
import { formatPaise, quote, SLOT_NAMES, SLOTS, type Design } from "@atelier/domain";
import { drawWatch } from "@atelier/watch/drawing";
import { optionName } from "./machine";
import { StudioActor } from "./StudioProvider";

export function Compare() {
  const { design, other, catalog } = StudioActor.useSelector((s) => s.context);
  const { send } = StudioActor.useActorRef();
  if (!other) return null;
  const different = SLOTS.filter((slot) => design[slot] !== other[slot]);
  const now = quote(design, catalog).total;
  const kept = quote(other, catalog).total;
  return (
    <section aria-labelledby="compare-title" className="mb-8 border-b border-line pb-6">
      <h2 id="compare-title" className="font-medium">
        Compare
      </h2>
      <table className="tabular mt-3 w-full table-fixed text-[0.9375rem]">
        <thead>
          <tr className="align-bottom">
            <th className="w-[28%]">
              <span className="sr-only">Part</span>
            </th>
            <Column title="On the bench" design={design} id="now" />
            <Column title="Kept aside" design={other} id="kept" />
          </tr>
        </thead>
        <tbody>
          {different.map((slot) => (
            <tr key={slot} className="border-t border-line align-top">
              <th scope="row" className="py-2 pr-2 text-left text-sm font-normal text-soft">
                {SLOT_NAMES[slot]}
              </th>
              <td className="py-2 pr-2">{optionName(catalog, slot, design[slot])}</td>
              <td className="py-2">{optionName(catalog, slot, other[slot])}</td>
            </tr>
          ))}
          <tr className="border-t border-line">
            <th scope="row" className="py-2 text-left text-sm font-normal text-soft">
              Price
            </th>
            <td className="py-2">{formatPaise(now)}</td>
            <td className="py-2">{formatPaise(kept)}</td>
          </tr>
        </tbody>
      </table>
      {different.length === 0 ? (
        <p className="mt-2 text-sm text-soft">
          The two are the same for now. Change a part to see the difference here.
        </p>
      ) : null}
      <div className="mt-4 flex gap-2">
        <button type="button" className="btn" disabled={different.length === 0} onClick={() => send({ type: "SWAP" })}>
          Swap them
        </button>
        <button type="button" className="btn" onClick={() => send({ type: "DROP" })}>
          Stop comparing
        </button>
      </div>
    </section>
  );
}

function Column({ title, design, id }: { title: string; design: Design; id: string }) {
  const svg = useMemo(() => drawWatch(design, { id: `compare-${id}` }), [design, id]);
  return (
    <th scope="col" className="pb-2 pr-2 text-left text-sm font-normal text-soft">
      <span aria-hidden className="mb-1 block h-28 [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: svg }} />
      {title}
    </th>
  );
}
