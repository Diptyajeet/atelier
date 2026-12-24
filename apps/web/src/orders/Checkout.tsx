"use client";

import { ORPCError } from "@orpc/client";
import { useMachine } from "@xstate/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { fromPromise } from "xstate";
import {
  check,
  DEFAULT_DESIGN,
  DELIVERY,
  findOption,
  formatPaise,
  quote,
  SELLER_STATE,
  SLOTS,
  totals,
  type Catalog,
  type DeliveryId,
  type Design,
} from "@atelier/domain";
import { drawWatch } from "@atelier/watch/drawing";
import { api, explain } from "@/lib/api";
import { AddressFields, type AddressErrors } from "@/shop/AddressFields";
import { DemoNote } from "@/ui/DemoNote";
import { checkoutMachine, type Refusal } from "./checkout-machine";
import { goPay } from "./pay";
import { Sums } from "./Sums";

interface Saved {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pin: string;
}

function readRefusal(error: unknown): Refusal {
  const data = error instanceof ORPCError ? (error.data as Record<string, unknown> | undefined) : undefined;
  const issues = data?.issues as { path?: string[]; message: string }[] | undefined;
  if (issues?.length) {
    const fields = Object.fromEntries(issues.map((i) => [i.path?.at(-1) ?? "form", i.message]));
    return { message: "Some fields need another look.", fields };
  }
  const base: Refusal = { message: explain(error) };
  if (data?.reason === "price" || data?.reason === "stock") base.reason = data.reason;
  if (typeof data?.total === "number") base.total = data.total;
  if (typeof data?.field === "string") base.fields = { [data.field]: base.message };
  return base;
}

/** The design on the bench, as this browser remembers it. */
function useBench(): { design: Design | null } {
  const text = useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem("atelier-design") ?? JSON.stringify(DEFAULT_DESIGN),
    () => null,
  );
  return useMemo(() => {
    try {
      return { design: text ? (JSON.parse(text) as Design) : null };
    } catch {
      return { design: DEFAULT_DESIGN };
    }
  }, [text]);
}

export function Checkout({
  catalog,
  email,
  saved,
  providers,
}: {
  catalog: Catalog;
  email: string;
  saved: Saved[];
  providers: string[];
}) {
  const { design } = useBench();
  const form = useRef<HTMLFormElement>(null);
  const [delivery, setDelivery] = useState<DeliveryId>("standard");
  const [chosen, setChosen] = useState(saved[0]?.id ?? "new");
  const [state, setState] = useState(saved[0]?.state ?? "");
  const [provider, setProvider] = useState(providers[0]!);
  const [typed, setTyped] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponError, setCouponError] = useState("");
  const chosenProvider = useRef(provider);
  useEffect(() => {
    chosenProvider.current = provider;
  }, [provider]);

  const machine = useMemo(
    () =>
      checkoutMachine.provide({
        actors: {
          place: fromPromise<{ slug: string }, { key: string; form: unknown }>(({ input }) =>
            api.orders.place({ ...(input.form as object), key: input.key } as never).catch((e: unknown) => {
              throw readRefusal(e);
            }),
          ),
          pay: fromPromise(({ input }) =>
            api.orders.pay({ slug: input.slug, provider: chosenProvider.current as "simulator" }),
          ),
        },
      }),
    [],
  );
  const [snapshot, send] = useMachine(machine);
  const { refusal, slug, action } = snapshot.context;
  const busy = !snapshot.matches("editing");

  useEffect(() => {
    if (snapshot.matches("leaving") && slug) void goPay(action, slug);
  }, [snapshot, slug, action]);

  useEffect(() => {
    if (!refusal?.fields) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refusal]);

  const problems = useMemo(() => (design ? check(design, catalog) : []), [design, catalog]);
  if (!design) return <div className="mt-10 h-96" aria-hidden />;
  if (problems.length)
    return (
      <div className="mt-8 max-w-[46ch]">
        <p>{problems.map((p) => p.message).join(" ")}</p>
        <Link href="/studio" className="btn btn-solid mt-6">
          Change it in the studio
        </Link>
      </div>
    );

  const watch = quote(design, catalog);
  const sums = totals({
    goods: watch.total,
    discount: coupon?.discount ?? 0,
    delivery,
    state: delivery === "collect" ? SELLER_STATE : state,
  });
  const edit = () => send({ type: "EDIT" });

  const applyCode = async () => {
    setCouponError("");
    try {
      setCoupon(await api.orders.coupon({ coupon: typed, selection: design }));
      edit();
    } catch (e) {
      setCouponError(explain(e));
    }
  };

  const submit = () => {
    const data = Object.fromEntries(new FormData(form.current!)) as Record<string, string>;
    const kept = saved.find((a) => a.id === chosen);
    const address = delivery !== "collect" && kept ? kept : data;
    send({
      type: "PLACE",
      provider,
      form: {
        selection: design,
        delivery,
        address,
        email: data.email,
        ...(coupon ? { coupon: coupon.code } : {}),
        expectedTotal: sums.total,
      },
    });
  };
  const errors = (refusal?.fields ?? {}) as AddressErrors & { email?: string; coupon?: string };

  return (
    <form
      ref={form}
      noValidate
      onChange={() => refusal && edit()}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="mt-8 grid gap-x-20 gap-y-12 lg:grid-cols-[minmax(0,36rem)_minmax(0,44rem)]"
    >
      <div className="grid max-w-[36rem] gap-12">
        <DemoNote />
        <section aria-labelledby="contact">
          <h2 id="contact" className="display text-3xl">
            Contact
          </h2>
          <label htmlFor="checkout-email" className="mt-4 block text-[0.9375rem] font-medium">
            Email
          </label>
          <input
            id="checkout-email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={email}
            className="field mt-1"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby="checkout-email-error"
          />
          <span id="checkout-email-error" className="mt-1 block text-sm text-alert empty:hidden">
            {errors.email}
          </span>
        </section>
        <fieldset>
          <legend className="display text-3xl">Delivery</legend>
          <div className="mt-3">
            {(Object.keys(DELIVERY) as DeliveryId[]).map((id) => (
              <label key={id} className="flex gap-3 border-t border-line py-3">
                <input
                  type="radio"
                  name="delivery-choice"
                  className="mt-1 size-4 accent-ink"
                  checked={delivery === id}
                  onChange={() => {
                    setDelivery(id);
                    edit();
                  }}
                />
                <span className="flex-1">
                  {DELIVERY[id].name}
                  <span className="block text-sm text-soft">{DELIVERY[id].detail}</span>
                </span>
                <span className="tabular">{DELIVERY[id].price ? formatPaise(DELIVERY[id].price) : "Free"}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <section aria-labelledby="address">
          <h2 id="address" className="display text-3xl">
            {delivery === "collect" ? "Who collects it" : "Address"}
          </h2>
          {delivery !== "collect" && saved.length ? (
            <div role="radiogroup" aria-labelledby="address" className="mt-3">
              {[...saved, null].map((a) => (
                <label key={a?.id ?? "new"} className="flex gap-3 border-t border-line py-3">
                  <input
                    type="radio"
                    name="address-choice"
                    className="mt-1 size-4 accent-ink"
                    checked={chosen === (a?.id ?? "new")}
                    onChange={() => {
                      setChosen(a?.id ?? "new");
                      setState(a?.state ?? "");
                      edit();
                    }}
                  />
                  {a ? (
                    <span>
                      {a.name}
                      <span className="block text-sm text-soft">
                        {[a.line1, a.line2, `${a.city} ${a.pin}`].filter(Boolean).join(", ")}
                      </span>
                    </span>
                  ) : (
                    "Another address"
                  )}
                </label>
              ))}
            </div>
          ) : null}
          {delivery === "collect" || chosen === "new" ? (
            <div
              className="mt-4"
              onChange={(e) => {
                const field = e.target as unknown as HTMLSelectElement;
                if (field.name === "state") setState(field.value);
              }}
            >
              <AddressFields errors={errors} only={delivery === "collect" ? ["name", "phone"] : undefined} />
            </div>
          ) : null}
        </section>
        {providers.length > 1 ? (
          <fieldset>
            <legend className="display text-3xl">Payment</legend>
            <div className="mt-3">
              {providers.map((id) => (
                <label key={id} className="flex gap-3 border-t border-line py-3">
                  <input
                    type="radio"
                    name="provider"
                    className="mt-1 size-4 accent-ink"
                    checked={provider === id}
                    onChange={() => setProvider(id)}
                  />
                  <span>
                    {id === "simulator" ? "Payment simulator" : "Razorpay, test mode"}
                    <span className="block text-sm text-soft">
                      {id === "simulator"
                        ? "You choose how the payment goes."
                        : "The real Razorpay window with test cards."}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
      </div>

      <aside aria-label="Your order" className="lg:sticky lg:top-8 lg:self-start">
        <div className="flex items-center gap-5 lg:block">
          {/* On a tall screen the watch is as large as it can be with the price still in view. */}
          <span
            aria-hidden
            className="block h-40 w-24 shrink-0 lg:flex lg:h-[clamp(9rem,calc(100svh-35rem),30rem)] lg:w-full lg:justify-center lg:bg-raised lg:py-5 [&>svg]:h-full [&>svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: drawWatch(design, { id: "checkout" }) }}
          />
          <div className="lg:mt-5">
            <p className="display text-3xl">Atelier One</p>
            <p className="mt-1 text-sm text-soft">
              {SLOTS.slice(1, 9)
                .map((s) => findOption(catalog, s, design[s])!.name)
                .join(", ")}
            </p>
            <Link href="/studio" className="link mt-1 inline-flex min-h-8 items-center text-sm">
              Change it
            </Link>
          </div>
        </div>
        <Sums
          lines={watch.lines}
          sums={sums}
          coupon={coupon?.code ?? null}
          taxKnown={delivery === "collect" || state !== ""}
        />
        <div className="mt-5">
          <label htmlFor="coupon" className="text-[0.9375rem] font-medium">
            Coupon
          </label>
          {coupon ? (
            <p className="mt-1 flex items-center justify-between">
              {coupon.code}
              <button
                type="button"
                className="link min-h-11 text-sm"
                onClick={() => {
                  setCoupon(null);
                  edit();
                }}
              >
                Remove
              </button>
            </p>
          ) : (
            <div className="mt-1 flex gap-2">
              <input
                id="coupon"
                className="field uppercase placeholder:normal-case"
                placeholder="Try BENCH10"
                value={typed}
                maxLength={30}
                autoComplete="off"
                aria-invalid={couponError || errors.coupon ? true : undefined}
                aria-describedby="coupon-error"
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  void applyCode();
                }}
              />
              <button type="button" className="btn" disabled={!typed.trim()} onClick={() => void applyCode()}>
                Apply
              </button>
            </div>
          )}
          <p id="coupon-error" role="alert" className="mt-1 text-sm text-alert empty:hidden">
            {couponError || errors.coupon}
          </p>
        </div>
        <div role="alert" className="mt-5 empty:hidden">
          {refusal ? (
            <p className="text-alert">
              {refusal.message}
              {refusal.reason === "price" && refusal.total ? ` It is ${formatPaise(refusal.total)} now.` : ""}
            </p>
          ) : null}
        </div>
        {refusal?.reason === "price" ? (
          <button type="button" className="btn mt-4 w-full" onClick={() => window.location.reload()}>
            Show the new price
          </button>
        ) : (
          <button className="btn btn-solid mt-5 w-full" disabled={busy}>
            {busy ? "Placing your order…" : `Place order, ${formatPaise(sums.total)}`}
          </button>
        )}
        <p className="mt-3 text-sm text-soft">
          Ready in about {watch.days} working days, plus delivery. We hold the parts while you pay.
        </p>
      </aside>
    </form>
  );
}
