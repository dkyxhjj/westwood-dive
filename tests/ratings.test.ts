import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as adminGet } from "@/app/api/admin/[...path]/route";
import { finishRun, getRunPrompt, quitRun, startRun } from "@/lib/game";
import { ratingState, submitRating } from "@/lib/ratings";
import { publishNewDive } from "@/lib/schedule";
import { ratingKey } from "@/lib/security";
import { diveSummary, exportRuns } from "@/lib/stats";
import { getStore, resetStore } from "@/lib/store";
import { PgStore, type Query } from "@/lib/store/postgres";
import { firstSeven } from "./helpers";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;

async function play(playerId: string) {
  const { runId } = await startRun({ playerId, ip: "1.1.1.1", now: T0 });
  let now = T0;
  for (let i = 0; i < 7; i++) now = (await getRunPrompt(runId, i, now)).deadline + 60_000;
  await finishRun(runId, now);
  return runId;
}

describe.each([
  ["memory", undefined],
  ["postgres", () => new PgStore(query)],
])("ratings, %s store", (_name, make) => {
  beforeEach(async () => {
    const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
    for (const r of rows) await db.query(`drop table ${r.tablename}`);
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    vi.stubEnv("ADMIN_PASSWORD", "pw");
    resetStore(make?.());
    await publishNewDive(await firstSeven());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    resetStore();
  });

  it("keeps one rating per player per dive, changeable until the next publish", async () => {
    const [first, again, other] = [await play("player-one"), await play("player-one"), await play("player-two")];
    await submitRating(first, { rating: 4, comment: "  more\nfrats " }, T0);
    await submitRating(again, { rating: 5 }, T0 + 1); // same player, a practice run
    await submitRating(other, { rating: 3 }, T0 + 2);
    const saved = await getStore().listRatings(1);
    expect(saved.map((r) => [r.rating, r.scale, r.comment]).sort()).toEqual([[3, 5, undefined], [5, 5, "more frats"]]);
    expect(JSON.stringify(saved)).not.toContain("player-");

    await publishNewDive(await firstSeven());
    await expect(submitRating(first, { rating: 1 })).rejects.toMatchObject({ code: "rating_closed" });
    expect(await ratingState(first)).toEqual({ open: false, rating: 5 });
  });

  it("rejects bad ratings and comments, unfinished runs and floods", async () => {
    const runId = await play("player-one");
    for (const rating of [0, 6, 10, 2.5, "3", undefined]) await expect(submitRating(runId, { rating })).rejects.toMatchObject({ code: "bad_rating" });
    await expect(submitRating(runId, { rating: 5, comment: "x".repeat(201) })).rejects.toMatchObject({ code: "comment_too_long" });
    expect(await getStore().listRatings(1)).toEqual([]);

    const quit = (await startRun({ playerId: "quitter", ip: "1.1.1.1", now: T0 })).runId;
    await quitRun(quit, T0);
    await expect(submitRating(quit, { rating: 5 })).rejects.toMatchObject({ code: "run_not_finished" });

    let limited = "";
    for (let i = 0; i < 40 && !limited; i++) await submitRating(runId, { rating: 5 }).catch((e: { code: string }) => void (limited = e.code));
    expect(limited).toBe("rate_limited");
  });

  it("reads ratings saved out of 10, before the 1-5 scale, on the nearest point above", async () => {
    const [old, fresh] = [await play("player-one"), await play("player-two")];
    const run = (await getStore().getRun(old))!;
    // a record as the 1-10 buttons saved it: no scale
    await getStore().saveRating({ id: `${run.puzzleNumber}:${ratingKey(run.playerId)}`, puzzleNumber: run.puzzleNumber, playerHash: ratingKey(run.playerId), rating: 8, comment: "old one", at: T0 });
    await submitRating(fresh, { rating: 2 }, T0 + 1);
    expect(await ratingState(old)).toEqual({ open: true, rating: 4 });
    const { ratings } = await diveSummary(null, T0);
    expect([ratings.average, ratings.spread, ratings.comments.map((c) => c.rating)]).toEqual([3, [0, 1, 0, 1, 0], [4]]);
    let csv = "";
    for await (const chunk of (await exportRuns({ dive: null, countedOnly: false, search: "" })).lines) csv += chunk;
    expect(csv).toContain(`"4","old one"`);

    // rating again replaces the old number and marks it out of 5, keeping the comment
    await submitRating(old, { rating: 1 }, T0 + 2);
    expect(await getStore().getRating(`${run.puzzleNumber}:${ratingKey(run.playerId)}`)).toMatchObject({ rating: 1, scale: 5, comment: "old one" });
  });

  it("gives comments to the admin only, in the stats and the CSV", async () => {
    const [a, b] = [await play("player-one"), await play("player-two")];
    await submitRating(a, { rating: 3, comment: "older" }, T0);
    await submitRating(b, { rating: 4, comment: "=newer" }, T0 + 5);
    const { ratings } = await diveSummary(null, T0);
    expect([ratings.count, ratings.average, ratings.spread]).toEqual([2, 3.5, [0, 0, 1, 1, 0]]);
    expect(ratings.comments.map((c) => [c.comment, c.rating, c.player.length])).toEqual([["=newer", 4, 6], ["older", 3, 6]]);

    let csv = "";
    for await (const chunk of (await exportRuns({ dive: null, countedOnly: false, search: "" })).lines) csv += chunk;
    expect(csv).toContain(`"3","older"`);
    expect(csv.match(/older/g)).toHaveLength(1);
    expect(csv).toContain(`"'=newer"`);

    expect(await ratingState(a)).toEqual({ open: true, rating: 3 });
    const res = await adminGet(new Request("http://test/api/admin/stats/summary"), { params: Promise.resolve({ path: ["stats", "summary"] }) });
    expect([res.status, await res.text()]).toEqual([401, expect.not.stringContaining("older")]);
  });
});
