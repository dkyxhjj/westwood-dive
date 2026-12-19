import { beforeEach, describe, expect, it } from "vitest";
import { finishRun, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { getMatcher } from "@/lib/matcher";
import { openReports, reportForm, resolveReport, submitReport } from "@/lib/reports";
import { getStore, resetStore } from "@/lib/store";

const T0 = Date.parse("2026-12-18T20:00:00Z");
const PROMPTS = ["campus-building", "big-ten"];

/** A run over two prompts: a rejected input on the second, then an accepted one on each. */
async function play(playerId: string, finish = true) {
  const store = getStore();
  await store.saveDaily({ date: "2026-12-18", puzzleNumber: 1, promptIds: PROMPTS, publishedAt: T0, auto: false });
  const { runId } = await startRun({ playerId, ip: "1.1.1.1", now: T0 });
  let now = T0;
  for (const [i, answer] of ["Royce Hall", "USC"].entries()) {
    now = (await getRunPrompt(runId, i, now)).previewEndsAt + 10;
    if (i === 1) expect((await submitAnswer(runId, i, "Trojanville", now)).valid).toBe(false);
    expect((await submitAnswer(runId, i, answer, now + 1)).valid).toBe(true);
  }
  if (finish) await finishRun(runId, now + 10);
  return runId;
}

const report = (over: Record<string, unknown> = {}) => ({ promptId: "big-ten", typed: "Trojanville", suggested: "USC", note: "", ...over });

describe("missed-answer reports", () => {
  beforeEach(() => resetStore());

  it("rejects an unfinished run", async () => {
    const runId = await play("p1", false);
    await expect(submitReport(runId, report())).rejects.toThrow("run_not_finished");
    await expect(reportForm(runId)).rejects.toThrow("run_not_finished");
  });

  it("rejects a prompt outside the run", async () => {
    const runId = await play("p1");
    await expect(submitReport(runId, report({ promptId: "dining" }))).rejects.toThrow("prompt_not_in_run");
  });

  it("allows one report per prompt per run", async () => {
    const runId = await play("p1");
    await submitReport(runId, report());
    await expect(submitReport(runId, report({ typed: "other" }))).rejects.toThrow("already_reported");
    await submitReport(runId, report({ promptId: "campus-building" }));
    expect((await openReports()).count).toBe(2);
  });

  it("trims, length-checks and rate limits", async () => {
    const runId = await play("p1");
    await expect(submitReport(runId, report({ typed: "   " }))).rejects.toThrow("missing_typed");
    await expect(submitReport(runId, report({ suggested: "x".repeat(81) }))).rejects.toThrow("suggested_too_long");
    await expect(submitReport(runId, report({ note: "x".repeat(201) }))).rejects.toThrow("note_too_long");
    await expect(submitReport(runId, report({ note: 5 }))).rejects.toThrow("bad_note");
    await submitReport(runId, report({ typed: "  Trojanville  " }));
    expect((await getStore().listReports())[0]).toMatchObject({ typed: "Trojanville", puzzleNumber: 1, playerId: "p1", status: "open" });
    for (let i = 0; i < 5; i++) await submitReport(runId, report()).catch(() => {});
    await expect(submitReport(runId, report())).rejects.toThrow("rate_limited");
  });

  it("gives the form no answer data, rejected prompts first", async () => {
    const runId = await play("p1");
    const form = await reportForm(runId);
    expect(form.prompts.map((p) => [p.promptId, p.typed])).toEqual([["big-ten", "Trojanville"], ["campus-building", ""]]);
    for (const p of form.prompts) expect(Object.keys(p).sort()).toEqual(["promptId", "reported", "text", "typed"]);
    const sent = JSON.stringify(form);
    for (const id of PROMPTS) for (const a of (await getStore().getPrompt(id))!.answers) expect(sent).not.toContain(a.canonical);
  });

  it("accepting as an alias makes the input match and closes matching reports, keeping points", async () => {
    const first = await play("p1");
    const second = await play("p2");
    await submitReport(first, report());
    await submitReport(second, report({ typed: "trojan ville" }));
    const before = (await getStore().getRun(first))!.totalScore;
    const { groups } = await openReports();
    expect(groups[0].reports.map((r) => r.players)).toEqual([2, 2]);
    await resolveReport({ id: groups[0].reports[0].id, action: "alias", answerId: "usc" });
    expect(getMatcher((await getStore().getPrompt("big-ten"))!).match("Trojanville")).toMatchObject({ ok: true, answerId: "usc" });
    expect((await getStore().listReports()).map((r) => r.status)).toEqual(["accepted", "accepted"]);
    expect((await getStore().getRun(first))!.totalScore).toBe(before);
  });

  it("adds a new answer with the chosen tier, or dismisses", async () => {
    const runId = await play("p1");
    await submitReport(runId, report({ typed: "Bruintown", suggested: "Somewhere State" }));
    await submitReport(runId, report({ promptId: "campus-building", typed: "nope hall" }));
    const [a, b] = (await getStore().listReports()).map((r) => r.id);
    await expect(resolveReport({ id: a, action: "new-answer" })).rejects.toThrow("bad_tier");
    await resolveReport({ id: a, action: "new-answer", tier: "Epic" });
    const prompt = (await getStore().getPrompt("big-ten"))!;
    const m = getMatcher(prompt).match("Bruintown");
    expect(m.ok && prompt.answers.find((x) => x.id === m.answerId)).toMatchObject({ canonical: "Somewhere State", tier: "Epic" });
    await resolveReport({ id: b, action: "dismiss" });
    expect((await openReports()).count).toBe(0);
    await expect(resolveReport({ id: b, action: "dismiss" })).rejects.toThrow("already_resolved");
  });
});
