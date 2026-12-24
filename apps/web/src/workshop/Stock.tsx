"use client";

import { Fragment, useState } from "react";
import type { SlotId } from "@atelier/domain";
import { api } from "@/lib/api";
import { useAct } from "./act";

interface Item {
  slot: string;
  option: string;
  slotName: string;
  name: string;
  onHand: number;
  reserved: number;
  lowAt: number;
}

export function Stock({ items, mayChange }: { items: Item[]; mayChange: boolean }) {
  const { act, busy, news } = useAct();
  const [open, setOpen] = useState<string | null>(null);
  const low = items.filter((i) => i.onHand - i.reserved <= i.lowAt);
  const change = async (item: Item, form: HTMLFormElement) => {
    const data = new FormData(form);
    const ok = await act(
      () =>
        api.workshop.adjustStock({
          slot: item.slot as SlotId,
          option: item.option,
          change: Number(data.get("change") || 0),
          lowAt: Number(data.get("lowAt")),
          reason: String(data.get("reason")),
        }),
      `${item.name} is up to date.`,
    );
    if (ok) setOpen(null);
  };
  return (
    <>
      <h1 className="display text-5xl md:text-6xl">Stock</h1>
      <p className="mt-3 max-w-[60ch] text-soft">
        Free parts are what is left after the ones held for orders.{" "}
        {low.length
          ? `Running low: ${low.map((i) => `${i.name} (${i.slotName.toLowerCase()})`).join(", ")}.`
          : "Nothing is running low."}
      </p>
      {news}
      <table className="mt-8 w-full max-w-4xl text-left">
        <thead className="text-[0.9375rem] text-soft">
          <tr>
            <th scope="col" className="py-2 font-normal">
              Part
            </th>
            {["On the shelf", "Held", "Free"].map((h) => (
              <th key={h} scope="col" className="px-1 py-2 text-right font-normal">
                {h}
              </th>
            ))}
            {mayChange ? (
              <th scope="col">
                <span className="sr-only">Change</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => {
            const key = `${item.slot}/${item.option}`;
            const free = item.onHand - item.reserved;
            const isLow = free <= item.lowAt;
            return (
              <Fragment key={key}>
                {items[i - 1]?.slot !== item.slot ? (
                  <tr>
                    <th scope="colgroup" colSpan={5} className="pt-6 pb-2 font-medium">
                      {item.slotName}
                    </th>
                  </tr>
                ) : null}
                <tr className="border-t border-line">
                  <th scope="row" className="py-1.5 font-normal">
                    {item.name}
                  </th>
                  <td className="tabular px-1 text-right">{item.onHand}</td>
                  <td className="tabular px-1 text-right text-soft">{item.reserved}</td>
                  <td className={`tabular px-1 text-right ${isLow ? "font-medium text-alert" : ""}`}>
                    {isLow ? <span className="mr-1.5 text-sm font-normal">low</span> : null}
                    {free}
                  </td>
                  {mayChange ? (
                    <td className="w-20 text-right">
                      <button
                        type="button"
                        className="link min-h-11 text-[0.9375rem]"
                        aria-expanded={open === key}
                        onClick={() => setOpen(open === key ? null : key)}
                      >
                        Change
                        <span className="sr-only">
                          {" "}
                          {item.slotName} {item.name}
                        </span>
                      </button>
                    </td>
                  ) : null}
                </tr>
                {open === key ? (
                  <tr>
                    <td colSpan={5} className="pb-6">
                      <form
                        className="grid gap-4 bg-raised p-4 sm:grid-cols-[8rem_8rem_1fr_auto] sm:items-end"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void change(item, e.currentTarget);
                        }}
                      >
                        <label className="text-[0.9375rem]">
                          Add or remove
                          <input
                            name="change"
                            type="number"
                            step={1}
                            autoFocus
                            defaultValue={0}
                            className="field mt-1"
                          />
                        </label>
                        <label className="text-[0.9375rem]">
                          Warn at
                          <input name="lowAt" type="number" min={0} defaultValue={item.lowAt} className="field mt-1" />
                        </label>
                        <label className="text-[0.9375rem]">
                          Reason
                          <input
                            name="reason"
                            required
                            minLength={3}
                            maxLength={200}
                            placeholder="Counted, delivery, broken…"
                            className="field mt-1"
                          />
                        </label>
                        <button className="btn btn-solid" disabled={busy}>
                          Save
                        </button>
                      </form>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
