import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as cron } from "@/app/api/cron/finalize/route";
import { GET as today } from "@/app/api/daily/today/route";
import { finishRun, getReveal, getRunPrompt, runState, startRun, submitAnswer } from "@/lib/game";
import { diveFor, editDive, lockReasons, planPrompts, playerCount, publishDive, replaceToday, unpublishDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { addDays, msToReset, pacificDate } from "@/lib/time";

const T0 = Date.parse("2026-12-18T20:00:00Z"); // noon Pacific
const DAY1 = "2026-12-18";
const day = (n: number) => addDays(DAY1, n - 1);

beforeEach(() => {
  resetStore();
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("AUTO_PUBLISH", undefined);
  vi.stubEnv("CRON_SECRET", "cron-secret");
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const runCron = async () => (await cron(new Request("http://test", { headers: { authorization: "Bearer cron-secret" } }))).json();
const visit = async () => (await today()).json();
const play = (date: string) => startRun({ playerId: "p1", ip: "1.1.1.1", now: Date.parse(`${date}T20:00:00Z`) });
const numbers = async () => (await getStore().listDailies()).map((d) => [d.date, d.puzzleNumber]);

describe("hand publishing (AUTO_PUBLISH off)", () => {
  it("creates nothing when a player visits, starts a run, or the cron runs", async () => {
    expect(await visit()).toMatchObject({ date: DAY1, published: false, puzzleNumber: null, lastDive: null });
    await expect(play(DAY1)).rejects.toThrow("no_dive_today");
    expect(await runCron()).toMatchObject({ finalized: 0, published: null });
    expect(await diveFor(DAY1)).toBeUndefined();
    expect(await getStore().listDailies()).toEqual([]);
  });

  it("publishes, and lets an unplayed dive be edited", async () => {
    const ids = await planPrompts(1);
    expect((await publishDive(DAY1, ids)).puzzleNumber).toBe(1);
    expect(await visit()).toMatchObject({ published: true, puzzleNumber: 1 });
    const reordered = [...ids].reverse();
    expect((await editDive(DAY1, reordered)).promptIds).toEqual(reordered);
    await expect(publishDive(DAY1, ids)).rejects.toThrow("already_published");
  });

  it("locks a dive after the first run", async () => {
    const ids = await planPrompts(1);
    await publishDive(DAY1, ids);
    await play(DAY1);
    expect(await lockReasons(DAY1)).toEqual({ edit: "dive_played", unpublish: "dive_played" });
    await expect(editDive(DAY1, [...ids].reverse())).rejects.toThrow("dive_played");
    await expect(unpublishDive(DAY1)).rejects.toThrow("dive_played");
    expect((await getStore().getDaily(DAY1))!.promptIds).toEqual(ids);
  });

  it("unpublishes an unplayed dive", async () => {
    await publishDive(DAY1, await planPrompts(1));
    await unpublishDive(DAY1);
    expect(await getStore().listDailies()).toEqual([]);
    expect((await visit()).published).toBe(false);
    expect((await getStore().listPrompts()).some((p) => p.lastUsedOn)).toBe(false);
  });

  it("numbers dives in order, with no gap for a skipped day", async () => {
    const ids = await planPrompts(1);
    await publishDive(day(1), ids);
    await publishDive(day(4), ids);
    await publishDive(day(6), ids);
    expect(await numbers()).toEqual([[day(1), 1], [day(4), 2], [day(6), 3]]);
    await publishDive(day(2), ids); // slots in before the later ones
    expect(await numbers()).toEqual([[day(1), 1], [day(2), 2], [day(4), 3], [day(6), 4]]);
    await unpublishDive(day(4));
    expect(await numbers()).toEqual([[day(1), 1], [day(2), 2], [day(6), 3]]);
  });

  it("uses the stored number in the share text and reveal", async () => {
    const ids = await planPrompts(1);
    await publishDive(day(1), ids);
    await publishDive(day(5), ids);
    const start = await play(day(5));
    expect(start.puzzleNumber).toBe(2);
    const later = Date.parse(`${day(5)}T23:00:00Z`);
    const run = (await getStore().getRun(start.runId))!;
    for (const s of run.slots) s.status = "timeout";
    expect((await finishRun(start.runId, later)).share).toMatch(/^Bruin Dive #2 /);
    expect((await getReveal(day(5), later + 86_400_000)).puzzleNumber).toBe(2);
  });

  it("never renumbers a played dive", async () => {
    const ids = await planPrompts(1);
    await publishDive(day(1), ids);
    await publishDive(day(2), ids);
    await play(day(2));
    expect(await lockReasons(day(1))).toEqual({ edit: null, unpublish: "later_dive_played" });
    await expect(unpublishDive(day(1))).rejects.toThrow("later_dive_played");
  });

  it("refuses past days and the wrong prompts", async () => {
    const ids = await planPrompts(1);
    await expect(publishDive(day(0), ids)).rejects.toThrow("only_today_or_later");
    await expect(publishDive(DAY1, ids.slice(1))).rejects.toThrow("wrong_dive_size");
    await expect(publishDive(DAY1, [ids[0], ...ids.slice(0, 6)])).rejects.toThrow("wrong_dive_size");
    await expect(publishDive(DAY1, ["nope", ...ids.slice(1)])).rejects.toThrow("not_approved");
  });

  it("finalizes only dives that were published", async () => {
    await publishDive(DAY1, await planPrompts(1));
    vi.setSystemTime(T0 + 86_400_000);
    expect(await runCron()).toMatchObject({ date: DAY1, finalized: 7, published: null });
    vi.setSystemTime(T0 + 3 * 86_400_000);
    expect(await runCron()).toMatchObject({ finalized: 0 });
    expect(await visit()).toMatchObject({ published: false, lastDive: DAY1 });
  });
});

describe("replacing today's dive", () => {
  const publish = async () => publishDive(DAY1, await planPrompts(1));
  /** The same prompts the other way round, so the two versions differ. */
  const swap = async () => replaceToday([...(await planPrompts(1))].reverse());

  /** Answers the first prompt, then times the rest out. */
  async function playThrough(playerId: string) {
    const start = await startRun({ playerId, ip: "1.1.1.1", now: T0 });
    const prompt = await getRunPrompt(start.runId, 0, T0);
    const run = (await getStore().getRun(start.runId))!;
    const answer = (await getStore().getPrompt(run.slots[0].promptId))!.answers[0];
    await submitAnswer(start.runId, 0, answer.canonical, prompt.previewEndsAt + 10);
    for (const s of run.slots.slice(1)) s.status = "timeout";
    const summary = await finishRun(start.runId, T0 + 60_000);
    return { start, summary, answer: answer.canonical };
  }

  it("replaces before anyone plays: same number, next version", async () => {
    await publish();
    const next = await swap();
    expect([next.puzzleNumber, next.version]).toEqual([1, 2]);
    expect(next.promptIds).toEqual([...(await planPrompts(1))].reverse());
    expect((await visit()).version).toBe(2);
    expect((await swap()).version).toBe(3);
  });

  it("lets someone who finished play the new version, and keeps the old score", async () => {
    await publish();
    const old = await playThrough("p1");
    expect((await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 })).counted).toBe(false);
    expect(await playerCount((await getStore().getDaily(DAY1))!)).toBe(1);
    await swap();
    expect(await playerCount((await getStore().getDaily(DAY1))!)).toBe(0);
    const again = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
    expect([again.counted, again.version, again.puzzleNumber]).toEqual([true, 2, 1]);
    expect(await getStore().getRun(old.start.runId)).toMatchObject({ version: 1, counted: true, totalScore: old.summary.totalScore });
    // the finished result can still be read
    expect((await finishRun(old.start.runId, T0)).version).toBe(1);
  });

  it("stops a run in progress, keeping its answers but not counting them", async () => {
    await publish();
    const start = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
    const prompt = await getRunPrompt(start.runId, 0, T0);
    const first = (await getStore().getRun(start.runId))!.slots[0];
    const answer = (await getStore().getPrompt(first.promptId))!.answers[0].canonical;
    await submitAnswer(start.runId, 0, answer, prompt.previewEndsAt + 10);
    await swap();
    const now = prompt.deadline;
    await expect(getRunPrompt(start.runId, 1, now)).rejects.toThrow("dive_replaced");
    await expect(submitAnswer(start.runId, 1, "anything", now)).rejects.toThrow("dive_replaced");
    await expect(runState(start.runId, now)).rejects.toThrow("dive_replaced");
    await expect(finishRun(start.runId, now)).rejects.toThrow("dive_replaced");
    const run = (await getStore().getRun(start.runId))!;
    expect([run.counted, run.slots[0].answerText]).toEqual([false, answer]);
  });

  it("shows only the new version in live counts, the reveal and the cron", async () => {
    await publish();
    const old = await playThrough("p1");
    await swap();
    const fresh = await playThrough("p2");
    expect(fresh.summary.slots.flatMap((s) => s.rarestFound.map((r) => r.answer))).toEqual([fresh.answer]);
    vi.setSystemTime(T0 + 86_400_000);
    expect(await runCron()).toMatchObject({ finalized: 7 });
    const reveal = await getReveal(DAY1, T0 + 86_400_000);
    expect(reveal.version).toBe(2);
    expect(reveal.prompts.flatMap((p) => p.top.map((a) => a.answer))).toEqual([fresh.answer]);
    expect(reveal.prompts.reduce((n, p) => n + p.players, 0)).toBe(1);
    expect(fresh.answer).not.toBe(old.answer);
  });

  it("is only for a published dive today, and doesn't allow unpublishing history", async () => {
    await expect(replaceToday(await planPrompts(1))).rejects.toThrow("not_published");
    await publish();
    await playThrough("p1");
    await swap();
    await expect(unpublishDive(DAY1)).rejects.toThrow("dive_played");
  });
});

describe("AUTO_PUBLISH=true", () => {
  it("still plans a dive by itself", async () => {
    vi.stubEnv("AUTO_PUBLISH", "true");
    expect(await runCron()).toMatchObject({ published: DAY1 });
    expect((await getStore().getDaily(DAY1))!.puzzleNumber).toBe(1);
  });
});

describe("time to midnight Pacific", () => {
  it.each(["2026-12-18T20:00:00Z", "2026-03-08T09:00:00Z", "2026-11-01T07:30:00Z"])("lands on the next day from %s", (at) => {
    const now = Date.parse(at);
    const end = now + msToReset(now);
    expect([pacificDate(end - 1), pacificDate(end)]).toEqual([pacificDate(now), addDays(pacificDate(now), 1)]);
  });
});
