import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as reminderRoute } from "@/app/api/reminder/route";
import { GET as todayRoute } from "@/app/api/daily/today/route";
import { GET as adminGet, PUT as adminPut } from "@/app/api/admin/[...path]/route";
import { firstNight, googleReminderLink, REMINDER, reminderIcs } from "@/lib/reminder";
import { resetStore } from "@/lib/store";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }), set: () => {}, delete: () => {} };
  },
  headers: async () => new Headers(),
}));

// 3 PM Pacific on 22 Dec 2026 (PST), and 10 PM the same night
const AFTERNOON = Date.parse("2026-12-22T23:00:00Z");
const LATE = Date.parse("2026-12-23T06:00:00Z");
const SITE = "https://bruindive.com";

describe("the reminder event", () => {
  it("starts tonight before 9 PM Pacific, tomorrow after", () => {
    expect(firstNight(AFTERNOON)).toBe("20261222");
    expect(firstNight(LATE)).toBe("20261223");
    expect(firstNight(Date.parse("2027-06-30T03:59:00Z"))).toBe("20270629"); // 8:59 PM PDT
    expect(firstNight(Date.parse("2027-06-30T04:00:00Z"))).toBe("20270630"); // 9:00 PM PDT
  });

  it("is a 10-minute nightly event at 9 PM Pacific for 14 nights, with an alert and the site link", () => {
    const ics = reminderIcs(AFTERNOON, SITE);
    const lines = ics.split("\r\n");
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    for (const line of [
      "TZID:America/Los_Angeles",
      `UID:${REMINDER.uid}`,
      "DTSTART;TZID=America/Los_Angeles:20261222T210000",
      "DTEND;TZID=America/Los_Angeles:20261222T211000",
      "RRULE:FREQ=DAILY;COUNT=14",
      "SUMMARY:New Bruin Dive",
      `URL:${SITE}`,
      "BEGIN:VALARM",
      "TRIGGER:PT0M",
    ])
      expect(lines, line).toContain(line);
    expect(ics).toContain("bruindive.com");
    // the same UID whenever it's made, so adding it twice updates one event
    expect(reminderIcs(LATE, SITE)).toContain(`UID:${REMINDER.uid}`);
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
  });

  it("gives Google Calendar the same event", () => {
    const url = new URL(googleReminderLink(AFTERNOON, SITE));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      action: "TEMPLATE",
      text: "New Bruin Dive",
      dates: "20261222T210000/20261222T211000",
      ctz: "America/Los_Angeles",
      recur: "RRULE:FREQ=DAILY;COUNT=14",
    });
    expect(url.searchParams.get("details")).toContain(SITE);
  });
});

describe("the reminder switch", () => {
  beforeEach(() => {
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    vi.stubEnv("ADMIN_PASSWORD", "test-password");
    resetStore();
  });
  afterEach(() => vi.unstubAllEnvs());

  const admin = (method: "GET" | "PUT", body?: unknown) =>
    (method === "GET" ? adminGet : adminPut)(new Request("http://test/x", { method, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ path: ["reminders"] }) });

  it("is off by default: no button and no file", async () => {
    expect(await (await admin("GET")).json()).toEqual({ enabled: false });
    expect((await (await todayRoute()).json()).reminders).toBe(false);
    const res = await reminderRoute();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "reminders_off" });
  });

  it("turned on, serves the .ics as text/calendar; turned off again, stops", async () => {
    expect((await admin("PUT", { enabled: true })).status).toBe(200);
    expect(await (await admin("GET")).json()).toEqual({ enabled: true });
    expect((await (await todayRoute()).json()).reminders).toBe(true);
    const res = await reminderRoute();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(await res.text()).toContain("RRULE:FREQ=DAILY;COUNT=14");
    await admin("PUT", { enabled: false });
    expect((await reminderRoute()).status).toBe(404);
    expect((await admin("PUT", { enabled: "yes" })).status).toBe(400);
  });
});
