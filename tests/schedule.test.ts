import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as adminGet, PUT as adminPut } from "@/app/api/admin/[...path]/route";
import { GET as today } from "@/app/api/daily/today/route";
import { currentDive, finalizeDive, finishRun, getReveal, getRunPrompt, runState, startRun, submitAnswer } from "@/lib/game";
import { playerCount, publishNewDive, replaceCurrentDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { liveStreak, nextStreak, type Streak } from "@/store/game";
import { firstSeven, freshSeven } from "./helpers";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }) };
  },
}));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const DAYS = 86_400_000;

beforeEach(() => {
  resetStore();
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const visit = async () => (await today()).json();
const play = (playerId = "p1") => startRun({ playerId, ip: "1.1.1.1" });
const publish = async () => publishNewDive(await firstSeven());
/** The next dive with other prompts, so the one it closes keeps all of them in its reveal. */
const publishOther = async () => publishNewDive(await freshSeven());
/** The same prompts the other way round, so the two versions differ. */
const swap = async () => replaceCurrentDive((await firstSeven()).reverse());

/** Answers the first prompt, then times the rest out. */
async function playThrough(playerId: string) {
  const start = await play(playerId);
  const prompt = await getRunPrompt(start.runId, 0);
  const run = (await getStore().getRun(start.runId))!;
  const answer = (await getStore().getPrompt(run.slots[0].promptId))!.answers[0];
  await submitAnswer(start.runId, 0, answer.canonical, prompt.startedAt + 10);
  const answered = (await getStore().getRun(start.runId))!;
  for (const s of answered.slots.slice(1)) s.status = "timeout";
  await getStore().saveRun(answered);
  const summary = await finishRun(start.runId);
  return { start, summary, answer: answer.canonical };
}

describe("a dive stays live until the next one is published", () => {
  it("is never created or changed by time passing", async () => {
    vi.advanceTimersByTime(5 * DAYS);
    expect(await visit()).toMatchObject({ published: false, date: null, puzzleNumber: null });
    await expect(play()).rejects.toThrow("no_dive");
    expect(await getStore().listDailies()).toEqual([]);

    const dive = await publish();
    const before = await visit();
    for (const days of [1, 7, 400]) {
      vi.setSystemTime(T0 + days * DAYS);
      expect(await visit()).toEqual(before);
      expect((await play(`player-${days}`)).puzzleNumber).toBe(1);
      expect(await getStore().listDailies()).toEqual([dive]);
    }
  });

  it("has no scheduled job", () => {
    expect(JSON.parse(readFileSync("vercel.json", "utf8"))).toEqual({});
    expect(existsSync("src/app/api/cron")).toBe(false);
  });

  it("counts up, and makes the newest number current", async () => {
    for (let n = 1; n <= 11; n++) expect((await publish()).puzzleNumber).toBe(n);
    expect((await currentDive())!.puzzleNumber).toBe(11);
    expect(await visit()).toMatchObject({ date: "dive-11", puzzleNumber: 11, previous: 10 });
    expect((await finishRun((await playThrough("p1")).start.runId)).share).toMatch(/^📝 Bruin Dive #11 · Report card\n(.*\n){7}Total: \d+\/700 · Grade (A\+|[A-DF])( · 🏅 Full dive)?\n/);
  });

  it("keeps a dive that was published under its date, and the runs on it", async () => {
    await getStore().saveDaily({ date: "2026-12-18", puzzleNumber: 1, promptIds: await firstSeven(), publishedAt: T0 });
    const first = await playThrough("p1");
    vi.setSystemTime(T0 + 3 * DAYS);
    expect(await visit()).toMatchObject({ date: "2026-12-18", puzzleNumber: 1 });
    expect((await play("p1")).counted).toBe(false);
    expect(await getStore().getRun(first.start.runId)).toMatchObject({ counted: true });
    expect((await publishOther()).date).toBe("dive-2");
    expect((await getReveal("1")).prompts[0].players).toBe(1);
  });

  it("refuses a short, repeated or unapproved list", async () => {
    const ids = await firstSeven();
    await expect(publishNewDive(ids.slice(1))).rejects.toThrow("wrong_dive_size");
    await expect(publishNewDive([ids[0], ...ids.slice(0, 6)])).rejects.toThrow("wrong_dive_size");
    await expect(publishNewDive(["nope", ...ids.slice(1)])).rejects.toThrow("not_approved");
    await expect(replaceCurrentDive(ids)).rejects.toThrow("not_published");
  });

  it("publishes and replaces from the admin route, only for the number that was confirmed", async () => {
    const send = async (body: object) => {
      const res = await adminPut(new Request("http://test", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ path: ["schedule"] }) });
      return { status: res.status, body: await res.json() };
    };
    const promptIds = await firstSeven();
    expect((await send({ promptIds, number: 1 })).body.daily.puzzleNumber).toBe(1);
    // a second click, or a page left open
    expect(await send({ promptIds, number: 1 })).toEqual({ status: 409, body: { error: "dive_changed" } });
    expect((await send({ promptIds, number: 2, replace: true })).body).toEqual({ error: "dive_changed" });
    expect((await send({ promptIds, number: 1, replace: true })).body.daily).toMatchObject({ puzzleNumber: 1, version: 2 });
    const res = await adminGet(new Request("http://test"), { params: Promise.resolve({ path: ["schedule"] }) });
    const schedule = await res.json();
    expect(schedule.published).toEqual([{ puzzleNumber: 1, promptIds, version: 2, players: 0, runs: 0 }]);
    expect(schedule).not.toHaveProperty("next");
  });
});

describe("one counted run per dive", () => {
  it("counts the first run, however many days apart, and again on the next dive", async () => {
    await publish();
    expect((await play()).counted).toBe(true);
    vi.setSystemTime(T0 + 10 * DAYS);
    expect((await play()).counted).toBe(false);
    await publish();
    expect((await play()).counted).toBe(true);
    expect((await play()).counted).toBe(false);
  });
});

describe("streak", () => {
  const none: Streak = { last: null, current: 0, best: 0 };

  it("follows dive numbers, not days", () => {
    const one = nextStreak(none, 1);
    vi.setSystemTime(T0 + 30 * DAYS);
    const three = nextStreak(nextStreak(one, 2), 3);
    expect(three).toEqual({ last: 3, current: 3, best: 3 });
    expect(nextStreak(three, 3)).toBe(three);
    expect(nextStreak(three, 5)).toEqual({ last: 5, current: 1, best: 3 });
  });

  it("holds until a whole dive goes by unplayed", () => {
    const s = { last: 3, current: 3, best: 3 };
    expect([liveStreak(s, 3), liveStreak(s, 4), liveStreak(s, 5)]).toEqual([3, 3, 0]);
  });
});

describe("the reveal", () => {
  it("opens when the next dive is published, not with time", async () => {
    await publish();
    const { answer } = await playThrough("p1");
    vi.setSystemTime(T0 + 30 * DAYS);
    await expect(getReveal("1")).rejects.toThrow("not_available_yet");
    await publishOther();
    const reveal = await getReveal("1");
    expect(reveal.prompts).toHaveLength(7);
    expect(reveal.prompts[0].top.map((a) => a.answer)).toEqual([answer]);
    await expect(getReveal("2")).rejects.toThrow("not_available_yet");
    await expect(getReveal("9")).rejects.toThrow("no_such_dive");
  });

  it("recounts at publish, over anything frozen while the dive was still live", async () => {
    await publish();
    await playThrough("p1");
    await finalizeDive("dive-1"); // what the old nightly job did
    await playThrough("p2");
    await publishOther();
    expect((await getReveal("1")).prompts[0].players).toBe(2);
  });
});

describe("replacing the current dive", () => {
  it("keeps the number and goes up a version", async () => {
    await publish();
    const next = await swap();
    expect([next.puzzleNumber, next.version, next.date]).toEqual([1, 2, "dive-1"]);
    expect(next.promptIds).toEqual((await firstSeven()).reverse());
    expect((await visit()).version).toBe(2);
    expect((await swap()).version).toBe(3);
  });

  it("lets someone who finished play the new version, and keeps the old score", async () => {
    await publish();
    const old = await playThrough("p1");
    expect((await play()).counted).toBe(false);
    expect(await playerCount((await currentDive())!)).toBe(1);
    await swap();
    expect(await playerCount((await currentDive())!)).toBe(0);
    const again = await play();
    expect([again.counted, again.version, again.puzzleNumber]).toEqual([true, 2, 1]);
    expect(await getStore().getRun(old.start.runId)).toMatchObject({ version: 1, counted: true, totalScore: old.summary.totalScore });
    // the finished result can still be read
    expect((await finishRun(old.start.runId)).version).toBe(1);
  });

  it("stops a run in progress, keeping its answers but not counting them", async () => {
    await publish();
    const start = await play();
    const prompt = await getRunPrompt(start.runId, 0);
    const first = (await getStore().getRun(start.runId))!.slots[0];
    const answer = (await getStore().getPrompt(first.promptId))!.answers[0].canonical;
    await submitAnswer(start.runId, 0, answer, prompt.startedAt + 10);
    await swap();
    const now = prompt.deadline;
    await expect(getRunPrompt(start.runId, 1, now)).rejects.toThrow("dive_replaced");
    await expect(submitAnswer(start.runId, 1, "anything", now)).rejects.toThrow("dive_replaced");
    await expect(runState(start.runId, now)).rejects.toThrow("dive_replaced");
    await expect(finishRun(start.runId, now)).rejects.toThrow("dive_replaced");
    const run = (await getStore().getRun(start.runId))!;
    expect([run.counted, run.slots[0].answerText]).toEqual([false, answer]);
  });

  it("shows only the new version in live counts and the reveal", async () => {
    await publish();
    const old = await playThrough("p1");
    await swap();
    const fresh = await playThrough("p2");
    expect(fresh.summary.slots.flatMap((s) => s.rarestFound.map((r) => r.answer))).toEqual([fresh.answer]);
    // each rarest answer carries its tier, for the grade-coloured pill
    for (const r of fresh.summary.slots.flatMap((s) => s.rarestFound)) expect(["Legendary", "Epic", "Rare", "Uncommon", "Common"]).toContain(r.tier);
    await publishOther();
    const reveal = await getReveal("1");
    expect(reveal.version).toBe(2);
    expect(reveal.prompts.flatMap((p) => p.top.map((a) => a.answer))).toEqual([fresh.answer]);
    expect(reveal.prompts.reduce((n, p) => n + p.players, 0)).toBe(1);
    expect(fresh.answer).not.toBe(old.answer);
  });
});
