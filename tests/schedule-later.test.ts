import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentDive, getReveal, startRun } from "@/lib/game";
import { cancelScheduledDive, publishNewDive, publishScheduledNow, rescheduleDive, scheduleDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { PgStore, type Query } from "@/lib/store/postgres";
import { fromPacific, nextDiveTime, pacificDayTime, pacificInput } from "@/lib/time";
import { firstSeven } from "./helpers";

const iso = (s: string) => Date.parse(s);

describe("Pacific times", () => {
  it.each([
    // spring forward, 8 March 2026
    ["2026-03-08T01:59", "2026-03-08T09:59:00Z"],
    ["2026-03-08T03:00", "2026-03-08T10:00:00Z"],
    // fall back, 1 November 2026: the repeated hour means its first pass
    ["2026-11-01T00:59", "2026-11-01T07:59:00Z"],
    ["2026-11-01T01:30", "2026-11-01T08:30:00Z"],
    ["2026-11-01T02:00", "2026-11-01T10:00:00Z"],
    ["2026-12-20T09:00", "2026-12-20T17:00:00Z"],
    ["2027-07-04T09:00", "2027-07-04T16:00:00Z"],
  ])("%s is %s", (local, utc) => {
    expect(fromPacific(local)).toBe(iso(utc));
    expect(pacificInput(iso(utc))).toBe(local);
  });

  it("turns down the skipped hour and anything else", () => {
    for (const bad of ["2026-03-08T02:30", "2026-13-01T09:00", "tomorrow", ""]) expect(fromPacific(bad)).toBeNull();
  });

  it("reads in Pacific with PT", () => {
    expect(pacificDayTime(iso("2026-12-20T17:00:00Z"))).toBe("Sun Dec 20, 9:00 AM PT");
    expect(nextDiveTime(iso("2026-12-20T17:00:00Z"), iso("2026-12-19T17:00:00Z"))).toBe("Sun 9:00 AM PT");
    expect(nextDiveTime(iso("2026-12-27T17:00:00Z"), iso("2026-12-19T17:00:00Z"))).toBe("Sun Dec 27, 9:00 AM PT");
  });
});

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
const T0 = iso("2026-12-19T20:00:00Z");
const LOCAL = "2026-12-20T09:00";
const AT = iso("2026-12-20T17:00:00Z");

describe.each([
  ["memory", undefined],
  ["postgres", () => new PgStore(query)],
])("a scheduled dive, %s store", (_name, make) => {
  beforeEach(async () => {
    const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
    for (const r of rows) await db.query(`drop table ${r.tablename}`);
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    resetStore(make?.());
    await publishNewDive(await firstSeven());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    resetStore();
  });
  const schedule = async () => scheduleDive(await firstSeven(), LOCAL, 2);

  it("waits for its time, then publishes like a hand publish", async () => {
    await schedule();
    expect((await currentDive(AT - 1))!.puzzleNumber).toBe(1);
    await expect(getReveal("1", AT - 1)).rejects.toMatchObject({ code: "not_available_yet" });

    vi.setSystemTime(AT + 60_000);
    const run = await startRun({ playerId: "p1", ip: "1.1.1.1" });
    expect([run.puzzleNumber, run.counted]).toEqual([2, true]);
    expect(await currentDive()).toMatchObject({ date: "dive-2", publishedAt: AT });
    expect((await getReveal("1")).puzzleNumber).toBe(1);
    expect(await getStore().getScheduled()).toBeUndefined();
  });

  it("publishes once under parallel requests", async () => {
    await schedule();
    vi.setSystemTime(AT);
    const store = getStore();
    const save = vi.spyOn(store, "saveFinal");
    const taken = await Promise.all(Array.from({ length: 8 }, () => store.publishScheduled(AT, false)));
    expect(taken.filter(Boolean)).toHaveLength(1);
    expect((await store.listDailies()).map((d) => d.puzzleNumber)).toEqual([1, 2]);

    await publishNewDive(await firstSeven()); // 3
    await scheduleDive(await firstSeven(), "2026-12-21T09:00", 4);
    vi.setSystemTime(iso("2026-12-22T00:00:00Z"));
    save.mockClear();
    const seen = await Promise.all(Array.from({ length: 8 }, () => currentDive()));
    expect(new Set(seen.map((d) => d!.puzzleNumber))).toEqual(new Set([4]));
    expect((await store.listDailies()).length).toBe(4);
    expect(save).toHaveBeenCalledTimes(7); // the closed dive was finalized by one request
  });

  it("refuses past times, a second schedule, and publishing around it", async () => {
    const ids = await firstSeven();
    await expect(scheduleDive(ids, "2026-12-19T12:00", 2)).rejects.toMatchObject({ code: "time_in_past" });
    await expect(scheduleDive(ids, "soon", 2)).rejects.toMatchObject({ code: "bad_time" });
    await schedule();
    await expect(schedule()).rejects.toMatchObject({ code: "already_scheduled" });
    await expect(publishNewDive(ids)).rejects.toMatchObject({ code: "already_scheduled" });
    await expect(rescheduleDive("2026-12-18T09:00")).rejects.toMatchObject({ code: "time_in_past" });
  });

  it("can be moved, cancelled or published early, and nothing publishes unscheduled", async () => {
    await schedule();
    await rescheduleDive("2026-12-23T09:00");
    expect((await currentDive(AT + 1))!.puzzleNumber).toBe(1);
    await cancelScheduledDive();
    expect((await currentDive(iso("2027-06-01T00:00:00Z")))!.puzzleNumber).toBe(1);
    await expect(cancelScheduledDive()).rejects.toMatchObject({ code: "not_scheduled" });

    await schedule();
    expect(await publishScheduledNow()).toMatchObject({ puzzleNumber: 2, publishedAt: T0 });
    await expect(publishScheduledNow()).rejects.toMatchObject({ code: "not_scheduled" });
  });
});
