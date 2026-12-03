import { localHourIndex } from "../../extensions/decay-discount/src/decay.js";

/** Store-local date ("YYYY-MM-DD") and hour for an IANA timezone, at `now`. */
export function storeLocalParts(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/** Store-local hours since 2026-01-01, the same scale the discount function uses. */
export function storeLocalHourIndex(timeZone: string, now = new Date()): number {
  const { date, hour } = storeLocalParts(timeZone, now);
  const idx = localHourIndex(date, hour);
  if (idx === null) throw new Error(`could not compute local hour for ${timeZone}`);
  return idx;
}
