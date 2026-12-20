/** Player reports of answers that should have been accepted. */
import { addAlias, getPromptOr404, str, withNewAnswer, type NewAnswerInput } from "./content";
import { GameError, loadRun } from "./game";
import { normalize } from "./normalize";
import { TIERS } from "./scoring";
import { newId } from "./security";
import { getStore } from "./store";
import { activeAnswers, type Report, type ReportType, type Run } from "./types";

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
  if (input.type === undefined || input.type === "") throw new GameError("missing_type");
  if (input.type !== "alias" && input.type !== "new_answer") throw new GameError("bad_type");
  const type: ReportType = input.type;
  // a new answer can be suggested for a prompt where nothing was typed
  let typed = field(input.typed, "typed", MAX_ANSWER_LENGTH, type === "alias");
  if (normalize(typed).length < 2) {
    if (type === "alias") throw new GameError("typed_too_short");
    typed = "";
  }
  // checked for shape only: comparing with the answer list would give answers away
  const suggested = field(input.suggested, "suggested", MAX_ANSWER_LENGTH);
  if (type === "new_answer" && normalize(suggested).length < 2) throw new GameError("answer_too_short");
  const added = await store.addReport({
    id: newId(),
    puzzleNumber: run.puzzleNumber,
    runId: run.id,
    playerId: run.playerId,
    promptId: slot.promptId,
    type,
    typed,
    suggested,
    note: field(input.note, "note", MAX_NOTE_LENGTH, false),
    createdAt: now,
    status: "open",
  });
  if (!added) throw new GameError("already_reported", 409);
  return { ok: true };
}

const typeOf = (r: Report): ReportType => r.type ?? "alias";

/** Which card a report belongs on: the same new answer, or the same thing typed. */
const cardKey = (r: Report) => `${r.promptId}|${typeOf(r)}|${normalize(typeOf(r) === "new_answer" ? r.suggested : r.typed)}`;

/**
 * One row per "alias" report, and one per suggestion for "new_answer" reports. A row's id and
 * texts come from its earliest report with something typed.
 */
function rows(reports: Report[]) {
  const cards = new Map<string, Report[]>();
  for (const r of reports) {
    const key = typeOf(r) === "new_answer" ? cardKey(r) : r.id;
    cards.set(key, [...(cards.get(key) ?? []), r]);
  }
  return [...cards.values()].map((card) => {
    const first = card.find((r) => r.typed) ?? card[0];
    const same = reports.filter((r) => cardKey(r) === cardKey(first));
    return {
      id: first.id,
      type: typeOf(first),
      typed: first.typed,
      suggested: first.suggested,
      notes: card.map((r) => r.note).filter(Boolean),
      dives: [...new Set(card.map((r) => r.puzzleNumber))].sort((a, b) => a - b),
      players: new Set(same.map((r) => r.playerId)).size,
    };
  });
}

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
        reports: rows(open.filter((r) => r.promptId === promptId)),
      };
    }),
  );
  return { count: open.length, groups };
}

export interface ReportAction extends NewAnswerInput {
  id?: string;
  action?: string;
  answerId?: string;
  /** Adding a "new_answer" request: also accept what was typed. On unless false. */
  keepTyped?: unknown;
}

/**
 * Accepting adds to the answer list and closes every open report it settles. Dismissing closes one
 * "alias" report, or every request for the same new answer. Points already scored are never touched.
 */
export async function resolveReport({ id, action, answerId, keepTyped, ...input }: ReportAction): Promise<{ notice?: string } | void> {
  const store = getStore();
  const all = await store.listReports();
  const report = all.find((r) => r.id === id);
  if (!report) throw new GameError("not_found", 404);
  if (report.status !== "open") throw new GameError("already_resolved", 409);
  const open = all.filter((r) => r.status === "open");
  const wantsNew = typeOf(report) === "new_answer";
  const sameRequest = (r: Report) => r.id === report.id || (wantsNew && cardKey(r) === cardKey(report));
  if (action === "dismiss") return store.setReportStatus(open.filter(sameRequest).map((r) => r.id), "dismissed");

  let prompt = await getPromptOr404(report.promptId);
  let accepted: string[];
  let notice: string | undefined;
  if (action === "alias") {
    if (!answerId || !activeAnswers(prompt).some((a) => a.id === answerId)) throw new GameError("answer_not_found", 404);
    const text = wantsNew ? report.suggested : report.typed;
    const added = addAlias(prompt, answerId, text);
    // the report is still settled: the list already does what it asked for
    if (added.already) notice = `alias_adds_nothing:${added.already}`;
    prompt = added.prompt;
    accepted = [text];
  } else if (action === "new-answer") {
    if (!TIERS.some((t) => t.name === input.tier)) throw new GameError("bad_tier");
    const name = str(input.name ?? "").trim() || report.suggested;
    if (name.length > MAX_ANSWER_LENGTH) throw new GameError("name_too_long");
    const added = await withNewAnswer(prompt, { ...input, name });
    prompt = added.prompt;
    accepted = [name];
    // so that what the player typed matches too, when it differs from the name
    if (report.typed && !(wantsNew && keepTyped === false)) {
      prompt = addAlias(prompt, added.id, report.typed).prompt;
      accepted.push(report.typed);
    }
  } else {
    throw new GameError("bad_action");
  }
  const keys = new Set(accepted.map(normalize));
  const settled = (r: Report) =>
    r.promptId === report.promptId &&
    (sameRequest(r) || (r.typed !== "" && keys.has(normalize(r.typed))) || (typeOf(r) === "new_answer" && keys.has(normalize(r.suggested))));
  await store.savePrompt(prompt);
  await store.setReportStatus(open.filter(settled).map((r) => r.id), "accepted");
  return { notice };
}
