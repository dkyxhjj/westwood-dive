import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FINAL_EARLY_MS, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { countedAs, COUNTED_TYPED_MAX } from "@/lib/countedAs";
import { slotOutcome } from "@/lib/runState";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import type { Prompt } from "@/lib/types";
import { ANSWER_MS, GRACE_MS } from "@/lib/time";
import { FINAL_TRY_MS, useGame } from "@/store/game";
import { firstSeven } from "./helpers";

const T0 = Date.parse("2026-12-18T20:00:00Z");
/** Just after 0 on the first prompt: when the time's up submit gets to the server. */
const AT_ZERO = T0 + ANSWER_MS + 200;

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
beforeAll(async () => {
  await db.waitReady;
});
afterAll(() => db.close());

const answer = (id: string, canonical: string, aliases: string[] = []) => ({ id, canonical, aliases: aliases.map((text) => ({ text, kind: "alias" as const })), prior: 1, tier: "Rare" as const });
const HALLS = [answer("kerckhoff", "Kerckhoff", ["Coffee House"]), answer("danning", "Danning"), answer("manning", "Manning"), answer("fanning", "Fanning"), answer("canning", "Canning")];

/** A dive whose first prompt has HALLS, open from T0. */
async function setUp() {
  const ids = await firstSeven();
  const p: Prompt = (await getStore().getPrompt(ids[0]))!;
  await getStore().savePrompt({ ...p, fillers: [], answers: HALLS });
  await publishNewDive(ids);
  const { runId } = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
  await getRunPrompt(runId, 0, T0);
  return { runId, promptId: ids[0] };
}

const run = async (runId: string) => (await getStore().getRun(runId))!;
const slot = async (runId: string) => (await run(runId)).slots[0];
const turnedDown = async (runId: string) => (await getStore().runSubmissions([runId])).filter((s) => s.answerId === null).map((s) => s.rawText);
const final = (runId: string, text: string, now = AT_ZERO) => submitAnswer(runId, 0, text, now, true);

describe.each([
  ["local store", () => new LocalStore(null)],
  ["postgres store", () => new PgStore(query)],
])("what's in the box at time's up (%s)", (_name, make) => {
  beforeEach(async () => {
    await db.exec(`drop schema public cascade; create schema public;`);
    resetStore(make());
  });

  it("scores an answer's own name as usual, with no corrected line", async () => {
    const { runId } = await setUp();
    const r = await final(runId, "kerckhoff ");
    expect(r).toMatchObject({ valid: true, answer: "Kerckhoff", tier: "Rare", matchedBy: "exact", done: true });
    expect(r).not.toHaveProperty("typed");
    expect(await slot(runId)).toMatchObject({ status: "answered", answerId: "kerckhoff" });
    expect((await run(runId)).totalScore).toBe((r as { points: number }).points);
  });

  it("counts an alias as its answer, and says what it counted as", async () => {
    const { runId } = await setUp();
    expect(await final(runId, "coffee house")).toMatchObject({ valid: true, answer: "Kerckhoff", typed: "coffee house" });
    expect(await turnedDown(runId)).toEqual([]);
  });

  it("counts a typo the matcher accepts", async () => {
    const { runId } = await setUp();
    expect(await final(runId, "Kerkhoff")).toMatchObject({ valid: true, answer: "Kerckhoff", matchedBy: "fuzzy", typed: "Kerkhoff" });
  });

  it("counts the one answer Did you mean would offer, even after it was turned down once", async () => {
    // "Ranning" is as close to Danning, Manning, Canning and Fanning: a tie, so nothing would be
    // guessed; with the first three used earlier in the run, Fanning is the only offer
    const { runId } = await setUp();
    const store = getStore();
    const r0 = await store.getRun(runId);
    await store.saveRun({ ...r0!, usedKeys: ["danning", "manning", "canning"] });
    expect(await submitAnswer(runId, 0, "Ranning", T0 + 1_000)).toMatchObject({ status: "suggest", options: [{ answer: "Fanning" }] });
    expect(await final(runId, "Ranning")).toMatchObject({ valid: true, answer: "Fanning", typed: "Ranning" });
    // the turned-down "Ranning" is there once, beside the answer it counted as
    expect(await getStore().runSubmissions([runId])).toMatchObject([{ rawText: "Ranning", answerId: null }, { rawText: "Ranning", answerId: "fanning" }]);
  });

  it("is a miss when Did you mean would offer several, never a guess", async () => {
    const { runId } = await setUp();
    expect(await final(runId, "Xanning")).toEqual({ valid: false, reason: "time_up", done: true });
    const s = await slot(runId);
    expect(s).toMatchObject({ status: "timeout", points: 0, rejected: "Xanning" });
    expect(slotOutcome(s, AT_ZERO)).toBe("miss");
    expect((await run(runId)).totalScore).toBe(0);
  });

  it("is a miss with no match, logged as one turned-down guess", async () => {
    const { runId, promptId } = await setUp();
    expect(await final(runId, "Zorbleville")).toMatchObject({ valid: false, reason: "time_up", done: true });
    expect(await turnedDown(runId)).toEqual(["Zorbleville"]);
    expect((await getStore().rejectedInputs((await run(runId)).date, 1, promptId)).length).toBe(1);
  });

  it("doesn't log a text already turned down on this prompt a second time", async () => {
    const { runId } = await setUp();
    await submitAnswer(runId, 0, "Zorbleville", T0 + 1_000);
    expect(await final(runId, " zorbleville")).toMatchObject({ valid: false, reason: "time_up" });
    expect(await turnedDown(runId)).toEqual(["Zorbleville"]);
  });

  it("is an ordinary time's up with an empty box", async () => {
    const { runId } = await setUp();
    expect(await final(runId, "   ")).toMatchObject({ valid: false, reason: "time_up", done: true });
    const s = await slot(runId);
    expect(s.status).toBe("timeout");
    expect(s.rejected).toBeUndefined();
    expect(slotOutcome(s, AT_ZERO)).toBe("timeout");
    expect(await getStore().runSubmissions([runId])).toEqual([]);
  });

  it("closes the prompt, so nothing sent after it counts", async () => {
    const { runId } = await setUp();
    await final(runId, "Zorbleville");
    await expect(submitAnswer(runId, 0, "Kerckhoff", AT_ZERO + 10)).rejects.toThrow("already_done");
    // and the next prompt opens without waiting out the grace period
    expect(await getRunPrompt(runId, 1, AT_ZERO + 20)).toMatchObject({ status: "open" });
  });

  it("lets only one of Enter and the time's up submit count when they arrive together", async () => {
    const { runId } = await setUp();
    const both = await Promise.allSettled([submitAnswer(runId, 0, "Danning", AT_ZERO - 300), final(runId, "Kerkhoff")]);
    const counted = both.filter((r) => r.status === "fulfilled" && r.value.valid);
    expect(counted).toHaveLength(1);
    const s = await slot(runId);
    expect((await run(runId)).totalScore).toBe(s.points);
    expect((await getStore().runSubmissions([runId])).filter((x) => x.answerId)).toHaveLength(1);
  });

  it("never replaces an answer already accepted", async () => {
    const { runId } = await setUp();
    await submitAnswer(runId, 0, "Danning", T0 + 29_000);
    await expect(final(runId, "Kerckhoff")).rejects.toThrow("already_done");
    expect(await slot(runId)).toMatchObject({ status: "answered", answerId: "danning" });
  });

  it("is refused after the grace period", async () => {
    const { runId } = await setUp();
    expect(await final(runId, "Kerckhoff", T0 + ANSWER_MS + GRACE_MS + 1)).toEqual({ valid: false, reason: "time_up", done: true });
    expect(await slot(runId)).toMatchObject({ status: "timeout", points: 0 });
    expect(await getStore().runSubmissions([runId])).toEqual([]);
  });

  it("still counts on a slow connection that gets there inside the grace period", async () => {
    const { runId } = await setUp();
    expect(await final(runId, "Kerkhoff", T0 + ANSWER_MS + GRACE_MS)).toMatchObject({ valid: true, answer: "Kerckhoff" });
  });

  it("is an ordinary submit when sent well before 0, so Did you mean can't be skipped", async () => {
    const { runId } = await setUp();
    // "Cerckhoff" changes the first letter: an ordinary submit only offers it
    expect(await final(runId, "Cerckhoff", T0 + ANSWER_MS - FINAL_EARLY_MS - 1)).toMatchObject({ status: "suggest" });
    expect((await slot(runId)).status).toBe("open");
  });

  it("counts a typo the matcher accepts even where an ordinary submit only offers it", async () => {
    const { runId } = await setUp();
    expect(await final(runId, "Cerckhoff")).toMatchObject({ valid: true, answer: "Kerckhoff", typed: "Cerckhoff" });
  });

  it("ignores a weak match: a miss, as before", async () => {
    // "Kerkhof" is 2 slips on 7 letters: an ordinary submit offers it, time's up doesn't count it
    const { runId } = await setUp();
    expect(await final(runId, "Kerkhof")).toEqual({ valid: false, reason: "time_up", done: true });
    expect(await slot(runId)).toMatchObject({ status: "timeout", rejected: "Kerkhof" });
  });
});

describe("the corrected line", () => {
  it("quotes what was typed and names what counted", () => {
    expect(countedAs("santa monca", "Santa Monica State Beach")).toBe("“santa monca” counted as Santa Monica State Beach");
  });

  it("cuts a long text", () => {
    const line = countedAs("a".repeat(60), "Royce Hall");
    expect(line).toBe(`“${"a".repeat(COUNTED_TYPED_MAX - 1)}…” counted as Royce Hall`);
  });
});

/** The browser at 0, against the game functions in place of HTTP (as in runflow.test.ts). */
describe("the browser at time's up", () => {
  const saved = new Map<string, string>();
  let answers: { text: string; final: boolean }[] = [];
  /** Each answer request waits this long first; a call that's been aborted fails. */
  let delays: number[] = [];
  /** Each answer request is handled at once, then its reply waits this long (and can be lost). */
  let lateReplies: number[] = [];
  /** Each answer request is handled at once, then its reply is lost (the fetch fails), while true. */
  let lostReplies: boolean[] = [];
  const pause = (ms: number, signal?: AbortSignal) =>
    new Promise((done, fail) => {
      const t = setTimeout(done, ms);
      signal?.addEventListener("abort", () => (clearTimeout(t), fail(new Error("aborted"))));
    });

  async function server(url: string, init?: { body?: string; signal?: AbortSignal }) {
    const [, , , runId, action, index] = url.split("/");
    const body = init?.body ? JSON.parse(init.body) : {};
    if (action === "answer") {
      answers.push({ text: body.text, final: body.final === true });
      const ms = delays.shift() ?? 0;
      if (ms) await pause(ms, init?.signal);
      if (lostReplies.shift()) {
        await submitAnswer(runId, body.index, body.text, Date.now(), body.final === true).catch(() => {});
        throw new TypeError("Failed to fetch");
      }
      const late = lateReplies.shift() ?? 0;
      if (late) {
        const reply = await submitAnswer(runId, body.index, body.text, Date.now(), body.final === true).catch((e: Error) => ({ error: e.message }));
        await pause(late, init?.signal);
        return Response.json(reply, { status: "error" in reply ? 409 : 200 });
      }
    }
    try {
      if (runId === "start") return Response.json(await startRun({ playerId: "p1", ip: "1.1.1.1" }));
      if (action === "prompt") return Response.json(await getRunPrompt(runId, Number(index)));
      if (action === "answer") return Response.json(await submitAnswer(runId, body.index, body.text, Date.now(), body.final === true));
      return Response.json({ error: "unused" }, { status: 404 });
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 409 });
    }
  }

  const game = () => useGame.getState();
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** The timer reaching 0 with `text` in the box. */
  async function atZero(text: string) {
    await wait(ANSWER_MS - (Date.now() - T0));
    game().timeUp(text);
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(T0);
    resetStore();
    saved.clear();
    answers = [];
    delays = [];
    lateReplies = [];
    lostReplies = [];
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
    vi.stubGlobal("fetch", server);
    game().reset();
    const ids = await firstSeven();
    await getStore().savePrompt({ ...(await getStore().getPrompt(ids[0]))!, fillers: [], answers: HALLS });
    await publishNewDive(ids);
    await game().start();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("sends the box once and shows what a typo counted as", async () => {
    await atZero("Kerkhoff");
    expect(game().closing).toBe(true);
    await wait(10);
    expect(answers).toEqual([{ text: "Kerkhoff", final: true }]);
    expect(game().feedback).toMatchObject({ valid: true, answer: "Kerckhoff", typed: "Kerkhoff" });
  });

  it("shows the time's up card for a miss, and the next prompt opens without waiting", async () => {
    await atZero("Xanning");
    await wait(10);
    expect(game().feedback).toMatchObject({ valid: false, timeout: true, closed: true });
    await game().advance();
    expect([game().phase, game().prompt!.index]).toEqual(["answering", 1]);
  });

  it("sends nothing for an empty box", async () => {
    await atZero("  ");
    expect(answers).toEqual([]);
    expect(game().feedback).toMatchObject({ valid: false, timeout: true });
  });

  it("locks the box at 0: Enter after it sends nothing more", async () => {
    await atZero("Zorbleville");
    await game().submit("Kerckhoff");
    await wait(10);
    expect(answers).toEqual([{ text: "Zorbleville", final: true }]);
    expect(game().feedback).toMatchObject({ timeout: true });
  });

  it("with Enter pressed just before 0, its answer counts and the box isn't sent again", async () => {
    await wait(ANSWER_MS - 50);
    delays = [200];
    const sent = game().submit("Danning");
    await wait(50);
    game().timeUp("Danning");
    await wait(200);
    await sent;
    expect(answers).toEqual([{ text: "Danning", final: false }]);
    expect(game().feedback).toMatchObject({ valid: true, answer: "Danning" });
  });

  /** Answers the server has counted on the open run. */
  const counted = async () => (await getStore().runSubmissions([game().run!.runId])).filter((s) => s.answerId);

  it("with Enter pressed just before 0, its answer counts once, on the server too", async () => {
    await wait(ANSWER_MS - 50);
    delays = [200];
    const sent = game().submit("Danning");
    await wait(50);
    // the box is locked, so what goes at 0 is what was sent
    game().timeUp("Danning");
    await wait(GRACE_MS + 500);
    await sent;
    expect(answers).toEqual([{ text: "Danning", final: false }]);
    expect(await counted()).toHaveLength(1);
    const r = (await getStore().getRun(game().run!.runId))!;
    expect(r.totalScore).toBe(game().feedback!.points);
    expect(game().results).toHaveLength(1);
  });

  it("with Enter pressed just before 0 and its reply lost, the answer still counts once", async () => {
    await wait(ANSWER_MS - 50);
    lostReplies = [true];
    const sent = game().submit("Danning");
    game().timeUp("Danning");
    await sent;
    await wait(GRACE_MS + 500);
    // the time's up submit is refused as already done, so the card comes from what the server saved
    expect(answers).toEqual([
      { text: "Danning", final: false },
      { text: "Danning", final: true },
    ]);
    expect(game().feedback).toMatchObject({ valid: true, answer: "Danning" });
    expect(await counted()).toHaveLength(1);
    expect(game().results).toHaveLength(1);
  });

  it.each([
    ["Enter just before 0", false],
    ["the time's up submit", true],
  ])("on the last prompt, shows the accepted answer when the reply to %s is lost", async (_name, atEnd) => {
    const last = game().run!.promptCount - 1;
    for (let i = 0; i < last; i++) {
      await wait(game().prompt!.deadline - Date.now());
      game().timeUp("");
      const next = game().advance();
      await wait(GRACE_MS + 500);
      await next;
    }
    expect([game().phase, game().prompt!.index]).toEqual(["answering", last]);
    const r = (await getStore().getRun(game().run!.runId))!;
    const name = (await getStore().getPrompt(r.slots[last].promptId))!.answers[0].canonical;
    lostReplies = [true];
    await wait(game().prompt!.deadline - Date.now() - (atEnd ? 0 : 50));
    const sent = atEnd ? undefined : game().submit(name);
    game().timeUp(name);
    await sent;
    await wait(GRACE_MS + 500);
    // that answer finished the run, so the next submit is refused as run_finished, not already_done
    expect(answers).toEqual([
      { text: name, final: atEnd },
      { text: name, final: true },
    ]);
    expect(game().feedback).toMatchObject({ valid: true, answer: name });
    expect(await counted()).toHaveLength(1);
    expect(game().results).toHaveLength(last + 1);
  });

  it("with time left and the reply lost, pressing Enter again shows the accepted answer", async () => {
    await wait(5_000);
    lostReplies = [true];
    await game().submit("Danning");
    expect(game()).toMatchObject({ phase: "answering", invalidMsg: "Network hiccup, try again." });
    await game().submit("Danning");
    expect(game().feedback).toMatchObject({ valid: true, answer: "Danning" });
    expect(await counted()).toHaveLength(1);
    expect(game().results).toHaveLength(1);
  });

  it("waits for an answer the server is still saving when the retry is refused", async () => {
    // the first try is being handled when it's given up on; the retry is refused by its claim
    const real = server;
    let tries = 0;
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string; signal?: AbortSignal }) => {
      if (!url.endsWith("/answer")) return real(url, init);
      const { index, text } = JSON.parse(init!.body!);
      if (++tries > 1) return Response.json({ error: "already_done" }, { status: 409 });
      setTimeout(() => void submitAnswer(url.split("/")[3], index, text, Date.now(), true), FINAL_TRY_MS + 200);
      return pause(60_000, init?.signal);
    });
    await atZero("Kerkhoff");
    await wait(FINAL_TRY_MS + 50);
    expect(game().phase).toBe("answering");
    await wait(600);
    expect(tries).toBe(2);
    expect(game().feedback).toMatchObject({ valid: true, answer: "Kerckhoff" });
  });

  it("with Enter pressed just before 0 on a typo, Did you mean gives way to the time's up submit", async () => {
    await wait(ANSWER_MS - 50);
    delays = [200];
    const sent = game().submit("Cerckhoff");
    await wait(50);
    game().timeUp("Cerckhoff");
    await wait(200);
    await sent;
    await wait(10);
    expect(game().suggestion).toBeNull();
    expect(answers).toEqual([
      { text: "Cerckhoff", final: false },
      { text: "Cerckhoff", final: true },
    ]);
    expect(game().feedback).toMatchObject({ valid: true, answer: "Kerckhoff", typed: "Cerckhoff" });
    // turned down once, by the Enter
    expect((await getStore().runSubmissions([game().run!.runId])).map((s) => s.answerId)).toEqual([null, "kerckhoff"]);
  });

  it("retries once on a slow connection, inside the grace period", async () => {
    delays = [FINAL_TRY_MS + 500, 100];
    await atZero("Kerkhoff");
    await wait(FINAL_TRY_MS + 200);
    expect(answers).toHaveLength(2);
    expect(game().feedback).toMatchObject({ valid: true, answer: "Kerckhoff" });
  });

  it("shows the answer when the first try got in but its reply was lost", async () => {
    lateReplies = [FINAL_TRY_MS + 500];
    await atZero("Kerkhoff");
    await wait(FINAL_TRY_MS + 100);
    // the retry is refused as already done, so the card comes from what the server saved
    expect(answers).toHaveLength(2);
    expect(game().feedback).toMatchObject({ valid: true, answer: "Kerckhoff" });
    expect((await getStore().runSubmissions([game().run!.runId])).filter((s) => s.answerId)).toHaveLength(1);
  });

  it("shows time's up when both tries fail, and doesn't get stuck", async () => {
    delays = [FINAL_TRY_MS + 500, FINAL_TRY_MS + 500];
    await atZero("Kerkhoff");
    await wait(2 * FINAL_TRY_MS + 100);
    expect(answers).toHaveLength(2);
    expect(game().feedback).toMatchObject({ valid: false, timeout: true });
    expect(game().closing).toBe(false);
    // the server closes the prompt after the grace period, and Next goes on
    await game().advance();
    expect(game().prompt!.index).toBe(1);
  });
});

describe("the box while an answer is on its way", () => {
  const saved = new Map<string, string>();
  let answers: string[] = [];
  let delay = 0;
  async function server(url: string, init?: { body?: string }) {
    const [, , , runId, action, index] = url.split("/");
    const body = init?.body ? JSON.parse(init.body) : {};
    try {
      if (runId === "start") return Response.json(await startRun({ playerId: "p1", ip: "1.1.1.1" }));
      if (action === "prompt") return Response.json(await getRunPrompt(runId, Number(index)));
      if (action === "answer") {
        answers.push(body.text);
        if (delay) await new Promise((done) => setTimeout(done, delay));
        return Response.json(await submitAnswer(runId, body.index, body.text, Date.now(), body.final === true));
      }
      return Response.json({ error: "unused" }, { status: 404 });
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 409 });
    }
  }
  const game = () => useGame.getState();
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(T0);
    resetStore();
    saved.clear();
    answers = [];
    delay = 300;
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
    vi.stubGlobal("fetch", server);
    game().reset();
    const ids = await firstSeven();
    await getStore().savePrompt({ ...(await getStore().getPrompt(ids[0]))!, fillers: [], answers: HALLS });
    await publishNewDive(ids);
    await game().start();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("is locked until the reply, so a second Enter sends nothing", async () => {
    const sent = game().submit("Zorbleville");
    expect(game().submitting).toBe(true);
    await game().submit("Kerckhoff");
    await wait(300);
    await sent;
    expect(answers).toEqual(["Zorbleville"]);
  });

  it("opens again for a miss with time left, still on the same prompt", async () => {
    const sent = game().submit("Zorbleville");
    await wait(300);
    await sent;
    expect(game()).toMatchObject({ submitting: false, closing: false, phase: "answering", rejected: "Zorbleville" });
    delay = 0;
    await game().submit("Kerckhoff");
    expect(answers).toEqual(["Zorbleville", "Kerckhoff"]);
    expect(game().feedback).toMatchObject({ valid: true, answer: "Kerckhoff" });
  });

  it("opens again with a Did you mean offer", async () => {
    const sent = game().submit("Cerckhoff");
    await wait(300);
    await sent;
    expect(game().submitting).toBe(false);
    expect(game().suggestion?.options.map((o) => o.answer)).toEqual(["Kerckhoff"]);
  });
});
