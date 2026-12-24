import type { Metadata } from "next";
import Link from "next/link";
import { formatPaise, ORDER_STATES, STATE_NAMES, type OrderState } from "@atelier/domain";
import { showDay } from "@/lib/words";
import { orderList } from "@/server/workshop/board";
import { openWorkshop } from "@/server/workshop/open";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const query = await searchParams;
  const { db, actor } = await openWorkshop("/workshop/orders");
  const state = ORDER_STATES.includes(query.state as OrderState) ? (query.state as OrderState) : undefined;
  const before = Number(query.before);
  const { orders, next } = await orderList(db, actor, {
    ...(state ? { state } : {}),
    ...(Number.isSafeInteger(before) && before > 0 ? { before } : {}),
  });
  return (
    <>
      <h1 className="display text-5xl md:text-6xl">Orders</h1>
      <form className="mt-6 flex max-w-md items-end gap-2">
        <div className="flex-1">
          <label htmlFor="state" className="text-[0.9375rem] font-medium">
            Show
          </label>
          <select id="state" name="state" defaultValue={state ?? ""} className="field mt-1.5">
            <option value="">All orders</option>
            {ORDER_STATES.map((s) => (
              <option key={s} value={s}>
                {STATE_NAMES[s]}
              </option>
            ))}
          </select>
        </div>
        <button className="btn">Show</button>
      </form>
      {orders.length === 0 ? <p className="mt-8 text-soft">No orders here.</p> : null}
      <ul className="mt-8">
        {orders.map((o) => (
          <li key={o.id} className="border-t border-line">
            <Link
              href={`/workshop/orders/${o.slug}`}
              className="grid grid-cols-2 gap-x-6 py-3 underline-offset-4 hover:underline md:grid-cols-[7rem_1fr_1fr_1fr_8rem]"
            >
              <span className="tabular font-medium">{o.number}</span>
              <span className="text-right md:text-left">{STATE_NAMES[o.state]}</span>
              <span className="text-soft">{o.customer ?? "Name hidden for your role"}</span>
              <span className="text-right text-soft md:text-left">{showDay(o.createdAt)}</span>
              <span className="tabular text-right max-md:col-span-2">{formatPaise(o.total)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {next ? (
        <Link className="btn mt-6" href={`/workshop/orders?before=${next}${state ? `&state=${state}` : ""}`}>
          Older orders
        </Link>
      ) : null}
    </>
  );
}
