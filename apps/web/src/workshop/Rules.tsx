"use client";

import { useState } from "react";
import { formatPaise, SLOT_NAMES, SLOTS, type Catalog, type Rule, type SlotId } from "@atelier/domain";

const list = new Intl.ListFormat("en-IN", { type: "disjunction" });

/** A rule as one sentence. */
export function sayRule(rule: Rule, catalog: Catalog): string {
  const names = (slot: SlotId, ids: string[]) =>
    list.format(ids.map((id) => catalog.options.find((o) => o.slot === slot && o.id === id)?.name ?? id));
  const when = rule.when.map((c) => `${SLOT_NAMES[c.slot].toLowerCase()} is ${names(c.slot, c.in)}`).join(" and ");
  if (rule.kind === "requires")
    return `When ${when}, ${SLOT_NAMES[rule.slot].toLowerCase()} must be ${names(rule.slot, rule.allowed)}.`;
  if (rule.kind === "excludes")
    return `When ${when}, ${SLOT_NAMES[rule.slot].toLowerCase()} cannot be ${names(rule.slot, rule.blocked)}.`;
  if (rule.kind === "limit") return `When ${when}, the engraving has at most ${rule.max} characters.`;
  return `When ${when}, the price changes by ${formatPaise(rule.amount)} (${rule.label}).`;
}

export function Rules({ catalog, edit, set }: { catalog: Catalog; edit: boolean; set: (rules: Rule[]) => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <section aria-labelledby="rules" className="mt-14">
      <h2 id="rules" className="display text-3xl">
        Rules
      </h2>
      <p className="mt-2 max-w-[60ch] text-soft">
        Which parts go together. Visitors read the reason when a choice is not possible.
      </p>
      <ul className="mt-4">
        {catalog.rules.map((rule) => {
          const text = rule.kind === "price" ? rule.label : rule.reason;
          return (
            <li
              key={rule.id}
              className="grid items-center gap-x-8 gap-y-2 border-t border-line py-3 lg:grid-cols-[1fr_1fr_auto]"
            >
              <p>{sayRule(rule, catalog)}</p>
              {edit ? (
                <input
                  aria-label={`${rule.kind === "price" ? "Label" : "Reason"} for: ${sayRule(rule, catalog)}`}
                  className="field"
                  maxLength={200}
                  value={text}
                  onChange={(e) =>
                    set(
                      catalog.rules.map((r) =>
                        r !== rule
                          ? r
                          : r.kind === "price"
                            ? { ...r, label: e.target.value }
                            : { ...r, reason: e.target.value },
                      ),
                    )
                  }
                />
              ) : (
                <p className="text-soft">{text}</p>
              )}
              {edit ? (
                <button type="button" className="btn" onClick={() => set(catalog.rules.filter((r) => r !== rule))}>
                  Remove<span className="sr-only"> rule: {sayRule(rule, catalog)}</span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {edit && !adding ? (
        <button type="button" className="btn mt-4" onClick={() => setAdding(true)}>
          Add a rule
        </button>
      ) : null}
      {adding ? (
        <NewRule
          catalog={catalog}
          cancel={() => setAdding(false)}
          add={(rule) => {
            set([...catalog.rules, rule]);
            setAdding(false);
          }}
        />
      ) : null}
    </section>
  );
}

const KINDS = {
  excludes: "cannot be",
  requires: "must be",
  limit: "limits the engraving to",
  price: "changes the price by",
};

function NewRule({ catalog, add, cancel }: { catalog: Catalog; add: (rule: Rule) => void; cancel: () => void }) {
  const [kind, setKind] = useState<Rule["kind"]>("excludes");
  const [when, setWhen] = useState<{ slot: SlotId; in: string[] }>({ slot: "metal", in: [] });
  const [then, setThen] = useState<{ slot: SlotId; in: string[] }>({ slot: "strap", in: [] });
  const [amount, setAmount] = useState(20);
  const [reason, setReason] = useState("");
  const pairs = kind === "excludes" || kind === "requires";
  const ready = when.in.length > 0 && (!pairs || then.in.length > 0) && reason.trim().length > 0;
  const finish = () => {
    const base = { id: `rule-${crypto.randomUUID().slice(0, 8)}`, when: [when] };
    const why = reason.trim();
    add(
      kind === "excludes"
        ? { ...base, kind, slot: then.slot, blocked: then.in, reason: why }
        : kind === "requires"
          ? { ...base, kind, slot: then.slot, allowed: then.in, reason: why }
          : kind === "limit"
            ? { ...base, kind, field: "engraving", max: Math.min(60, Math.max(0, Math.round(amount))), reason: why }
            : { ...base, kind, amount: Math.round(amount * 100), label: why },
    );
  };
  return (
    <form
      className="mt-5 max-w-4xl bg-raised p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) finish();
      }}
    >
      <h3 className="font-medium">New rule</h3>
      <div className="mt-4 grid gap-8 md:grid-cols-2">
        <Choose
          catalog={catalog}
          label="When"
          value={when}
          set={(next) => {
            setWhen(next);
            // A rule is about two different parts.
            if (next.slot === then.slot) setThen({ slot: SLOTS.find((s) => s !== next.slot)!, in: [] });
          }}
        />
        <div>
          <label className="text-[0.9375rem]">
            Then it
            <select className="field mt-1" value={kind} onChange={(e) => setKind(e.target.value as Rule["kind"])}>
              {Object.entries(KINDS).map(([k, text]) => (
                <option key={k} value={k}>
                  {k === "excludes" || k === "requires" ? `decides what another part ${text}` : text}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-4">
            {pairs ? (
              <Choose
                catalog={catalog}
                label={`This part ${KINDS[kind]}`}
                value={then}
                set={setThen}
                without={when.slot}
              />
            ) : (
              <label className="text-[0.9375rem]">
                {kind === "limit" ? "Characters" : "Rupees, with a minus to lower the price"}
                <input
                  type="number"
                  className="field tabular mt-1"
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                />
              </label>
            )}
          </div>
        </div>
      </div>
      <label className="mt-6 block text-[0.9375rem]">
        {kind === "price" ? "Name on the price list" : "Reason, as visitors read it"}
        <input className="field mt-1" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="mt-5 flex gap-2">
        <button className="btn btn-solid" disabled={!ready}>
          Add rule
        </button>
        <button type="button" className="btn" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Choose(props: {
  catalog: Catalog;
  label: string;
  value: { slot: SlotId; in: string[] };
  set: (value: { slot: SlotId; in: string[] }) => void;
  without?: SlotId;
}) {
  const { catalog, label, value, set, without } = props;
  return (
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <label className="text-[0.9375rem]">
        {label}
        <select
          className="field mt-1"
          value={value.slot}
          onChange={(e) => set({ slot: e.target.value as SlotId, in: [] })}
        >
          {SLOTS.filter((s) => s !== without).map((s) => (
            <option key={s} value={s}>
              {SLOT_NAMES[s]}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-2 flex flex-wrap gap-x-5">
        {catalog.options
          .filter((o) => o.slot === value.slot)
          .map((o) => (
            <label key={o.id} className="flex min-h-10 items-center gap-2 text-[0.9375rem]">
              <input
                type="checkbox"
                checked={value.in.includes(o.id)}
                onChange={(e) =>
                  set({ ...value, in: e.target.checked ? [...value.in, o.id] : value.in.filter((x) => x !== o.id) })
                }
              />
              {o.name}
            </label>
          ))}
      </div>
    </fieldset>
  );
}
