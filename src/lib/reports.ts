/** Player reports of answers that should have been accepted. */
import { addAlias, getPromptOr404, withNewAnswer, type NewAnswerInput } from "./content";
import { GameError, loadRun } from "./game";
import { normalize } from "./normalize";
import { TIERS } from "./scoring";
import { newId } from "./security";
import { getStore } from "./store";
import { activeAnswers, type Report, type Run } from "./types";

const REPORTS_PER_MINUTE = 10;
export const MAX_ANSWER_LENGTH = 80;
export const MAX_NOTE_LENGTH = 200;

async function finishedRun(runId: string): Promise<Run> {
  const run = await loadRun(runId);
  if (!run.finishedAt) throw new GameError("run_not_finished", 409);
  return run;
}

/** What the player's form needs. Deliberately nothing from any answer list. */
export async function reportForm(runId: string) {
  const store = getStore();
  const run = await finishedRun(runId);
  const reported = new Set((await store.listReports()).filter((r) => r.runId === run.id).map((r) => r.promptId));
  const prompts = await Promise.all(
    run.slots.map(async (s) => ({
      promptId: s.promptId,
      text: (await store.getPrompt(s.promptId))?.text ?? s.promptId,
      typed: s.rejected ?? "",
      reported: reported.has(s.promptId),
    })),
  );
  // prompts with a rejected answer first, otherwise dive order
  return { prompts: prompts.sort((a, b) => Number(!a.typed) - Number(!b.typed)) };
}

function field(value: unknown, name: string, max: number, required = true): string {
  if (value !== undefined && typeof value !== "string") throw new GameError(`bad_${name}`);
  const s = (value ?? "").trim();
  if (required && !s) throw new GameError(`missing_${name}`);
  if (s.length > max) throw new GameError(`${name}_too_long`);
  return s;
}

export async function submitReport(runId: string, input: Record<string, unknown>, now = Date.now()) {
  const store = getStore();
  const run = await finishedRun(runId);
  if (!(await store.rateLimit(`report:${run.playerId}`, REPORTS_PER_MINUTE, 60_000))) throw new GameError("rate_limited", 429);
  const slot = run.slots.find((s) => s.promptId === input.promptId);
  if (!slot) throw new GameError("prompt_not_in_run");
  const typed = field(input.typed, "typed", MAX_ANSWER_LENGTH);
  if (normalize(typed).length < 2) throw new GameError("typed_too_short");
  const added = await store.addReport({
    id: newId(),
    puzzleNumber: run.puzzleNumber,
    runId: run.id,
    playerId: run.playerId,
    promptId: slot.promptId,
    typed,
    suggested: field(input.suggested, "suggested", MAX_ANSWER_LENGTH),
    note: field(input.note, "note", MAX_NOTE_LENGTH, false),
    createdAt: now,
    status: "open",
  });
  if (!added) throw new GameError("already_reported", 409);
  return { ok: true };
}

const sameThing = (a: Report, b: Report) => a.promptId === b.promptId && normalize(a.typed) === normalize(b.typed);

/** Open reports grouped by prompt, for the admin tab. */
export async function openReports() {
  const store = getStore();
  const open = (await store.listReports()).filter((r) => r.status === "open").sort((a, b) => a.createdAt - b.createdAt);
  const groups = await Promise.all(
    [...new Set(open.map((r) => r.promptId))].map(async (promptId) => {
      const prompt = await store.getPrompt(promptId);
      return {
        promptId,
        promptText: prompt?.text ?? promptId,
        promptCategory: prompt?.category ?? "",
        answers: activeAnswers(prompt ?? { answers: [] }).map((a) => ({ id: a.id, canonical: a.canonical })).sort((a, b) => a.canonical.localeCompare(b.canonical)),
        reports: open
          .filter((r) => r.promptId === promptId)
          .map(({ id, puzzleNumber, typed, suggested, note, createdAt, ...r }) => ({
            id,
            puzzleNumber,
            typed,
            suggested,
            note,
            createdAt,
            players: new Set(open.filter((x) => sameThing(x, { ...r, typed } as Report)).map((x) => x.playerId)).size,
          })),
      };
    }),
  );
  return { count: open.length, groups };
}

export interface ReportAction extends NewAnswerInput {
  id?: string;
  action?: string;
  answerId?: string;
}

/**
 * Accepting adds what was typed to the answer list and closes every open report of the same thing.
 * Dismissing closes just the one report. Points already scored are never touched.
 */
export async function resolveReport({ id, action, answerId, ...input }: ReportAction) {
  const store = getStore();
  const all = await store.listReports();
  const report = all.find((r) => r.id === id);
  if (!report) throw new GameError("not_found", 404);
  if (report.status !== "open") throw new GameError("already_resolved", 409);
  if (action === "dismiss") return store.setReportStatus([report.id], "dismissed");

  let prompt = await getPromptOr404(report.promptId);
  if (action === "alias") {
    if (!answerId || !activeAnswers(prompt).some((a) => a.id === answerId)) throw new GameError("answer_not_found", 404);
    prompt = addAlias(prompt, answerId, report.typed);
  } else if (action === "new-answer") {
    if (!TIERS.some((t) => t.name === input.tier)) throw new GameError("bad_tier");
    const name = String(input.name ?? "").trim() || report.suggested;
    if (name.length > MAX_ANSWER_LENGTH) throw new GameError("name_too_long");
    const added = await withNewAnswer(prompt, { ...input, name });
    // so that what the player typed matches too, when it differs from the name
    prompt = addAlias(added.prompt, added.id, report.typed);
  } else {
    throw new GameError("bad_action");
  }
  await store.savePrompt(prompt);
  await store.setReportStatus(all.filter((r) => r.status === "open" && sameThing(r, report)).map((r) => r.id), "accepted");
}
