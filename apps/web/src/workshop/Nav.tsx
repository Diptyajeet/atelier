"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";

export function WorkshopNav({ log, people }: { log: boolean; people: boolean }) {
  const path = usePathname();
  const links: [string, string][] = [
    ["/workshop", "Board"],
    ["/workshop/dashboard", "Numbers"],
    ["/workshop/orders", "Orders"],
    ["/workshop/stock", "Stock"],
    ["/workshop/catalogue", "Catalogue"],
    ["/workshop/coupons", "Coupons"],
    ...(people ? [["/workshop/people", "People"] as [string, string]] : []),
    ...(log ? [["/workshop/log", "Log"] as [string, string]] : []),
  ];
  return (
    <nav
      aria-label="Workshop"
      className="-mx-5 -mt-6 overflow-x-auto border-b border-line px-5 md:-mx-10 md:-mt-10 md:px-10"
    >
      <ul className="flex gap-6">
        {links.map(([href, label]) => {
          const here = href === "/workshop" ? path === href : path.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href as Route}
                aria-current={here ? "page" : undefined}
                className="inline-flex min-h-11 items-center border-b-2 border-transparent text-soft hover:text-ink aria-[current=page]:border-ink aria-[current=page]:text-ink"
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
