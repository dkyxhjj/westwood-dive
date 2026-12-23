/**
 * "Remind me": a repeating event the player puts in their own calendar. No accounts, emails, phone
 * numbers or push. The one config for it; only true while dives go up every night at this hour,
 * so the admin switch (REMINDERS_SETTING) is off by default. Pure, so the page can build the
 * Google link too.
 */
import { fromPacific, pacificDate } from "./time";

export const REMINDER = {
  title: "New Bruin Dive",
  /** Pacific time, 24-hour. */
  hour: 21,
  minute: 0,
  /** How long the event is, in minutes. */
  minutes: 10,
  /** How many nights in a row. */
  nights: 14,
  timeZone: "America/Los_Angeles",
  /** Fixed, so adding the file twice updates the one event instead of making two. */
  uid: "new-bruin-dive-reminder@bruindive.com",
} as const;

/** The admin's switch: "on" shows the button. Unset or anything else is off. */
export const REMINDERS_SETTING = "reminders";

const pad = (n: number) => String(n).padStart(2, "0");
const at = (h: number, m: number) => `${pad(h)}${pad(m)}00`;

/** The first night as YYYYMMDD in Pacific: tonight if the hour hasn't come yet, else tomorrow. */
export function firstNight(now: number): string {
  const today = pacificDate(now);
  const tonight = fromPacific(`${today}T${pad(REMINDER.hour)}:${pad(REMINDER.minute)}`);
  const day = tonight !== null && tonight > now ? today : pacificDate(Date.parse(`${today}T12:00:00Z`) + 86_400_000);
  return day.replaceAll("-", "");
}

function times(now: number) {
  const day = firstNight(now);
  const end = REMINDER.hour * 60 + REMINDER.minute + REMINDER.minutes;
  return { start: `${day}T${at(REMINDER.hour, REMINDER.minute)}`, end: `${day}T${at(Math.floor(end / 60), end % 60)}` };
}

const rrule = `RRULE:FREQ=DAILY;COUNT=${REMINDER.nights}`;
const details = (site: string) => `A new dive is up. Play it at ${site}`;

/** Text in an .ics line: backslashes, commas, semicolons and newlines escaped. */
const icsText = (s: string) => s.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");

/** The .ics file (RFC 5545), in Pacific time with its own time zone block, an alert at the start. */
export function reminderIcs(now: number, site: string): string {
  const { start, end } = times(now);
  const stamp = new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const tz = REMINDER.timeZone;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bruin Dive//Reminder//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VTIMEZONE",
    `TZID:${tz}`,
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:-0800",
    "TZOFFSETTO:-0700",
    "TZNAME:PDT",
    "DTSTART:19700308T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:-0700",
    "TZOFFSETTO:-0800",
    "TZNAME:PST",
    "DTSTART:19701101T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${REMINDER.uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=${tz}:${start}`,
    `DTEND;TZID=${tz}:${end}`,
    rrule,
    `SUMMARY:${icsText(REMINDER.title)}`,
    `DESCRIPTION:${icsText(details(site))}`,
    `URL:${site}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(REMINDER.title)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** The same event as a Google Calendar link (Google adds the player's own default alert). */
export function googleReminderLink(now: number, site: string): string {
  const { start, end } = times(now);
  const url = new URL("https://calendar.google.com/calendar/render");
  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set("text", REMINDER.title);
  url.searchParams.set("dates", `${start}/${end}`);
  url.searchParams.set("ctz", REMINDER.timeZone);
  url.searchParams.set("recur", rrule);
  url.searchParams.set("details", details(site));
  return url.toString();
}
