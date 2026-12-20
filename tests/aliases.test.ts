import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/[...path]/route";
import { getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { errorMessage } from "@/lib/errorMessages";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import type { Answer } from "@/lib/types";
import { firstSeven } from "./helpers";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }) };
  },
}));

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
const T0 = Date.parse("2026-12-18T20:00:00Z");

beforeAll(async () => void (await db.waitReady));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

async function call(handler: typeof POST, path: string[], body?: object) {
  const req = new Request("http://test", { method: "POST", body: body && JSON.stringify(body) });
  const res = await handler(req, { params: Promise.resolve({ path }) });
  return { status: res.status, body: await res.json() };
}
const addInPrompts = (answerId: string, alias: string) => call(POST, ["prompts", "halls", "aliases"], { answerId, alias });
/** The prompt as the admin's Prompts tab gets it after reloading. */
const listed = async (answerId: string) => {
  const { body } = await call(GET, ["prompts"]);
  const answers: Answer[] = body.prompts.find((p: { id: string }) => p.id === "halls").answers;
  return answers.find((a) => a.id === answerId)!.aliases.map((a) => a.text);
};
/** A player types `text` on the dive's first prompt; returns the answer it was taken as. */
async function play(text: string, playerId: string) {
  const { runId } = await startRun({ playerId, ip: playerId, now: Date.now() });
  const p = await getRunPrompt(runId, 0, Date.now());
  let res = await submitAnswer(runId, 0, text, p.previewEndsAt + 10);
  // an alias is offered first; take it
  if ("status" in res) res = await submitAnswer(runId, 0, res.options[0].answer, p.previewEndsAt + 20);
  return { runId, matched: res.valid ? res.answer : null };
}

describe.each([
  ["memory", () => new LocalStore(null)],
  ["postgres", () => new PgStore(query)],
])("adding aliases, %s store", (_name, make) => {
  beforeEach(async () => {
    const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
    for (const r of rows) await db.query(`drop table ${r.tablename}`);
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    vi.stubEnv("ADMIN_PASSWORD", "test-password");
    resetStore(make());
    const [seed] = await getStore().listPrompts();
    const names = ["Royce Hall", "Powell Library", "Kerckhoff Patio", "Janss Terrace", "Sculpture Garden"];
    const answers: Answer[] = names.map((canonical, i) => ({ id: `a${i}`, canonical, aliases: [], prior: 1, tier: "Rare" }));
    await getStore().savePrompt({ ...seed, id: "halls", text: "Name a campus building", status: "approved", completeSet: true, fillers: ["hall", "library"], answers });
    await publishNewDive(["halls", ...(await firstSeven()).filter((id) => id !== "halls")].slice(0, 7));
  });

  it("saves text the game already reads as that answer", async () => {
    expect((await play("Royce", "p1")).matched).toBe("Royce Hall"); // filler stripping
    expect((await addInPrompts("a0", " Royce ")).body).toEqual({ ok: true });
    expect(await listed("a0")).toEqual(["Royce"]);
  });

  it("says so when the exact text is already listed", async () => {
    await addInPrompts("a0", "Royce");
    for (const text of ["Royce", "Royce Hall"]) {
      const res = await addInPrompts("a0", text);
      expect(res).toEqual({ status: 409, body: { error: "alias_adds_nothing:Royce Hall" } });
      expect(errorMessage(res.body)).toBe("That already matches Royce Hall.");
    }
    expect(await listed("a0")).toEqual(["Royce"]);
  });

  it("refuses another answer's alias, short text and unknown answers, with readable messages", async () => {
    const taken = await addInPrompts("a0", "powell");
    expect(taken.status).toBe(409);
    expect(errorMessage(taken.body)).toBe('That alias already belongs to "Powell Library".');
    expect(errorMessage((await addInPrompts("a0", "x")).body)).toBe("An alias needs at least 2 characters.");
    expect((await addInPrompts("nope", "Quimby")).status).toBe(404);
    expect(await listed("a0")).toEqual([]);
  });

  it("saves from the Prompts tab, and the alias then matches in the game", async () => {
    expect((await play("Quimby", "p1")).matched).toBeNull();
    await addInPrompts("a0", "Quimby");
    expect(await listed("a0")).toEqual(["Quimby"]);
    expect((await getStore().getPrompt("halls"))!.answers[0].aliases).toEqual([{ text: "Quimby", kind: "alias" }]);
    expect((await play("Quimby", "p2")).matched).toBe("Royce Hall");
  });

  it("saves from the Review tab", async () => {
    await play("Zorbleville", "p1");
    const [item] = await getStore().listUnmatched();
    expect((await call(POST, ["review"], { action: "alias", id: item.id, answerId: "a1" })).body).toEqual({ ok: true });
    expect(await listed("a1")).toEqual(["Zorbleville"]);
    expect((await play("Zorbleville", "p2")).matched).toBe("Powell Library");
    // a screen that hadn't reloaded: nothing left to add, and it says so
    expect((await call(POST, ["review"], { action: "alias", id: item.id, answerId: "a1" })).body.notice).toBe("alias_adds_nothing:Powell Library");
  });

  it("saves from the Reports tab, and says when there was nothing to add", async () => {
    const report = async (id: string) => {
      await getStore().addReport({ id, puzzleNumber: 1, runId: id, playerId: id, promptId: "halls", typed: "Snargle", suggested: "Kerckhoff Patio", note: "", createdAt: T0, status: "open" });
      return id;
    };
    const first = await report("early");
    expect((await call(POST, ["reports"], { action: "alias", id: first, answerId: "a2" })).body).toEqual({ ok: true });
    expect(await listed("a2")).toEqual(["Snargle"]);
    expect((await play("Snargle", "p2")).matched).toBe("Kerckhoff Patio");

    // a report still open when the alias was added some other way is closed, with a message
    await report("late");
    expect((await call(POST, ["reports"], { action: "alias", id: "late", answerId: "a2" })).body.notice).toBe("alias_adds_nothing:Kerckhoff Patio");
    expect((await getStore().listReports()).filter((r) => r.status === "open")).toEqual([]);
  });
});
