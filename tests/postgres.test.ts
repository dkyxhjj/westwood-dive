import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { finalizeDive, finishRun, getReveal, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { submitReport } from "@/lib/reports";
import { publishNewDive, replaceCurrentDive } from "@/lib/schedule";
import { firstSeven, freshSeven, setQueue } from "./helpers";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import type { Prompt, Report, Run } from "@/lib/types";

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
const T0 = Date.parse("2026-12-18T20:00:00Z");
const DAY = "dive-1"; // the first dive published

async function empty() {
  const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
  for (const r of rows) await db.query(`drop table ${r.tablename}`);
}

beforeAll(async () => void (await db.waitReady));
beforeEach(async () => {
  await empty();
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

const run = (id: string): Run => ({ id, date: DAY, puzzleNumber: 1, playerId: "p1", ipHash: "h", counted: true, startedAt: T0, slots: [], usedKeys: [], totalScore: 0 });
const report = (id: string): Report => ({ id, puzzleNumber: 1, runId: "r1", playerId: "p1", promptId: "x", typed: "t", suggested: "s", note: "", createdAt: T0, status: "open" });

// both stores have to behave the same
describe.each([
  ["memory", () => new LocalStore(null)],
  ["postgres", () => new PgStore(query)],
])("%s store", (_name, make) => {
  it("saves a setting, and replaces it", async () => {
    const store = make();
    expect(await store.getSetting("tierTheme")).toBeUndefined();
    await store.setSetting("tierTheme", "classic");
    await store.setSetting("tierTheme", "report-card");
    expect(await store.getSetting("tierTheme")).toBe("report-card");
  });

  it("deletes an unused prompt, archives a used one, refuses one in the live or scheduled dive", async () => {
    const store = make();
    const base = (await store.listPrompts())[0];
    const prompt = (id: string): Prompt => ({ ...base, id, archivedAt: undefined });
    for (const id of ["unused", "past", "played", "live", "soon"]) await store.savePrompt(prompt(id));
    await store.saveDaily({ date: "dive-1", puzzleNumber: 1, promptIds: ["past"], publishedAt: T0 });
    await store.saveDaily({ date: "dive-2", puzzleNumber: 2, promptIds: ["live"], publishedAt: T0 + 1 });
    await setQueue([{ puzzleNumber: 3, at: T0 + 9, promptIds: ["soon"] }], store);
    await store.saveRun({ ...run("r-played"), slots: [{ promptId: "played", status: "answered" }] });

    expect(await store.removePrompt("unused", T0)).toMatchObject({ result: "deleted", usage: { used: false, dives: 0, blockedBy: null } });
    expect(await store.getPrompt("unused")).toBeUndefined();
    expect(await store.removePrompt("past", T0)).toMatchObject({ result: "archived", usage: { used: true, dives: 1 } });
    expect(await store.removePrompt("played", T0)).toMatchObject({ result: "archived", usage: { used: true, dives: 0 } });
    expect((await store.getPrompt("past"))?.archivedAt).toBe(T0);
    expect(await store.removePrompt("live", T0)).toMatchObject({ result: "blocked", usage: { blockedBy: { puzzleNumber: 2, at: T0 + 1, scheduled: false } } });
    expect(await store.removePrompt("soon", T0)).toMatchObject({ result: "blocked", usage: { blockedBy: { puzzleNumber: 3, at: T0 + 9, scheduled: true } } });
    expect(await store.getPrompt("live")).toMatchObject({ id: "live" });
    expect((await store.getPrompt("soon"))?.archivedAt).toBeUndefined();
    expect(await store.removePrompt("nope", T0)).toMatchObject({ result: "not_found" });

    // archiving twice keeps the first time; restoring clears it, once
    await store.removePrompt("past", T0 + 5);
    expect((await store.getPrompt("past"))?.archivedAt).toBe(T0);
    expect(await store.restorePrompt("past")).toBe(true);
    expect(await store.restorePrompt("past")).toBe(false);
    expect((await store.getPrompt("past"))?.archivedAt).toBeUndefined();
    expect((await store.getPrompt("past"))?.answers).toEqual(base.answers.map((a) => expect.objectContaining({ id: a.id })));
  });

  it("counts players of the dive before who came back, by player id, any version", async () => {
    const store = make();
    const of = (id: string, date: string, playerId: string, extra: Partial<Run> = {}) => store.saveRun({ ...run(id), date, playerId, ...extra });
    expect(await store.cameBack("dive-1", "dive-2")).toEqual({ before: 0, back: 0 });
    await of("a1", "dive-1", "amy");
    await of("a1b", "dive-1", "amy", { counted: false }); // practice: same player
    await of("b1", "dive-1", "bo", { version: 2 }); // a replaced version still counts
    await of("c1", "dive-1", "cy");
    await of("a2", "dive-2", "amy", { counted: false }); // any run counts as coming back
    await of("b2", "dive-2", "bo");
    await of("d2", "dive-2", "di"); // new player: not in either count
    await of("c3", "dive-3", "cy"); // skipped a dive
    expect(await store.cameBack("dive-1", "dive-2")).toEqual({ before: 3, back: 2 });
    expect(await store.cameBack("dive-2", "dive-3")).toEqual({ before: 3, back: 0 });
  });

  it("counts players per dive and who also played the dive before, any version, in one go", async () => {
    const store = make();
    const of = (id: string, date: string, playerId: string, extra: Partial<Run> = {}) => store.saveRun({ ...run(id), date, playerId, ...extra });
    expect(await store.diveReturns([])).toEqual([]);
    await of("a1", "dive-1", "amy");
    await of("a1b", "dive-1", "amy", { counted: false }); // same player twice: one
    await of("b1", "dive-1", "bo", { version: 2 }); // a replaced version still counts
    await of("a2", "dive-2", "amy", { counted: false });
    await of("d2", "dive-2", "di");
    await of("c3", "dive-3", "cy");
    expect(
      await store.diveReturns([
        { date: "dive-1", before: null },
        { date: "dive-2", before: "dive-1" },
        { date: "dive-3", before: "dive-2" },
        { date: "dive-4", before: "dive-3" },
      ]),
    ).toEqual([
      { players: 2, back: null },
      { players: 2, back: 1 },
      { players: 1, back: 0 },
      { players: 0, back: 0 },
    ]);
  });

  it("overwrites a prompt only while it is as previewed, not archived and not in the live dive", async () => {
    const store = make();
    const base = (await store.listPrompts())[0];
    const prompt = (id: string): Prompt => ({ ...base, id, archivedAt: undefined });
    for (const id of ["free", "live", "soon", "old"]) await store.savePrompt(prompt(id));
    await store.saveDaily({ date: "dive-1", puzzleNumber: 1, promptIds: ["old"], publishedAt: T0 });
    await store.saveDaily({ date: "dive-2", puzzleNumber: 2, promptIds: ["live"], publishedAt: T0 + 1 });
    await setQueue([{ puzzleNumber: 3, at: T0 + 9, promptIds: ["soon", "live"] }], store);

    const stamp = (await store.promptStamp("free"))!;
    expect(stamp).toMatch(/^[0-9a-f]{32}$/);
    expect(await store.promptStamp("free")).toBe(stamp);
    expect(await store.promptStamp("nope")).toBeUndefined();

    // changed since the preview (an alias added in another tab, say): refused, nothing saved
    await store.savePrompt({ ...prompt("free"), fillers: ["the"] });
    expect(await store.overwritePrompt({ ...prompt("free"), text: "New wording" }, stamp)).toEqual({ result: "stale" });
    expect((await store.getPrompt("free"))?.text).toBe(base.text);

    const fresh = (await store.promptStamp("free"))!;
    expect(fresh).not.toBe(stamp);
    expect(await store.overwritePrompt({ ...prompt("free"), text: "New wording" }, fresh)).toEqual({ result: "saved" });
    expect((await store.getPrompt("free"))?.text).toBe("New wording");
    // the save changed the record, so the old stamp no longer works
    expect(await store.overwritePrompt({ ...prompt("free"), text: "Again" }, fresh)).toEqual({ result: "stale" });

    // the scheduled dive is fine, a past dive is fine, the live one isn't (even when it's scheduled again)
    expect((await store.overwritePrompt({ ...prompt("soon"), text: "S" }, (await store.promptStamp("soon"))!)).result).toBe("saved");
    expect((await store.overwritePrompt({ ...prompt("old"), text: "O" }, (await store.promptStamp("old"))!)).result).toBe("saved");
    expect(await store.overwritePrompt({ ...prompt("live"), text: "L" }, (await store.promptStamp("live"))!)).toEqual({ result: "live", live: 2 });
    expect((await store.getPrompt("live"))?.text).toBe(base.text);

    await store.removePrompt("old", T0);
    expect(await store.overwritePrompt({ ...prompt("old"), text: "O2" }, (await store.promptStamp("old"))!)).toEqual({ result: "archived" });
    expect(await store.overwritePrompt(prompt("nope"), stamp)).toEqual({ result: "not_found" });
  });

  it("keeps referrals to their rules: one code each, one referrer each, counted once", async () => {
    const store = make();
    expect(await store.addReferralCode("amy-00000001", "AAAAAA", T0)).toBe("AAAAAA");
    expect(await store.addReferralCode("amy-00000001", "BBBBBB", T0)).toBe("AAAAAA"); // keeps the one she has
    expect(await store.addReferralCode("bob-00000001", "AAAAAA", T0)).toBeUndefined(); // taken
    expect(await store.addReferralCode("bob-00000001", "BBBBBB", T0)).toBe("BBBBBB");
    expect(await store.referralCodeOwner("AAAAAA")).toBe("amy-00000001");
    expect(await store.referralCodeOf("bob-00000001")).toBe("BBBBBB");

    const from = (referrerId: string, code: string, openedAt: number) => ({ inviteeId: "cat-00000001", referrerId, code, openedAt });
    expect(await store.openReferral(from("amy-00000001", "AAAAAA", T0), T0 - 100)).toBe(true);
    expect(await store.openReferral(from("bob-00000001", "BBBBBB", T0 + 1), T0 - 100)).toBe(false); // first wins
    expect(await store.openReferral(from("bob-00000001", "BBBBBB", T0 + 200), T0 + 50)).toBe(true); // the first went stale
    expect(await store.openReferral({ inviteeId: "dan-00000001", referrerId: "dan-00000001", code: "AAAAAA", openedAt: T0 }, 0).catch(() => false)).toBe(false);

    const ttl = 1000;
    expect(await store.creditReferral("cat-00000001", { id: "r1", startedAt: T0 + 100, finishedAt: T0 + 150 }, ttl)).toBeUndefined(); // started before it was opened
    expect(await store.creditReferral("cat-00000001", { id: "r2", startedAt: T0 + 300, finishedAt: T0 + 2000 }, ttl)).toBeUndefined(); // too late
    const runs = [1, 2, 3].map((i) => store.creditReferral("cat-00000001", { id: `r${i}`, startedAt: T0 + 300, finishedAt: T0 + 400 }, ttl));
    expect((await Promise.all(runs)).filter(Boolean)).toEqual(["bob-00000001"]);
    expect(await store.getReferral("cat-00000001")).toMatchObject({ referrerId: "bob-00000001", countedAt: T0 + 400 });
    expect(await store.countReferrals("bob-00000001")).toBe(1);
    expect(await store.countReferrals("amy-00000001")).toBe(0);
    // a counted referral is never replaced
    expect(await store.openReferral(from("amy-00000001", "AAAAAA", T0 + 9999), T0 + 9000)).toBe(false);
    await store.countReferralOpen("AAAAAA");
  });

  it("saves a report card colour, and announces each newest one once, even when asked together", async () => {
    const store = make();
    expect(await store.getReportColor("amy-00000001")).toBeUndefined();
    expect((await Promise.all([1, 2, 3].map(() => store.announceColor("amy-00000001", "blue")))).filter(Boolean)).toHaveLength(1);
    expect(await store.getReportColor("amy-00000001")).toEqual({ color: "blue", announced: "blue" });
    await store.saveReportColor("amy-00000001", "cream");
    expect(await store.getReportColor("amy-00000001")).toEqual({ color: "cream", announced: "blue" }); // the choice stays
    expect(await store.announceColor("amy-00000001", "blue")).toBe(false);
    expect(await store.announceColor("amy-00000001", "mint")).toBe(true);
    expect(await store.getReportColor("amy-00000001")).toEqual({ color: "mint", announced: "mint" });
    await store.saveReportColor("bob-00000001", "cream"); // a choice before any announcement
    expect(await store.getReportColor("bob-00000001")).toEqual({ color: "cream", announced: "" });
  });

  it("counts referrals for the admin by code, never by player", async () => {
    const store = make();
    await store.saveDaily({ date: "dive-1", puzzleNumber: 1, promptIds: [], publishedAt: T0 });
    await store.saveDaily({ date: "dive-2", puzzleNumber: 2, promptIds: [], publishedAt: T0 + 50 });
    const finished = (id: string, playerId: string, puzzleNumber: number, startedAt: number): Run => ({ ...run(id), playerId, puzzleNumber, startedAt, finishedAt: startedAt + 5 });
    await store.saveRun(finished("old", "old-00000001", 1, T0 - 10)); // played before codes existed
    await store.addReferralCode("amy-00000001", "AAAAAA", T0);
    await store.addReferralCode("bob-00000001", "BBBBBB", T0);
    await store.addReferralCode("cat-00000001", "CCCCCC", T0); // never shared
    for (let i = 0; i < 3; i++) await store.countReferralOpen("AAAAAA");
    await store.countReferralOpen("BBBBBB");
    for (const [invitee, code, referrer] of [["inv-00000001", "AAAAAA", "amy-00000001"], ["inv-00000002", "AAAAAA", "amy-00000001"], ["inv-00000003", "BBBBBB", "bob-00000001"]]) {
      await store.openReferral({ inviteeId: invitee, referrerId: referrer, code, openedAt: T0 + 1 }, 0);
    }
    await store.saveRun(finished("i1", "inv-00000001", 1, T0 + 2));
    await store.saveRun(finished("i1b", "inv-00000001", 2, T0 + 60)); // came back for the next dive
    await store.saveRun(finished("i2", "inv-00000002", 1, T0 + 2));
    await store.saveRun(finished("i3", "inv-00000003", 2, T0 + 60)); // next dive isn't out yet
    await store.saveRun(finished("amy", "amy-00000001", 1, T0 + 2));
    await store.creditReferral("inv-00000001", { id: "i1", startedAt: T0 + 2, finishedAt: T0 + 7 }, 1000);
    await store.creditReferral("inv-00000002", { id: "i2", startedAt: T0 + 2, finishedAt: T0 + 7 }, 1000);
    await store.creditReferral("inv-00000003", { id: "i3", startedAt: T0 + 60, finishedAt: T0 + 65 }, 1000);

    expect(await store.referralStats()).toEqual({
      opens: 4,
      joined: 3,
      newPlayers: 4, // three invited and amy; not old
      canReturn: 2,
      returned: 1,
      top: [
        { code: "AAAAAA", opens: 3, joined: 2 },
        { code: "BBBBBB", opens: 1, joined: 1 },
      ],
    });
  });

  it("saves a run only while it is as it was read", async () => {
    const store = make();
    const open: Run = { ...run("cas"), slots: [{ promptId: "x", status: "open" }] };
    await store.saveRun(open);
    const answered: Run = { ...open, slots: [{ promptId: "x", status: "answered" }] };
    expect(await store.saveRunIf(answered, ["open"])).toBe(true);
    expect(await store.saveRunIf({ ...open, totalScore: 9 }, ["open"])).toBe(false);
    expect(await store.getRun("cas")).toMatchObject({ totalScore: 0, slots: [{ status: "answered" }] });
    await store.saveRun({ ...open, quitAt: T0 });
    expect(await store.saveRunIf(answered, ["open"])).toBe(false);
  });

  it("accepts one of several answers sent together, and a miss beside it can't reopen the prompt", async () => {
    resetStore(make());
    await publishNewDive(await firstSeven(), 1);
    const { runId } = await startRun({ playerId: "racer-0000001", ip: "1.1.1.1" });
    await Promise.all([getRunPrompt(runId, 0), getRunPrompt(runId, 0)]);
    const promptId = (await getStore().getRun(runId))!.slots[0].promptId;
    const answers = (await getStore().getPrompt(promptId))!.answers.slice(0, 5);
    const sent = [...answers.map((a) => a.canonical), "qqzzxx nothing"];
    const results = await Promise.allSettled(sent.map((text) => submitAnswer(runId, 0, text)));
    const accepted = results.flatMap((r) => (r.status === "fulfilled" && "valid" in r.value && r.value.valid ? [r.value] : []));
    expect(accepted).toHaveLength(1);
    const after = (await getStore().getRun(runId))!;
    expect(after.slots[0].status).toBe("answered");
    expect(after.totalScore).toBe(after.slots[0].points);
    expect((await getStore().getCounts(after.date, promptId)).total).toBe(1);
    expect((await getStore().runSubmissions([runId])).filter((s) => s.answerId !== null)).toHaveLength(1);
  });

  it("limits any stretch of a window, not clock minutes, also for requests at once", async () => {
    const store = make();
    const hit = () => store.rateLimit("slide", 5, 60_000);
    vi.setSystemTime(T0 + 59_000);
    expect((await Promise.all(Array.from({ length: 8 }, hit))).filter(Boolean)).toHaveLength(5);
    vi.setSystemTime(T0 + 61_000); // a new clock minute
    expect(await hit()).toBe(false);
    vi.setSystemTime(T0 + 119_001);
    expect(await hit()).toBe(true);
  });

  it("counts admin session epochs up from 0", async () => {
    const store = make();
    expect(await store.getAdminEpoch()).toBe(0);
    await store.bumpAdminEpoch();
    await store.bumpAdminEpoch();
    expect(await store.getAdminEpoch()).toBe(2);
  });

  it("keeps every prompt field, including tiers, position and complete set", async () => {
    const store = make();
    const [seed] = await store.listPrompts();
    const prompt: Prompt = { ...seed, id: "full", position: 3, completeSet: true, sourceNote: "note\nSources: a", sourceUrl: "https://example.org", answers: [{ ...seed.answers[0], tier: "Epic", rankTier: "Rare" }] };
    await store.savePrompt(prompt);
    expect(await store.getPrompt("full")).toEqual(prompt);
    expect((await store.listPrompts()).map((p) => p.id)).toContain("full");
    expect(await store.getPrompt("nope")).toBeUndefined();
  });

  it("stores dives in number order, and runs", async () => {
    const store = make();
    const daily = (date: string, puzzleNumber: number) => ({ date, puzzleNumber, version: 3, promptIds: ["a"], publishedAt: T0 });
    await store.saveDaily(daily("dive-10", 10));
    await store.saveDaily(daily("dive-2", 2));
    await store.saveDaily(daily("2026-12-18", 1));
    expect((await store.listDailies()).map((d) => d.puzzleNumber)).toEqual([1, 2, 10]);
    expect([await store.getDaily("dive-3"), await store.getDaily("dive-2")]).toEqual([undefined, daily("dive-2", 2)]);
    await store.saveRun(run("r1"));
    await store.saveRun({ ...run("r1"), totalScore: 5 });
    expect((await store.getRun("r1"))!.totalScore).toBe(5);
    expect((await store.listRuns(DAY)).length).toBe(1);
  });

  it("sets when a prompt was last used without touching the rest of it", async () => {
    const store = make();
    const [seed] = await store.listPrompts();
    await store.savePrompt({ ...seed, id: "used", sourceNote: "edited by the admin" });
    await store.setLastUsed("used", "2026-12-18");
    expect(await store.getPrompt("used")).toMatchObject({ sourceNote: "edited by the admin", lastUsedOn: "2026-12-18" });
    await store.setLastUsed("used", undefined);
    expect(await store.getPrompt("used")).not.toHaveProperty("lastUsedOn");
    // a prompt deleted meanwhile isn't brought back
    await store.setLastUsed("gone", "2026-12-18");
    expect(await store.getPrompt("gone")).toBeUndefined();
  });

  it("gives a counted run's claim back", async () => {
    const store = make();
    expect(await store.claimCountedRun(DAY, "p1")).toBe(true);
    await store.releaseCountedRun(DAY, "p1");
    expect([await store.claimCountedRun(DAY, "p1"), await store.claimCountedRun(DAY, "p1")]).toEqual([true, false]);
  });

  it("claims a counted run once and counts answers", async () => {
    const store = make();
    expect([await store.claimCountedRun(DAY, "p1"), await store.claimCountedRun(DAY, "p1"), await store.claimCountedRun(`${DAY}~v2`, "p1")]).toEqual([true, false, true]);
    await store.incrementCount(DAY, "x", "a");
    await store.incrementCount(DAY, "x", "b");
    expect(await store.incrementCount(DAY, "x", "a")).toEqual({ count: 2, total: 3 });
    expect(await store.getCounts(DAY, "x")).toEqual({ counts: { a: 2, b: 1 }, total: 3 });
    expect(await store.getCounts(DAY, "y")).toEqual({ counts: {}, total: 0 });
    const final = { date: `${DAY}~v2`, promptId: "x", counts: { a: 2 }, total: 2, finalizedAt: T0 };
    await store.saveFinal(final);
    expect(await store.getFinal(`${DAY}~v2`, "x")).toEqual(final);
  });

  it("keeps the review queue and reports, one report per run and prompt", async () => {
    const store = make();
    await store.logUnmatched(DAY, "x", "troj", "Troj");
    await store.logUnmatched(DAY, "x", "troj", "TROJ");
    const [u] = await store.listUnmatched();
    expect(u).toMatchObject({ promptId: "x", example: "Troj", count: 2, resolved: false });
    await store.resolveUnmatched(u.id);
    expect((await store.listUnmatched())[0].resolved).toBe(true);
    expect([await store.addReport(report("a")), await store.addReport(report("b"))]).toEqual([true, false]);
    await store.setReportStatus(["a"], "dismissed");
    expect(await store.listReports()).toEqual([{ ...report("a"), status: "dismissed" }]);
  });

  it("counts each finished run once, all time and by date", async () => {
    const store = make();
    for (const id of ["r1", "r1", "r2"]) await store.countRun(id, DAY);
    await store.countRun("r3", "2026-12-19");
    expect(await store.getRunTotals(["all", DAY, "2026-12-19", "2026-12-20"])).toEqual({ all: 3, [DAY]: 2, "2026-12-19": 1, "2026-12-20": 0 });
  });

  it("knows whether an answer has ever scored", async () => {
    const store = make();
    const sub = { runId: "r", date: DAY, promptId: "x", rawText: "a", matchedBy: null, tier: null, counted: false, submittedAt: T0 };
    await store.addSubmission({ ...sub, id: "1", answerId: "a", points: 30 });
    await store.addSubmission({ ...sub, id: "2", answerId: "b", points: 0 });
    expect([await store.answerScored("x", "a"), await store.answerScored("x", "b"), await store.answerScored("y", "a")]).toEqual([true, false, false]);
  });

  it("adds up finished counted runs, by player and by dive version", async () => {
    const store = make();
    const done = { ...run("a"), finishedAt: T0, totalScore: 100 };
    await store.saveRun(done);
    await store.saveRun({ ...done, id: "b", playerId: "p2", totalScore: 201 });
    await store.saveRun({ ...done, id: "c", counted: false });
    await store.saveRun({ ...done, id: "d", version: 2 });
    await store.saveRun(run("e")); // unfinished
    expect(await store.scoreStats(DAY, 1)).toEqual({ count: 2, total: 301 });
    expect(await store.scoreStats(DAY, 2)).toEqual({ count: 1, total: 100 });
    expect([await store.countPlayerRuns("p1"), await store.countPlayerRuns("p2"), await store.countPlayerRuns("p3")]).toEqual([2, 1, 0]);
  });

  it("limits requests per window", async () => {
    const store = make();
    const hit = () => store.rateLimit("k", 2, 60_000);
    expect([await hit(), await hit(), await hit()]).toEqual([true, true, false]);
    vi.setSystemTime(T0 + 61_000);
    expect(await hit()).toBe(true);
  });
});

describe("postgres store", () => {
  it("seeds an empty table only, and keeps data for a new instance", async () => {
    const first = new PgStore(query);
    const seeds = await first.listPrompts();
    expect(seeds.length).toBeGreaterThan(0);
    await first.savePrompt({ ...seeds[0], id: "mine" });
    await db.query(`delete from wd_prompts where id = $1`, [seeds[0].id]);
    const second = new PgStore(query); // as a cold start would
    expect((await second.listPrompts()).some((p) => p.id === seeds[0].id)).toBe(false);
    expect(await second.getPrompt("mine")).toBeDefined();
  });

  it("adds archived_at as a column read from the record, and takes it away again without touching data", async () => {
    const store = new PgStore(query);
    const [first] = await store.listPrompts();
    await store.savePrompt({ ...first, archivedAt: T0 });
    const column = async () => (await db.query(`select 1 from information_schema.columns where table_name = 'wd_prompts' and column_name = 'archived_at'`)).rows.length;
    expect(await column()).toBe(1);
    expect((await db.query<{ archived_at: number }>(`select archived_at from wd_prompts where id = $1`, [first.id])).rows[0].archived_at).toBe(T0);
    const before = (await db.query(`select id, data from wd_prompts order by id`)).rows;

    await store.migrateDown("2026-12-21-prompt-archived-at");
    expect(await column()).toBe(0);
    expect((await db.query(`select id, data from wd_prompts order by id`)).rows).toEqual(before);
    // and up again, as the next server start does
    await new PgStore(query).listPrompts();
    expect(await column()).toBe(1);
    expect((await db.query(`select id, data from wd_prompts order by id`)).rows).toEqual(before);
  });

  it("starts and plays without the referral tables when their migration fails", async () => {
    const failing: Query = async (text, params) => {
      if (/wd_referral/.test(text)) throw new Error("permission denied");
      return query(text, params);
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = new PgStore(failing);
    expect((await store.listPrompts()).length).toBeGreaterThan(0);
    await expect(store.countReferrals("x")).rejects.toThrow();
    vi.mocked(console.error).mockRestore();
  });

  it("enforces the referral rules in the tables themselves", async () => {
    await new PgStore(query).listPrompts();
    await expect(db.query(`insert into wd_referrals (invitee_id, referrer_id, code, opened_at) values ('a', 'a', 'AAAAAA', 1)`)).rejects.toThrow(/check/);
    await db.query(`insert into wd_referrals (invitee_id, referrer_id, code, opened_at) values ('a', 'b', 'AAAAAA', 1)`);
    await expect(db.query(`insert into wd_referrals (invitee_id, referrer_id, code, opened_at) values ('a', 'c', 'CCCCCC', 2)`)).rejects.toThrow(/duplicate|unique/);
    await db.query(`insert into wd_referral_codes values ('AAAAAA', 'b', 1)`);
    await expect(db.query(`insert into wd_referral_codes values ('BBBBBB', 'b', 1)`)).rejects.toThrow(/duplicate|unique/);
    // and the migration's way back drops only these tables
    await new PgStore(query).migrateDown("2026-12-22-referrals");
    expect((await db.query(`select tablename from pg_tables where tablename like 'wd\\_referral%'`)).rows).toEqual([]);
    expect((await db.query(`select count(*)::int as n from wd_prompts`)).rows[0]).toEqual({ n: expect.any(Number) });
  });

  it("runs a dive end to end: publish, play, report, replace, publish, reveal", async () => {
    resetStore(new PgStore(query));
    await publishNewDive(await firstSeven());
    const play = async () => {
      const start = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
      let now = T0;
      for (let i = 0; i < start.promptCount; i++) {
        const prompt = await getRunPrompt(start.runId, i, now);
        now = prompt.startedAt + 10;
        const slot = (await getStore().getRun(start.runId))!.slots[i];
        const answers = (await getStore().getPrompt(slot.promptId))!.answers;
        for (const a of answers) if ((await submitAnswer(start.runId, i, a.canonical, now)).valid) break;
      }
      return { start, summary: await finishRun(start.runId, now) };
    };
    const one = await play();
    expect(one.summary.totalScore).toBeGreaterThan(0);
    const promptId = (await getStore().getRun(one.start.runId))!.slots[0].promptId;
    expect(await submitReport(one.start.runId, { type: "alias", promptId, typed: "Trojanville", suggested: "USC" }, T0)).toEqual({ ok: true });
    expect((await replaceCurrentDive(await firstSeven())).version).toBe(2);
    const two = await play();
    expect([two.start.counted, two.start.version]).toEqual([true, 2]);
    await publishNewDive(await freshSeven());
    const reveal = await getReveal("1");
    expect([reveal.version, reveal.prompts[0].players]).toEqual([2, 1]);
  });
});
