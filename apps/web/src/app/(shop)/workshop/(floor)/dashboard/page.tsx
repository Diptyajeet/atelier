import type { Metadata } from "next";
import Link from "next/link";
import { formatPaise, SLOT_NAMES, type SlotId } from "@atelier/domain";
import { showShortDay } from "@/lib/words";
import { getCatalog } from "@/server/context";
import { dashboard } from "@/server/workshop/dashboard";
import { openWorkshop } from "@/server/workshop/open";
import { Columns, Rows } from "@/workshop/Bars";

export const metadata: Metadata = { title: "Numbers" };

const lakh = (paise: number) => `₹${(paise / 100 / 100_000).toFixed(1)} lakh`;
const PARTS: SlotId[] = ["metal", "dialColour", "strap", "movement"];

export default async function DashboardPage() {
  const { db, actor } = await openWorkshop("/workshop/dashboard");
  const catalog = await getCatalog();
  const data = await dashboard(db, actor);
  const { counts } = data;
  const orders = data.weeks.reduce((n, w) => n + w.orders, 0);
  const revenue = data.weeks.reduce((n, w) => n + w.revenue, 0);
  const week = (w: { week: string }) => `Week of ${showShortDay(w.week)}`;
  const tick = (w: { week: string }, i: number) => (i % 4 === 0 ? showShortDay(w.week) : "");
  return (
    <>
      <h1 className="display text-5xl md:text-6xl">Numbers</h1>
      <p className="mt-3 max-w-[60ch] text-soft">
        The last 12 weeks. {counts.sample} of the {counts.total} orders here are invented samples, so these numbers show
        how the page works and not a real business.
      </p>
      <dl className="mt-8 flex flex-wrap gap-x-14 gap-y-5 border-y border-line py-5">
        {(
          [
            [counts.open, "being made or on the way", "/workshop"],
            [counts.late, "past the expected day", "/workshop"],
            [counts.low, counts.low === 1 ? "part running low" : "parts running low", "/workshop/stock"],
          ] as const
        ).map(([n, text, href]) => (
          <div key={text} className="flex flex-row-reverse items-baseline gap-2.5">
            <dt>
              <Link href={href} className="link">
                {text}
              </Link>
            </dt>
            <dd className="display text-4xl">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-12 grid gap-x-16 gap-y-14 lg:grid-cols-2">
        <Columns
          title="Orders each week"
          note={`${orders} in 12 weeks. Cancelled and refunded orders are left out.`}
          bars={data.weeks.map((w, i) => ({
            label: week(w),
            tick: tick(w, i),
            value: w.orders,
            text: String(w.orders),
          }))}
        />
        <Columns
          title="Revenue each week"
          note={`${formatPaise(revenue)} in 12 weeks, with GST.`}
          bars={data.weeks.map((w, i) => ({
            label: week(w),
            tick: tick(w, i),
            value: w.revenue,
            text: lakh(w.revenue),
          }))}
        />
      </div>
      <section className="mt-16" aria-labelledby="popular">
        <h2 id="popular" className="font-medium">
          What people choose
        </h2>
        <p className="text-[0.9375rem] text-soft">Orders with each part.</p>
        <div className="mt-5 grid gap-x-16 gap-y-9 md:grid-cols-2">
          {PARTS.map((slot) => (
            <div key={slot}>
              <h3 className="mb-1 text-soft">{SLOT_NAMES[slot]}</h3>
              <Rows
                label={SLOT_NAMES[slot]}
                bars={data.parts
                  .filter((p) => p.slot === slot)
                  .map((p) => ({
                    label: catalog.options.find((o) => o.slot === slot && o.id === p.option)?.name ?? p.option,
                    value: p.n,
                    text: String(p.n),
                  }))}
              />
            </div>
          ))}
        </div>
      </section>
      <section className="mt-16 max-w-2xl" aria-labelledby="times">
        <h2 id="times" className="font-medium">
          Time in each stage
        </h2>
        <p className="mb-5 text-[0.9375rem] text-soft">
          The middle value in days, from the sample orders. Orders you place yourself run in seconds and are left out.
        </p>
        <Rows
          label="Days in each stage"
          bars={data.stages.map((s) => ({ label: s.name, value: s.days, text: `${s.days.toFixed(1)} d` }))}
        />
      </section>
    </>
  );
}
