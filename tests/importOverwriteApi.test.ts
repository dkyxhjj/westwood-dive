import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/[...path]/route";
import { finishRun, getReveal, getRunPrompt, goLive, startRun, submitAnswer } from "@/lib/game";
import { importText } from "@/lib/importOverwrite";
import { publishNewDive, scheduleDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { pacificInput } from "@/lib/time";
import { activeAnswers, type Prompt } from "@/lib/types";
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
  const raw = await res.text();
  return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? JSON.parse(raw) : raw };
};
const importCall = (body: Record<string, unknown>) => call(POST, "POST", "import", body);

const prompt = async (id: string) => (await getStore().getPrompt(id))!;
const eighth = async () => {
  const seven = await firstSeven();
  return (await getStore().listPrompts()).find((p) => p.status === "approved" && !seven.includes(p.id))!.id;
};

/** The prompt's own file with one answer added and, unless kept, its last answer left out. */
function edited(p: Prompt, { add = "Brand New Answer", drop = true } = {}) {
  const lines = importText(p).trimEnd().split("\n");
  if (drop) lines.pop();
  return [...lines, `${add},,rare`].join("\n");
}

/** Previews, then saves with the stamp the preview gave. */
async function overwrite(id: string, text: string, extra: Record<string, unknown> = {}) {
  const preview = await importCall({ text, overwrite: id, ...extra });
  expect(preview.status).toBe(200);
  return importCall({ text, overwrite: id, save: true, stamp: preview.data.existing.stamp, ...extra });
}

/** One counted run through the current dive, every prompt answered with its first answer that scores. */
async function play(playerId = "player-0000001") {
  const start = await startRun({ playerId, ip: "1.1.1.1" });
  let now = Date.now();
  for (let i = 0; i < start.promptCount; i++) {
    const p = await getRunPrompt(start.runId, i, now);
    now = p.startedAt + 10;
    const slot = (await getStore().getRun(start.runId))!.slots[i];
    for (const a of activeAnswers(await prompt(slot.promptId))) if ((await submitAnswer(start.runId, i, a.canonical, now)).valid) break;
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

describe("import, new prompts", () => {
  it("saves a new prompt as a draft, as before", async () => {
    const text = "Name a dining hall\ndining\nDe Neve,,common\nEpicuria,Epic,rare";
    const preview = await importCall({ text });
    expect(preview.data).toMatchObject({ problems: [], text: "Name a dining hall" });
    expect(preview.data.existing).toBeUndefined();
    expect(preview.data.choices.length).toBeGreaterThan(0);
    const r = await importCall({ text, save: true });
    expect(r.status).toBe(200);
    expect(await prompt(r.data.id)).toMatchObject({ status: "draft", text: "Name a dining hall" });
  });

  it("still refuses a plain save of wording that exists", async () => {
    const p = await prompt(await eighth());
    const before = structuredClone(p);
    const r = await importCall({ text: edited(p), save: true });
    expect(r).toMatchObject({ status: 400, data: { error: "has_problems" } });
    expect(r.data.problems[0].message).toMatch(/already exists/);
    expect(await prompt(p.id)).toEqual(before);
  });
});

describe("import, overwriting", () => {
  it("previews an existing prompt: what it is, where it's used, and both ways of combining", async () => {
    const id = await eighth();
    const p = await prompt(id);
    const r = await importCall({ text: edited(p) });
    expect(r.data.problems).toEqual([]);
    expect(r.data.existing).toMatchObject({ id, found: "text", status: "approved", answers: activeAnswers(p).length, live: null, scheduled: null });
    expect(r.data.existing.stamp).toMatch(/^[0-9a-f]{32}$/);
    const last = activeAnswers(p).at(-1)!.canonical;
    expect(r.data.plans.keep.changes.answersNotInFile).toEqual([{ name: last, kept: true }]);
    expect(r.data.plans.exact.changes.answersNotInFile).toEqual([{ name: last, kept: false }]);
    expect(r.data.plans.keep.changes.added).toEqual([{ name: "Brand New Answer", restored: false }]);
    // the download is that same file format, the prompt as it is now
    const file = await call(GET, "GET", `prompts/${id}/import-text`);
    expect(file.data).toBe(importText(p));
  });

  it("overwrites a prompt in the scheduled dive without touching the dive, and players get the new list once it's live", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    const id = await eighth();
    const promptIds = [id, ...seven.slice(1)];
    await scheduleDive(promptIds, pacificInput(Date.now() + 3_600_000));
    const scheduled = structuredClone(await getStore().getScheduled());
    const old = await prompt(id);
    const gone = activeAnswers(old).at(-1)!;

    const preview = await importCall({ text: edited(old), overwrite: id });
    expect(preview.data.existing.scheduled).toBe(2);
    expect(preview.data.blockers).toEqual([]);
    const r = await importCall({ text: edited(old), overwrite: id, keep: false, save: true, stamp: preview.data.existing.stamp });
    expect(r).toMatchObject({ status: 200, data: { ok: true, id, overwritten: true } });
    expect(await getStore().getScheduled()).toEqual(scheduled);
    const now = await prompt(id);
    expect(now).toMatchObject({ id, status: "approved", fillers: old.fillers });
    expect(now.position).toBe(old.position);
    expect(activeAnswers(now).some((a) => a.canonical === "Brand New Answer")).toBe(true);

    await goLive(Date.now() + 2 * 3_600_000);
    const start = await startRun({ playerId: "player-0000009", ip: "1.1.1.1", now: Date.now() + 2 * 3_600_000 });
    expect(start.puzzleNumber).toBe(2);
    const t = (await getRunPrompt(start.runId, 0, Date.now() + 2 * 3_600_000)).startedAt + 10;
    expect(await submitAnswer(start.runId, 0, gone.canonical, t)).toMatchObject({ valid: false });
    expect(await submitAnswer(start.runId, 0, "Brand New Answer", t)).toMatchObject({ valid: true, tier: "Rare" });
  });

  it("overwrites a prompt the file words differently, picked by id, and takes the file's wording", async () => {
    const id = await eighth();
    const old = await prompt(id);
    const text = edited(old).replace(old.text, `${old.text} (picked)`);
    const preview = await importCall({ text });
    expect(preview.data.existing).toBeUndefined();
    const r = await overwrite(id, text);
    expect(r.status).toBe(200);
    expect((await prompt(id)).text).toBe(`${old.text} (picked)`);
  });

  it("refuses wording that belongs to a third prompt", async () => {
    const [a, b] = await firstSeven();
    const other = await prompt(b);
    const text = edited(await prompt(a)).replace((await prompt(a)).text, other.text);
    const preview = await importCall({ text, overwrite: a });
    expect(preview.data.blockers[0]).toMatch(/belongs to another prompt/);
    const before = await prompt(a);
    const r = await importCall({ text, overwrite: a, save: true, stamp: preview.data.existing.stamp });
    expect(r).toMatchObject({ status: 409, data: { error: "duplicate_prompt_text" } });
    expect(await prompt(a)).toEqual(before);
  });

  it("refuses a prompt in the live dive, even one whose scheduled time has come", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    const before = structuredClone(await prompt(seven[0]));
    const preview = await importCall({ text: edited(before), overwrite: seven[0] });
    expect(preview.data.existing.live).toBe(1);
    expect(preview.data.blockers[0]).toMatch(/live Dive #1/);
    const r = await importCall({ text: edited(before), overwrite: seven[0], save: true, stamp: preview.data.existing.stamp });
    expect(r).toMatchObject({ status: 409, data: { error: "overwrite_in_live_dive:1" } });
    expect(await prompt(seven[0])).toEqual(before);

    // scheduled, then due: the import makes it live first, so it's refused too
    const id = await eighth();
    await getStore().addScheduled({ puzzleNumber: 2, at: Date.now() - 1, promptIds: [id, ...seven.slice(1)] });
    const text = edited(await prompt(id));
    const duePreview = await importCall({ text, overwrite: id });
    expect(duePreview.data.existing).toMatchObject({ live: 2, scheduled: null });
    const due = structuredClone(await prompt(id));
    expect(await importCall({ text, overwrite: id, save: true, stamp: duePreview.data.existing.stamp })).toMatchObject({ status: 409, data: { error: "overwrite_in_live_dive:2" } });
    expect(await prompt(id)).toEqual(due);
  });

  it("refuses an archived prompt", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    await publishNewDive([await eighth(), ...seven.slice(1)]);
    await getStore().removePrompt(seven[0], Date.now());
    const before = structuredClone(await prompt(seven[0]));
    expect(before.archivedAt).toBeDefined();
    const preview = await importCall({ text: edited(before), overwrite: seven[0] });
    expect(preview.data.blockers).toContain("This prompt is archived. Restore it on the Prompts tab first.");
    const r = await importCall({ text: edited(before), overwrite: seven[0], save: true, stamp: preview.data.existing.stamp });
    expect(r).toMatchObject({ status: 409, data: { error: "overwrite_archived" } });
    expect(await prompt(seven[0])).toEqual(before);
  });

  it("refuses a save if the prompt changed since the preview", async () => {
    const id = await eighth();
    const old = await prompt(id);
    const preview = await importCall({ text: edited(old), overwrite: id });
    // an alias added in another tab
    const a = activeAnswers(old)[0];
    await call(POST, "POST", `prompts/${id}/aliases`, { answerId: a.id, alias: "Another Tab Alias" });
    const changed = structuredClone(await prompt(id));
    expect(changed).not.toEqual(old);
    const r = await importCall({ text: edited(old), overwrite: id, save: true, stamp: preview.data.existing.stamp });
    expect(r).toMatchObject({ status: 409, data: { error: "prompt_changed" } });
    expect(await prompt(id)).toEqual(changed);
  });

  it("refuses to leave an approved prompt with too few answers", async () => {
    const id = await eighth();
    const old = structuredClone(await prompt(id));
    const lines = importText(old).split("\n");
    const text = lines.slice(0, lines.indexOf("canonical,aliases,tier") + 3).join("\n");
    const preview = await importCall({ text, overwrite: id });
    expect(preview.data.plans.exact.problems[0]).toMatch(/approved prompt needs/);
    expect(preview.data.plans.keep.problems).toEqual([]);
    const r = await importCall({ text, overwrite: id, keep: false, save: true, stamp: preview.data.existing.stamp });
    expect(r).toMatchObject({ status: 400, data: { error: "overwrite_too_few", count: 2 } });
    expect(await prompt(id)).toEqual(old);
  });

  it("never changes a past dive's saved scores or the names its reveal shows", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    const runId = await play();
    await publishNewDive([await eighth(), ...seven.slice(1)]);
    const scores = (await getStore().getRun(runId))!.slots.map((s) => [s.answerId, s.tier, s.points]);
    const reveal = await getReveal("1");

    // drop the answer that scored on the first prompt, box unticked: it's hidden, not removed
    const id = seven[0];
    const old = await prompt(id);
    const scored = (await getStore().getRun(runId))!.slots[0].answerId!;
    const name = old.answers.find((a) => a.id === scored)!.canonical;
    const lines = importText(old).trimEnd().split("\n").filter((l) => !l.startsWith(`${name},`) && !l.startsWith(`"${name}`));
    const r = await overwrite(id, [...lines, "Brand New Answer,,rare"].join("\n"), { keep: false });
    expect(r.status).toBe(200);
    expect((await prompt(id)).answers.find((a) => a.id === scored)).toMatchObject({ hidden: true });

    expect((await getStore().getRun(runId))!.slots.map((s) => [s.answerId, s.tier, s.points])).toEqual(scores);
    const after = await getReveal("1");
    expect(after.prompts.map((p) => [p.top, p.rarest])).toEqual(reveal.prompts.map((p) => [p.top, p.rarest]));
  });
});
