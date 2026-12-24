"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Route } from "next";
import type { ReactNode } from "react";
import { CloseIcon, MenuIcon } from "./icons";

const LINKS: { href: Route; label: string }[] = [
  { href: "/studio", label: "Studio" },
  { href: "/movement", label: "Movement" },
  { href: "/collection" as Route, label: "Collection" },
  { href: "/account" as Route, label: "Account" },
];

export function Header({ children, over = false }: { children?: ReactNode; over?: boolean }) {
  const path = usePathname();
  const links = LINKS.map(({ href, label }) => {
    const here = path === href || path.startsWith(`${href}/`);
    return (
      <li key={href}>
        <Link
          href={href}
          aria-current={here ? "page" : undefined}
          className="inline-flex min-h-11 items-center px-2.5 text-[0.9375rem] text-ink underline-offset-8 decoration-1 hover:underline aria-[current=page]:underline"
        >
          {label}
        </Link>
      </li>
    );
  });
  return (
    <header
      className={`${over ? "fixed inset-x-0 top-0 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-z-10 before:h-28 before:bg-linear-to-b before:from-ground before:from-25% before:to-transparent" : "relative"} z-30 flex h-16 items-center justify-between px-5 md:h-20 md:px-10`}
    >
      <Link href="/" className="display flex min-h-11 items-center text-[1.625rem]">
        Atelier
      </Link>
      <div className="flex items-center gap-1">
        <nav aria-label="Main" className="hidden md:block">
          <ul className="flex">{links}</ul>
        </nav>
        {children}
        <button
          type="button"
          popoverTarget="site-menu"
          aria-label="Menu"
          className="grid size-11 place-items-center md:hidden"
        >
          <MenuIcon />
        </button>
      </div>
      <div
        id="site-menu"
        popover="auto"
        className="fixed inset-x-0 top-0 m-0 w-full max-w-none bg-raised px-5 pb-6 text-ink shadow-2xl"
      >
        <div className="flex h-16 items-center justify-between">
          <span className="display text-[1.625rem]">Atelier</span>
          <button
            type="button"
            popoverTarget="site-menu"
            popoverTargetAction="hide"
            aria-label="Close menu"
            className="-mr-1 grid size-11 place-items-center"
          >
            <CloseIcon />
          </button>
        </div>
        <nav aria-label="Main, small screens">
          <ul className="-ml-3 grid gap-1 text-lg">{links}</ul>
        </nav>
      </div>
    </header>
  );
}
