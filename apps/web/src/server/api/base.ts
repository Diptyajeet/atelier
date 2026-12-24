import { ORPCError, os } from "@orpc/server";
import type { Actor } from "../actor.ts";
import type { Db } from "../db/index.ts";
import { AppError, type ErrorCode } from "../errors.ts";

export interface Context {
  db: Db;
  actor: Actor;
  headers: Headers;
  /** Gives a visitor without an account a way to come back to their work. */
  keepGuest: () => Actor;
}

const CODES: Record<ErrorCode, string> = {
  unauthorized: "UNAUTHORIZED",
  forbidden: "FORBIDDEN",
  not_found: "NOT_FOUND",
  invalid: "BAD_REQUEST",
  conflict: "CONFLICT",
  too_many: "TOO_MANY_REQUESTS",
};

/** Expected problems keep their message. Faults are logged and leave without details. */
export const base = os.$context<Context>().use(async ({ next, path }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof ORPCError) throw error;
    if (error instanceof AppError) throw new ORPCError(CODES[error.code], { message: error.message, data: error.data });
    console.error(`Fault in ${path.join(".")}`, error);
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Something went wrong on our side. Your work here is safe.",
    });
  }
});
