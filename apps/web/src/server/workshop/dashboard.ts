import { sql } from "drizzle-orm";
import { PRODUCTION } from "@atelier/domain";
import { requireAction, type Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";

const EARNED = sql`o.state not in ('pending', 'expired', 'cancelled', 'refunded')`;
const rows = async <T>(db: Db, query: ReturnType<typeof sql>) =>
  ((await db.execute(query)) as unknown as { rows: T[] }).rows;

/** Numbers for the last 12 weeks. Most come from sample orders, and the page says so. */
export async function dashboard(db: Db, actor: Actor) {
  requireAction(actor, "workshop.view");
  const weeks = await rows<{ week: string; orders: number; revenue: string }>(
    db,
    sql`select to_char(w.week, 'YYYY-MM-DD') as week, count(o.id)::int as orders, coalesce(sum(o.total), 0)::text as revenue
        from generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') as w(week)
        left join "order" o on date_trunc('week', o.created_at) = w.week and ${EARNED}
        group by w.week order by w.week`,
  );
  const parts = await rows<{ slot: string; option: string; n: number }>(
    db,
    sql`select s.key as slot, s.value as option, count(*)::int as n from "order" o, jsonb_each_text(o.selection) s
        where ${EARNED} and s.key in ('metal', 'dialColour', 'strap', 'movement') and o.created_at > now() - interval '12 weeks'
        group by 1, 2 order by 1, 3 desc, 2`,
  );
  const times = await rows<{ stage: string; seconds: number }>(
    db,
    sql`select stage, extract(epoch from percentile_cont(0.5) within group (order by took))::float as seconds from (
          select e.body->>'to' as stage, e.created_at - lag(e.created_at) over (partition by e.order_id order by e.number) as took, e.type
          from order_event e join "order" o on o.id = e.order_id where o.demo
        ) x where type = 'advanced' group by stage`,
  );
  const [counts] = await rows<{ open: number; late: number; low: number; sample: number; total: number }>(
    db,
    sql`select
        (select count(*)::int from "order" o where ${EARNED} and o.state <> 'delivered') as open,
        (select count(*)::int from "order" o where ${EARNED} and o.state not in ('delivered', 'shipped') and o.due_on < current_date) as late,
        (select count(*)::int from stock_item where on_hand - reserved <= low_at) as low,
        (select count(*)::int from "order" o where o.demo) as sample,
        (select count(*)::int from "order" o) as total`,
  );
  const took = new Map(times.map((x) => [x.stage, x.seconds]));
  return {
    weeks: weeks.map((w) => ({ week: w.week, orders: w.orders, revenue: Number(w.revenue) })),
    parts,
    stages: PRODUCTION.map((s) => ({ id: s.id, name: s.name, days: (took.get(s.id) ?? 0) / 86_400 })),
    counts: counts!,
  };
}
export type Dashboard = Awaited<ReturnType<typeof dashboard>>;
