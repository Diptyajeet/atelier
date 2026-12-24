"use client";

import { useState } from "react";
import { formatPaise } from "@atelier/domain";
import { api } from "@/lib/api";
import { showDay } from "@/lib/words";
import { useAct } from "./act";

interface Coupon {
  code: string;
  kind: "percent" | "amount";
  value: number;
  minimum: number;
  cap: number | null;
  maxUses: number | null;
  uses: number;
  endsAt: Date;
  state: string;
}
const rupees = (value: FormDataEntryValue | null) => (value ? Math.round(Number(value) * 100) : null);

export function Coupons({ list, mayEdit }: { list: Coupon[]; mayEdit: boolean }) {
  const { act, busy, news } = useAct();
  const [kind, setKind] = useState<Coupon["kind"]>("percent");
  const [open, setOpen] = useState(false);
  const add = async (form: HTMLFormElement) => {
    const f = new FormData(form);
    const code = String(f.get("code"));
    const ok = await act(
      () =>
        api.workshop.addCoupon({
          code,
          kind,
          value: Math.round(Number(f.get("value")) * 100),
          minimum: rupees(f.get("minimum")) ?? 0,
          cap: kind === "percent" ? rupees(f.get("cap")) : null,
          maxUses: Number(f.get("maxUses")) || null,
          // Through the end of that day in India.
          endsAt: new Date(`${String(f.get("endsAt"))}T23:59:59+05:30`),
        }),
      `${code.toUpperCase()} works from now on.`,
    );
    if (ok) setOpen(false);
  };
  const field = (name: string, label: string, props: React.ComponentProps<"input"> = {}) => (
    <label className="text-[0.9375rem]">
      {label}
      <input name={name} className="field mt-1" type="number" min={0} {...props} />
    </label>
  );
  return (
    <>
      <h1 className="display text-5xl md:text-6xl">Coupons</h1>
      {news}
      <ul className="mt-8 max-w-4xl">
        {list.map((c) => (
          <li key={c.code} className="grid grid-cols-[1fr_auto] items-center gap-x-6 border-t border-line py-3">
            <div>
              <span className="font-medium">{c.code}</span>
              <span className="ml-3 text-soft">{c.state}</span>
              <p className="text-[0.9375rem] text-soft">
                {c.kind === "percent" ? `${c.value / 100}% off` : `${formatPaise(c.value)} off`}
                {c.cap ? `, at most ${formatPaise(c.cap)}` : ""}
                {c.minimum ? `, from ${formatPaise(c.minimum)}` : ""}. Used {c.uses}
                {c.maxUses ? ` of ${c.maxUses}` : ""} times. Until {showDay(c.endsAt)}.
              </p>
            </div>
            {mayEdit && c.state === "Running" ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void act(() => api.workshop.stopCoupon({ code: c.code }), `${c.code} is stopped.`)}
              >
                Stop<span className="sr-only"> {c.code}</span>
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {mayEdit && !open ? (
        <button type="button" className="btn mt-6" onClick={() => setOpen(true)}>
          New coupon
        </button>
      ) : null}
      {open ? (
        <form
          className="mt-8 max-w-2xl bg-raised p-5"
          onSubmit={(e) => {
            e.preventDefault();
            void add(e.currentTarget);
          }}
        >
          <h2 className="font-medium">New coupon</h2>
          <fieldset className="mt-3 flex gap-6">
            <legend className="sr-only">Kind</legend>
            {(["percent", "amount"] as const).map((k) => (
              <label key={k} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />
                {k === "percent" ? "Percent" : "Fixed amount"}
              </label>
            ))}
          </fieldset>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {field("code", "Code", {
              type: "text",
              required: true,
              autoFocus: true,
              className: "field mt-1 uppercase",
            })}
            {field("value", kind === "percent" ? "Percent off" : "Rupees off", {
              required: true,
              min: 1,
              ...(kind === "percent" ? { max: 90 } : {}),
            })}
            {field("minimum", "Smallest order in rupees")}
            {kind === "percent" ? field("cap", "Most it can take off, in rupees") : null}
            {field("maxUses", "How often it can be used in all")}
            {field("endsAt", "Last day", { type: "date", required: true })}
          </div>
          <div className="mt-5 flex gap-2">
            <button className="btn btn-solid" disabled={busy}>
              Create
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </>
  );
}
