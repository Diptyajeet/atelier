export type ErrorCode = "unauthorized" | "forbidden" | "not_found" | "invalid" | "conflict" | "too_many";

/** A problem the visitor can be told about. Anything else is a fault and stays private. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly data?: unknown;
  constructor(code: ErrorCode, message: string, data?: unknown) {
    super(message);
    this.code = code;
    this.data = data;
  }
}
/** The same answer for missing and private, so nobody learns which one it is. */
export const notFound = (what: string) => new AppError("not_found", `This ${what} does not exist, or it is private.`);
