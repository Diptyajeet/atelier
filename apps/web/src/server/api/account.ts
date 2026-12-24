import { z } from "zod";
import * as service from "../account.ts";
import { AppError } from "../errors.ts";
import { storage } from "../storage.ts";
import { base } from "./base.ts";

export const account = {
  addresses: base.handler(({ context }) => service.addresses(context.db, context.actor)),
  addAddress: base
    .input(service.addressInput)
    .handler(({ context, input }) => service.addAddress(context.db, context.actor, input)),
  removeAddress: base
    .input(z.object({ id: z.uuid() }))
    .handler(({ context, input }) => service.removeAddress(context.db, context.actor, input.id)),
  export: base.handler(({ context }) => service.exportData(context.db, context.actor)),
  remove: base.input(z.object({ email: z.string().trim().toLowerCase() })).handler(async ({ context, input }) => {
    if (input.email !== context.actor.email)
      throw new AppError("invalid", "This is not the email address of this account.");
    const files = await service.deleteAccount(context.db, context.actor);
    const store = await storage();
    await Promise.all(files.map((f) => store.drop(f)));
  }),
};
