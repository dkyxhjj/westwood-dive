import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as today } from "@/app/api/daily/today/route";
import { currentDive, getReveal, startRun } from "@/lib/game";
import { editQueuedDive, moveQueuedDive, publishNewDive, publishScheduledNow, queueDive, removePrompt, removeQueuedDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import { fromPacific, nextDiveTime, nextSlot, pacificDayTime, pacificInput } from "@/lib/time";
import { firstSeven, freshSeven } from "./helpers";

const iso = (s: string) => Date.parse(s);
const HOUR = 3_600_000;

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

describe("the next 9 PM slot", () => {
  it("is tonight until 9 PM, then tomorrow", () => {
    // Saturday 19 December, Pacific is UTC-8: 9 PM is 05:00 UTC on the 20th
    expect(nextSlot(iso("2026-12-19T20:00:00Z"))).toBe(iso("2026-12-20T05:00:00Z"));
    expect(nextSlot(iso("2026-12-20T04:59:59Z"))).toBe(iso("2026-12-20T05:00:00Z"));
    expect(nextSlot(iso("2026-12-20T05:00:00Z"))).toBe(iso("2026-12-21T05:00:00Z"));
    expect(nextSlot(iso("2026-12-20T05:00:01Z"))).toBe(iso("2026-12-21T05:00:00Z"));
    // just after midnight Pacific is the same calendar day's 9 PM
    expect(nextSlot(iso("2026-12-20T08:01:00Z"))).toBe(iso("2026-12-21T05:00:00Z"));
  });

  it("stays at 9 PM on the clock across both daylight saving changes", () => {
    // spring forward on Sunday 8 March: 9 PM moves from 05:00 to 04:00 UTC
    let at = nextSlot(iso("2026-03-06T20:00:00Z"));
    const spring = [at];
    for (let i = 0; i < 3; i++) spring.push((at = nextSlot(at)));
    expect(spring.map(pacificInput)).toEqual(["2026-03-06T21:00", "2026-03-07T21:00", "2026-03-08T21:00", "2026-03-09T21:00"]);
    expect(spring[2] - spring[1]).toBe(23 * HOUR);
    // fall back on Sunday 1 November: 9 PM moves from 04:00 to 05:00 UTC
    at = nextSlot(iso("2026-10-30T20:00:00Z"));
    const fall = [at];
    for (let i = 0; i < 3; i++) fall.push((at = nextSlot(at)));
    expect(fall.map(pacificInput)).toEqual(["2026-10-30T21:00", "2026-10-31T21:00", "2026-11-01T21:00", "2026-11-02T21:00"]);
    expect(fall[2] - fall[1]).toBe(25 * HOUR);
  });
});

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
/** Saturday 19 December, noon Pacific. */
const T0 = iso("2026-12-19T20:00:00Z");
/** 9 PM Pacific on the nights from Saturday 19 December. */
const NIGHT = [iso("2026-12-20T05:00:00Z"), iso("2026-12-21T05:00:00Z"), iso("2026-12-22T05:00:00Z"), iso("2026-12-23T05:00:00Z")];

async function emptyDb() {
  const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
  for (const r of rows) await db.query(`drop table ${r.tablename}`);
}

beforeAll(async () => void (await db.waitReady));

describe.each([
  ["memory", () => new LocalStore(null)],
  ["postgres", () => new PgStore(query)],
])("the dive queue, %s store", (name, make) => {
  beforeEach(async () => {
    await emptyDb();
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    resetStore(make());
    await publishNewDive(await firstSeven()); // Dive #1 is live
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    resetStore();
  });

  const queue = async () => (await getStore().getQueue()).dives;
  const shape = async () => (await queue()).map((d) => [d.puzzleNumber, d.at]);
  /** Three dives of different prompts, queued: #2, #3 and #4. */
  async function three() {
    const sets = [await freshSeven(), await freshSeven(), await freshSeven()];
    for (const [i, ids] of sets.entries()) await queueDive(ids, 2 + i);
    return sets;
  }

  it("queues dives on the following nights at 9 PM, numbered on from the live one", async () => {
    const [a, b, c] = await three();
    expect(await queue()).toEqual([
      { puzzleNumber: 2, promptIds: a, at: NIGHT[0] },
      { puzzleNumber: 3, promptIds: b, at: NIGHT[1] },
      { puzzleNumber: 4, promptIds: c, at: NIGHT[2] },
    ]);
    // players only get the first time
    const body = await (await today()).json();
    expect(body).toMatchObject({ puzzleNumber: 1, nextAt: NIGHT[0] });
    expect(JSON.stringify(body)).not.toContain(a[0]);
    expect(Object.keys(body)).not.toContain("queue");

    // the live dive stays until the first goes up
    expect((await currentDive(NIGHT[0] - 1))!.puzzleNumber).toBe(1);
    await expect(getReveal("1", NIGHT[0] - 1)).rejects.toMatchObject({ code: "not_available_yet" });
    vi.setSystemTime(NIGHT[0] + 60_000);
    const run = await startRun({ playerId: "p1", ip: "1.1.1.1" });
    expect([run.puzzleNumber, run.counted]).toEqual([2, true]);
    expect(await currentDive()).toMatchObject({ date: "dive-2", publishedAt: NIGHT[0] });
    expect((await getReveal("1")).puzzleNumber).toBe(1);
    expect(await shape()).toEqual([
      [3, NIGHT[1]],
      [4, NIGHT[2]],
    ]);
    expect((await (await today()).json()).nextAt).toBe(NIGHT[1]);

    // a dive added now goes after the last one
    await queueDive(await freshSeven(), 5);
    expect((await queue()).at(-1)).toMatchObject({ puzzleNumber: 5, at: NIGHT[3] });
  });

  it("takes tonight's slot until 9 PM, and tomorrow's from 9 PM on", async () => {
    vi.setSystemTime(NIGHT[0] - 1000);
    expect((await queueDive(await freshSeven(), 2)).at).toBe(NIGHT[0]);
    await removeQueuedDive(2, undefined);

    vi.setSystemTime(NIGHT[0]);
    expect((await queueDive(await freshSeven(), 2)).at).toBe(NIGHT[1]);
    await removeQueuedDive(2, undefined);

    vi.setSystemTime(NIGHT[0] + 1000);
    expect((await queueDive(await freshSeven(), 2)).at).toBe(NIGHT[1]);
  });

  it("keeps 9 PM Pacific across both daylight saving changes", async () => {
    for (const [start, nights] of [
      ["2026-03-06T20:00:00Z", ["2026-03-06T21:00", "2026-03-07T21:00", "2026-03-08T21:00", "2026-03-09T21:00"]],
      ["2026-10-30T20:00:00Z", ["2026-10-30T21:00", "2026-10-31T21:00", "2026-11-01T21:00", "2026-11-02T21:00"]],
    ] as const) {
      vi.setSystemTime(iso(start));
      const live = (await currentDive())!.puzzleNumber;
      for (let i = 0; i < 4; i++) await queueDive(await freshSeven(), live + 1 + i);
      expect((await queue()).map((d) => pacificInput(d.at))).toEqual(nights);
      // they go live on their own nights, on a request after each
      vi.setSystemTime(fromPacific(nights[3])! + 1);
      expect((await currentDive())!.puzzleNumber).toBe(live + 4);
      expect((await getStore().listDailies()).slice(-4).map((d) => pacificInput(d.publishedAt))).toEqual(nights);
    }
  });

  it("publishes every dive that is due, in order, each at its own time, closing the one before", async () => {
    await three();
    const store = getStore();
    const finals = vi.spyOn(store, "saveFinal");
    vi.setSystemTime(NIGHT[1] + HOUR); // #2 and #3 are both due, #4 isn't
    expect((await currentDive())!.puzzleNumber).toBe(3);
    const dailies = await store.listDailies();
    expect(dailies.map((d) => [d.puzzleNumber, d.publishedAt])).toEqual([
      [1, T0],
      [2, NIGHT[0]],
      [3, NIGHT[1]],
    ]);
    // #1 closed when #2 went up, and #2 when #3 did
    expect(finals).toHaveBeenCalledTimes(14);
    expect((await store.getFinal("dive-1", dailies[0].promptIds[0]))?.finalizedAt).toBe(NIGHT[0]);
    expect((await store.getFinal("dive-2", dailies[1].promptIds[0]))?.finalizedAt).toBe(NIGHT[1]);
    expect(await shape()).toEqual([[4, NIGHT[2]]]);
  });

  it("publishes once when requests arrive together at 9 PM", async () => {
    await three();
    const store = getStore();
    vi.setSystemTime(NIGHT[0]);
    const finals = vi.spyOn(store, "saveFinal");
    const seen = await Promise.all(Array.from({ length: 8 }, () => currentDive()));
    expect(new Set(seen.map((d) => d!.puzzleNumber))).toEqual(new Set([2]));
    expect((await store.listDailies()).map((d) => d.puzzleNumber)).toEqual([1, 2]);
    expect(finals).toHaveBeenCalledTimes(7); // the closed dive was finalized by one request

    // straight to the store: one caller gets each dive, and none is skipped
    vi.setSystemTime(NIGHT[2]);
    const taken = await Promise.all(Array.from({ length: 8 }, () => store.publishScheduled(NIGHT[2])));
    expect(taken.flat().map((d) => d.puzzleNumber)).toEqual([3, 4]);
    expect((await store.listDailies()).map((d) => d.puzzleNumber)).toEqual([1, 2, 3, 4]);
    expect(await queue()).toEqual([]);
  });

  it("stays right when changes and a publish happen at the same moment", async () => {
    const [a, b] = [await freshSeven(), await freshSeven()];
    // two adds at once: one waits for the other and goes after it
    const added = await Promise.all([queueDive(a), queueDive(b)]);
    expect(added.map((d) => d.puzzleNumber).sort()).toEqual([2, 3]);
    expect(await shape()).toEqual([
      [2, NIGHT[0]],
      [3, NIGHT[1]],
    ]);

    // an add as #2 goes live: the new dive still goes on the end, numbered after the rest
    vi.setSystemTime(NIGHT[0]);
    const c = await freshSeven();
    const [late] = await Promise.all([queueDive(c), currentDive()]);
    expect(late).toMatchObject({ puzzleNumber: 4, at: NIGHT[2] });
    expect((await currentDive())!.puzzleNumber).toBe(2);
    expect(await shape()).toEqual([
      [3, NIGHT[1]],
      [4, NIGHT[2]],
    ]);

    // a change made from a version that's gone saves nothing
    const store = getStore();
    const { dives, version } = await store.getQueue();
    await removeQueuedDive(4, c);
    expect(await store.saveQueue(version, 2, dives)).toBe(false);
    expect(await shape()).toEqual([[3, NIGHT[1]]]);
  });

  it("closes the gap when a dive is taken out of the middle", async () => {
    const [a, b, c] = await three();
    await expect(removeQueuedDive(3, a)).rejects.toMatchObject({ code: "queue_changed" }); // not what the admin saw
    await removeQueuedDive(3, b);
    expect(await queue()).toEqual([
      { puzzleNumber: 2, promptIds: a, at: NIGHT[0] },
      { puzzleNumber: 3, promptIds: c, at: NIGHT[1] },
    ]);
    // the freed prompts can go in a dive again, which goes on the next free night
    expect(await queueDive(b, 4)).toMatchObject({ puzzleNumber: 4, at: NIGHT[2] });
  });

  it("reorders, keeping numbers and nights in their places", async () => {
    const [a, b, c] = await three();
    await moveQueuedDive(4, c, -1);
    expect(await queue()).toEqual([
      { puzzleNumber: 2, promptIds: a, at: NIGHT[0] },
      { puzzleNumber: 3, promptIds: c, at: NIGHT[1] },
      { puzzleNumber: 4, promptIds: b, at: NIGHT[2] },
    ]);
    await moveQueuedDive(2, a, 1);
    expect((await queue()).map((d) => d.promptIds)).toEqual([c, a, b]);
    await expect(moveQueuedDive(2, c, -1)).rejects.toMatchObject({ code: "queue_changed" }); // already first
    await expect(moveQueuedDive(4, b, 1)).rejects.toMatchObject({ code: "queue_changed" }); // already last
    await expect(moveQueuedDive(3, a, 2)).rejects.toMatchObject({ code: "bad_body" });
  });

  it("publishes the first queued dive now, and the rest keep their times", async () => {
    const [a] = await three();
    await expect(publishScheduledNow(3)).rejects.toMatchObject({ code: "queue_changed" }); // only the first
    expect(await publishScheduledNow(2)).toMatchObject({ puzzleNumber: 2, promptIds: a, publishedAt: T0 });
    expect((await currentDive())!.puzzleNumber).toBe(2);
    expect(await shape()).toEqual([
      [3, NIGHT[1]],
      [4, NIGHT[2]],
    ]);
    await publishScheduledNow(3);
    await publishScheduledNow(4);
    await expect(publishScheduledNow()).rejects.toMatchObject({ code: "not_scheduled" });
    // an empty queue: the live dive stays, nothing publishes by itself
    expect((await currentDive(iso("2027-06-01T00:00:00Z")))!.puzzleNumber).toBe(4);
  });

  it("keeps a prompt to one queued dive, and edits a queued dive's prompts in place", async () => {
    const [a, b] = await three();
    await expect(queueDive([a[0], ...(await freshSeven()).slice(1)])).rejects.toMatchObject({ code: "prompt_queued:2" });
    await expect(editQueuedDive(3, [a[0], ...b.slice(1)], b)).rejects.toMatchObject({ code: "prompt_queued:2" });
    const fresh = await freshSeven();
    await editQueuedDive(3, fresh, b);
    expect((await queue())[1]).toEqual({ puzzleNumber: 3, promptIds: fresh, at: NIGHT[1] });
    await expect(editQueuedDive(3, b, b)).rejects.toMatchObject({ code: "queue_changed" }); // edited since
    // hand publishing would take a queued number
    await expect(publishNewDive(await freshSeven())).rejects.toMatchObject({ code: "already_scheduled" });
    // the store refuses a prompt that isn't approved, whatever the caller checked
    const store = getStore();
    await store.savePrompt({ ...(await store.getPrompt(fresh[0]))!, status: "draft" });
    const { dives, version } = await store.getQueue();
    expect(await store.saveQueue(version, 1, dives)).toBe(false);
    // and a prompt in any queued dive can't be deleted
    await expect(removePrompt(b[0])).resolves.toMatchObject({ result: "deleted" }); // b is free again
    await expect(removePrompt(a[0])).rejects.toMatchObject({ code: "prompt_in_scheduled_dive:2" });
  });

  it("keeps a dive scheduled before the queue as the first in it", async () => {
    const ids = await freshSeven();
    const old = { puzzleNumber: 2, promptIds: ids, at: NIGHT[0] };
    if (name === "postgres") {
      // the one row 'next' the old code wrote, from before the queue's version row existed
      await db.query(`delete from wd_meta where key = 'queue-version'`);
      await db.query(`insert into wd_scheduled (id, data) values ('next', $1::jsonb)`, [JSON.stringify(old)]);
      resetStore(new PgStore(query)); // a new server instance runs the migration
    } else {
      // the old JSON file held it as `scheduled`
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wd-queue-"));
      const file = path.join(dir, "db.json");
      const saved = JSON.parse(JSON.stringify({ dailies: { "dive-1": (await getStore().listDailies())[0] }, prompts: Object.fromEntries((await getStore().listPrompts()).map((p) => [p.id, p])) }));
      fs.writeFileSync(file, JSON.stringify({ ...saved, scheduled: old }));
      resetStore(new LocalStore(file));
    }
    expect(await getStore().getQueue()).toEqual({ dives: [old], version: 0 });
    const next = await freshSeven();
    await queueDive(next, 3);
    expect(await queue()).toEqual([old, { puzzleNumber: 3, promptIds: next, at: NIGHT[1] }]);
    vi.setSystemTime(NIGHT[0] + 1);
    expect(await currentDive()).toMatchObject({ puzzleNumber: 2, promptIds: ids, publishedAt: NIGHT[0] });
  });
});
