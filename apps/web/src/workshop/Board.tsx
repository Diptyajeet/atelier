"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PRODUCTION, STATE_NAMES, type OrderState } from "@atelier/domain";
import { api } from "@/lib/api";
import { showShortDay } from "@/lib/words";
import type { BoardCard } from "@/server/workshop/board";
import { useAct } from "./act";

const COLUMNS: OrderState[] = ["paid", ...PRODUCTION.map((s) => s.id), "shipped"];
type Card = BoardCard & { looks: string[] };

export function Board({ cards, mayMove, today }: { cards: Card[]; mayMove: boolean; today: string }) {
  const router = useRouter();
  const { act, busy, news } = useAct();
  const [held, setHeld] = useState<Card | null>(null);
  const [over, setOver] = useState<string | null>(null);

  // Others move cards too. A hidden tab does not ask, and nothing jumps while a card is being dragged.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine && !held) router.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [router, held]);

  const move = (card: Card) => {
    setHeld(null);
    setOver(null);
    if (card.next)
      void act(
        () => api.workshop.move({ slug: card.slug, to: card.next! }),
        `${card.number} moved to ${STATE_NAMES[card.next]}.`,
      );
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h1 className="display text-5xl md:text-6xl">Board</h1>
        <p className="max-w-[52ch] text-[0.9375rem] text-soft">
          {mayMove
            ? "Every order takes the same path, one stage at a time. Drag a card to the next column, or use its button."
            : "Every order takes the same path, one stage at a time."}{" "}
          Orders marked “sample” are invented.
        </p>
      </div>
      {news}
      <div className="mt-6 grid gap-x-3 gap-y-10 lg:grid-cols-8">
        {COLUMNS.map((id) => {
          const inside = cards.filter((c) => c.state === id);
          const takes = held?.next === id;
          return (
            <section
              key={id}
              aria-label={STATE_NAMES[id]}
              data-over={(takes && over === id) || undefined}
              className={`border-t-2 pt-3 transition-[opacity,background-color,border-color] lg:min-h-[26rem] ${
                held
                  ? takes
                    ? "border-accent data-over:bg-accent/20"
                    : held.state === id
                      ? "border-line"
                      : "border-line opacity-35"
                  : "border-line"
              }`}
              onDragOver={(e) => {
                if (!takes) return;
                e.preventDefault();
                setOver(id);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (takes) move(held);
              }}
            >
              <h2 className="flex items-baseline justify-between text-[0.9375rem] font-medium">
                {STATE_NAMES[id]}
                <span className="tabular text-soft">{inside.length}</span>
              </h2>
              {inside.length === 0 ? <p className="mt-3 text-sm text-soft">Nothing here.</p> : null}
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                {inside.map((c) => {
                  const late = id !== "shipped" && c.dueOn !== null && c.dueOn < today;
                  return (
                    <li
                      key={c.id}
                      draggable={mayMove && Boolean(c.next)}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", c.number);
                        setHeld(c);
                      }}
                      onDragEnd={() => {
                        setHeld(null);
                        setOver(null);
                      }}
                      className={`bg-raised p-3 text-sm ${mayMove && c.next ? "lg:cursor-grab lg:active:cursor-grabbing" : ""}`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <Link
                          href={`/workshop/orders/${c.slug}`}
                          draggable={false}
                          className="tabular text-[0.9375rem] font-medium underline-offset-4 hover:underline"
                        >
                          {c.number}
                        </Link>
                        {c.demo ? <span className="text-xs text-soft">sample</span> : null}
                      </div>
                      <p className="mt-1 text-soft">{c.looks.join(", ")}</p>
                      <p className={`mt-1 ${late ? "text-alert" : "text-soft"}`}>
                        {c.dueOn ? `${late ? "Late, was due" : "Due"} ${showShortDay(c.dueOn)}` : ""}
                      </p>
                      {mayMove && c.next ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => move(c)}
                          className="link mt-1 min-h-9 text-left disabled:opacity-50"
                        >
                          {STATE_NAMES[c.next]}
                          <span className="sr-only">: move {c.number} there</span> <span aria-hidden>→</span>
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
