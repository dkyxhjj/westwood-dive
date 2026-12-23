import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as answerRoute } from "@/app/api/run/[runId]/answer/route";
import { GET as referralMe } from "@/app/api/referral/me/route";
import { POST as startRoute } from "@/app/api/run/start/route";
import { FINAL_EARLY_MS, finishRun, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { LIMITS } from "@/lib/limits";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import { ANSWER_MS, GRACE_MS } from "@/lib/time";
import { activeAnswers } from "@/lib/types";
import { firstSeven } from "./helpers";

/** Who the next request comes from: the player cookie and the IP. */
const from = { cookie: undefined as string | undefined, ip: "10.0.0.1" };
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (from.cookie ? { value: from.cookie } : undefined), set: () => {} }),
  headers: async () => new Headers({ "x-forwarded-for": from.ip }),
}));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
beforeAll(async () => {
  await db.waitReady;
});
afterAll(() => db.close());

interface Started {
  runId: string;
  token: string;
}

async function start(player: string | undefined, ip = "10.0.0.1") {
  Object.assign(from, { cookie: player, ip });
  const res = await startRoute();
  return { status: res.status, body: (await res.json()) as Started & { error?: string } };
}

async function answer(run: Started, index: number, text: string, final = false, ip = "10.0.0.1") {
  from.ip = ip;
  const req = new Request(`http://test/api/run/${run.runId}/answer`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-run-token": run.token },
    body: JSON.stringify({ index, text, ...(final ? { final } : {}) }),
  });
  const res = await answerRoute(req, { params: Promise.resolve({ runId: run.runId }) });
  return { status: res.status, body: (await res.json()) as { error?: string; valid?: boolean; reason?: string } };
}

/** The answers a run's prompt takes, by its place in the run. */
async function answersAt(runId: string, index: number) {
  const id = (await getStore().getRun(runId))!.slots[index].promptId;
  return activeAnswers((await getStore().getPrompt(id))!).map((a) => a.canonical);
}

/** Wrong answers, each a different text. */
const nope = (n: number) => Array.from({ length: n }, (_, i) => `zzqx nothing ${i}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
});
afterEach(() => vi.useRealTimers());

describe("referral requests on one Wi-Fi", () => {
  beforeEach(() => resetStore(new LocalStore(null)));

  it("lets 100 players load the invite card at once, and limits each by cookie", async () => {
    for (let i = 0; i < 100; i++) {
      Object.assign(from, { cookie: `dorm-player-${String(i).padStart(3, "0")}`, ip: "10.0.0.1" });
      expect((await referralMe()).status).toBe(200);
    }
    for (let i = 1; i < LIMITS.refMe.player; i++) expect((await referralMe()).status).toBe(200);
    expect((await referralMe()).status).toBe(429);
  });
});

describe("a run that can't be saved", () => {
  it("doesn't use up the player's counted run", async () => {
    const store = new LocalStore(null);
    resetStore(store);
    await publishNewDive(await firstSeven());
    const save = vi.spyOn(store, "saveRun").mockRejectedValueOnce(new Error("database down"));
    await expect(startRun({ playerId: "p1", ip: "1.1.1.1" })).rejects.toThrow("database down");
    save.mockRestore();
    expect((await startRun({ playerId: "p1", ip: "1.1.1.1" })).counted).toBe(true);
    expect((await startRun({ playerId: "p1", ip: "1.1.1.1" })).counted).toBe(false);
  });

  it("goes on when only the tally fails", async () => {
    const store = new LocalStore(null);
    resetStore(store);
    await publishNewDive(await firstSeven());
    vi.spyOn(store, "countRun").mockRejectedValueOnce(new Error("database down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await startRun({ playerId: "p1", ip: "1.1.1.1" })).counted).toBe(true);
    log.mockRestore();
  });
});

describe("one Wi-Fi, many players (local store)", () => {
  beforeEach(async () => {
    resetStore(new LocalStore(null));
    await publishNewDive(await firstSeven());
  });

  it("lets 100 players on one IP start and play at once", async () => {
    const runs: Started[] = [];
    for (let i = 0; i < 100; i++) {
      const { status, body } = await start(`dorm-player-${String(i).padStart(3, "0")}`);
      expect(status).toBe(200);
      runs.push(body);
    }
    // every one of them guesses a few times on the first prompt, then gets it, inside the minute
    for (const run of runs) {
      await getRunPrompt(run.runId, 0);
      for (const t of nope(4)) expect((await answer(run, 0, t)).status).toBe(200);
      const right = (await answersAt(run.runId, 0))[0];
      expect((await answer(run, 0, right)).body.valid).toBe(true);
    }
  });

  it("limits one player by their cookie, not the others on the same IP", async () => {
    const me = (await start("busy-player-01")).body;
    await getRunPrompt(me.runId, 0);
    for (const t of nope(LIMITS.answer.player)) expect((await answer(me, 0, t)).status).toBe(200);
    expect(await answer(me, 0, "one more")).toEqual({ status: 429, body: { error: "rate_limited" } });

    const other = (await start("calm-player-01")).body;
    await getRunPrompt(other.runId, 0);
    expect((await answer(other, 0, "zzqx")).status).toBe(200);
    // a minute later the busy one may go on (prompt 0 has run out by then)
    vi.setSystemTime(T0 + 61_000);
    await getRunPrompt(me.runId, 1);
    expect((await answer(me, 1, "zzqx again")).status).toBe(200);
  });

  it("limits starts per player", async () => {
    for (let i = 0; i < LIMITS.start.player; i++) expect((await start("starter-player")).status).toBe(200);
    expect((await start("starter-player")).body.error).toBe("rate_limited");
    expect((await start("next-player-01")).status).toBe(200);
  });

  it("caps an IP that keeps resetting its cookie", async () => {
    // no cookie: each start is a new player, so only the IP cap holds it back
    for (let i = 0; i < LIMITS.start.ip; i++) expect((await start(undefined, "6.6.6.6")).status).toBe(200);
    expect((await start(undefined, "6.6.6.6")).body.error).toBe("rate_limited");
    expect((await start(undefined, "7.7.7.7")).status).toBe(200);
  });

  it("caps answers from one IP across players", async () => {
    const perRun = LIMITS.answer.player;
    const players = Math.ceil(LIMITS.answer.ip / perRun);
    let refused = 0;
    for (let i = 0; i < players + 1; i++) {
      const run = (await start(`flood-player-${String(i).padStart(4, "0")}`, "6.6.6.6")).body;
      await getRunPrompt(run.runId, 0);
      for (const t of nope(perRun)) if ((await answer(run, 0, t, false, "6.6.6.6")).status === 429) refused++;
    }
    expect(refused).toBe(perRun);
  }, 60_000);
});

describe.each([
  ["local store", () => new LocalStore(null)],
  ["postgres store", () => new PgStore(query)],
])("the time's up submit (%s)", (_name, make) => {
  beforeEach(async () => {
    await db.exec(`drop schema public cascade; create schema public;`);
    resetStore(make());
    await publishNewDive(await firstSeven());
  });

  /** A player who has used up their answers on prompt 0, with the clock at its deadline. */
  async function overLimit(player: string) {
    const run = (await start(player)).body;
    const { deadline } = await getRunPrompt(run.runId, 0);
    for (const t of nope(LIMITS.answer.player)) await answer(run, 0, t);
    expect((await answer(run, 0, "one more")).status).toBe(429);
    return { run, deadline };
  }

  it("is never rate limited, and counts", async () => {
    const { run, deadline } = await overLimit("final-player-1");
    vi.setSystemTime(deadline);
    const right = (await answersAt(run.runId, 0))[0];
    expect(await answer(run, 0, right, true)).toMatchObject({ status: 200, body: { valid: true } });
    // the prompt is closed: one sent again reads already_done, still no limit
    expect(await answer(run, 0, right, true)).toEqual({ status: 409, body: { error: "already_done" } });
  });

  it("closes the prompt as a miss when the box doesn't match, over the limit too", async () => {
    const { run, deadline } = await overLimit("final-player-2");
    vi.setSystemTime(deadline + 500);
    expect(await answer(run, 0, "zzqx final", true)).toMatchObject({ status: 200, body: { valid: false, reason: "time_up" } });
  });

  it("takes only one per prompt: of several sent together, one gets through", async () => {
    const run = (await start("final-player-3")).body;
    const { deadline } = await getRunPrompt(run.runId, 0);
    vi.setSystemTime(deadline);
    const right = (await answersAt(run.runId, 0))[0];
    const replies = await Promise.all(Array.from({ length: 5 }, () => answer(run, 0, right, true)));
    expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
    expect(replies.filter((r) => r.status === 409).every((r) => r.body.error === "already_done")).toBe(true);
    expect(replies.some((r) => r.status === 429)).toBe(false);
  });

  it("is an ordinary, limited submit when sent early", async () => {
    const { run, deadline } = await overLimit("final-player-4");
    vi.setSystemTime(deadline - FINAL_EARLY_MS - 1_000);
    expect(deadline - T0).toBe(ANSWER_MS);
    expect(await answer(run, 0, "zzqx early", true)).toEqual({ status: 429, body: { error: "rate_limited" } });
  });

  it("isn't limited when it arrives after the run is over", async () => {
    const run = (await start("final-player-6")).body;
    // the first six answered outside the route, the last one guessed at until over the limit
    for (let i = 0; i < 6; i++) {
      await getRunPrompt(run.runId, i);
      for (const a of await answersAt(run.runId, i)) if ((await submitAnswer(run.runId, i, a)).valid) break;
    }
    const { deadline } = await getRunPrompt(run.runId, 6);
    for (const t of nope(LIMITS.answer.player)) await answer(run, 6, t);
    expect((await answer(run, 6, "one more")).status).toBe(429);
    // the last prompt runs out and the run is finished before the box's text gets there
    vi.setSystemTime(deadline + GRACE_MS + 1);
    await finishRun(run.runId);
    const late = await answer(run, 6, "zzqx", true);
    expect(late.status).toBe(409);
    expect(late.body.error).not.toBe("rate_limited");
  });

  it("can't be used to skip the limit on a prompt still open", async () => {
    const { run, deadline } = await overLimit("final-player-5");
    // prompt 0's one time's up submit already claimed (one still on its way, say): another while
    // the prompt is open is refused, not run and not limited
    vi.setSystemTime(deadline);
    await getStore().rateLimit(`timeup:${run.runId}:0`, 1, 86_400_000);
    expect(await answer(run, 0, "zzqx", true)).toEqual({ status: 409, body: { error: "already_done" } });
  });
});
