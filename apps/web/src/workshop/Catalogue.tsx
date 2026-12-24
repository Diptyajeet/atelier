"use client";

import { useEffect, useState } from "react";
import { formatPaise, SLOT_NAMES, SLOTS, type Catalog, type Option } from "@atelier/domain";
import { api } from "@/lib/api";
import { showDay } from "@/lib/words";
import { useAct } from "./act";
import { Rules } from "./Rules";

interface Props {
  live: Catalog;
  draft: Catalog | null;
  stamp: string | null;
  problems: string[];
  changes: string[];
  versions: { id: number; note: string | null; publishedAt: Date | null }[];
  mayEdit: boolean;
  mayPublish: boolean;
}

export function Catalogue({ live, draft, stamp, problems, changes, versions, mayEdit, mayPublish }: Props) {
  const { act, busy, news } = useAct();
  const [form, setForm] = useState(draft ?? live);
  const [note, setNote] = useState("");
  // A new stamp means the stored draft changed, so the form continues from that. Open sections stay open.
  const [seen, setSeen] = useState(stamp);
  if (seen !== stamp) {
    setSeen(stamp);
    setForm(draft ?? live);
    if (!stamp) setNote("");
  }
  const editing = Boolean(draft) && mayEdit;
  const dirty = editing && JSON.stringify(form) !== JSON.stringify(draft);

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const setOption = (o: Option, change: Partial<Option>) =>
    setForm({ ...form, options: form.options.map((x) => (x === o ? { ...x, ...change } : x)) });
  const save = () => {
    const { version: _, ...catalog } = form;
    return act(() => api.workshop.saveDraft({ stamp: stamp!, catalog: catalog as never }), "Draft saved.");
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <h1 className="display text-5xl md:text-6xl">Catalogue</h1>
          <p className="mt-3 max-w-[60ch] text-soft">
            {draft
              ? `Draft of version ${draft.version}. The shop still sells version ${live.version}.`
              : `The shop sells version ${live.version}. Changes start as a draft, and saved designs and orders keep the prices they were made with.`}
          </p>
        </div>
        {mayEdit && !draft ? (
          <button
            type="button"
            className="btn btn-solid"
            disabled={busy}
            onClick={() => void act(() => api.workshop.startDraft())}
          >
            Start a draft
          </button>
        ) : null}
      </div>
      {news}

      {draft ? (
        <section aria-labelledby="ready" className="mt-8 grid gap-x-16 gap-y-6 bg-raised p-5 md:p-7 lg:grid-cols-2">
          <div>
            <h2 id="ready" className="font-medium">
              {problems.length ? "This draft cannot be published yet" : "What this draft changes"}
            </h2>
            <ul className="mt-2 max-h-56 overflow-y-auto text-[0.9375rem]" tabIndex={0} aria-labelledby="ready">
              {problems.map((p) => (
                <li key={p} className="py-1 text-alert">
                  {p}
                </li>
              ))}
              {problems.length
                ? null
                : changes.map((c) => (
                    <li key={c} className="py-1 text-soft">
                      {pretty(c)}
                    </li>
                  ))}
              {problems.length || changes.length ? null : <li className="py-1 text-soft">Nothing so far.</li>}
            </ul>
          </div>
          <div className="lg:justify-self-end">
            {mayPublish ? (
              <form
                className="max-w-sm"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(
                    () => api.workshop.publishDraft({ stamp: stamp!, note }),
                    "Published. The shop uses it now.",
                  );
                }}
              >
                <label className="font-medium">
                  Note for this version
                  <input
                    className="field mt-1.5"
                    required
                    minLength={3}
                    maxLength={200}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <button
                  className="btn btn-solid mt-3"
                  disabled={busy || dirty || problems.length > 0 || changes.length === 0}
                >
                  Publish version {draft.version}
                </button>
                {dirty ? <p className="mt-2 text-[0.9375rem] text-soft">Save your changes first.</p> : null}
              </form>
            ) : (
              <p className="max-w-[36ch] text-soft">An owner publishes the draft when it is ready.</p>
            )}
            {editing ? (
              <button
                type="button"
                className="link mt-4 min-h-11"
                disabled={busy}
                onClick={() => void act(() => api.workshop.dropDraft(), "The draft is gone.")}
              >
                Throw this draft away
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="base" className="mt-12">
        <h2 id="base" className="display text-3xl">
          Every watch
        </h2>
        <div className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-3">
          <Money
            label="Base price"
            value={form.basePrice}
            edit={editing}
            set={(basePrice) => setForm({ ...form, basePrice })}
          />
          <Money
            label="Engraving"
            value={form.engravingPrice}
            edit={editing}
            set={(engravingPrice) => setForm({ ...form, engravingPrice })}
          />
          <Whole
            label="Working days"
            value={form.baseDays}
            edit={editing}
            set={(baseDays) => setForm({ ...form, baseDays })}
          />
        </div>
      </section>

      <section aria-labelledby="parts" className="mt-12">
        <h2 id="parts" className="display text-3xl">
          Parts
        </h2>
        <p className="mt-2 max-w-[60ch] text-soft">
          Every part here has a 3D model, so parts can be changed or discontinued, but not invented.
        </p>
        {SLOTS.map((slot) => {
          const options = form.options.filter((o) => o.slot === slot);
          return (
            <details key={slot} className="border-b border-line" open={slot === "metal"}>
              <summary className="flex min-h-13 cursor-pointer items-center justify-between py-2 font-medium">
                {SLOT_NAMES[slot]}
                <span className="font-normal text-soft">
                  {options.filter((o) => o.status === "active").length} for sale
                </span>
              </summary>
              <ul className="pb-6">
                {options.map((o) => (
                  <li
                    key={o.id}
                    className="grid gap-x-4 gap-y-3 border-t border-line py-4 lg:grid-cols-[12rem_1fr_9rem_6rem_13rem]"
                  >
                    {editing ? (
                      <>
                        <Words label="Name" value={o.name} max={60} set={(name) => setOption(o, { name })} />
                        <Words
                          label="Description"
                          value={o.description}
                          max={200}
                          set={(description) => setOption(o, { description })}
                        />
                      </>
                    ) : (
                      <>
                        <p>{o.name}</p>
                        <p className="text-soft">{o.description}</p>
                      </>
                    )}
                    <Money label="Price" value={o.price} edit={editing} set={(price) => setOption(o, { price })} />
                    <Whole label="Days" value={o.days} edit={editing} set={(days) => setOption(o, { days })} />
                    {editing ? (
                      <label className="text-[0.9375rem]">
                        For sale
                        <select
                          className="field mt-1"
                          value={o.status === "active" ? "" : (o.nearest ?? "none")}
                          onChange={(e) => {
                            const { nearest: _, ...rest } = o;
                            const value = e.target.value;
                            const next: Option =
                              value === ""
                                ? { ...rest, status: "active" }
                                : { ...rest, status: "discontinued", ...(value === "none" ? {} : { nearest: value }) };
                            setForm({ ...form, options: form.options.map((x) => (x === o ? next : x)) });
                          }}
                        >
                          <option value="">Yes</option>
                          <option value="none">No</option>
                          {options
                            .filter((x) => x !== o && x.status === "active")
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                No, offer {x.name}
                              </option>
                            ))}
                        </select>
                      </label>
                    ) : (
                      <p className="text-soft">{o.status === "active" ? "For sale" : "Discontinued"}</p>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </section>

      <Rules catalog={form} edit={editing} set={(rules) => setForm({ ...form, rules })} />

      <section aria-labelledby="versions" className="mt-14">
        <h2 id="versions" className="display text-3xl">
          Published versions
        </h2>
        <ol className="mt-4 max-w-3xl">
          {versions.map((v) => (
            <li key={v.id} className="flex justify-between gap-6 border-t border-line py-2.5">
              <span>
                Version {v.id}
                {v.note ? <span className="text-soft">. {v.note}</span> : null}
              </span>
              <span className="text-soft">{v.publishedAt ? showDay(v.publishedAt) : ""}</span>
            </li>
          ))}
        </ol>
      </section>

      {dirty ? (
        <div className="sticky bottom-0 -mx-5 mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-ground px-5 py-3 md:-mx-10 md:px-10">
          <p>You have unsaved changes.</p>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => setForm(draft!)}>
              Undo them
            </button>
            <button type="button" className="btn btn-solid" disabled={busy} onClick={() => void save()}>
              Save draft
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** "strap/tan price: 0 → 5000" reads better with the amounts in rupees. */
function pretty(line: string): string {
  return line.replace(
    /([pP]rice): (\d+) → (\d+)/,
    (_, word: string, a: string, b: string) => `${word}: ${formatPaise(+a)} → ${formatPaise(+b)}`,
  );
}

interface NumberProps {
  label: string;
  value: number;
  edit: boolean;
  set: (value: number) => void;
}
function Money({ label, value, edit, set }: NumberProps) {
  if (!edit) return <Fixed label={label}>{formatPaise(value)}</Fixed>;
  return (
    <label className="text-[0.9375rem]">
      {label} in rupees
      <input
        type="number"
        min={0}
        step={1}
        className="field tabular mt-1"
        value={value / 100}
        onChange={(e) => set(Math.max(0, Math.round(Number(e.target.value) * 100)))}
      />
    </label>
  );
}
function Whole({ label, value, edit, set }: NumberProps) {
  if (!edit) return <Fixed label={label}>{value}</Fixed>;
  return (
    <label className="text-[0.9375rem]">
      {label}
      <input
        type="number"
        min={0}
        max={365}
        className="field tabular mt-1"
        value={value}
        onChange={(e) => set(Math.min(365, Math.max(0, Math.round(Number(e.target.value)))))}
      />
    </label>
  );
}
function Words({
  label,
  value,
  max,
  set,
}: {
  label: string;
  value: string;
  max: number;
  set: (value: string) => void;
}) {
  return (
    <label className="text-[0.9375rem]">
      {label}
      <input className="field mt-1" maxLength={max} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );
}
const Fixed = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <p className="tabular">
    <span className="text-soft">{label} </span>
    {children}
  </p>
);
