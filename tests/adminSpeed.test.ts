import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/[...path]/route";
import { bankShelf } from "@/lib/diveDraft";
import { getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { reviewQueue } from "@/lib/review";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { PgStore, type Query } from "@/lib/store/postgres";
import { firstSeven, freshSeven } from "./helpers";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }) };
  },
}));

const db = new PGlite();
let sent: Record<string, unknown>[][] = [];
const query: Query = async (text, params) => {
  const { rows } = await db.query<Record<string, unknown>>(text, params);
  sent.push(rows);
  return rows;
};
const T0 = Date.parse("2026-12-18T20:00:00Z");
beforeAll(async () => void (await db.waitReady));

async function setUp(store: LocalStore | PgStore) {
  const { rows } = await db.query<{ tablename: string }>(`select tablename from pg_tables where tablename like 'wd\\_%'`);
  for (const r of rows) await db.query(`drop table ${r.tablename}`);
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
  resetStore(store);
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

describe.each([
  ["memory", () => new LocalStore(null)],
  ["postgres", () => new PgStore(query)],
])("what the admin tabs read, %s store", (_name, make) => {
  beforeEach(() => setUp(make()));

  it("lists prompts without answers, counting only the ones that aren't hidden", async () => {
    const store = getStore();
    const [a, b] = await store.listPrompts();
    await store.savePrompt({ ...a, completeSet: true, answers: a.answers.map((x, i) => (i ? x : { ...x, hidden: true })) });
    await store.savePrompt({ ...b, archivedAt: T0 });
    const heads = new Map((await store.listPromptHeads()).map((p) => [p.id, p]));
    expect(heads.size).toBe((await store.listPrompts()).length);
    expect(heads.get(a.id)).toMatchObject({ text: a.text, category: a.category, status: a.status, completeSet: true, answers: a.answers.length - 1 });
    expect(heads.get(b.id)).toMatchObject({ archivedAt: T0, answers: b.answers.length });
    expect(heads.get(a.id)).not.toHaveProperty("fillers");
  });

  it("counts a dive version's players once each", async () => {
    await publishNewDive(await firstSeven());
    for (const playerId of ["p1", "p1", "p2"]) await startRun({ playerId, ip: "1.1.1.1", now: T0 });
    expect(await getStore().countPlayers("dive-1", 1)).toBe(2);
    expect(await getStore().countPlayers("dive-1", 2)).toBe(0);
  });

  it("gives the accepted inputs of the runs asked for", async () => {
    await publishNewDive(await firstSeven());
    const { runId } = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
    const other = await startRun({ playerId: "p2", ip: "1.1.1.1", now: T0 });
    const { startedAt } = await getRunPrompt(runId, 0, T0);
    const { promptId } = (await getStore().getRun(runId))!.slots[0];
    const name = (await getStore().getPrompt(promptId))!.answers[0].canonical;
    await submitAnswer(runId, 0, "Zorble Hut", startedAt + 1);
    await submitAnswer(runId, 0, name, startedAt + 2);
    expect(await getStore().acceptedInputs([runId, other.runId])).toEqual([{ runId, promptId, rawText: name }]);
    expect(await getStore().acceptedInputs([other.runId])).toEqual([]);
    expect(await getStore().acceptedInputs([])).toEqual([]);
  });

  it("drops a guess from Review as soon as an alias takes it", async () => {
    await publishNewDive(await firstSeven());
    const { runId } = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
    const { startedAt } = await getRunPrompt(runId, 0, T0);
    await submitAnswer(runId, 0, "Zorble Hut", startedAt + 1);
    const before = await reviewQueue({ all: true });
    expect(before.items.map((i) => i.example)).toEqual(["Zorble Hut"]);
    const { promptId } = before.items[0];
    expect(Object.keys(before.answers[promptId][0])).toEqual(["id", "canonical"]);
    const p = (await getStore().getPrompt(promptId))!;
    await getStore().savePrompt({ ...p, answers: p.answers.map((a, i) => (i ? a : { ...a, aliases: [...a.aliases, { text: "Zorble Hut", kind: "alias" as const }] })) });
    expect((await reviewQueue({ all: true })).items).toEqual([]);
  });

  it("sends the live dive's players only, and which prompts are unused", async () => {
    await publishNewDive(await firstSeven());
    await publishNewDive(await freshSeven());
    await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
    const s = await (await GET(new Request("http://test"), { params: Promise.resolve({ path: ["schedule"] }) })).json();
    expect(s.published.map((d: { players?: number }) => d.players)).toEqual([undefined, 1]);
    const used = new Set(s.published.flatMap((d: { promptIds: string[] }) => d.promptIds));
    for (const p of s.approved) expect(bankShelf(p)).toBe(used.has(p.id) ? "used" : "new");
  });
});

describe("prompts read again from Postgres", () => {
  beforeEach(() => setUp(new PgStore(query)));

  it("sends only what changed, whoever changed it", async () => {
    const store = getStore();
    const first = await store.listPrompts();
    const other = new PgStore(query); // another server
    await other.savePrompt({ ...first[0], text: "Changed elsewhere" });
    await other.savePrompt({ ...first[1], id: "added", text: "Added elsewhere" });
    await other.removePrompt(first[2].id, T0);
    sent = [];
    const again = await store.listPrompts();
    expect(sent.at(-1)!.filter((r) => r.data).map((r) => r.id).sort()).toEqual([first[0].id, "added"].sort());
    expect(again).toEqual(await new PgStore(query).listPrompts());
    expect(again.find((p) => p.id === first[0].id)!.text).toBe("Changed elsewhere");
    expect(again.some((p) => p.id === first[2].id)).toBe(false);
  });

  it("reads right when several requests ask at once", async () => {
    const store = getStore();
    const all = await Promise.all([store.listPrompts(), store.listPrompts(), store.listPrompts()]);
    expect(all[1]).toEqual(all[0]);
    expect(all[2]).toEqual(all[0]);
  });
});
