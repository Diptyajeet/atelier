"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { explain } from "@/lib/api";

/** Runs one change, then shows what the server now says. Nothing on screen changes before the server agreed. */
export function useAct() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const [trouble, setTrouble] = useState("");
  const [said, setSaid] = useState("");
  const act = async (work: () => Promise<unknown>, done = "") => {
    setBusy(true);
    setTrouble("");
    setSaid("");
    try {
      await work();
      setSaid(done);
      return true;
    } catch (error) {
      setTrouble(explain(error));
      return false;
    } finally {
      setBusy(false);
      // Also after a refusal, because that often means the page is behind.
      start(() => router.refresh());
    }
  };
  const news = (
    <>
      <p role="alert" className="mt-3 text-alert empty:hidden">
        {trouble}
      </p>
      <p role="status" className="mt-3 text-soft empty:hidden">
        {said}
      </p>
    </>
  );
  return { act, busy: busy || pending, news };
}
