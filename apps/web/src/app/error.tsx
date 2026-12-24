"use client";

import { useEffect } from "react";

export default function Problem({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main id="main" className="px-5 pt-[18svh] md:px-10">
      <h1 className="display max-w-[14ch] text-6xl md:text-7xl">Something slipped</h1>
      <p className="mt-6 max-w-[46ch] text-soft">
        This page could not be shown. The design on your bench is kept in this browser and is not affected.
        {error.digest ? ` If you report this, mention ${error.digest}.` : ""}
      </p>
      <p className="mt-8 flex gap-2">
        <button type="button" className="btn btn-solid" onClick={reset}>
          Try again
        </button>
        <a href="/" className="btn">
          Start page
        </a>
      </p>
    </main>
  );
}
