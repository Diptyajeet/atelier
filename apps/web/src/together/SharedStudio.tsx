"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { DEFAULT_DESIGN } from "@atelier/domain";
import { remembered, StudioActor } from "@/studio/StudioProvider";
import { Studio } from "@/studio/Studio";
import type { SessionView } from "@/server/together";
import { RoomLink, type LinkState } from "./link";
import { Pointers } from "./Pointers";
import { RoomBar } from "./RoomBar";
import { SessionOver } from "./SessionOver";

export function SharedStudio({ session, edge }: { session: SessionView; edge: string }) {
  const studio = StudioActor.useActorRef();
  const [link, setLink] = useState<RoomLink | null>(null);

  useEffect(() => {
    const { catalog } = studio.getSnapshot().context;
    const { design, role } = session;
    // Nobody changes anything before the shared design has arrived.
    studio.send({
      type: "ROOM",
      room: "joining",
      saved: design
        ? {
            slug: design.slug,
            name: session.name,
            visibility: design.visibility,
            byline: design.byline,
            design: design.selection,
          }
        : null,
    });
    const made = new RoomLink(session.id, edge, role, session.guests, studio, catalog);
    // The link is a connection, made and closed by this effect.
    setLink(made);
    return () => {
      made.destroy();
      setLink(null);
      studio.send({ type: "ROOM", room: null });
      // Guests get back the design they had on their own bench.
      if (role !== "owner")
        studio.send({ type: "RESTORE", ...(remembered() ?? { design: DEFAULT_DESIGN, saved: null }) });
    };
    // A session is read once. Later changes arrive through the link.
  }, [studio, session.id, edge]);

  const state = useSyncExternalStore(
    link?.subscribe ?? nothing,
    () => link?.state ?? null,
    () => null,
  );
  if (state?.status === "ended") return <SessionOver />;
  if (state?.status === "refused") return <SessionOver full />;
  return <Studio alone room={link && state ? <Room link={link} state={state} session={session} /> : null} />;
}
const nothing = () => () => {};

const Room = ({ link, state, session }: { link: RoomLink; state: LinkState; session: SessionView }) => (
  <>
    <Pointers link={link} people={state.people} />
    <RoomBar link={link} state={state} id={session.id} name={session.name} />
  </>
);
