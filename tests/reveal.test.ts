import { PGlite } from "@electric-sql/pglite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/daily/[date]/reveal/route";
import { RevealList, type Reveal } from "@/components/RevealPanel";
import { finishRun, getReveal, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import { activeAnswers } from "@/lib/types";
import { firstSeven, freshSeven } from "./helpers";

let cookie: string | undefined;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined), set: () => {} }) }));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
beforeAll(async () => {
  await db.waitReady;
});
afterAll(() => db.close());

/** Starts a run on the current dive and answers its first `prompts` prompts. */
async function play(playerId: string, prompts = 7) {
  const { runId } = await startRun({ playerId, ip: playerId, now: T0 });
  for (let i = 0; i < prompts; i++) {
    await getRunPrompt(runId, i, T0);
    const id = (await getStore().getRun(runId))!.slots[i].promptId;
    for (const a of activeAnswers((await getStore().getPrompt(id))!)) if ((await submitAnswer(runId, i, a.canonical, T0 + 10)).valid) break;
  }
  return runId;
}

const textOf = async (id: string) => (await getStore().getPrompt(id))!.text;

const fetchReveal = async (dive: string) => {
  const res = await GET(new Request(`http://test/api/daily/${dive}/reveal`), { params: Promise.resolve({ date: dive }) });
  return { status: res.status, body: (await res.json()) as Reveal & { prompts: { text: string; top: { answer: string }[] }[] } };
};

describe.each([
  ["local store", () => new LocalStore(null)],
  ["postgres store", () => new PgStore(query)],
])("the reveal and prompts the live dive uses again (%s)", (_name, make) => {
  beforeEach(async () => {
    await db.exec(`drop schema public cascade; create schema public;`);
    resetStore(make());
    cookie = undefined;
    await publishNewDive(await firstSeven());
  });

  it("leaves a reused prompt out for anyone who hasn't finished the live dive", async () => {
    const first = await firstSeven();
    await play("old-player-001");
    await publishNewDive([first[0], ...(await freshSeven()).slice(1)]);
    const reused = await textOf(first[0]);

    for (const who of [undefined, "new-player-01"]) {
      cookie = who;
      const { status, body } = await fetchReveal("1");
      expect(status).toBe(200);
      expect(body.held).toBe(1);
      expect(body.prompts).toHaveLength(6);
      expect(body.prompts.map((p) => p.text)).not.toContain(reused);
      // the rest are as before
      expect(body.prompts.every((p) => p.top.length === 1)).toBe(true);
    }
    // the dive's own players are no different: they haven't played the live one yet
    cookie = "old-player-001";
    expect((await fetchReveal("1")).body.held).toBe(1);
  });

  it("keeps it out while the live dive's counted run is unfinished", async () => {
    const first = await firstSeven();
    await play("old-player-001");
    await publishNewDive([first[0], ...(await freshSeven()).slice(1)]);
    await play("midrun-player", 3);
    await play("midrun-player"); // a finished practice run doesn't open it either
    expect((await getReveal("1", T0, "midrun-player")).held).toBe(1);
  });

  it("shows it to a player who has finished the live dive", async () => {
    const first = await firstSeven();
    await play("old-player-001");
    await publishNewDive([first[0], ...(await freshSeven()).slice(1)]);
    cookie = "finished-player";
    await play("finished-player");
    const { body } = await fetchReveal("1");
    expect(body.held).toBe(0);
    expect(body.prompts).toHaveLength(7);
    expect(body.prompts.map((p) => p.text)).toContain(await textOf(first[0]));
  });

  it("holds every prompt when the live dive uses them all", async () => {
    await play("old-player-001");
    await publishNewDive((await firstSeven()).reverse());
    const { body } = await fetchReveal("1");
    expect([body.prompts, body.held]).toEqual([[], 7]);
    const html = renderToStaticMarkup(createElement(RevealList, { data: body, title: "Last dive's reveal" }));
    expect(html).toContain("Back after this dive");
    expect(html).not.toContain("Nobody played");
    // a dive nobody played, with nothing held, still says so
    expect(renderToStaticMarkup(createElement(RevealList, { data: { ...body, held: 0 }, title: "x" }))).toContain("Nobody played that dive.");
  });

  it("shares nothing when the dives have no prompt in common", async () => {
    await play("old-player-001");
    await publishNewDive(await freshSeven());
    expect((await fetchReveal("1")).body).toMatchObject({ held: 0, prompts: expect.any(Array) });
    expect((await fetchReveal("1")).body.prompts).toHaveLength(7);
  });

  it("gives no rarest answers on an older dive's run for a prompt the live dive uses again", async () => {
    const first = await firstSeven();
    await play("old-player-001");
    // a run left on the first dive, finished after the next is published
    const runId = await play("slow-player-01", 6);
    await publishNewDive([first[6], ...(await freshSeven()).slice(0, 6)]);
    await getRunPrompt(runId, 6, T0);
    const fin = await finishRun(runId, T0 + ANSWER_PLUS);
    expect(fin.slots[6].rarestFound).toEqual([]);
    expect(fin.slots[0].rarestFound.length).toBeGreaterThan(0);
  });
});

/** Past the last prompt's deadline and grace period. */
const ANSWER_PLUS = 60_000;
