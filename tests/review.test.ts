import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as adminGet, POST as adminPost } from "@/app/api/admin/[...path]/route";
import { getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import { firstSeven } from "./helpers";

const session = vi.hoisted(() => ({ admin: true }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => (session.admin ? { value: makeAdminSession() } : undefined) };
  },
}));

const db = new PGlite();
const query: Query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
const T0 = Date.parse("2026-12-18T20:00:00Z");

beforeAll(async () => void (await db.waitReady));

const get = async (search = "") => (await adminGet(new Request(`http://test/?${search}`), { params: Promise.resolve({ path: ["review"] }) })).json();
const post = async (body: object) => (await adminPost(new Request("http://test", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ path: ["review"] }) })).status;
const examples = (q: { items: { example: string }[] }) => q.items.map((i) => i.example);

/** One player typing these, in order, at the first prompt of the current dive. */
async function type(playerId: string, ...inputs: string[]) {
  const { runId } = await startRun({ playerId, ip: "1.1.1.1", now: T0 });
  const { previewEndsAt } = await getRunPrompt(runId, 0, T0);
  for (const [i, text] of inputs.entries()) expect((await submitAnswer(runId, 0, text, previewEndsAt + 10 + i)).valid).toBe(false);
}

describe.each([
  ["memory", () => new LocalStore(null)],
  ["postgres", () => new PgStore(query)],
])("review queue, %s store", (_name, make) => {
  beforeEach(async () => {
    const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
    for (const r of rows) await db.query(`drop table ${r.tablename}`);
    session.admin = true;
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    vi.stubEnv("ADMIN_PASSWORD", "test-password");
    resetStore(make());
    await publishNewDive(await firstSeven());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    resetStore();
  });

  it("merges spellings that normalize the same, and hides one-offs until asked", async () => {
    await type("p1", "Zorble Hut", "zorble-hut");
    await type("p2", "zorble hut!");
    await type("p3", "Zorble Hut");
    await type("p4", "Quimby Den");
    const q = await get();
    expect(q.items).toMatchObject([{ example: "Zorble Hut", players: 3, lastAt: expect.any(Number) }]);
    expect([q.hidden, q.counts.open]).toEqual([1, 2]);
    expect(examples(await get("all=1"))).toEqual(["Zorble Hut", "Quimby Den"]);
  });

  it("routes junk to Filtered", async () => {
    await type("p1", "ab", "Bcdfg", "heyyyy", "12345", "Plonk", "Plonk", "Plonk", "Plonk", "Mivvy", "Mivvy", "Mivvy");
    const filtered = await get("view=filtered");
    expect(Object.fromEntries(filtered.items.map((i: { example: string; reason: string }) => [i.example, i.reason]))).toEqual({
      ab: "Under 3 characters",
      Bcdfg: "No vowels",
      heyyyy: "One character repeated",
      "12345": "No letters",
      Plonk: "Typed more than 3 times in a run",
    });
    expect(examples(await get("all=1"))).toEqual(["Mivvy"]);
    expect(filtered.counts).toEqual({ open: 1, filtered: 5, archived: 0, dismissed: 0 });
  });

  it("drops an input once it matches an answer or alias", async () => {
    await type("p1", "Zorble Hut");
    const prompt = (await getStore().getPrompt((await getStore().listDailies())[0].promptIds[0]))!;
    await getStore().savePrompt({ ...prompt, answers: prompt.answers.map((a, i) => (i ? a : { ...a, aliases: [...a.aliases, { text: "zorble-hut", kind: "alias" as const }] })) });
    expect((await get("all=1")).counts.open).toBe(0);
  });

  it("archives older dives' items when a new one is published, and restores them", async () => {
    await type("p1", "Zorble Hut");
    vi.setSystemTime(T0 + 1000);
    await publishNewDive(await firstSeven());
    expect((await get("all=1")).counts).toEqual({ open: 0, filtered: 0, archived: 1, dismissed: 0 });
    const [item] = (await get("view=archived")).items;
    expect(item).toMatchObject({ example: "Zorble Hut", puzzleNumber: 1 });
    expect(await post({ action: "restore", ids: [item.id] })).toBe(200);
    expect(examples(await get("dive=1&all=1"))).toEqual(["Zorble Hut"]);
    expect((await get()).counts.archived).toBe(0);
    // the next dive archives it again
    vi.setSystemTime(T0 + 2000);
    await publishNewDive(await firstSeven());
    expect((await get()).counts.archived).toBe(1);
  });

  it("keeps a dismissed input away on later dives until undone", async () => {
    await type("p1", "Zorble Hut");
    await type("p2", "Quimby Den");
    const [first] = (await get("all=1")).items.filter((i: { example: string }) => i.example === "Zorble Hut");
    expect(await post({ action: "dismiss", ids: [first.id] })).toBe(200);
    expect(await post({ action: "dismiss-one-offs", dive: 1 })).toBe(200);
    expect((await get()).counts).toEqual({ open: 0, filtered: 0, archived: 0, dismissed: 2 });

    await publishNewDive(await firstSeven());
    await type("p3", "zorble hut");
    const q = await get("view=dismissed");
    expect(q.counts).toEqual({ open: 0, filtered: 0, archived: 0, dismissed: 2 });
    const key = q.dismissed.find((d: { example: string }) => d.example === "Zorble Hut").key;
    expect(await post({ action: "undo", key })).toBe(200);
    expect((await get("all=1")).counts).toMatchObject({ open: 1, archived: 1, dismissed: 1 });
  });

  it("dismisses an input on every prompt", async () => {
    await type("p1", "Zorble Hut");
    const [item] = (await get("all=1")).items;
    expect(await post({ action: "dismiss-everywhere", id: item.id })).toBe(200);
    const promptId = (await getStore().listDailies())[0].promptIds[1];
    const { runId } = await startRun({ playerId: "p2", ip: "1.1.1.1", now: T0 });
    let now = (await getRunPrompt(runId, 0, T0)).deadline + 5000;
    now = (await getRunPrompt(runId, 1, now)).previewEndsAt + 10;
    await submitAnswer(runId, 1, "Zorble Hut", now);
    expect((await getStore().listRejected()).some((r) => r.promptId === promptId)).toBe(true);
    expect((await get("view=dismissed")).dismissed).toMatchObject([{ example: "Zorble Hut", promptText: null }]);
    expect((await get("all=1")).counts.open).toBe(0);
  });

  it("is admin-only", async () => {
    session.admin = false;
    expect(await get()).toEqual({ error: "unauthorized" });
    expect(await post({ action: "undo", key: "x" })).toBe(401);
  });
});
