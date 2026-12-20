import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/answers/route";
import { shortList } from "@/components/AllAnswers";
import { allAnswers, getRunPrompt, quitRun, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import { activeAnswers, type Prompt } from "@/lib/types";
import { ANSWER_MS, GRACE_MS } from "@/lib/time";
import { firstSeven } from "./helpers";

let cookie: string | undefined;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined), set: () => {} }) }));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
beforeAll(async () => {
  await db.waitReady;
});
afterAll(() => db.close());

const answersOf = async (promptId: string) => activeAnswers((await getStore().getPrompt(promptId))!);

/** Plays `prompts` of the current dive, giving each prompt's answer number `pick`. */
async function play(playerId: string, pick = 0, prompts = 7) {
  const { runId } = await startRun({ playerId, ip: playerId, now: T0 });
  for (let i = 0; i < prompts; i++) {
    await getRunPrompt(runId, i, T0);
    const id = (await getStore().getRun(runId))!.slots[i].promptId;
    // two prompts can share an answer, and a run can't use one twice
    for (const a of (await answersOf(id)).slice(pick)) if ((await submitAnswer(runId, i, a.canonical, T0 + 10)).valid) break;
  }
  return runId;
}

/** Seven prompts that aren't in the first dive: copies, since the test content has few. */
async function otherSeven() {
  const store = getStore();
  return Promise.all(
    (await firstSeven()).map(async (id) => {
      await store.savePrompt({ ...(await store.getPrompt(id))!, id: `${id}-copy`, text: `${id} again` });
      return `${id}-copy`;
    }),
  );
}

const fetchList = async (dive = 1, prompt = 0) => {
  const res = await GET(new Request(`http://test/api/answers?dive=${dive}&prompt=${prompt}`));
  return { status: res.status, body: await res.json() };
};

describe.each([
  ["local store", () => new LocalStore(null)],
  ["postgres store", () => new PgStore(query)],
])("all answers (%s)", (_name, make) => {
  beforeEach(async () => {
    await db.exec(`drop schema public cascade; create schema public;`);
    resetStore(make());
    cookie = undefined;
    await publishNewDive(await firstSeven());
  });

  it("gives a new or mid-run player nothing of the live dive", async () => {
    await play("other-player-1");
    for (const who of [undefined, "new-player-01"]) {
      cookie = who;
      expect(await fetchList()).toEqual({ status: 403, body: { error: "list_locked" } });
    }
    cookie = "midrun-player";
    await play("midrun-player", 0, 3);
    expect(await fetchList()).toEqual({ status: 403, body: { error: "list_locked" } });
  });

  it("gives a finished player the list, with their own answers marked", async () => {
    cookie = "finished-player";
    await play("finished-player", 1);
    const { status, body } = await fetchList(1, 2);
    expect(status).toBe(200);
    const id = (await firstSeven())[2];
    const all = await answersOf(id);
    expect(body.answers).toHaveLength(all.length);
    expect(body.answers.filter((a: { found: boolean }) => a.found).map((a: { answer: string }) => a.answer)).toEqual([all[1].canonical]);
    expect(body.found).toBe(1);
    expect(body.answers.find((a: { found: boolean }) => a.found).percent).toBe(100);
    // real names only, and nothing beyond what's shown
    expect(Object.keys(body.answers[0]).sort()).toEqual(["answer", "found", "percent", "points", "tier"]);
  });

  it("sorts by points, highest first, then by name", async () => {
    const id = (await firstSeven())[0];
    const p: Prompt = (await getStore().getPrompt(id))!;
    const make = (canonical: string, tier: "Common" | "Epic") => ({ id: canonical, canonical, aliases: [{ text: `${canonical} nick`, kind: "alias" as const }], prior: 1, tier });
    await getStore().savePrompt({ ...p, completeSet: true, answers: [make("Delta", "Common"), make("Bravo", "Epic"), make("Charlie", "Common"), make("Alpha", "Epic")] });
    await play("sorter-player");
    const res = await allAnswers("1", 0, "sorter-player", T0 + 100);
    expect(res.answers.map((a) => a.answer)).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
    expect([res.completeSet, res.found, res.answers.length]).toEqual([true, 1, 4]);
  });

  it("stays shut while the counted run is unfinished, even after a finished practice run", async () => {
    await play("two-tab-player", 0, 3);
    await play("two-tab-player");
    await expect(allAnswers("1", 0, "two-tab-player", T0)).rejects.toThrow("list_locked");
  });

  it("opens after a quit and a finished practice run, but not after the quit alone", async () => {
    await quitRun(await play("quitter-player", 0, 2), T0 + 50);
    await expect(allAnswers("1", 0, "quitter-player", T0)).rejects.toThrow("list_locked");
    await play("quitter-player");
    await expect(allAnswers("1", 0, "quitter-player", T0)).resolves.toBeTruthy();
  });

  it("counts a run whose last prompt timed out as finished", async () => {
    const runId = await play("timeout-player", 0, 6);
    await getRunPrompt(runId, 6, T0 + 100);
    await submitAnswer(runId, 6, "late", T0 + 100 + ANSWER_MS + GRACE_MS + 1);
    await expect(allAnswers("1", 6, "timeout-player", T0)).resolves.toMatchObject({ found: 0 });
  });

  it("opens a closed dive to anyone, except a prompt the live dive uses again", async () => {
    const first = await firstSeven();
    await play("old-player-001");
    await publishNewDive([first[0], ...(await otherSeven()).slice(1)]);
    expect((await fetchList(1, 1)).status).toBe(200);
    expect((await fetchList(1, 0)).status).toBe(403);
    expect((await fetchList(2, 1)).status).toBe(403);
    cookie = "old-player-001";
    expect((await fetchList(1, 1)).body.found).toBe(1);
    await expect(allAnswers("1", 9, null)).rejects.toThrow("bad_index");
    await expect(allAnswers("7", 0, null)).rejects.toThrow("no_such_dive");
  });
});

it("keeps the player's own rows in a collapsed list", () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ i, found: i === 25 }));
  expect(shortList(rows).map((r) => r.i)).toEqual([...Array(15).keys(), 25]);
});
