"use client";

import { useRouter } from "next/navigation";
import type { Route } from "next";
import { useRef, useState } from "react";
import { api, explain } from "@/lib/api";
import { CloseIcon, PeopleIcon } from "@/ui/icons";
import { sameDesign } from "./SaveDialog";
import { StudioActor } from "./StudioProvider";

export const RIGHTS = [
  { id: "edit", name: "Change parts", detail: "Everyone with the link works on the same watch." },
  { id: "view", name: "Look and point", detail: "Only you change parts." },
] as const;

/** Opens a session in which several people work on one watch. */
export function TogetherButton({ className }: { className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { design, saved, room } = StudioActor.useSelector((s) => s.context);
  const { send } = StudioActor.useActorRef();
  const [guests, setGuests] = useState<"edit" | "view">("edit");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");
  if (room) return null;

  const start = async () => {
    setBusy(true);
    setTrouble("");
    try {
      let slug = saved?.slug;
      // The session starts from the saved design, so that is what others will see.
      if (!saved || !sameDesign(saved.design, design)) {
        const name = saved?.name ?? "Our watch";
        ({ slug } = await api.designs.save({ ...(saved ? { slug: saved.slug } : {}), name, selection: design }));
        send({
          type: "SAVED",
          saved: { visibility: "private", byline: "", ...saved, slug, name, design },
        });
      }
      const { id } = await api.together.start({ slug: slug!, guests });
      router.push(`/together/${id}?new` as Route);
    } catch (error) {
      setTrouble(explain(error));
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>
        <PeopleIcon />
        <span className="max-lg:sr-only">Together</span>
        <span className="sr-only lg:hidden">, design with others</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="together-title"
        className="m-auto w-[min(29rem,calc(100vw-1.5rem))] border border-line bg-raised p-6 text-ink shadow-2xl backdrop:bg-black/55 md:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="together-title" className="display text-3xl">
            Design together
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
        <p className="mt-3 text-soft">
          You get a link. Whoever opens it sees this watch, with the engraving, and where everyone points.
        </p>
        <fieldset className="mt-5">
          <legend className="font-medium">People with the link can</legend>
          {RIGHTS.map((r) => (
            <label key={r.id} className="flex gap-3 py-2">
              <input
                type="radio"
                name="guests"
                className="mt-1 size-4 accent-ink"
                checked={guests === r.id}
                onChange={() => setGuests(r.id)}
              />
              <span>
                <span className="block leading-tight">{r.name}</span>
                <span className="block text-sm text-soft">{r.detail}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p role="alert" className="mt-3 text-[0.9375rem] text-alert empty:hidden">
          {trouble}
        </p>
        <button type="button" className="btn btn-solid mt-5" disabled={busy} onClick={() => void start()}>
          {busy ? "Opening…" : "Start"}
        </button>
      </dialog>
    </>
  );
}
