"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { SLOTS, type Design } from "@atelier/domain";
import { api, explain } from "@/lib/api";
import { useStage, withDirector } from "@/stage/StageHost";
import { CloseIcon } from "@/ui/icons";
import type { Saved } from "./machine";
import { StudioActor, usePerson } from "./StudioProvider";

export const sameDesign = (a: Design, b: Design) =>
  a.engraving === b.engraving && SLOTS.every((slot) => a[slot] === b[slot]);

const WHO: { id: Saved["visibility"]; name: string; detail: string }[] = [
  { id: "private", name: "Only me", detail: "Nobody else can open it, even with the link." },
  { id: "link", name: "Anyone with the link", detail: "It is not listed anywhere." },
  { id: "public", name: "Everyone", detail: "Shown in the collection. The engraving is left out." },
];

/** Sends a picture of the watch for link previews. Saving does not wait for it or depend on it. */
async function sendPicture(slug: string) {
  const blob = await (await withDirector()).snapshot();
  if (!blob) return;
  const place = await api.designs.startPicture({ slug, type: "image/jpeg", size: blob.size });
  if (!place) return;
  const sent = await fetch(place.url, { method: "PUT", body: blob, headers: { "content-type": "image/jpeg" } });
  if (sent.ok) await api.designs.finishPicture({ id: place.id });
}

export function SaveDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const { design, saved, room } = StudioActor.useSelector((s) => s.context);
  const { send } = StudioActor.useActorRef();
  const { tier } = useStage();
  const person = usePerson();
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<Saved["visibility"]>("private");
  const [byline, setByline] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: boolean; copied?: boolean }>({});

  const upToDate = saved !== null && sameDesign(saved.design, design);

  const open = () => {
    setName(saved?.name ?? "");
    setVisibility(saved?.visibility ?? "private");
    setByline(saved?.byline ?? person?.name ?? "");
    setState({});
    dialog.current?.showModal();
  };

  const save = async (copy: boolean) => {
    if (!name.trim()) return setState({ error: "Give the design a name." });
    setState({ busy: true });
    try {
      const { slug } = await api.designs.save({
        ...(saved && !copy ? { slug: saved.slug } : {}),
        name,
        selection: design,
      });
      // Kept at once, so a problem in the next step cannot create a second copy.
      const kept: Saved = {
        slug,
        name: name.trim(),
        visibility: copy ? "private" : (saved?.visibility ?? "private"),
        byline: "",
        design,
      };
      send({ type: "SAVED", saved: kept });
      if (visibility !== kept.visibility || visibility === "public") {
        await api.designs.change({ slug, visibility, ...(visibility === "public" ? { byline } : {}) });
        send({ type: "SAVED", saved: { ...kept, visibility, byline } });
      }
      setState({ done: true });
      if (tier && tier !== "still") sendPicture(slug).catch(() => {});
    } catch (error) {
      setState({ error: explain(error) });
    }
  };

  const link = saved && typeof window !== "undefined" ? `${window.location.origin}/d/${saved.slug}` : "";
  return (
    <>
      <button type="button" className="btn" onClick={open}>
        {saved ? (upToDate ? "Share" : "Save changes") : room ? "Save a copy" : "Save or share"}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="save-title"
        className="m-auto w-[min(29rem,calc(100vw-1.5rem))] border border-line bg-raised p-6 text-ink shadow-2xl backdrop:bg-black/55 md:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="save-title" className="display text-3xl">
            {state.done ? "Saved" : "Save this design"}
          </h2>
          <button
            type="button"
            aria-label="Close"
            className="-mr-3 -mt-2 grid size-11 place-items-center"
            onClick={() => dialog.current?.close()}
          >
            <CloseIcon />
          </button>
        </div>
        {state.done && saved ? (
          <div className="mt-4">
            <p>
              {saved.visibility === "private"
                ? `“${saved.name}” is in your account, and only you can open it.`
                : `“${saved.name}” can be opened with this link.`}
            </p>
            {saved.visibility === "private" ? null : (
              <div className="mt-4 flex gap-2">
                <input
                  className="field"
                  readOnly
                  value={link}
                  aria-label="Link to this design"
                  onFocus={(e) => e.target.select()}
                />
                <button
                  type="button"
                  className="btn btn-solid"
                  onClick={() =>
                    void navigator.clipboard.writeText(link).then(
                      () => setState({ done: true, copied: true }),
                      () => setState({ done: true }),
                    )
                  }
                >
                  {state.copied ? "Copied" : "Copy"}
                </button>
              </div>
            )}
            {person ? null : (
              <p className="mt-4 text-[0.9375rem] text-soft">
                This browser remembers it for now.{" "}
                <Link href="/sign-in?to=/account" className="link text-ink">
                  Sign in
                </Link>{" "}
                to keep it for good and open it on other devices.
              </p>
            )}
            <div className="mt-6 flex gap-2">
              <Link href="/account" className="btn">
                All my designs
              </Link>
              <button type="button" className="btn" onClick={() => setState({})}>
                Change who can see it
              </button>
            </div>
          </div>
        ) : (
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              void save(false);
            }}
          >
            <label className="block font-medium" htmlFor="design-name">
              Name
            </label>
            <input
              id="design-name"
              className="field mt-1.5"
              maxLength={60}
              autoComplete="off"
              value={name}
              aria-invalid={state.error && !name.trim() ? true : undefined}
              aria-describedby={state.error ? "save-error" : undefined}
              onChange={(e) => setName(e.target.value)}
            />
            <fieldset className="mt-5">
              <legend className="font-medium">Who can see it</legend>
              {WHO.map((w) => {
                const locked = w.id === "public" && !person;
                return (
                  <label key={w.id} className={`flex gap-3 py-2 ${locked ? "text-soft" : ""}`}>
                    <input
                      type="radio"
                      name="visibility"
                      className="mt-1 size-4 accent-ink"
                      disabled={locked}
                      checked={visibility === w.id}
                      onChange={() => setVisibility(w.id)}
                    />
                    <span>
                      <span className="block leading-tight">{w.name}</span>
                      <span className="block text-sm text-soft">
                        {locked ? "Sign in to show a design in the collection." : w.detail}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            {visibility === "public" ? (
              <div className="mt-3">
                <label className="block font-medium" htmlFor="byline">
                  Shown as made by
                </label>
                <input
                  id="byline"
                  className="field mt-1.5"
                  maxLength={40}
                  value={byline}
                  placeholder="Leave empty to stay unnamed"
                  onChange={(e) => setByline(e.target.value)}
                />
              </div>
            ) : null}
            <p id="save-error" role="alert" className="mt-4 text-[0.9375rem] text-alert empty:hidden">
              {state.error}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="submit" className="btn btn-solid" disabled={state.busy}>
                {state.busy ? "Saving…" : "Save"}
              </button>
              {saved ? (
                <button type="button" className="btn" disabled={state.busy} onClick={() => void save(true)}>
                  Save as a new design
                </button>
              ) : null}
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
