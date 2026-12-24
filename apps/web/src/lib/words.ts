/** Dates are always shown in Indian time, so server and browser write the same text. */
const day = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});
const moment = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
const short = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
export const showShortDay = (date: Date | string) => short.format(new Date(date));
export const showDay = (date: Date | string) => day.format(new Date(date));
export const showMoment = (date: Date | string) => moment.format(new Date(date));

/** Only paths inside this site. Stops a link from sending someone elsewhere after signing in. */
export function safePath(value: unknown, fallback = "/account"): string {
  if (typeof value !== "string" || !/^\/(?![/\\])[\w\-/?=&.%]*$/.test(value)) return fallback;
  return value;
}
