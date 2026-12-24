import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { can, formatPaise, STATE_NAMES } from "@atelier/domain";
import { showDay } from "@/lib/words";
import { addresses } from "@/server/account";
import { getActor } from "@/server/context";
import { getDb, t } from "@/server/db";
import { myDesigns } from "@/server/designs";
import { env } from "@/server/env";
import { myOrders } from "@/server/orders/read";
import { AddressBook, DeleteAccount, DesignActions, ExportData, Passkeys, SignOut } from "@/shop/AccountParts";
import { DesignPicture } from "@/shop/DesignPicture";

export const metadata: Metadata = { title: "Account" };

const SEEN = { private: "Only you", link: "Anyone with the link", public: "In the collection" };

export default async function AccountPage() {
  const [db, actor] = await Promise.all([getDb(), getActor()]);
  const designs = await myDesigns(db, actor, env().ASSET_URL);
  const orders = await myOrders(db, actor);
  const passkeys = actor.userId
    ? await db
        .select({ id: t.passkey.id, name: t.passkey.name, createdAt: t.passkey.createdAt })
        .from(t.passkey)
        .where(eq(t.passkey.userId, actor.userId))
    : [];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-6xl md:text-8xl">{actor.userId ? "Your account" : "Your designs"}</h1>
          {actor.userId ? <p className="mt-3 text-soft">{actor.email}</p> : null}
        </div>
        {actor.userId ? (
          <div className="flex gap-2">
            {can(actor.role, "workshop.view") ? (
              <Link href="/workshop" className="btn btn-solid">
                Workshop
              </Link>
            ) : null}
            <SignOut />
          </div>
        ) : null}
      </div>
      {actor.userId ? null : (
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-y border-line py-5">
          <p className="max-w-[52ch] text-soft">
            {designs.length
              ? "These are kept for this browser only. Sign in, and they move into your account."
              : "Sign in to see your designs, orders and addresses."}
          </p>
          <Link href="/sign-in?to=/account" className="btn btn-solid">
            Sign in
          </Link>
        </div>
      )}

      <section aria-labelledby="designs" className="mt-12">
        {actor.userId ? (
          <h2 id="designs" className="display text-4xl">
            Designs
          </h2>
        ) : (
          <h2 id="designs" className="sr-only">
            Designs
          </h2>
        )}
        {designs.length ? (
          <ul className="mt-5">
            {designs.map((d) => (
              <li
                key={d.slug}
                className="grid grid-cols-[7rem_1fr] items-center gap-x-5 gap-y-3 border-t border-line py-4 md:grid-cols-[11rem_1fr_auto]"
              >
                <Link href={`/d/${d.slug}`} tabIndex={-1} aria-hidden>
                  <DesignPicture slug={d.slug} picture={d.picture} selection={d.selection} />
                </Link>
                <div>
                  <Link href={`/d/${d.slug}`} className="display text-2xl underline-offset-4 hover:underline">
                    {d.name}
                  </Link>
                  <p className="mt-1 text-[0.9375rem] text-soft">
                    <span className="tabular">{formatPaise(d.price)}</span>. {SEEN[d.visibility]}. Changed{" "}
                    {showDay(d.updatedAt)}.
                  </p>
                </div>
                <DesignActions slug={d.slug} name={d.name} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-6">
            <p className="text-soft">Nothing saved yet. Designs you save in the studio appear here.</p>
            <Link href="/studio" className="btn mt-4">
              Open the studio
            </Link>
          </div>
        )}
      </section>

      {orders.length ? (
        <section aria-labelledby="orders" className="mt-16">
          <h2 id="orders" className="display text-4xl">
            Orders
          </h2>
          <ul className="mt-5">
            {orders.map((o) => (
              <li key={o.slug} className="border-t border-line">
                <Link
                  href={`/order/${o.slug}`}
                  className="grid grid-cols-2 gap-x-6 py-4 underline-offset-4 hover:underline md:grid-cols-4"
                >
                  <span className="font-medium">{o.number}</span>
                  <span className="text-right md:text-left">{STATE_NAMES[o.state]}</span>
                  <span className="text-soft">{showDay(o.createdAt)}</span>
                  <span className="tabular text-right">{formatPaise(o.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {actor.userId ? (
        <div className="mt-16 grid gap-x-16 gap-y-14 lg:grid-cols-2">
          <AddressBook addresses={await addresses(db, actor)} />
          <Passkeys passkeys={passkeys} />
          <ExportData />
          <DeleteAccount email={actor.email!} />
        </div>
      ) : null}
    </>
  );
}
