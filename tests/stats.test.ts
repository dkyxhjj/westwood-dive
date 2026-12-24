import { OVERALL_FLOORS, overallTier } from "@/lib/reportCard";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as adminGet, POST as adminPost } from "@/app/api/admin/[...path]/route";
import { finishRun, getRunPrompt, quitRun, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { playerTag } from "@/lib/security";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import { firstSeven } from "./helpers";

const session = vi.hoisted(() => ({ admin: true }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => (session.admin ? { value: makeAdminSession() } : undefined) };
  },
}));

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
const T0 = Date.parse("2026-12-18T20:00:00Z");
const HOUR = 3_600_000;
const PLAYERS = ["player-one-cookie", "player-two-cookie", "player-three-cookie"];
const [ONE, TWO, THREE] = PLAYERS;

beforeAll(async () => void (await db.waitReady));

const get = async (path: string) => {
  const [route, search = ""] = path.split("?");
  const res = await adminGet(new Request(`http://test/?${search}`), { params: Promise.resolve({ path: route.split("/") }) });
  const text = await res.text();
  return { status: res.status, text, body: res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
};

/**
 * Plays prompts in order: "good" answers, "bad" is turned down then runs out, "slow" runs out.
 * Stopping short of seven leaves the run unfinished.
 */
async function play(playerId: string, plan: string[], at: number) {
  const { runId } = await startRun({ playerId, ip: "9.9.9.9", now: at });
  let now = at;
  for (const [i, move] of plan.entries()) {
    const prompt = await getRunPrompt(runId, i, now);
    now = prompt.startedAt + 10;
    const promptId = (await getStore().getRun(runId))!.slots[i].promptId;
    if (move === "good") {
      for (const a of (await getStore().getPrompt(promptId))!.answers) if ((await submitAnswer(runId, i, a.canonical, now)).valid) break;
      continue;
    }
    if (move === "bad") await submitAnswer(runId, i, "=Zzz, Qqq", now);
    now = prompt.deadline + 5_000;
  }
  if (plan.length === 7) await finishRun(runId, now);
  return runId;
}

const all = (move: string) => Array<string>(7).fill(move);

/** Two counted finished runs, one practice run, one quit. */
async function seed() {
  await publishNewDive(await firstSeven(), undefined, T0 - HOUR);
  const one = await play(ONE, all("good"), T0 - HOUR);
  const two = await play(TWO, ["good", "bad", "slow", "slow", "slow", "slow", "slow"], T0 - HOUR + 1000);
  const practice = await play(ONE, all("slow"), T0 - HOUR + 2000);
  const quit = await play(THREE, ["good"], T0 - HOUR + 3000);
  const scores = await Promise.all([one, two].map(async (id) => (await getStore().getRun(id))!.totalScore));
  return { one, two, practice, quit, scores };
}

describe.each([
  ["memory", () => new LocalStore(null)],
  ["postgres", () => new PgStore(query)],
])("admin stats, %s store", (_name, make) => {
  beforeEach(async () => {
    const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
    for (const r of rows) await db.query(`drop table ${r.tablename}`);
    session.admin = true;
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    vi.stubEnv("ADMIN_PASSWORD", "test-password");
    resetStore(make());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    resetStore();
  });

  it("is admin-only", async () => {
    const { one } = await seed();
    session.admin = false;
    for (const path of ["stats", "stats/summary", "stats/answers?prompt=x", "stats/runs", `stats/run?id=${one}`, `stats/player?run=${one}`, "stats/export"]) {
      expect(await get(path), path).toMatchObject({ status: 401, body: { error: "unauthorized" } });
    }
  });

  it("says how many players of the dive before came back, without player ids", async () => {
    await seed();
    expect((await get("stats/summary")).body.cameBack).toBeNull(); // first dive: a dash
    await publishNewDive(await firstSeven(), 2, T0);
    await play(TWO, ["slow"], T0 + 1000);
    await play("someone-new-cookie", ["slow"], T0 + 2000);
    const { body, text } = await get("stats/summary");
    expect(body.cameBack).toEqual({ dive: 1, before: 3, back: 1 });
    for (const id of [...PLAYERS, "someone-new-cookie"]) expect(text).not.toContain(id);
    expect((await get("stats/summary?dive=1")).body.cameBack).toBeNull();
  });

  it("counts the seeded runs, leaving practice out of averages and picks", async () => {
    const { scores } = await seed();
    const { body } = await get("stats/summary");
    const average = (scores[0] + scores[1]) / 2;
    expect(body.tiles).toEqual({ plays: 4, counted: 3, practice: 1, players: 3, average, median: average, highest: Math.max(...scores), quitButton: 0, abandoned: 1, allTime: 4 });
    expect(body.spread.reduce((a: number, b: number) => a + b)).toBe(2);
    // one row per overall grade, F first, each finished counted run under the grade it earned
    expect(body.spread).toHaveLength(OVERALL_FLOORS.length);
    const grades = [...OVERALL_FLOORS].reverse();
    for (const score of [scores[0], scores[1]]) expect(body.spread[grades.findIndex((g) => g.tier === overallTier(score, 700))]).toBeGreaterThan(0);
    const count = (name: string) => body.tiers.find((t: { name: string }) => t.name === name).count;
    expect([count("Miss"), count("Timed out")]).toEqual([1, 5]);
    expect(body.tiers.reduce((n: number, t: { count: number }) => n + t.count, 0)).toBe(15);
    const [first, second] = body.prompts;
    expect([first.players, first.acceptedPercent, first.topAnswer.count, first.misses]).toEqual([3, 100, 3, 0]);
    expect([second.players, second.acceptedPercent, second.misses]).toEqual([2, 50, 1]);

    const picks = (await get(`stats/answers?prompt=${first.promptId}`)).body;
    const prompt = (await getStore().getPrompt(first.promptId))!;
    expect(picks.answers.length).toBe(prompt.answers.length);
    expect(picks.answers[0].count).toBe(3);
    expect(picks.answers.slice(1).every((a: { count: number }) => a.count === 0)).toBe(true);
    const missed = (await get(`stats/answers?prompt=${second.promptId}`)).body.rejected;
    expect(missed).toMatchObject([{ example: "=Zzz, Qqq", count: 1, matchesNow: null }]);

    // the shortcut acts on the review queue's own item
    const res = await adminPost(
      new Request("http://test", { method: "POST", body: JSON.stringify({ id: missed[0].id, action: "new-answer", name: "Zzz Qqq", tier: "Rare" }) }),
      { params: Promise.resolve({ path: ["review"] }) },
    );
    expect(res.status).toBe(200);
    expect((await get(`stats/answers?prompt=${second.promptId}`)).body.rejected[0].matchesNow).toBe("Zzz Qqq");
  });

  it("counts finished runs and where quit or abandoned runs stopped, leaving out runs still going", async () => {
    await seed(); // two finished, one practice, one abandoned on prompt 1
    const quitter = await play("quitter-cookie", ["good", "good", "bad"], T0 - HOUR + 4000);
    await quitRun(quitter, T0 - HOUR + 5000);
    await play("still-playing-cookie", ["good", "good"], T0 - 60_000); // seen a minute ago
    const { body } = await get("stats/summary");
    expect(body.finished).toBe(2);
    expect(body.maxScore).toBe(700);
    expect(body.leftAt).toEqual([1, 0, 1, 0, 0, 0, 0]);
    // the run still going is in the bands but in no prompt's "left here"
    expect(body.dropOff.slice(0, 3)).toEqual([5, 4, 3]);
    expect(body.tiles).toMatchObject({ counted: 5, quitButton: 1, abandoned: 1 });

    // a practice run that stops counts nowhere
    await play(ONE, ["slow"], T0 - HOUR + 6000);
    expect((await get("stats/summary")).body.leftAt).toEqual([1, 0, 1, 0, 0, 0, 0]);
  });

  it("counts a replay in plays but not in players or finished", async () => {
    await publishNewDive(await firstSeven(), undefined, T0 - HOUR);
    await play(ONE, all("good"), T0 - HOUR);
    await play(ONE, all("good"), T0 - HOUR + 1000); // practice
    const { body } = await get("stats/summary");
    expect(body.tiles).toMatchObject({ plays: 2, players: 1, counted: 1, practice: 1 });
    expect(body.finished).toBe(1);
    expect(body.dropOff[0]).toBe(1);
  });

  it("gives players per dive for the latest eight, and who also played the dive before, without player ids", async () => {
    await seed(); // dive 1: three players
    let body = (await get("stats/summary")).body;
    expect(body.history).toEqual([{ dive: 1, players: 3, back: null }]);
    await publishNewDive(await firstSeven(), 2, T0);
    await play(TWO, ["slow"], T0 + 1000);
    await play("someone-new-cookie", ["slow"], T0 + 2000);
    const { text } = await get("stats/summary");
    body = JSON.parse(text);
    expect(body.history).toEqual([
      { dive: 1, players: 3, back: null },
      { dive: 2, players: 2, back: 1 },
    ]);
    for (const id of [...PLAYERS, "someone-new-cookie"]) expect(text).not.toContain(id);
    // an older dive sees the same columns
    expect((await get("stats/summary?dive=1")).body.history).toEqual(body.history);

    // eight at most: the newest eight, oldest first
    for (let n = 3; n <= 10; n++) await publishNewDive(await firstSeven(), n, T0 + n * HOUR);
    await play(TWO, ["slow"], T0 + 10 * HOUR + 1000);
    const latest = (await get("stats/summary")).body.history;
    expect(latest.map((h: { dive: number }) => h.dive)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(latest[0]).toEqual({ dive: 3, players: 0, back: 0 });
    expect(latest.at(-1)).toEqual({ dive: 10, players: 1, back: 0 });
    // a dive older than those is shown with the dive after it
    expect((await get("stats/summary?dive=1")).body.history.map((h: { dive: number }) => h.dive)).toEqual([1, 2]);
    expect((await get("stats/summary?dive=2")).body.history.map((h: { dive: number }) => h.dive)).toEqual([1, 2, 3]);
  });

  it("lists, filters, searches and pages runs under hashed player ids", async () => {
    const { one, two, quit } = await seed();
    const { body, text } = await get("stats/runs");
    expect(body.runs.map((r: { id: string }) => r.id)[0]).toBe(quit);
    expect(body.runs.map((r: { status: string }) => r.status)).toEqual(["abandoned", "finished", "finished", "finished"]);
    expect(body.runs[0].player).toBe(playerTag(THREE));
    expect(body.runs[0].player).toMatch(/^[0-9a-f]{6}$/);
    expect(body.runs[0].squares.slice(1)).toEqual(all("⬜").slice(1));
    expect((await get("stats/runs?counted=1")).body.total).toBe(3);
    expect((await get(`stats/runs?player=${playerTag(ONE).toUpperCase()}`)).body.total).toBe(2);
    expect((await get("stats/runs?player=%25")).body.total).toBe(0);
    expect((await get("stats/runs?page=2")).body).toMatchObject({ runs: [], total: 4, pages: 1 });

    const detail = await get(`stats/run?id=${two}`);
    expect(detail.body.answers[0]).toMatchObject({ outcome: "answered" });
    expect(detail.body.answers[0].typed).toBe(detail.body.answers[0].matched);
    expect(detail.body.answers[1]).toMatchObject({ outcome: "miss", typed: "=Zzz, Qqq", matched: null, points: 0 });
    expect(detail.body.answers[2]).toMatchObject({ outcome: "timeout", typed: "" });

    const csv = await get("stats/export?counted=1");
    const lines = csv.text.trim().split("\r\n");
    expect(lines[0]).toBe("dive,player id,prompt,typed,matched answer,tier,points,rating,comment");
    expect(lines.length).toBe(1 + 7 + 7 + 1);
    expect(csv.text).toContain(`"'=Zzz, Qqq"`);

    const history = await get(`stats/player?run=${one}`);
    expect(history.body).toMatchObject({ player: playerTag(ONE), streak: 1, bestStreak: 1 });
    expect(history.body.runs.length).toBe(2);

    for (const sent of [text, detail.text, csv.text, history.text]) {
      for (const secret of [...PLAYERS, "ipHash", "playerId"]) expect(sent).not.toContain(secret);
    }
  });

  it("shows fifty runs a page, newest first, and switches dives", async () => {
    await publishNewDive(await firstSeven(), undefined, T0 - HOUR);
    for (let i = 0; i < 51; i++) await startRun({ playerId: `player-${i}-cookie`, ip: "1.1.1.1", now: T0 - HOUR + i });
    const first = (await get("stats/runs")).body;
    expect([first.runs.length, first.pages, first.total]).toEqual([50, 2, 51]);
    expect((await get("stats/runs?page=2")).body.runs[0].player).toBe(playerTag("player-0-cookie"));
    await publishNewDive(await firstSeven());
    expect((await get("stats/summary")).body).toMatchObject({ dive: 2, dives: [2, 1], tiles: { plays: 0, counted: 0, average: null, median: null, highest: null } });
    expect((await get("stats/summary?dive=1")).body.tiles).toMatchObject({ plays: 51, counted: 51 });
    expect((await get("stats/summary?dive=9")).status).toBe(404);
  });
});
