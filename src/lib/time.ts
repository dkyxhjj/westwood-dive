export const TIME_ZONE = "America/Los_Angeles";
/** Time to answer one prompt. The server's deadline, the client's ring and the page text all use this. */
export const ANSWER_MS = 30_000;
export const GRACE_MS = 1_500;

/** YYYY-MM-DD for the given instant in Pacific time. Only used to date records; no dive depends on it. */
export function pacificDate(at: Date | number = Date.now()): string {
  const d = typeof at === "number" ? new Date(at) : at;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const wall = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "YYYY-MM-DDTHH:MM" on a Pacific clock, as a datetime-local input takes it. */
export function pacificInput(ms: number): string {
  const parts = Object.fromEntries(wall.formatToParts(ms).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/**
 * The UTC instant (ms) a Pacific clock reads `local` ("YYYY-MM-DDTHH:MM"). Null for anything else,
 * including the hour skipped in spring. The hour repeated in autumn means its first pass.
 */
export function fromPacific(local: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const utc = Date.parse(`${local}:00Z`);
  if (Number.isNaN(utc)) return null;
  // Pacific is 7 hours behind UTC in summer and 8 in winter
  return [7, 8].map((h) => utc + h * 3_600_000).find((ms) => pacificInput(ms) === local) ?? null;
}

/** A queued dive goes live at this time on a Pacific clock. */
export const DIVE_HOUR = "21:00";

/** "YYYY-MM-DD" one calendar day after `date`. */
function dayAfter(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/**
 * The first 9:00 PM Pacific strictly after `after` (ms UTC). Found by Pacific calendar date, never
 * by adding 24 hours, so daylight saving can't move it.
 */
export function nextSlot(after: number): number {
  let date = pacificDate(after);
  for (;;) {
    const at = fromPacific(`${date}T${DIVE_HOUR}`)!;
    if (at > after) return at;
    date = dayAfter(date);
  }
}

const clock = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, ...options });
const dayFormat = clock({ weekday: "short" });
const dateFormat = clock({ month: "short", day: "numeric" });
const timeFormat = clock({ hour: "numeric", minute: "2-digit" });
/** Some runtimes put a narrow no-break space before AM. */
const plain = (s: string) => s.replace(/\u202f/g, " ");

/** "Dec 21, 9:00 AM PT" */
export const pacificTime = (ms: number) => plain(`${dateFormat.format(ms)}, ${timeFormat.format(ms)} PT`);

/** "Sun Dec 21" */
export const pacificDay = (ms: number) => `${dayFormat.format(ms)} ${dateFormat.format(ms)}`;

/** "Sun Dec 21, 9:00 AM PT" */
export const pacificDayTime = (ms: number) => `${dayFormat.format(ms)} ${pacificTime(ms)}`;

/** "Sun 9:00 AM PT", with the date once the weekday alone could mean a later week. */
export const nextDiveTime = (ms: number, now = Date.now()) => (ms - now < 6 * 86_400_000 ? plain(`${dayFormat.format(ms)} ${timeFormat.format(ms)} PT`) : pacificDayTime(ms));

export function isDateString(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

/** "Next dive in 3h 12m": the time left until `at`, to the minute, from `now`. */
export function nextDiveIn(at: number, now = Date.now()): string {
  const left = at - now;
  if (left <= 0) return "Next dive is on its way";
  const minutes = Math.ceil(left / 60_000);
  if (minutes < 1) return "Next dive in under a minute";
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  const parts = d ? [`${d}d`, `${h}h`] : h ? [`${h}h`, `${m}m`] : [`${m}m`];
  return `Next dive in ${parts.join(" ")}`;
}
