"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { DesignField } from "@atelier/domain";
import { api, explain } from "@/lib/api";
import { optionName } from "@/studio/machine";
import { StudioActor, usePerson } from "@/studio/StudioProvider";
import { RIGHTS } from "@/studio/TogetherButton";
import { CloseIcon } from "@/ui/icons";
import { fieldName, myName, type LinkState, type RoomLink } from "./link";

const SAYS: Record<string, string> = {
  connecting: "Connecting…",
  live: "",
  offline: "No connection. You can go on, and your changes are merged when it is back.",
};
const PART_WORDS: Record<string, string> = {
  hourHand: "the hour hand",
  minuteHand: "the minute hand",
  secondHand: "the second hand",
  ring: "the inner ring",
  strap12: "the strap",
  strap6: "the strap",
  plate: "the main plate",
  train: "the wheels",
  back: "the case back",
};

export function RoomBar({ link, state, id, name }: { link: RoomLink; state: LinkState; id: string; name: string }) {
  const { status, role, people, repair, joined } = state;
  const catalog = StudioActor.useSelector((s) => s.context.catalog);
  const said = StudioActor.useSelector((s) => s.context.message);
  const [closed, setClosed] = useState("");
  const key = JSON.stringify(repair);
  const others = people.map((p) => p.name);

  return (
    <div className="pointer-events-none absolute top-16 left-5 z-20 w-[min(22rem,calc(100vw-2.5rem))] *:pointer-events-auto md:top-24 md:left-10">
      <div className="flex flex-wrap items-baseline gap-x-4">
        <h2 className="display text-2xl">{name}</h2>
        <Invite link={link} state={state} id={id} />
        <Link href="/studio" className="link inline-flex min-h-9 items-center text-[0.9375rem]">
          Leave
        </Link>
      </div>
      <p className="text-[0.9375rem] text-soft">
        {status === "live"
          ? others.length
            ? `With ${new Intl.ListFormat("en-IN").format(others)}. ${role === "view" ? "You can look and point." : ""}`
            : "Nobody else is here yet. Send someone the link."
          : ""}
      </p>
      {/* For people who cannot see the pointers. */}
      <ul className="sr-only" aria-label="Where others point">
        {people
          .filter((p) => p.pointing)
          .map((p) => (
            <li key={p.id}>
              {p.name} points at {PART_WORDS[p.pointing!.part] ?? `the ${p.pointing!.part}`}
            </li>
          ))}
      </ul>
      <p role="status" className="text-[0.9375rem]">
        {status === "offline" && !joined ? "The session cannot be reached. Trying again…" : SAYS[status]}
      </p>
      {status === "live" && / changed /.test(said) ? (
        <p aria-hidden className="mt-2 hidden text-[0.9375rem] md:block">
          {said}
        </p>
      ) : null}
      {repair && closed !== key ? (
        <section role="status" className="mt-3 border-l-2 border-accent bg-ground/85 py-1 pl-4 text-[0.9375rem]">
          <h3 className="font-medium">Two choices did not fit together</h3>
          <p className="text-soft">{repair.reasons.join(" ")}</p>
          <ul>
            {repair.changes.map((c) => (
              <li key={c.slot}>
                {fieldName(c.slot as DesignField)} is now{" "}
                {c.slot === "engraving" ? `“${c.to}”` : optionName(catalog, c.slot, c.to)}, for everyone.
              </li>
            ))}
          </ul>
          <button type="button" className="link min-h-9" onClick={() => setClosed(key)}>
            All right
          </button>
        </section>
      ) : null}
    </div>
  );
}

/** The link, the name others see, and for the owner what guests may do. */
function Invite({ link, state, id }: { link: RoomLink; state: LinkState; id: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const person = usePerson();
  const [copied, setCopied] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [name, setName] = useState("");
  const owner = state.role === "owner";
  // Shown at once. The room confirms it when everyone has connected again.
  const [wanted, setWanted] = useState(state.guests);
  const open = () => {
    setName(myName() || person?.name || "");
    setCopied(false);
    dialog.current?.showModal();
  };

  // Right after starting, the link is what the owner needs next.
  useEffect(() => {
    if (!window.location.search.includes("new")) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    dialog.current?.showModal();
  }, []);

  const url = typeof window === "undefined" ? "" : `${window.location.origin}/together/${id}`;
  const attempt = (work: Promise<unknown>) =>
    work.then(
      () => setTrouble(""),
      (e) => setTrouble(explain(e)),
    );
  return (
    <>
      <button type="button" className="link min-h-9 text-[0.9375rem]" onClick={open}>
        Invite
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="invite-title"
        className="m-auto w-[min(29rem,calc(100vw-1.5rem))] border border-line bg-raised p-6 text-ink shadow-2xl backdrop:bg-black/55 md:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="invite-title" className="display text-3xl">
            Invite others
          </h2>
          <button
            type="button"
            aria-label="Close"
            className="-mt-2 -mr-3 grid size-11 place-items-center"
            onClick={() => dialog.current?.close()}
          >
            <CloseIcon />
          </button>
        </div>
        <div className="mt-4 flex gap-2">
          <input
            className="field"
            readOnly
            value={url}
            aria-label="Link to this session"
            onFocus={(e) => e.target.select()}
          />
          <button
            type="button"
            className="btn btn-solid"
            onClick={() =>
              void navigator.clipboard.writeText(url).then(
                () => setCopied(true),
                () => {},
              )
            }
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <form
          className="mt-6"
          onSubmit={(e) => {
            e.preventDefault();
            link.rename(name);
            dialog.current?.close();
          }}
        >
          <label htmlFor="my-name" className="font-medium">
            Your name, as others see it
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="my-name"
              className="field"
              maxLength={24}
              value={name}
              placeholder={owner ? "The owner" : "Guest"}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="btn">Use it</button>
          </div>
        </form>
        {owner ? (
          <fieldset className="mt-6">
            <legend className="font-medium">People with the link can</legend>
            {RIGHTS.map((r) => (
              <label key={r.id} className="flex gap-3 py-2">
                <input
                  type="radio"
                  name="guest-rights"
                  className="mt-1 size-4 accent-ink"
                  checked={wanted === r.id}
                  onChange={() => {
                    setWanted(r.id);
                    void attempt(
                      api.together.setGuests({ id, guests: r.id }).catch((error: unknown) => {
                        setWanted(state.guests);
                        throw error;
                      }),
                    );
                  }}
                />
                <span>
                  <span className="block leading-tight">{r.name}</span>
                  <span className="block text-sm text-soft">{r.detail}</span>
                </span>
              </label>
            ))}
            <button
              type="button"
              className="link mt-2 min-h-11"
              onClick={() =>
                void attempt(
                  api.together.end({ id }).then(() => {
                    dialog.current?.close();
                    window.location.assign("/studio");
                  }),
                )
              }
            >
              End the session for everyone
            </button>
          </fieldset>
        ) : null}
        <p role="alert" className="mt-3 text-[0.9375rem] text-alert empty:hidden">
          {trouble}
        </p>
      </dialog>
    </>
  );
}
