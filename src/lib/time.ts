export const TIME_ZONE = "America/Los_Angeles";
export const PREVIEW_MS = 3_000;
export const ANSWER_MS = 25_000;
export const GRACE_MS = 1_500;

/** YYYY-MM-DD for the given instant in Pacific time (the daily reset is midnight Pacific). */
export function pacificDate(at: Date | number = Date.now()): string {
  const d = typeof at === "number" ? new Date(at) : at;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function isDateString(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

export function addDays(date: string, days: number): string {
  const t = Date.parse(`${date}T12:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Milliseconds from `now` to the next midnight Pacific, daylight saving included. */
export function msToReset(now = Date.now()): number {
  const today = pacificDate(now);
  let before = now;
  let after = now + 27 * 3_600_000;
  while (after - before > 1) {
    const mid = Math.floor((before + after) / 2);
    if (pacificDate(mid) === today) before = mid;
    else after = mid;
  }
  return after - now;
}
