import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bestOfDive, finishRun, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import { firstSeven } from "./helpers";

const T0 = Date.parse("2026-12-18T20:00:00Z");

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
beforeAll(async () => {
  await db.waitReady;
});
afterAll(() => db.close());

/** Plays the current dive, giving answer number `pick` of each prompt; `prompts` of them, then timeouts. */
async function play(playerId: string, pick: number, prompts = 7) {
  const { runId } = await startRun({ playerId, ip: playerId, now: T0 });
  let now = T0;
  for (let i = 0; i < 7; i++) {
    const p = await getRunPrompt(runId, i, now);
    if (i >= prompts) {
      now = p.deadline + 5_000;
      continue;
    }
    now = p.previewEndsAt + 10;
    const id = (await getStore().getRun(runId))!.slots[i].promptId;
    await submitAnswer(runId, i, (await getStore().getPrompt(id))!.answers[pick].canonical, now);
  }
  return finishRun(runId, now + 60_000);
}

/** Seven prompts that aren't in the first dive: copies, since the test content has few. */
async function otherSeven() {
  const store = getStore();
  return Promise.all(
    (await firstSeven()).map(async (id) => {
      const p = (await store.getPrompt(id))!;
      await store.savePrompt({ ...p, id: `${id}-copy`, text: `${p.text} (again)` });
      return `${id}-copy`;
    }),
  );
}

describe.each([
  ["local store", () => new LocalStore(null)],
  ["postgres store", () => new PgStore(query)],
])("best answers (%s)", (_name, make) => {
  beforeEach(async () => {
    await db.exec(`drop schema public cascade; create schema public;`);
    resetStore(make());
  });

  it("never shows the live dive", async () => {
    expect(await bestOfDive(null)).toEqual({ dives: [], dive: null });
    await publishNewDive(await firstSeven());
    await play("p1", 0);
    expect(await bestOfDive(null)).toEqual({ dives: [], dive: null });
    await expect(bestOfDive("1")).rejects.toThrow("not_available_yet");
    await expect(bestOfDive("9")).rejects.toThrow("no_such_dive");
  });

  it("lists a closed dive's answers, fewest players first, and its top scores without ids", async () => {
    await publishNewDive(await firstSeven());
    await play("p1", 0);
    await play("p2", 0);
    const low = await play("p3", 1, 2);
    const other = await otherSeven();
    await publishNewDive(other);

    const res = await bestOfDive(null);
    expect(res.dives).toEqual([1]);
    const [first] = res.dive!.prompts;
    expect(first.answers.map((a) => a.players)).toEqual([1, 2]);
    expect(first.answers[0]).toEqual({ answer: expect.any(String), tier: expect.any(String), points: expect.any(Number), players: 1 });
    expect(res.dive!.scores).toHaveLength(3);
    expect(res.dive!.scores).toEqual([...res.dive!.scores].sort((a, b) => b - a));
    expect(res.dive!.scores.at(-1)).toBe(low.totalScore);
    expect(JSON.stringify(res)).not.toMatch(/p[123]"|playerId|runId/);
    // the live dive stays out, by number too
    await expect(bestOfDive("2")).rejects.toThrow("not_available_yet");
  });

  it("holds back the answers of a prompt the live dive uses again", async () => {
    const first = await firstSeven();
    await publishNewDive(first);
    await play("p1", 0);
    await publishNewDive([first[0], ...(await otherSeven()).slice(1)]);
    const { dive } = await bestOfDive("1");
    expect(dive!.prompts[0]).toMatchObject({ live: true, answers: [] });
    expect(dive!.prompts[1].answers).toHaveLength(1);
  });
});
