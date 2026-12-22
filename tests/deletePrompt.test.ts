import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, POST } from "@/app/api/admin/[...path]/route";
import { finishRun, getReveal, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive, replaceCurrentDive, scheduleDive } from "@/lib/schedule";
import { diveSummary } from "@/lib/stats";
import { getStore, resetStore } from "@/lib/store";
import { firstSeven } from "./helpers";

/** The browser's cookies. */
const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers(),
}));

const call = async (handler: typeof GET, method: string, path: string, body?: unknown) => {
  const res = await handler(new Request(`http://test/api/admin/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }), {
    params: Promise.resolve({ path: path.split("/") }),
  });
  return { status: res.status, data: await res.json() };
};
const remove = (id: string) => call(DELETE, "DELETE", `prompts/${id}`);
const restore = (id: string) => call(POST, "POST", `prompts/${id}/restore`);
const usage = (id: string) => call(GET, "GET", `prompts/${id}/usage`);
const listed = async () => (await call(GET, "GET", "prompts")).data.prompts as { id: string; archivedAt?: number }[];
const pickable = async () => ((await call(GET, "GET", "schedule")).data.approved as { id: string }[]).map((p) => p.id);

/** The approved prompt that isn't in firstSeven (the fixtures have eight). */
const eighth = async () => {
  const seven = await firstSeven();
  return (await getStore().listPrompts()).find((p) => p.status === "approved" && !seven.includes(p.id))!.id;
};
const draft = async () => (await getStore().listPrompts()).find((p) => p.status === "draft")!.id;

/** One counted run through the current dive, every prompt answered with its first answer that scores. */
async function play(playerId = "player-0000001") {
  const start = await startRun({ playerId, ip: "1.1.1.1" });
  let now = Date.now();
  for (let i = 0; i < start.promptCount; i++) {
    const prompt = await getRunPrompt(start.runId, i, now);
    now = prompt.startedAt + 10;
    const slot = (await getStore().getRun(start.runId))!.slots[i];
    for (const a of (await getStore().getPrompt(slot.promptId))!.answers) if ((await submitAnswer(start.runId, i, a.canonical, now)).valid) break;
  }
  await finishRun(start.runId, now);
  return start.runId;
}

beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("ADMIN_PASSWORD", "first-password");
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  resetStore();
  jar.clear();
  await call(POST, "POST", "login", { password: "first-password" });
});

describe("deleting a prompt", () => {
  it("deletes a prompt that was never in a dive, answers and all", async () => {
    await publishNewDive(await firstSeven());
    const id = await draft();
    expect((await usage(id)).data).toMatchObject({ found: true, used: false, dives: 0, blockedBy: null });
    expect(await remove(id)).toMatchObject({ status: 200, data: { ok: true, result: "deleted" } });
    expect(await getStore().getPrompt(id)).toBeUndefined();
    expect((await listed()).some((p) => p.id === id)).toBe(false);
    // and it can't be restored: there's nothing left
    expect((await restore(id)).status).toBe(404);
    expect((await remove(id)).status).toBe(404);
  });

  it("archives a prompt from a past dive, and past results stay the same", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    const runId = await play();
    await publishNewDive([await eighth(), ...seven.slice(1)]); // dive 1 is past now
    const id = seven[0];
    const before = { summary: await finishRun(runId), reveal: await getReveal("1"), stats: await diveSummary("1"), run: await getStore().getRun(runId) };

    expect((await usage(id)).data).toMatchObject({ used: true, dives: 1, blockedBy: null });
    expect(await remove(id)).toMatchObject({ status: 200, data: { result: "archived" } });

    const kept = await getStore().getPrompt(id);
    expect(kept?.archivedAt).toEqual(expect.any(Number));
    expect(kept?.answers.length).toBeGreaterThan(0);
    expect(await finishRun(runId)).toEqual(before.summary);
    expect(await getReveal("1")).toEqual(before.reveal);
    expect(await diveSummary("1")).toEqual(before.stats);
    expect(await getStore().getRun(runId)).toEqual(before.run);

    // out of the builder, and no dive can take it, but the Prompts tab still has it for Show archived
    expect(await pickable()).not.toContain(id);
    await expect(publishNewDive([id, ...seven.slice(1)])).rejects.toThrow(`prompt_archived:${id}`);
    expect((await listed()).find((p) => p.id === id)?.archivedAt).toEqual(kept?.archivedAt);
  });

  it("archives a prompt that was only in a replaced version of the dive", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    await play();
    await replaceCurrentDive([await eighth(), ...seven.slice(1)]);
    expect((await usage(seven[0])).data).toMatchObject({ used: true, dives: 0, blockedBy: null });
    expect((await remove(seven[0])).data.result).toBe("archived");
  });

  it("refuses a prompt in the live dive", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    const res = await remove(seven[2]);
    expect(res).toMatchObject({ status: 409, data: { error: "prompt_in_live_dive:1" } });
    expect((await usage(seven[2])).data.blockedBy).toMatchObject({ puzzleNumber: 1, scheduled: false });
    expect((await getStore().getPrompt(seven[2]))?.archivedAt).toBeUndefined();
  });

  it("refuses a prompt in the scheduled dive", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    const next = await eighth();
    await scheduleDive([next, ...seven.slice(1)], "2035-01-01T10:00", 2);
    expect(await remove(next)).toMatchObject({ status: 409, data: { error: "prompt_in_scheduled_dive:2" } });
    expect((await usage(next)).data.blockedBy).toMatchObject({ puzzleNumber: 2, scheduled: true });
    expect(await getStore().getPrompt(next)).toBeDefined();
  });

  it("restores an archived prompt", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    await publishNewDive([await eighth(), ...seven.slice(1)]);
    await remove(seven[0]);
    expect(await restore(seven[0])).toMatchObject({ status: 200, data: { ok: true } });
    expect((await getStore().getPrompt(seven[0]))?.archivedAt).toBeUndefined();
    expect(await pickable()).toContain(seven[0]);
    // once is enough
    expect(await restore(seven[0])).toMatchObject({ status: 409, data: { error: "not_archived" } });
  });

  it("turns away anyone not signed in as admin", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    await publishNewDive([await eighth(), ...seven.slice(1)]);
    const unused = await draft();
    await remove(seven[0]); // archived while signed in, to try restoring
    jar.clear();
    expect((await remove(unused)).status).toBe(401);
    expect((await usage(unused)).status).toBe(401);
    expect((await restore(seven[0])).status).toBe(401);
    expect(await getStore().getPrompt(unused)).toBeDefined();
    expect((await getStore().getPrompt(seven[0]))?.archivedAt).toEqual(expect.any(Number));
  });
});
