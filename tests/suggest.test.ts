import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { reviewQueue } from "@/lib/review";
import { publishNewDive } from "@/lib/schedule";
import { runDetail } from "@/lib/stats";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import type { Prompt } from "@/lib/types";
import { ANSWER_MS, GRACE_MS } from "@/lib/time";
import { enterTakes, PICK_ENTER_MS } from "@/store/game";
import { firstSeven } from "./helpers";

const T0 = Date.parse("2026-12-18T20:00:00Z");
const NOW = T0 + 10;

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
beforeAll(async () => {
  await db.waitReady;
});
afterAll(() => db.close());

const answer = (id: string, canonical: string, aliases: string[] = []) => ({ id, canonical, aliases: aliases.map((text) => ({ text, kind: "alias" as const })), prior: 1, tier: "Rare" as const });
const HALLS = [answer("kerckhoff", "Kerckhoff", ["Coffee House"]), answer("danning", "Danning"), answer("manning", "Manning"), answer("fanning", "Fanning"), answer("canning", "Canning")];

async function setUp() {
  const ids = await firstSeven();
  const p: Prompt = (await getStore().getPrompt(ids[0]))!;
  await getStore().savePrompt({ ...p, fillers: [], answers: HALLS });
  await publishNewDive(ids);
  const { runId } = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
  await getRunPrompt(runId, 0, T0);
  return { runId, promptId: ids[0] };
}

const slot = async (runId: string) => (await getStore().getRun(runId))!.slots[0];
const submissions = (runId: string) => getStore().runSubmissions([runId]);

describe.each([
  ["local store", () => new LocalStore(null)],
  ["postgres store", () => new PgStore(query)],
])("did you mean (%s)", (_name, make) => {
  beforeEach(async () => {
    await db.exec(`drop schema public cascade; create schema public;`);
    resetStore(make());
  });

  it("offers a typo it isn't sure of and scores nothing until one is picked", async () => {
    const { runId, promptId } = await setUp();
    // one slip, but in the first letter
    const res = await submitAnswer(runId, 0, "Cerckhoff", NOW);
    expect(res).toMatchObject({ status: "suggest", options: [{ id: "kerckhoff", answer: "Kerckhoff" }] });
    expect(await slot(runId)).toMatchObject({ status: "open", rejected: "Cerckhoff" });
    expect((await getStore().getRun(runId))!.totalScore).toBe(0);
    expect((await getStore().getCounts((await getStore().getRun(runId))!.date, promptId)).total).toBe(0);

    // a tap submits the name it shows, an ordinary answer
    const name = "options" in res ? res.options[0].answer : "";
    expect(await submitAnswer(runId, 0, name, NOW + 500)).toMatchObject({ valid: true, answer: "Kerckhoff", matchedBy: "exact", done: true });
    expect((await getStore().getRun(runId))!.totalScore).toBeGreaterThan(0);
  });

  it("logs what was first typed beside what was submitted, for Stats and Review", async () => {
    const { runId } = await setUp();
    await submitAnswer(runId, 0, "Cerckhoff", NOW);
    await submitAnswer(runId, 0, "Kerckhoff", NOW + 500);
    expect(await submissions(runId)).toMatchObject([{ rawText: "Cerckhoff", answerId: null }, { rawText: "Kerckhoff", answerId: "kerckhoff" }]);
    expect((await runDetail(runId, NOW + 600)).answers[0]).toMatchObject({ turnedDown: ["Cerckhoff"], typed: "Kerckhoff", matched: "Kerckhoff" });
    expect((await reviewQueue({ all: true })).items).toMatchObject([{ example: "Cerckhoff", submitted: [{ text: "Kerckhoff", players: 1 }] }]);
  });

  it("matches an edited fill afresh", async () => {
    const { runId } = await setUp();
    await submitAnswer(runId, 0, "Cerckhoff", NOW);
    // changed by hand to two slips: still only offered
    expect(await submitAnswer(runId, 0, "Kirckhofff", NOW + 1)).toMatchObject({ status: "suggest", options: [{ answer: "Kerckhoff" }] });
    expect(await submitAnswer(runId, 0, "Zorbleville", NOW + 2)).toMatchObject({ valid: false, reason: "no_match" });
    expect((await getStore().getRun(runId))!.totalScore).toBe(0);
    // and to one slip: it counts
    expect(await submitAnswer(runId, 0, "Kerckhof", NOW + 3)).toMatchObject({ valid: true, answer: "Kerckhoff", typed: "Kerckhof" });
  });

  it("takes the answer's own name at once", async () => {
    const { runId } = await setUp();
    expect(await submitAnswer(runId, 0, " kerckhoff! ", NOW)).toMatchObject({ valid: true, matchedBy: "exact" });
  });

  it("counts a listed alias at once, and says what was typed", async () => {
    const { runId } = await setUp();
    expect(await submitAnswer(runId, 0, " Coffee House", NOW)).toMatchObject({ valid: true, answer: "Kerckhoff", matchedBy: "exact", typed: "Coffee House" });
    expect((await getStore().getRun(runId))!.totalScore).toBeGreaterThan(0);
    expect(await submissions(runId)).toMatchObject([{ rawText: " Coffee House", answerId: "kerckhoff" }]);
    // on the list already, so there's nothing for the admin to review
    expect((await reviewQueue({ all: true })).items).toEqual([]);
  });

  it("counts a clear one-slip typo at once, and says what was typed", async () => {
    const { runId } = await setUp();
    const r = await submitAnswer(runId, 0, "Kerkhoff", NOW);
    expect(r).toMatchObject({ valid: true, answer: "Kerckhoff", matchedBy: "fuzzy", done: true, typed: "Kerkhoff" });
    expect(await slot(runId)).toMatchObject({ status: "answered", answerId: "kerckhoff", matchedBy: "fuzzy" });
    expect(await submissions(runId)).toMatchObject([{ rawText: "Kerkhoff", answerId: "kerckhoff" }]);
  });

  it("doesn't count an alias or a typo of an answer already used this run", async () => {
    const { runId } = await setUp();
    const store = getStore();
    await store.saveRun({ ...(await store.getRun(runId))!, usedKeys: ["kerckhoff"] });
    expect(await submitAnswer(runId, 0, "Coffee House", NOW)).toEqual({ valid: false, reason: "already_used", done: false });
    expect(await submitAnswer(runId, 0, "Kerkhoff", NOW + 1)).toEqual({ valid: false, reason: "already_used", done: false });
    expect((await slot(runId)).status).toBe("open");
  });

  it("offers a weak match only, when exactly one answer fits", async () => {
    const { runId } = await setUp();
    // 7 letters, 2 slips, same first letter: Kerckhoff alone
    expect(await submitAnswer(runId, 0, "Kerkhof", NOW)).toMatchObject({ status: "suggest", options: [{ answer: "Kerckhoff" }] });
    // a longer way of saying it
    expect(await submitAnswer(runId, 0, "kerckhoff building", NOW + 1)).toMatchObject({ status: "suggest", options: [{ answer: "Kerckhoff" }] });
    expect((await slot(runId)).status).toBe("open");
    expect((await getStore().getRun(runId))!.totalScore).toBe(0);
  });

  it("offers at most three of several close answers", async () => {
    const { runId } = await setUp();
    const res = await submitAnswer(runId, 0, "Banning", NOW);
    expect("options" in res && res.options.map((o) => o.answer)).toEqual(["Canning", "Danning", "Fanning"]);
  });

  it("scores nothing if time runs out before the submit, and keeps what was typed", async () => {
    const { runId, promptId } = await setUp();
    await submitAnswer(runId, 0, "Cerckhoff", NOW);
    const late = T0 + ANSWER_MS + GRACE_MS + 1;
    expect(await submitAnswer(runId, 0, "Kerckhoff", late)).toMatchObject({ valid: false, reason: "time_up" });
    expect(await slot(runId)).toMatchObject({ status: "timeout", points: 0, rejected: "Cerckhoff" });
    expect((await reviewQueue({ all: true })).items).toMatchObject([{ example: "Cerckhoff", promptId, submitted: [] }]);
  });
});

describe("Enter while Did you mean is up", () => {
  const one = { text: "Cerckhoff", options: [{ id: "kerckhoff", answer: "Kerckhoff" }], at: 1_000 };
  it("takes the only name, but not in its first 500 ms", () => {
    expect(enterTakes(one, 1_000 + PICK_ENTER_MS - 1)).toBeNull();
    expect(enterTakes(one, 1_000 + PICK_ENTER_MS)).toBe("Kerckhoff");
  });
  it("does nothing with several", () => {
    expect(enterTakes({ ...one, options: [...one.options, { id: "danning", answer: "Danning" }] }, 60_000)).toBeNull();
  });
});
