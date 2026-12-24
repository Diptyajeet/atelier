"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { safePath } from "@/lib/words";

const nothing = () => () => {};

/** The link in the mail leads here. A person presses the button, so mail scanners cannot use the link up. */
export function Confirm() {
  // The token sits after the #, which browsers never send to a server.
  const hash = useSyncExternalStore(
    nothing,
    () => window.location.hash.slice(1),
    () => null,
  );
  const query = new URLSearchParams(hash ?? "");
  const token = query.get("token");
  if (hash !== null && !token)
    return (
      <>
        <h1 className="display text-6xl md:text-7xl">This link is incomplete</h1>
        <p className="mt-5 max-w-[46ch] text-soft">Copy the whole link from the mail, or ask for a new one.</p>
        <Link href="/sign-in" className="btn btn-solid mt-8">
          Get a new link
        </Link>
      </>
    );
  return (
    <>
      <h1 className="display text-6xl md:text-7xl">Welcome to the bench</h1>
      <p className="mt-5 max-w-[46ch] text-soft">
        One more step. Designs you saved in this browser move into your account.
      </p>
      <form action="/api/auth/magic-link/verify" method="get" className="mt-8">
        <input type="hidden" name="token" value={token ?? ""} />
        <input type="hidden" name="callbackURL" value={safePath(query.get("to"))} />
        <input type="hidden" name="errorCallbackURL" value="/sign-in" />
        <button className="btn btn-solid" disabled={!token}>
          Sign in
        </button>
      </form>
    </>
  );
}
