import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { formatPaise } from "@atelier/domain";
import { drawWatch } from "@atelier/watch/drawing";
import { getDb, t } from "@/server/db";
import { Simulator } from "@/orders/Simulator";
import { DemoNote } from "@/ui/DemoNote";

export const metadata: Metadata = { title: "Payment simulator", robots: { index: false } };

export default async function PayPage({ params }: PageProps<"/pay/[reference]">) {
  const { reference } = await params;
  const db = await getDb();
  const [payment] = await db.select().from(t.simulatorPayment).where(eq(t.simulatorPayment.reference, reference));
  if (!payment) notFound();
  const [order] = await db
    .select({ selection: t.order.selection })
    .from(t.payment)
    .innerJoin(t.order, eq(t.order.id, t.payment.orderId))
    .where(and(eq(t.payment.provider, "simulator"), eq(t.payment.reference, reference)));
  const done = payment.status === "paid" || payment.status === "refunded";
  return (
    <div className="grid gap-x-20 lg:grid-cols-[minmax(0,40rem)_minmax(0,1fr)]">
      <div>
        <h1 className="display text-6xl md:text-7xl">Payment simulator</h1>
        <p className="display tabular mt-6 text-4xl">{formatPaise(payment.amount)}</p>
        <div className="mt-6">
          <DemoNote />
        </div>
        {done ? (
          <p className="mt-8">
            This payment was already made.{" "}
            <a className="link" href={payment.returnTo}>
              Go to the order
            </a>
          </p>
        ) : (
          <Simulator reference={reference} returnTo={payment.returnTo} />
        )}
      </div>
      {order ? (
        <div
          aria-hidden
          className="sticky top-10 hidden h-[calc(100svh-9rem)] max-h-[46rem] min-h-96 justify-center self-start bg-raised py-10 lg:flex [&>svg]:h-full [&>svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: drawWatch(order.selection, { id: "pay" }) }}
        />
      ) : null}
    </div>
  );
}
