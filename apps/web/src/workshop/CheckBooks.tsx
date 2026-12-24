"use client";

import { useState } from "react";
import { api, explain } from "@/lib/api";

/** Compares orders, payments and stock now. The same check runs by itself every hour. */
export function CheckBooks() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string[] | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const found = await api.workshop.check();
      setResult(found.map((f) => `${f.order}: ${f.problem}${f.repaired ? ". Repaired." : "."}`));
    } catch (e) {
      setResult([explain(e)]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-6">
      <button type="button" className="btn" disabled={busy} onClick={() => void run()}>
        {busy ? "Checking…" : "Check orders, payments and stock"}
      </button>
      <div role="status" className="mt-3">
        {result?.length === 0 ? <p>Everything adds up.</p> : null}
        {result?.length ? (
          <ul>
            {result.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
