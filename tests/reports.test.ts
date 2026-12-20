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
  await store.saveDaily({ date: "2026-12-18", puzzleNumber: 1, promptIds: PROMPTS, publishedAt: T0 });
  const { runId } = await startRun({ playerId, ip: "1.1.1.1", now: T0 });
  let now = T0;
  // an unfinished run stops before its last prompt: answering that would finish it
  for (const [i, answer] of (finish ? ["Royce Hall", "USC"] : ["Royce Hall"]).entries()) {
    now = (await getRunPrompt(runId, i, now)).startedAt + 10;
    if (i === 1) expect((await submitAnswer(runId, i, "Trojanville", now)).valid).toBe(false);
    expect((await submitAnswer(runId, i, answer, now + 1)).valid).toBe(true);
  }
  if (finish) await finishRun(runId, now + 10);
  return runId;
}

const report = (over: Record<string, unknown> = {}) => ({ type: "alias", promptId: "big-ten", typed: "Trojanville", suggested: "USC", note: "", ...over });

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

  const wanted = (suggested: string, over: Record<string, unknown> = {}) => report({ type: "new_answer", typed: suggested, suggested, ...over });

  it("requires a request type and stores it", async () => {
    const runId = await play("p1");
    await expect(submitReport(runId, report({ type: undefined }))).rejects.toThrow("missing_type");
    await expect(submitReport(runId, report({ type: "other" }))).rejects.toThrow("bad_type");
    await expect(submitReport(runId, wanted("!!"))).rejects.toThrow("answer_too_short");
    await expect(submitReport(runId, report({ typed: "" }))).rejects.toThrow("missing_typed");
    // nothing typed is fine for a new answer, and an existing one is not given away
    await submitReport(runId, wanted("USC", { typed: "", note: "it's on the list" }));
    expect((await getStore().listReports())[0]).toMatchObject({ type: "new_answer", typed: "", suggested: "USC", note: "it's on the list" });
  });

  it("treats a report without a type as an alias request", async () => {
    await getStore().addReport({ id: "old", puzzleNumber: 1, runId: "r", playerId: "p", promptId: "big-ten", typed: "a b", suggested: "USC", note: "", createdAt: T0, status: "open" });
    expect((await openReports()).groups[0].reports[0].type).toBe("alias");
  });

  it("groups requests for the same new answer, counting players", async () => {
    await submitReport(await play("p1"), wanted("Bruin Town", { note: "new" }));
    await submitReport(await play("p2"), wanted("bruin  town!", { typed: "" }));
    await submitReport(await play("p3"), wanted("Elsewhere"));
    await submitReport(await play("p4"), report({ typed: "Bruin Town" }));
    const { count, groups } = await openReports();
    expect(count).toBe(4);
    expect(groups[0].reports.map((r) => [r.type, r.suggested, r.players, r.notes])).toEqual([
      ["new_answer", "Bruin Town", 2, ["new"]],
      ["new_answer", "Elsewhere", 1, []],
      ["alias", "USC", 1, []],
    ]);
    await resolveReport({ id: groups[0].reports[0].id, action: "dismiss" });
    expect((await getStore().listReports()).map((r) => r.status)).toEqual(["dismissed", "dismissed", "open", "open"]);
  });

  it("accepting a new-answer request adds it with the chosen tier and closes matching reports", async () => {
    const first = await play("p1");
    await submitReport(first, wanted("Bruin Town", { typed: "" }));
    await submitReport(await play("p2"), wanted("bruin town", { typed: "Bruintwn Hall" }));
    await submitReport(await play("p3"), report({ typed: "Somewhere State" }));
    await submitReport(await play("p4"), report({ typed: "unrelated" }));
    await submitReport(await play("p5"), wanted("Elsewhere", { typed: "" }));
    const before = (await getStore().getRun(first))!.totalScore;
    const [row] = (await openReports()).groups[0].reports;
    await resolveReport({ id: row.id, action: "new-answer", name: "Somewhere State", tier: "Rare" });
    const prompt = (await getStore().getPrompt("big-ten"))!;
    for (const text of ["Somewhere State", "Bruintwn Hall"]) {
      const m = getMatcher(prompt).match(text);
      expect(m.ok && prompt.answers.find((x) => x.id === m.answerId)).toMatchObject({ canonical: "Somewhere State", tier: "Rare" });
    }
    expect((await getStore().listReports()).map((r) => r.status)).toEqual(["accepted", "accepted", "accepted", "open", "open"]);
    expect((await getStore().getRun(first))!.totalScore).toBe(before);
  });

  it("can leave the typed text out, or alias the suggestion instead", async () => {
    await submitReport(await play("p1"), wanted("Somewhere State", { typed: "junk words" }));
    await submitReport(await play("p2"), wanted("Trojan Town", { typed: "" }));
    const [a, b] = (await openReports()).groups[0].reports;
    await resolveReport({ id: a.id, action: "new-answer", tier: "Rare", keepTyped: false });
    await resolveReport({ id: b.id, action: "alias", answerId: "usc" });
    const m = getMatcher((await getStore().getPrompt("big-ten"))!);
    expect(m.match("junk words").ok).toBe(false);
    expect(m.match("Trojan Town")).toMatchObject({ ok: true, answerId: "usc" });
    expect((await openReports()).count).toBe(0);
  });
});
