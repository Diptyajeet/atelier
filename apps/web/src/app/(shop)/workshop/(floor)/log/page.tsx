import type { Metadata } from "next";
import Link from "next/link";
import { showMoment } from "@/lib/words";
import { readAudit } from "@/server/workshop/audit";
import { openWorkshop } from "@/server/workshop/open";
import { CheckBooks } from "@/workshop/CheckBooks";
import { NotYours } from "@/workshop/NotYours";

export const metadata: Metadata = { title: "Log" };

const DID: Record<string, string> = {
  "order.advance": "moved an order",
  "order.cancel": "cancelled an order",
  "payment.refund": "refunded a payment",
  "stock.adjust": "changed stock",
  "catalog.draft": "started a draft",
  "catalog.edit": "edited the draft",
  "catalog.publish": "published a catalogue",
  "catalog.discard": "threw a draft away",
  "coupon.add": "created a coupon",
  "coupon.stop": "stopped a coupon",
  "role.assign": "changed a role",
};
const say = (value: unknown) => (Array.isArray(value) ? value.join("; ") : String(value));

export default async function LogPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const before = Number((await searchParams).before);
  const { db, actor, allowed } = await openWorkshop("/workshop/log", "audit.view");
  if (!allowed) return <NotYours role={actor.role} what="read the log" />;
  const { entries, next } = await readAudit(db, actor, Number.isSafeInteger(before) && before > 0 ? before : undefined);
  return (
    <>
      <h1 className="display text-5xl md:text-6xl">Log</h1>
      <p className="mt-3 max-w-[60ch] text-soft">
        Every change made in the workshop. An entry is written together with the change itself, so neither exists
        without the other.
      </p>
      <CheckBooks />
      {entries.length === 0 ? <p className="mt-10">Nothing has been changed yet.</p> : null}
      <ol className="mt-8 max-w-4xl">
        {entries.map((e) => (
          <li key={e.id} className="grid gap-x-6 border-t border-line py-2.5 sm:grid-cols-[9rem_1fr]">
            <span className="tabular text-[0.9375rem] text-soft">{showMoment(e.createdAt)}</span>
            <div>
              {e.actor} {DID[e.action] ?? e.action}: <span className="font-medium">{e.subject}</span>
              <p className="text-[0.9375rem] break-words text-soft">
                {Object.entries(e.detail)
                  .map(([k, v]) => `${k}: ${say(v)}`)
                  .join(", ")}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {next ? (
        <Link href={`/workshop/log?before=${next}`} className="btn mt-6">
          Older entries
        </Link>
      ) : null}
    </>
  );
}
