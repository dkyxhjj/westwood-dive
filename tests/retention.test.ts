import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as adminGet } from "@/app/api/admin/[...path]/route";
import { finishRun, getRunPrompt, quitRun, runRank, runState, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { CLASSIC, shareFor } from "@/lib/tierThemes";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import type { Run } from "@/lib/types";
import { readStreak, useGame } from "@/store/game";
import { firstSeven } from "./helpers";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }) };
  },
}));

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
const T0 = Date.parse("2026-12-18T20:00:00Z");
const DAY = "dive-1";
const MINUTE = 60_000;

beforeAll(async () => void (await db.waitReady));

const drop = async () => {
  const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
  for (const r of rows) await db.query(`drop table ${r.tablename}`);
};
const admin = async (path: string) => (await adminGet(new Request("http://test"), { params: Promise.resolve({ path: path.split("/") }) })).json();

/** "good" answers, "bad" is turned down then runs out, "open" is shown and left, "tried" is turned down and left. */
async function play(playerId: string, plan: string[]) {
  const { runId } = await startRun({ playerId, ip: "1.1.1.1", now: T0 });
  let now = T0;
  for (const [i, move] of plan.entries()) {
    const prompt = await getRunPrompt(runId, i, now);
    now = prompt.startedAt + 10;
    if (move === "good") {
      const promptId = (await getStore().getRun(runId))!.slots[i].promptId;
      for (const a of (await getStore().getPrompt(promptId))!.answers) if ((await submitAnswer(runId, i, a.canonical, now)).valid) break;
    } else {
      if (move === "bad" || move === "tried") await submitAnswer(runId, i, "Zzyzx Qqq", now);
      if (move === "bad" || move === "slow") now = prompt.deadline + 5_000;
    }
  }
  return { runId, now };
}

describe.each([
  ["memory", () => new LocalStore(null)],
  ["postgres", () => new PgStore(query)],
])("leaving and finishing, %s store", (_name, make) => {
  beforeEach(async () => {
    await drop();
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    vi.stubEnv("ADMIN_PASSWORD", "test-password");
    resetStore(make());
    await publishNewDive(await firstSeven());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    resetStore();
  });

  it("tells the Quit button from abandoned runs, with where each stopped", async () => {
    const button = await play("p1", ["good", "bad", "open"]); // after a miss
    await quitRun(button.runId, button.now);
    const clean = await play("p2", ["good"]); // after a good answer
    await quitRun(clean.runId, clean.now);
    await play("p3", ["good", "tried"]); // abandoned after a turned-down input
    await play("p4", ["good", "good", "good", "good", "good", "good", "open"]); // abandoned on the last prompt
    await expect(getRunPrompt(button.runId, 3, button.now)).rejects.toThrow("run_quit");
    await expect(finishRun(button.runId, button.now)).rejects.toThrow("run_quit");

    vi.setSystemTime(T0 + 9 * MINUTE);
    expect((await admin("stats/summary")).tiles).toMatchObject({ quitButton: 2, abandoned: 0 });
    vi.setSystemTime(T0 + 30 * MINUTE);
    const summary = await admin("stats/summary");
    expect(summary.tiles).toMatchObject({ counted: 4, quitButton: 2, abandoned: 2, average: null });
    expect(summary.dropOff).toEqual([4, 3, 2, 1, 1, 1, 1]);
    expect(summary.quitsAfterMiss).toBe(50);
    const { runs } = await admin("stats/runs");
    expect(runs.map((r: { status: string; stoppedAt: number; afterMiss: boolean }) => `${r.status} ${r.stoppedAt} ${r.afterMiss}`).sort()).toEqual([
      "abandoned 2 true",
      "abandoned 7 false",
      "quit 1 false",
      "quit 3 true",
    ]);
    // the prompt open when Quit was pressed didn't time out
    expect(summary.tiers.find((t: { name: string }) => t.name === "Timed out").count).toBe(1);
  });

  it("notes a request as activity", async () => {
    const { runId } = await play("p1", ["good"]);
    await runState(runId, T0 + 20 * MINUTE);
    vi.setSystemTime(T0 + 25 * MINUTE);
    expect((await admin("stats/summary")).tiles.abandoned).toBe(0);
  });

  it("counts counted and practice runs alike, however they end", async () => {
    const done = await play("p1", Array(7).fill("good"));
    await finishRun(done.runId, done.now);
    await play("p1", ["open"]);
    await quitRun((await play("p2", ["open"])).runId, T0);
    await startRun({ playerId: "p3", ip: "1.1.1.1", now: T0 });
    const { tiles } = await admin("stats/summary");
    expect([tiles.counted, tiles.practice, tiles.allTime]).toEqual([3, 1, 4]);
    expect(await getStore().getRunTotals(["all", DAY])).toEqual({ all: 4, [DAY]: 4 });
  });

  it("ranks a finished counted run, only from 10 runs", async () => {
    const run = (n: number, over: Partial<Run> = {}): Run => ({ id: `r${n}`, date: DAY, puzzleNumber: 1, playerId: `p${n}`, ipHash: "h", counted: true, startedAt: T0, finishedAt: T0, slots: [], usedKeys: [], totalScore: n * 10, ...over });
    for (let n = 0; n < 9; n++) await getStore().saveRun(run(n));
    await getStore().saveRun(run(20, { counted: false }));
    await getStore().saveRun(run(21, { finishedAt: undefined }));
    expect(await runRank("r8")).toEqual({ betterThan: null, average: null });
    await getStore().saveRun(run(9));
    expect(await runRank("r9")).toEqual({ betterThan: 100, average: 45 });
    expect(await runRank("r5")).toEqual({ betterThan: 55, average: 45 });
    expect(await runRank("r0")).toEqual({ betterThan: 0, average: 45 });
    expect(await runRank("r20")).toEqual({ betterThan: null, average: null });
  });
});

it("adds runs saved before every run was counted, once", async () => {
  await drop();
  const old = new PgStore(query);
  await old.getRunTotals(["all"]);
  await db.query(`delete from wd_tallied`);
  await old.saveRun({ id: "done", date: DAY } as Run);
  await old.saveRun({ id: "left", date: DAY } as Run);
  await old.countRun("done", DAY);
  for (let i = 0; i < 2; i++) expect(await new PgStore(query).getRunTotals(["all", DAY])).toEqual({ all: 2, [DAY]: 2 });
});

it("badges only a dive with all seven answered", () => {
  const tiers = Array(7).fill("Rare");
  expect(shareFor(CLASSIC, { puzzle: 1, total: 420, max: 700, tiers, url: "u" }).split("\n")[0]).toBe("Bruin Dive #1 · 420/700 · 🏅 Full dive");
  expect(shareFor(CLASSIC, { puzzle: 1, total: 360, max: 700, tiers: [...tiers.slice(1), null], url: "u" })).not.toContain("Full dive");
});

describe("the streak", () => {
  const saved = new Map<string, string>();
  let counted = true;
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
    vi.stubGlobal("fetch", async (url: string) => Response.json(url.endsWith("/finish") ? { date: DAY, puzzleNumber: 1, counted } : { ok: true }));
  });
  afterEach(() => vi.unstubAllGlobals());

  const end = async (how: "quit" | "advance") => {
    useGame.setState({ run: { runId: "r", token: "t", date: DAY, puzzleNumber: 1, promptCount: 7, maxScore: 700, counted }, prompt: { index: 6, text: "", category: "", deadline: 0 } });
    await useGame.getState()[how]();
  };

  it("needs a finished dive: not a quit, nor practice afterwards", async () => {
    await end("quit");
    expect([readStreak().current, useGame.getState().phase]).toEqual([0, "idle"]);
    counted = false;
    await end("advance");
    expect(readStreak().current).toBe(0);
    counted = true;
    await end("advance");
    expect(readStreak().current).toBe(1);
  });
});
