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
import { ANSWER_MS, GRACE_MS, PREVIEW_MS } from "@/lib/time";
import { firstSeven } from "./helpers";

const T0 = Date.parse("2026-12-18T20:00:00Z");
const NOW = T0 + PREVIEW_MS + 10;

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

  it("offers a typo and scores nothing until the real name is submitted", async () => {
    const { runId, promptId } = await setUp();
    const res = await submitAnswer(runId, 0, "Kerkhoff", NOW);
    expect(res).toMatchObject({ status: "suggest", options: [{ id: "kerckhoff", answer: "Kerckhoff" }] });
    // "Yes" only fills the input: the server hears nothing more, and nothing has scored
    expect(await slot(runId)).toMatchObject({ status: "open", rejected: "Kerkhoff" });
    expect((await getStore().getRun(runId))!.totalScore).toBe(0);
    expect((await getStore().getCounts((await getStore().getRun(runId))!.date, promptId)).total).toBe(0);

    const name = "options" in res ? res.options[0].answer : "";
    expect(await submitAnswer(runId, 0, name, NOW + 500)).toMatchObject({ valid: true, answer: "Kerckhoff", matchedBy: "exact", done: true });
    expect((await getStore().getRun(runId))!.totalScore).toBeGreaterThan(0);
  });

  it("logs what was first typed beside what was submitted, for Stats and Review", async () => {
    const { runId } = await setUp();
    await submitAnswer(runId, 0, "Kerkhoff", NOW);
    await submitAnswer(runId, 0, "Kerckhoff", NOW + 500);
    expect(await submissions(runId)).toMatchObject([{ rawText: "Kerkhoff", answerId: null }, { rawText: "Kerckhoff", answerId: "kerckhoff" }]);
    expect((await runDetail(runId, NOW + 600)).answers[0]).toMatchObject({ turnedDown: ["Kerkhoff"], typed: "Kerckhoff", matched: "Kerckhoff" });
    expect((await reviewQueue({ all: true })).items).toMatchObject([{ example: "Kerkhoff", submitted: [{ text: "Kerckhoff", players: 1 }] }]);
  });

  it("matches an edited fill afresh", async () => {
    const { runId } = await setUp();
    await submitAnswer(runId, 0, "Kerkhoff", NOW);
    // filled with "Kerckhoff", then changed by hand
    expect(await submitAnswer(runId, 0, "Kerckhof", NOW + 1)).toMatchObject({ status: "suggest", options: [{ answer: "Kerckhoff" }] });
    expect(await submitAnswer(runId, 0, "Daning", NOW + 2)).toMatchObject({ status: "suggest", options: [{ answer: "Danning" }] });
    expect(await submitAnswer(runId, 0, "Zorbleville", NOW + 3)).toMatchObject({ valid: false, reason: "no_match" });
    expect((await getStore().getRun(runId))!.totalScore).toBe(0);
  });

  it("takes the answer's own name at once", async () => {
    const { runId } = await setUp();
    expect(await submitAnswer(runId, 0, " kerckhoff! ", NOW)).toMatchObject({ valid: true, matchedBy: "exact" });
  });

  it("asks before counting a listed alias", async () => {
    const { runId } = await setUp();
    expect(await submitAnswer(runId, 0, "Coffee House", NOW)).toMatchObject({ status: "suggest", options: [{ id: "kerckhoff", answer: "Kerckhoff" }] });
    expect((await getStore().getRun(runId))!.totalScore).toBe(0);
    expect(await submitAnswer(runId, 0, "Kerckhoff", NOW + 1)).toMatchObject({ valid: true, matchedBy: "exact" });
    // on the list already, so there's nothing for the admin to review
    expect((await reviewQueue({ all: true })).items).toEqual([]);
  });

  it("offers at most three of several close answers", async () => {
    const { runId } = await setUp();
    const res = await submitAnswer(runId, 0, "Banning", NOW);
    expect("options" in res && res.options.map((o) => o.answer)).toEqual(["Canning", "Danning", "Fanning"]);
  });

  it("scores nothing if time runs out before the submit, and keeps what was typed", async () => {
    const { runId, promptId } = await setUp();
    await submitAnswer(runId, 0, "Kerkhoff", NOW);
    const late = T0 + PREVIEW_MS + ANSWER_MS + GRACE_MS + 1;
    expect(await submitAnswer(runId, 0, "Kerckhoff", late)).toMatchObject({ valid: false, reason: "time_up" });
    expect(await slot(runId)).toMatchObject({ status: "timeout", points: 0, rejected: "Kerkhoff" });
    expect((await reviewQueue({ all: true })).items).toMatchObject([{ example: "Kerkhoff", promptId, submitted: [] }]);
  });
});
