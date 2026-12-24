import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can, DELIVERY, formatPaise, SLOT_NAMES, SLOTS, STATE_NAMES, STATES, type DeliveryId } from "@atelier/domain";
import { showDay, showMoment } from "@/lib/words";
import { getCatalog } from "@/server/context";
import { AppError } from "@/server/errors";
import { orderDetail } from "@/server/workshop/board";
import { openWorkshop } from "@/server/workshop/open";
import { OrderActions } from "@/workshop/OrderActions";

export const metadata: Metadata = { title: "Order" };

export default async function WorkshopOrderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { db, actor } = await openWorkshop(`/workshop/orders/${slug}`);
  const catalog = await getCatalog();
  const o = await orderDetail(db, actor, slug).catch((e: unknown) => {
    if (e instanceof AppError && e.code === "not_found") notFound();
    throw e;
  });
  const contact = o.contact;
  return (
    <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[1fr_1fr]">
      <div>
        <p className="text-soft">
          {o.number}
          {o.demo ? ", an invented sample order" : ""}
        </p>
        <h1 className="display mt-1 text-5xl md:text-6xl">{STATE_NAMES[o.state]}</h1>
        {o.dueOn && o.state !== "delivered" ? <p className="mt-3 text-soft">Expected on {showDay(o.dueOn)}.</p> : null}
        <OrderActions
          slug={o.slug}
          next={can(actor.role, "order.advance") ? o.next : null}
          mayCancel={o.mayCancel}
          mayRefund={o.mayRefund}
        />
        <h2 className="mt-12 font-medium">History</h2>
        <ol className="mt-3">
          {o.events.map((e) => (
            <li key={e.number} className="flex justify-between gap-6 border-t border-line py-2">
              <span>
                {e.event.type === "advanced"
                  ? STATE_NAMES[e.event.to]
                  : e.event.type.charAt(0).toUpperCase() + e.event.type.slice(1).replace(/-/g, " ")}
                <span className="block text-sm text-soft">by {e.actor}</span>
              </span>
              <span className="tabular text-sm text-soft">{showMoment(e.at)}</span>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <h2 className="font-medium">The watch</h2>
        <dl className="mt-3">
          {SLOTS.map((slot) => (
            <div key={slot} className="flex justify-between gap-6 border-t border-line py-2">
              <dt className="text-soft">{SLOT_NAMES[slot]}</dt>
              <dd className="text-right">
                {catalog.options.find((x) => x.slot === slot && x.id === o.selection[slot])?.name ?? o.selection[slot]}
              </dd>
            </div>
          ))}
          <div className="flex justify-between gap-6 border-t border-line py-2">
            <dt className="text-soft">Engraving</dt>
            <dd className="text-right">{o.selection.engraving || "None"}</dd>
          </div>
          <div className="flex justify-between gap-6 border-t border-line py-2">
            <dt className="text-soft">Total</dt>
            <dd className="tabular font-medium">{formatPaise(o.total)}</dd>
          </div>
        </dl>
        <h2 className="mt-10 font-medium">{DELIVERY[o.delivery as DeliveryId].name}</h2>
        {contact ? (
          <address className="mt-2 not-italic text-soft">
            {[
              contact.address.name,
              contact.address.line1,
              contact.address.line2,
              [contact.address.city, contact.address.pin].filter(Boolean).join(" "),
              STATES[contact.address.state ?? ""],
              contact.address.phone,
              contact.email.includes("@") ? contact.email : "",
            ]
              .filter(Boolean)
              .join(", ")}
          </address>
        ) : (
          <p className="mt-2 text-soft">Your role does not include customer details.</p>
        )}
        <h2 className="mt-10 font-medium">Payments</h2>
        {o.payments.length ? null : <p className="mt-2 text-soft">None.</p>}
        <ul className="mt-2">
          {o.payments.map((p) => (
            <li key={p.id} className="flex justify-between gap-6 border-t border-line py-2">
              <span>
                {p.status.charAt(0).toUpperCase() + p.status.slice(1)}
                <span className="block text-sm text-soft">{p.provider}</span>
              </span>
              <span className="tabular">{formatPaise(p.amount)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
