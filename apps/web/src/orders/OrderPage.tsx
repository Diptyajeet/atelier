"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  DELIVERY,
  inProduction,
  PRODUCTION,
  STATE_NAMES,
  STATES,
  type DeliveryId,
  type OrderState,
} from "@atelier/domain";
import type { PartId } from "@atelier/watch";
import { api, explain } from "@/lib/api";
import { showDay, showMoment } from "@/lib/words";
import { useStage, withDirector } from "@/stage/StageHost";
import { StudioActor } from "@/studio/StudioProvider";
import { TurnArea } from "@/studio/TurnArea";
import { DemoNote } from "@/ui/DemoNote";
import type { OrderView } from "@/server/orders/read";
import { goPay } from "./pay";
import { Sums } from "./Sums";

/** Parts that lie finished on the bench at the end of each stage. */
const MADE: Record<string, readonly PartId[]> = {
  casework: ["case", "crown", "back", "bezel", "crystal"],
  dialwork: ["dial", "ring"],
  movement: ["plate", "train", "balance", "bridges"],
};
const REST: readonly PartId[] = ["hourHand", "minuteHand", "secondHand", "strap12", "strap6", "buckle"];
const LINE: OrderState[] = ["paid", ...PRODUCTION.map((s) => s.id), "shipped", "delivered"];

function onTheBench(state: OrderState): { open: number; missing: PartId[] } {
  const at = LINE.indexOf(state);
  if (at === -1 || at >= LINE.indexOf("assembly")) return { open: 0, missing: [] };
  const missing = Object.entries(MADE).flatMap(([stage, parts]) =>
    at >= LINE.indexOf(stage as OrderState) ? [] : [...parts],
  );
  return { open: 1, missing: [...missing, ...REST] };
}

const SAYS: Partial<Record<OrderState, string>> = {
  pending: "We hold every part for you while you pay.",
  paid: "The workshop has your order and starts shortly.",
  shipped: "It passed every test and left the workshop.",
  delivered: "Your watch has arrived.",
  expired: "The time to pay ran out, so the parts are free again. Nothing was charged.",
  cancelled: "This order was stopped.",
  refunded: "The simulated payment was sent back.",
};

export function OrderPage({ order, mail }: { order: OrderView; mail: boolean }) {
  const router = useRouter();
  const studio = StudioActor.useActorRef();
  const { show, setScene, tier } = useStage();
  const [trouble, setTrouble] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const { state, selection } = order;
  const making = inProduction(state) && state !== "delivered";

  // New stages appear by themselves. A hidden tab does not ask.
  useEffect(() => {
    if (!making && state !== "pending") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) router.refresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [making, state, router]);

  const design = JSON.stringify(selection);
  useEffect(() => {
    setScene("shared");
    const later = setTimeout(() => show(JSON.parse(design) as typeof selection, true));
    const wide = matchMedia("(min-width: 768px)");
    const fit = () => void withDirector().then((d) => d.setInset(wide.matches ? 0.33 : 0, wide.matches ? 0 : 0.46));
    fit();
    wide.addEventListener("change", fit);
    return () => {
      clearTimeout(later);
      wide.removeEventListener("change", fit);
      show(studio.getSnapshot().context.design, true);
      void withDirector().then((d) => d.setBuild());
    };
  }, [design, show, setScene, studio]);

  useEffect(() => {
    const { open, missing } = onTheBench(state);
    void withDirector().then((d) => {
      d.setBuild(open, missing);
      d.setPose(open ? "laid" : "studio");
    });
  }, [state]);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setTrouble("");
    try {
      await work();
      router.refresh();
    } catch (e) {
      setTrouble(explain(e));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  const when = (to: OrderState) =>
    order.events.find((e) =>
      e.event.type === "advanced" ? e.event.to === to : to === "paid" && e.event.type === "paid",
    )?.at;
  const stage = PRODUCTION.find((s) => s.id === state);
  const now = LINE.indexOf(state);
  const failed = state === "pending" && order.payment?.status === "failed";
  const { address } = order;

  return (
    <div className="relative">
      <div className="sticky top-0 h-[54svh] md:h-svh">
        <TurnArea
          wheel={false}
          label={
            now >= 0 && now < LINE.indexOf("assembly")
              ? "The finished parts of your watch, laid out before assembly."
              : "Your watch."
          }
          right="md:right-[32rem]"
        />
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label="Your order"
        className="relative bg-ground px-5 pb-16 pt-8 md:absolute md:inset-y-0 md:right-0 md:w-[32rem] md:overflow-y-auto md:border-l md:border-line md:px-10 md:pt-28"
      >
        <p className="text-soft">Order {order.number}</p>
        <div role="status">
          <h1 className="display mt-1 text-5xl">{STATE_NAMES[state]}</h1>
          <p className="mt-3">
            {failed
              ? "The payment did not go through. We still hold the parts, so you can try again."
              : (stage?.detail ?? SAYS[state])}
          </p>
        </div>
        {state === "pending" && order.holdUntil ? (
          <p className="mt-2 text-[0.9375rem] text-soft">Parts are held until {showMoment(order.holdUntil)}.</p>
        ) : null}
        {making && order.dueOn ? (
          <p className="mt-2 text-[0.9375rem] text-soft">
            Expected on {showDay(order.dueOn)}. In this demo a stage takes under a minute.
          </p>
        ) : null}
        {state === "pending" && order.mine ? (
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-solid"
              disabled={busy}
              onClick={() =>
                void act(async () =>
                  goPay(
                    await api.orders.pay({
                      slug: order.slug,
                      provider: (order.payment?.provider ?? "simulator") as "simulator",
                    }),
                    order.slug,
                  ),
                )
              }
            >
              {failed ? "Try again" : "Pay now"}
            </button>
          </div>
        ) : null}

        {now >= 0 ? (
          <ol className="mt-9" aria-label="Stages">
            {LINE.map((id, i) => (
              <li
                key={id}
                aria-current={i === now ? "step" : undefined}
                className={`flex items-baseline justify-between gap-4 border-t border-line py-2 ${i > now ? "text-soft" : ""} ${i === now ? "font-medium" : ""}`}
              >
                <span>
                  {STATE_NAMES[id]}
                  <span className="sr-only">{i < now ? ", done" : i === now ? ", now" : ", still to come"}</span>
                </span>
                <span className="tabular text-sm text-soft">{when(id) ? showMoment(when(id)!) : ""}</span>
              </li>
            ))}
          </ol>
        ) : null}

        <h2 className="mt-10 font-medium">What you ordered</h2>
        <Sums
          lines={order.lines}
          coupon={order.coupon}
          sums={{
            goods: order.goods,
            discount: order.discount,
            delivery: order.deliveryPrice,
            total: order.total,
            taxable: order.taxable,
            tax: order.tax,
          }}
        />
        <h2 className="mt-10 font-medium">{DELIVERY[order.delivery as DeliveryId].name}</h2>
        <address className="mt-1 not-italic text-soft">
          {address.name}
          {address.line1
            ? `, ${[address.line1, address.line2, `${address.city} ${address.pin}`, STATES[address.state!]].filter(Boolean).join(", ")}`
            : ". By appointment in Bengaluru"}
        </address>
        <p className="mt-1 text-soft">
          {mail ? `Updates go to ${order.email}.` : "This demo sends no mail. Keep this page to follow your watch."}
        </p>
        <p role="alert" className="mt-6 text-alert empty:hidden">
          {trouble}
        </p>
        {order.mine && ["pending", "paid", "parts"].includes(state) ? (
          asking ? (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span>Cancel this order?</span>
              <button
                type="button"
                className="btn"
                disabled={busy}
                autoFocus
                onClick={() => void act(() => api.orders.cancel({ slug: order.slug }))}
              >
                Cancel the order
              </button>
              <button type="button" className="btn" onClick={() => setAsking(false)}>
                Keep it
              </button>
            </div>
          ) : (
            <button type="button" className="link mt-6 min-h-11" onClick={() => setAsking(true)}>
              Cancel this order
            </button>
          )
        ) : null}
        <div className="mt-10">
          <DemoNote />
        </div>
        {tier === "still" ? null : <p className="mt-6 text-sm text-soft">Drag the watch to turn it.</p>}
      </div>
    </div>
  );
}
