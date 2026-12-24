"use client";

import { useState } from "react";
import { STATE_NAMES, type OrderState } from "@atelier/domain";
import { api } from "@/lib/api";
import { useAct } from "./act";

export function OrderActions(props: { slug: string; next: OrderState | null; mayCancel: boolean; mayRefund: boolean }) {
  const { slug, next, mayCancel, mayRefund } = props;
  const { act, busy, news } = useAct();
  const [asking, setAsking] = useState<"cancel" | "refund" | null>(null);
  const [reason, setReason] = useState("");
  const send = async () => {
    const ok = await act(
      () => api.workshop[asking!]({ slug, reason }),
      asking === "refund" ? "Refund asked for. The order changes when the payment provider confirms it." : "Cancelled.",
    );
    if (ok) {
      setAsking(null);
      setReason("");
    }
  };
  return (
    <div className="mt-6">
      {asking ? (
        <form
          className="max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label htmlFor="reason" className="font-medium">
            Why {asking === "refund" ? "refund this payment" : "cancel this order"}?
          </label>
          <p className="text-[0.9375rem] text-soft">
            {asking === "refund" ? "The full amount goes back." : "A payment is refunded and the parts are freed."} The
            reason is kept in the log.
          </p>
          <input
            id="reason"
            autoFocus
            required
            minLength={3}
            maxLength={200}
            className="field mt-2"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="mt-3 flex gap-2">
            <button className="btn btn-solid" disabled={busy}>
              {asking === "refund" ? "Refund" : "Cancel the order"}
            </button>
            <button type="button" className="btn" onClick={() => setAsking(null)}>
              Go back
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {next ? (
            <button
              type="button"
              className="btn btn-solid"
              disabled={busy}
              onClick={() => void act(() => api.workshop.move({ slug, to: next }), `Moved to ${STATE_NAMES[next]}.`)}
            >
              Move to: {STATE_NAMES[next]}
            </button>
          ) : null}
          {mayCancel ? (
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking("cancel")}>
              Cancel order
            </button>
          ) : null}
          {mayRefund ? (
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking("refund")}>
              Refund
            </button>
          ) : null}
        </div>
      )}
      {news}
    </div>
  );
}
