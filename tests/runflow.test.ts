import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TitleScreen } from "@/components/TitleScreen";
import { finishRun, getRunPrompt, quitRun, runState, startRun, submitAnswer } from "@/lib/game";
import { submitRating } from "@/lib/ratings";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { ANSWER_MS, GRACE_MS } from "@/lib/time";
import { EDIT_TEXT, EMPTY_TEXT, NO_MATCH_AGAIN, onLastCard, readStreak, resultKey, inThisTab, runKey, useGame } from "@/store/game";
import { firstSeven } from "./helpers";

const T0 = Date.parse("2026-12-18T20:00:00Z");
const saved = new Map<string, string>();
/** Every request the client made, by the end of its URL. */
let calls: string[] = [];

/** The API routes, without HTTP: each call goes to the game function its route calls. */
async function server(url: string, init?: { body?: string }) {
  calls.push(url.replace(/^\/api\/run\/[^/]*\/?/, ""));
  const [, , , runId, action, index] = url.split("/");
  const body = init?.body ? JSON.parse(init.body) : {};
  try {
    if (runId === "start") return Response.json(await startRun({ playerId: "p1", ip: "1.1.1.1" }));
    if (action === "prompt") return Response.json(await getRunPrompt(runId, Number(index)));
    if (action === "answer") return Response.json(await submitAnswer(runId, body.index, body.text, Date.now(), body.final === true));
    if (action === "finish") return Response.json(await finishRun(runId));
    if (action === "quit") return Response.json(await quitRun(runId));
    return Response.json(await runState(runId));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 409 });
  }
}

const game = () => useGame.getState();
const slots = async () => (await getStore().getRun(game().run!.runId))!.slots;
const answer = async (i: number) => (await getStore().getPrompt((await slots())[i].promptId))!.answers[i].canonical;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout"] });
  vi.setSystemTime(T0);
  resetStore();
  saved.clear();
  calls = [];
  vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
  vi.stubGlobal("fetch", server);
  game().reset();
  await publishNewDive(await firstSeven());
  await game().start();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the run flow", () => {
  it("opens a prompt for answers at once, with 30 seconds on both sides", async () => {
    expect(ANSWER_MS).toBe(30_000);
    expect(game().phase).toBe("answering");
    const [slot] = await slots();
    expect([slot.startedAt, slot.deadline]).toEqual([T0, T0 + 30_000]);
    expect(game().prompt!.deadline).toBe(slot.deadline);
    expect(renderToStaticMarkup(createElement(TitleScreen, { dive: 1, streak: 0, played: 0, onStart: () => {} }))).toContain("30 seconds");

    // still good just before the limit
    await wait(29_900);
    await game().submit(await answer(0));
    expect(game().feedback).toMatchObject({ valid: true });
  });

  it("stays on a result until Next, and starts the next clock only then", async () => {
    await game().submit(await answer(0));
    calls = [];
    await wait(10 * 60_000);
    expect([game().phase, game().prompt!.index, calls]).toEqual(["feedback", 0, []]);
    expect((await slots())[1]).toMatchObject({ status: "pending" });
    expect((await slots())[1].deadline).toBeUndefined();

    await game().advance();
    expect([game().phase, game().prompt!.index]).toEqual(["answering", 1]);
    expect((await slots())[1].deadline).toBe(Date.now() + ANSWER_MS);
  });

  it("stays on the card when time runs out, and waits out the grace period on a quick Next", async () => {
    await wait(ANSWER_MS);
    game().timeUp();
    expect([game().phase, game().feedback!.timeout]).toEqual(["feedback", true]);
    const pressed = game().advance();
    await game().advance(); // a second press does nothing
    await wait(GRACE_MS + 400);
    await pressed;
    expect([game().phase, game().prompt!.index]).toEqual(["answering", 1]);
    expect((await slots())[0]).toMatchObject({ status: "timeout" });
  });

  it("lets an answer sent before the deadline decide the card", async () => {
    await wait(ANSWER_MS - 10);
    const sent = game().submit(await answer(0));
    vi.setSystemTime(T0 + ANSWER_MS + 5);
    game().timeUp();
    await sent;
    expect(game().feedback).toMatchObject({ valid: true });
    expect(game().results).toHaveLength(1);
  });

  it("comes back to the result card after a reload, without starting the next clock", async () => {
    await game().submit(await answer(0));
    const run = saved.get(runKey(game().run!.date))!;
    const { date } = game().run!;
    game().reset();
    saved.set(runKey(date), run);
    useGame.setState({ prompt: null });
    await game().resume(date, 1);
    expect([game().phase, game().prompt!.index, game().results.length]).toEqual(["feedback", 0, 1]);
    expect((await slots())[1].deadline).toBeUndefined();
  });

  /** Answers the first six, pressing Next, and stops with the last prompt open. */
  async function toLast() {
    for (let i = 0; i < 6; i++) {
      await game().submit(await answer(i));
      await game().advance();
    }
  }
  const run = async () => (await getStore().getRun(game().run!.runId))!;
  /** A new page load: the store is empty, only local storage and the server remember. */
  async function reload() {
    const { date } = game().run!;
    const kept = saved.get(runKey(date))!;
    game().reset();
    saved.set(runKey(date), kept);
    useGame.setState({ prompt: null });
    await game().resume(date, 1);
  }

  it("counts the run and streak even if the tab is closed on the last card", async () => {
    await toLast();
    await game().submit(await answer(6));
    await wait(0); // no press of See results
    expect(game().phase).toBe("feedback");
    expect((await run()).finishedAt).toBeDefined();
    expect(await getStore().scoreStats((await run()).date, 1)).toEqual({ count: 1, total: (await run()).totalScore });
    expect(readStreak().current).toBe(1);
    expect(saved.has(resultKey((await run()).date))).toBe(true);
    await expect(submitRating((await run()).id, { rating: 4 })).resolves.toBeTruthy();
  });

  it("counts it the moment the last prompt times out", async () => {
    await toLast();
    await wait(ANSWER_MS);
    game().timeUp();
    await wait(0);
    expect([game().phase, game().feedback!.timeout]).toEqual(["feedback", true]);
    expect((await run()).finishedAt).toBe(Date.now());
    expect(readStreak().current).toBe(1);
  });

  it("finishes on the server even if the answer's reply never reaches the page", async () => {
    await toLast();
    const { id, slots: last } = await run();
    await submitAnswer(id, 6, await answer(6));
    expect((await run()).finishedAt).toBeDefined();
    expect(last).toHaveLength(7);
    expect(readStreak().current).toBe(0);
    await reload(); // the next visit saves what the page missed
    await wait(0);
    expect([game().phase, game().prompt!.index, readStreak().current]).toEqual(["feedback", 6, 1]);
  });

  it("shows the last card again after a reload, until See results", async () => {
    await toLast();
    await game().submit(await answer(6));
    await wait(0);
    const { date } = game().run!;
    expect(onLastCard(date)).toBe(true);
    await reload();
    expect([game().phase, game().prompt!.index, game().results.length]).toEqual(["feedback", 6, 7]);
    calls = [];
    await game().advance();
    expect(game().phase).toBe("done");
    expect(game().summary!.totalScore).toBeGreaterThan(0);
    expect(onLastCard(date)).toBe(false);
    expect(readStreak().current).toBe(1);
  });

  it("can quit from a result card", async () => {
    await game().submit(await answer(0));
    await game().quit();
    expect(game().phase).toBe("idle");
  });
});

describe("what the answer box says", () => {
  it("shakes and asks for an answer when an empty box is sent, without asking the server", async () => {
    calls = [];
    const shake = game().shake;
    await game().submit("   ");
    expect([game().invalidMsg, game().shake, game().phase, calls]).toEqual([EMPTY_TEXT, shake + 1, "answering", []]);
  });

  it("words a second miss on the same prompt differently, and starts again on the next", async () => {
    await game().submit("zzzz not an answer");
    expect(game().invalidMsg).toBe("Not on the list. Try another.");
    await game().submit("qqqq still not one");
    expect(game().invalidMsg).toBe(NO_MATCH_AGAIN);
    await game().submit("wwww nor this");
    expect(game().invalidMsg).toBe(NO_MATCH_AGAIN);

    await game().submit(await answer(0));
    await game().advance();
    await game().submit("zzzz not an answer");
    expect(game().invalidMsg).toBe("Not on the list. Try another.");
  });

  it("says what to do after No, edit, and nothing when a suggestion is just closed", () => {
    const suggestion = { text: "x", options: [{ id: "a", answer: "A" }], at: 0 };
    useGame.setState({ suggestion, invalidMsg: null });
    game().dismissSuggestion(true);
    expect([game().suggestion, game().invalidMsg]).toEqual([null, EDIT_TEXT]);
    useGame.setState({ suggestion, invalidMsg: null });
    game().dismissSuggestion();
    expect([game().suggestion, game().invalidMsg]).toEqual([null, null]);
  });
});

describe("a bad connection", () => {
  const offline = () => vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));

  it("keeps the counted run when a reload can't reach the server, and goes back to it after", async () => {
    await game().submit(await answer(0));
    const { runId, date } = game().run!;
    game().reset(); // the reload
    offline();
    expect(await game().resume(date, 1)).toBe(true);
    expect(game()).toMatchObject({ phase: "error", error: "resume_failed" });
    expect(saved.has(runKey(date))).toBe(true);

    vi.stubGlobal("fetch", server);
    game().reset(); // Try again
    expect(await game().resume(date, 1)).toBe(true);
    expect(game().run).toMatchObject({ runId, counted: true });
    expect(game()).toMatchObject({ phase: "feedback", feedback: { valid: true } });
  });

  it("goes back to the run after the next prompt fails to load", async () => {
    await game().submit(await answer(0));
    const { runId, date } = game().run!;
    offline();
    await game().advance();
    expect(game().phase).toBe("error");
    vi.stubGlobal("fetch", server);
    game().reset();
    await game().resume(date, 1);
    expect(game().run!.runId).toBe(runId);
    await game().advance();
    expect([game().phase, game().prompt!.index]).toEqual(["answering", 1]);
  });

  it("still drops a run the server doesn't know", async () => {
    const { date } = game().run!;
    saved.set(runKey(date), JSON.stringify({ ...game().run, runId: "nope" }));
    game().reset();
    expect(await game().resume(date, 1)).toBe(false);
    expect(saved.has(runKey(date))).toBe(false);
  });
});

describe("a reload during a practice run", () => {
  it("knows the run was started in this tab, not on an earlier visit", async () => {
    const tab = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v) });
    await game().start();
    const { date, counted } = game().run!;
    expect(counted).toBe(false);
    expect(inThisTab(date)).toBe(true);
    tab.clear(); // a new visit
    expect(inThisTab(date)).toBe(false);
  });
});
