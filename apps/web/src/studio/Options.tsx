"use client";

import { useMemo, useState } from "react";
import { availability, ENGRAVING_PATTERN, formatPaise, SLOT_NAMES, type SlotId } from "@atelier/domain";
import type { Field } from "./groups";
import { optionName } from "./machine";
import { StudioActor } from "./StudioProvider";

export function Options({ field, onFocus }: { field: Field; onFocus: () => void }) {
  return field === "engraving" ? <Engraving onFocus={onFocus} /> : <Choice slot={field} onFocus={onFocus} />;
}

function Choice({ slot, onFocus }: { slot: SlotId; onFocus: () => void }) {
  const { design, catalog, proposal } = StudioActor.useSelector((s) => s.context);
  const { send } = StudioActor.useActorRef();
  const options = useMemo(() => availability(design, catalog, slot), [design, catalog, slot]);
  const swatches = options.every((o) => o.option.swatch);
  const current = options.find((o) => o.option.id === design[slot])?.option;
  const mine = proposal?.slot === slot ? proposal : null;

  return (
    <fieldset onFocus={onFocus} className="min-w-0">
      <legend className="mb-3 flex w-full items-baseline justify-between gap-4">
        <span className="font-medium">{SLOT_NAMES[slot]}</span>
        {swatches ? <span className="text-[0.9375rem] text-soft">{current?.name}</span> : null}
      </legend>
      <div className={swatches ? "flex flex-wrap gap-2.5" : "grid"}>
        {options.map((item) => {
          const { option, state } = item;
          const checked = design[slot] === option.id;
          const limited = state !== "available";
          const why = limited ? `${slot}-${option.id}-why` : undefined;
          return (
            <label
              key={option.id}
              title={swatches ? option.name : undefined}
              className={
                swatches
                  ? "relative grid size-11 place-items-center rounded-full border border-transparent has-checked:border-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
                  : "group relative flex gap-3 border-t border-line py-2.5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink last:border-b"
              }
            >
              <input
                type="radio"
                name={slot}
                value={option.id}
                checked={checked}
                disabled={state === "impossible"}
                aria-describedby={why}
                onChange={() => send({ type: "CHOOSE", slot, option: option.id })}
                className="peer absolute inset-0 size-full cursor-pointer opacity-0"
              />
              {swatches ? (
                <>
                  <span
                    aria-hidden
                    className="size-8 rounded-full border border-ink/20"
                    style={{ background: option.swatch }}
                  />
                  <span className="sr-only">{option.name}</span>
                  {limited ? <span aria-hidden className="absolute h-px w-9 -rotate-45 bg-ink/80" /> : null}
                </>
              ) : (
                <>
                  <span
                    aria-hidden
                    className="mt-1 size-3.5 shrink-0 rounded-full border border-soft peer-checked:border-[4.5px] peer-checked:border-ink"
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block leading-snug ${limited ? "text-soft" : ""}`}>{option.name}</span>
                    <span className="block text-sm leading-snug text-soft">{option.description}</span>
                  </span>
                  {option.price ? (
                    <span className="tabular text-[0.9375rem] text-soft">+{formatPaise(option.price)}</span>
                  ) : null}
                </>
              )}
              {why && item.state !== "available" ? (
                <span id={why} className="sr-only">
                  {item.state === "needs-changes" ? "Needs other changes. " : "Not available. "}
                  {item.reasons.join(" ")}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
      {swatches && current ? (
        <p className="mt-2 text-sm text-soft">
          {current.description}
          {current.price ? <span className="tabular"> +{formatPaise(current.price)}</span> : null}
        </p>
      ) : null}
      {mine ? (
        <div role="group" aria-label="Other changes needed" className="mt-4 border-l-2 border-accent pl-4">
          <p role="status" className="text-[0.9375rem]">
            {mine.reasons.join(" ")}
          </p>
          <ul className="mt-2 text-sm text-soft">
            {mine.changes
              .filter((c) => c.slot !== slot)
              .map((c) => (
                <li key={c.slot}>
                  {c.slot === "engraving"
                    ? `The engraving becomes “${c.to}”.`
                    : `${SLOT_NAMES[c.slot]} changes from ${optionName(catalog, c.slot, c.from)} to ${optionName(catalog, c.slot, c.to)}.`}
                </li>
              ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-solid" onClick={() => send({ type: "ACCEPT" })}>
              Make these changes
            </button>
            <button type="button" className="btn" onClick={() => send({ type: "CANCEL" })}>
              Keep as it was
            </button>
          </div>
        </div>
      ) : null}
    </fieldset>
  );
}

function Engraving({ onFocus }: { onFocus: () => void }) {
  const { design, catalog } = StudioActor.useSelector((s) => s.context);
  const { send } = StudioActor.useActorRef();
  const [refused, setRefused] = useState(false);
  const max = Math.min(
    ...catalog.rules.flatMap((r) =>
      r.kind === "limit" && r.when.every((c) => c.in.includes(design[c.slot])) ? [r.max] : [],
    ),
    60,
  );
  return (
    <div onFocus={onFocus}>
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <label htmlFor="engraving" className="font-medium">
          Engraving
        </label>
        <span className="tabular text-[0.9375rem] text-soft">
          {design.engraving.length} of {max}
        </span>
      </div>
      <input
        id="engraving"
        className="field"
        value={design.engraving}
        maxLength={max}
        autoComplete="off"
        spellCheck={false}
        placeholder="A name, a date, a few words"
        aria-describedby="engraving-help"
        aria-invalid={refused}
        onChange={(e) => {
          const text = [...e.target.value].filter((c) => ENGRAVING_PATTERN.test(c)).join("");
          setRefused(text !== e.target.value);
          send({ type: "ENGRAVE", text: text.slice(0, max) });
        }}
      />
      <p
        id="engraving-help"
        role={refused ? "alert" : undefined}
        className={`mt-2 text-sm ${refused ? "text-alert" : "text-soft"}`}
      >
        {refused
          ? "That character cannot be cut. Use A to Z, digits, spaces and . , & ' · : / + -"
          : `Cut into the ring around the case back. +${formatPaise(catalog.engravingPrice)}`}
      </p>
    </div>
  );
}
