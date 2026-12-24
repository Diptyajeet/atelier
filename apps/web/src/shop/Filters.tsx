"use client";

import Form from "next/form";
import { SLOT_NAMES, type SlotId } from "@atelier/domain";

/** Works as a plain form without scripts. With scripts it applies as soon as a choice is made. */
export function Filters({
  chosen,
  options,
}: {
  chosen: Record<string, string>;
  options: { slot: SlotId; choices: { id: string; name: string }[] }[];
}) {
  return (
    <Form
      action="/collection"
      aria-label="Filter the collection"
      className="grid grid-cols-3 items-end gap-2 md:flex md:gap-3"
    >
      {options.map(({ slot, choices }) => (
        <label key={slot} className="block text-sm text-soft">
          {SLOT_NAMES[slot]}
          <select
            name={slot}
            key={chosen[slot]}
            defaultValue={chosen[slot]}
            className="field mt-1 min-w-0 px-2 md:min-w-36 md:px-3 [&>option]:bg-raised"
            onChange={(e) => {
              const form = e.currentTarget.form!;
              // Empty choices stay out of the address.
              for (const s of form.querySelectorAll("select")) s.disabled = s.value === "";
              form.requestSubmit();
              for (const s of form.querySelectorAll("select")) s.disabled = false;
            }}
          >
            <option value="">Any</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      <noscript>
        <button className="btn">Apply</button>
      </noscript>
    </Form>
  );
}
