"use client";

import { useState } from "react";
import { api, explain } from "@/lib/api";
import type { Outcome } from "@/server/payments/simulator";

const CHOICES: { id: Outcome; name: string; detail: string }[] = [
  { id: "success", name: "Pay", detail: "The payment works and the shop hears about it at once." },
  { id: "failure", name: "Fail", detail: "The bank says no. You can try again from the order page." },
  { id: "delay", name: "Pay, with a slow message", detail: "The shop hears about it 12 seconds later." },
  {
    id: "duplicate",
    name: "Pay, with repeated messages",
    detail: "The shop gets the same message four times. It must count once.",
  },
  {
    id: "reversed",
    name: "Pay, with messages out of order",
    detail: "An older “failed” message arrives after “paid”.",
  },
  { id: "quiet", name: "Pay, and lose the message", detail: "The shop hears nothing until its own check asks." },
];

/** Plays the part of a bank. Each choice shows one of the ways real payment messages go wrong. */
export function Simulator({ reference, returnTo }: { reference: string; returnTo: string }) {
  const [outcome, setOutcome] = useState<Outcome>("success");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const go = async () => {
    setState({ busy: true });
    try {
      const { returnTo: to } = await api.orders.simulate({ reference, outcome });
      window.location.assign(to);
    } catch (e) {
      setState({ error: explain(e) });
    }
  };
  return (
    <form
      className="mt-8"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <fieldset>
        <legend className="font-medium">How should this payment go?</legend>
        <div className="mt-2">
          {CHOICES.map((c) => (
            <label key={c.id} className="flex gap-3 border-t border-line py-3">
              <input
                type="radio"
                name="outcome"
                className="mt-1 size-4 accent-ink"
                checked={outcome === c.id}
                onChange={() => setOutcome(c.id)}
              />
              <span>
                {c.name}
                <span className="block text-sm text-soft">{c.detail}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p role="alert" className="mt-3 text-alert empty:hidden">
        {state.error}
      </p>
      <div className="mt-5 flex gap-2">
        <button className="btn btn-solid" disabled={state.busy}>
          {state.busy ? "One moment…" : "Continue"}
        </button>
        <a className="btn" href={returnTo}>
          Leave without paying
        </a>
      </div>
    </form>
  );
}
