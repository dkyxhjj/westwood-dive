import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as publicStats } from "@/app/api/stats/public/route";
import { GET as adminGet, POST as adminPost } from "@/app/api/admin/[...path]/route";
import { finalizeDive, finishRun, getRunPrompt, runState, startRun, submitAnswer } from "@/lib/game";
import { submitReport } from "@/lib/reports";
import { publishNewDive, replaceCurrentDive } from "@/lib/schedule";
import { firstSeven } from "./helpers";
import { getStore, resetStore } from "@/lib/store";

const session = vi.hoisted(() => ({ admin: true }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => (session.admin ? { value: makeAdminSession() } : undefined) };
  },
}));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const DAY = "dive-1"; // the first dive published

beforeEach(async () => {
  session.admin = true;
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
  resetStore();
  await publishNewDive(await firstSeven());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

const total = async () => (await getStore().getRunTotals(["all"])).all;
const start = (playerId = "p1") => startRun({ playerId, ip: "1.1.1.1", now: T0 });
const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const get = async (section: string) => {
  const res = await adminGet(new Request("http://test"), ctx(section));
  return { status: res.status, body: await res.json() };
};
const post = async (path: string[], body: object) => {
  const res = await adminPost(new Request("http://test", { method: "POST", body: JSON.stringify(body) }), ctx(...path));
  return { status: res.status, body: await res.json() };
};

/** Lets every prompt run out, stopping after `upTo` prompts have been opened. */
async function timeOut(runId: string, upTo = 7) {
  let now = T0;
  for (let i = 0; i < upTo; i++) now = (await getRunPrompt(runId, i, now)).deadline + 5_000;
  return now;
}

describe("run counter", () => {
  it("counts a finished run once, however often it is asked about", async () => {
    const { runId } = await start();
    const now = await timeOut(runId);
    await runState(runId, now);
    await finishRun(runId, now);
    await finishRun(runId, now);
    expect(await total()).toBe(1);
    expect((await get("stats")).body).toEqual({ total: 1, dive: 1 });
    expect((await get("schedule")).body.published[0].runs).toBe(1);
  });

  it("counts practice runs, and a timeout on the last prompt", async () => {
    for (const player of ["p1", "p1"]) {
      const { runId } = await start(player);
      const last = await timeOut(runId);
      await submitAnswer(runId, 6, "too late", last); // no finish call
    }
    expect(await total()).toBe(2);
  });

  it("picks up a run abandoned on its last prompt, when the dive is closed", async () => {
    const { runId } = await start();
    const now = await timeOut(runId);
    expect(await total()).toBe(0);
    await finalizeDive(DAY, now);
    await finalizeDive(DAY, now);
    expect(await total()).toBe(1);
  });

  it("leaves out unfinished runs, including ones on a replaced version", async () => {
    const early = await start("p1");
    await timeOut(early.runId, 3);
    const onLast = await start("p2");
    const now = await timeOut(onLast.runId);
    await finalizeDive(DAY, T0);
    expect(await total()).toBe(0);
    await replaceCurrentDive(await firstSeven());
    await finalizeDive(DAY, now);
    await expect(finishRun(onLast.runId, now)).rejects.toThrow("dive_replaced");
    expect(await total()).toBe(0);
  });

  it("is admin-only", async () => {
    session.admin = false;
    expect((await get("stats")).status).toBe(401);
  });

  it("shows on the home page unless SHOW_RUN_COUNT is false", async () => {
    const home = async () => (await (await publicStats()).json()).total;
    expect(await home()).toBe(0);
    await getStore().countFinishedRun("x", DAY);
    expect(await home()).toBe(1);
    vi.stubEnv("SHOW_RUN_COUNT", "false");
    expect(await home()).toBeNull();
  });
});

describe("adding an answer while editing the prompt", () => {
  const prompt = async () => (await getStore().listPrompts())[0];
  const add = async (body: object) => post(["prompts", (await prompt()).id, "answers"], body);

  it("saves the wording, category and answer together", async () => {
    const id = (await prompt()).id;
    const res = await add({ text: "  Better wording ", category: "places", name: "Zzyzx Hall", aliases: ["The Zed"], tier: "Epic" });
    expect(res.status).toBe(200);
    const p = (await getStore().getPrompt(id))!;
    expect([p.text, p.category]).toEqual(["Better wording", "places"]);
    expect(p.answers.at(-1)).toMatchObject({ canonical: "Zzyzx Hall", tier: "Epic", aliases: [{ text: "The Zed" }] });
  });

  it("changes nothing when either part is refused", async () => {
    const before = structuredClone(await prompt());
    const taken = before.answers[0].canonical;
    const [, other] = await getStore().listPrompts();
    for (const [body, error] of [
      [{ text: "New words", name: taken }, /^already_matches:/],
      [{ text: "New words", name: "Zzyzx Hall", aliases: [taken] }, /^alias_belongs_to:/],
      [{ text: "New words", name: "Zzyzx Hall", tier: "mythic" }, /^bad_tier$/],
      [{ text: other.text, name: "Zzyzx Hall" }, /^duplicate_prompt_text$/],
      [{ text: " ", name: "Zzyzx Hall" }, /^empty_prompt_text$/],
    ] as const) {
      expect((await add(body)).body.error).toMatch(error);
    }
    expect(await prompt()).toEqual(before);
  });

  it("asks first when players have seen the old wording in today's dive", async () => {
    const dive = (await getStore().getDaily(DAY))!;
    const id = dive.promptIds[0];
    const send = (extra: object) => post(["prompts", id, "answers"], { text: "New words", name: "Zzyzx Hall", ...extra });
    await start();
    expect(await send({})).toEqual({ status: 409, body: { error: "wording_seen" } });
    expect((await getStore().getPrompt(id))!.text).not.toBe("New words");
    // the answer alone needs no warning
    expect((await post(["prompts", id, "answers"], { text: (await getStore().getPrompt(id))!.text, name: "Qwop Hall" })).status).toBe(200);
    expect((await send({ confirmed: true })).status).toBe(200);
    expect((await getRunPrompt((await start("p2")).runId, 0, T0)).text).toBe("New words");
  });

  it("works from a report too", async () => {
    const { runId } = await start();
    await finishRun(runId, await timeOut(runId));
    const promptId = (await getStore().getRun(runId))!.slots[0].promptId;
    await submitReport(runId, { type: "alias", promptId, typed: "Zzz place", suggested: "Zzyzx Hall" }, T0);
    const [r] = await getStore().listReports();
    const act = (extra: object) => post(["reports"], { id: r.id, action: "new-answer", name: "Zzyzx Hall", tier: "Rare", text: "New words", ...extra });
    expect((await act({})).body).toEqual({ error: "wording_seen" });
    expect((await getStore().listReports())[0].status).toBe("open");
    expect((await act({ confirmed: true })).status).toBe(200);
    expect((await getStore().getPrompt(promptId))!.text).toBe("New words");
  });
});
