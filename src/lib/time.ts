export const TIME_ZONE = "America/Los_Angeles";
export const PREVIEW_MS = 3_000;
export const ANSWER_MS = 25_000;
export const GRACE_MS = 1_500;

/** YYYY-MM-DD for the given instant in Pacific time. Only used to date records; no dive depends on it. */
export function pacificDate(at: Date | number = Date.now()): string {
  const d = typeof at === "number" ? new Date(at) : at;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function isDateString(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}
