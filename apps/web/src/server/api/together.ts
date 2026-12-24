import { z } from "zod";
import * as service from "../together.ts";
import { base } from "./base.ts";

const id = z.uuid();
export const together = {
  start: base
    .input(z.object({ slug: z.string().min(3).max(40), guests: service.guestsInput }))
    .handler(({ context, input }) => service.startSession(context.db, context.actor, input)),
  ticket: base
    .input(z.object({ id, name: service.personInput }))
    .handler(({ context, input }) => service.ticketFor(context.db, context.actor, input)),
  setGuests: base
    .input(z.object({ id, guests: service.guestsInput }))
    .handler(({ context, input }) => service.setGuests(context.db, context.actor, input)),
  end: base
    .input(z.object({ id }))
    .handler(({ context, input }) => service.endSession(context.db, context.actor, input.id)),
};
