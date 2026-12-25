/**
 * POST /api/admin/import: preview and save an imported prompt, either a new draft or an overwrite
 * of one that exists. Every rule is checked here, on the server; the last ones (unchanged since the
 * preview, not archived, not live) again in the same step as the write (Store.overwritePrompt).
 */
import { MIN_ANSWERS_TO_APPROVE, MIN_COMPLETE_SET_ANSWERS, minAnswersFor } from "./approval";
import { GameError } from "./errors";
import { goLive } from "./game";
import { parseImport, slug, type ParsedImport, type Problem } from "./importAnswers";
import { combineImport, sourceNoteOf, type CombinedImport, type ImportChanges } from "./importOverwrite";
import { compileMatcher } from "./matcher";
import { normalize } from "./normalize";
import { getStore } from "./store";
import { pacificDate } from "./time";
import { activeAnswers, type Prompt, type PromptStatus } from "./types";

export interface ImportRequest {
  text?: unknown;
  save?: unknown;
  /** The preview's complete-set box; left out, the note (or for an overwrite, the prompt) decides. */
  completeSet?: unknown;
  /** The id of the prompt to overwrite. Without it, existing text is refused, never overwritten. */
  overwrite?: unknown;
  /** "Keep answers and aliases that aren't in this file". On unless false. */
  keep?: unknown;
  /** The stamp the preview returned; required to save an overwrite. */
  stamp?: unknown;
}

/** One way of combining (box ticked or not), as the preview shows it. */
export interface OverwritePlan {
  changes: ImportChanges;
  /** Active answers once saved. */
  answers: number;
  /** Why this one can't be saved; empty if it can. */
  problems: string[];
}

export interface OverwriteTarget {
  id: string;
  text: string;
  status: PromptStatus;
  answers: number;
  /** "text": the file's wording matches it; "picked": chosen in the preview. */
  found: "text" | "picked";
  archived: boolean;
  /** Dive numbers: the live one it's in, the first queued one it's in, the last one it was in. */
  live: number | null;
  scheduled: number | null;
  lastDive: number | null;
  /** What the save sends back, so a change made since this preview is caught. */
  stamp: string;
}

const MESSAGES = {
  archived: "This prompt is archived. Restore it on the Prompts tab first.",
  live: (n: number) => `It's in the live Dive #${n}, so players are being scored on its list. Wait until the next dive is out.`,
  clash: (text: string) => `This wording belongs to another prompt: “${text}”.`,
  tooFew: (count: number, min: number) => `An approved prompt needs ${min} answers; this would leave ${count}.`,
  warnings: (w: string[]) => `This would add ${w.length === 1 ? "a matching clash" : `${w.length} matching clashes`}: ${w.join("; ")}`,
};

function plan(target: Prompt, c: CombinedImport): OverwritePlan {
  const problems: string[] = [];
  const min = minAnswersFor(c.prompt);
  // an approved prompt stays approved, so it has to stay approvable
  if (target.status === "approved" && c.active < min) problems.push(MESSAGES.tooFew(c.active, min));
  if (c.newWarnings.length) problems.push(MESSAGES.warnings(c.newWarnings));
  return { changes: c.changes, answers: c.active, problems };
}

/** Both ways of combining the file with the stored prompt. */
async function combineBoth(target: Prompt, parsed: ParsedImport, completeSet: boolean | undefined) {
  const store = getStore();
  // answers that may go: those whose name isn't in the file
  const inFile = new Set(parsed.answers.map((a) => normalize(a.canonical)));
  const scored = new Set<string>();
  for (const a of activeAnswers(target)) if (!inFile.has(normalize(a.canonical)) && (await store.answerScored(target.id, a.id))) scored.add(a.id);
  const today = pacificDate();
  return {
    keep: combineImport(target, parsed, { keep: true, completeSet, today, scored }),
    exact: combineImport(target, parsed, { keep: false, completeSet, today, scored }),
  };
}

async function describe(p: Prompt, found: OverwriteTarget["found"], stamp: string): Promise<OverwriteTarget> {
  const store = getStore();
  const dailies = await store.listDailies();
  const newest = dailies.reduce((n, d) => Math.max(n, d.puzzleNumber), 0);
  const inDives = dailies.filter((d) => d.promptIds.includes(p.id)).map((d) => d.puzzleNumber);
  const last = inDives.length ? Math.max(...inDives) : null;
  const queued = (await store.getQueue()).dives.find((d) => d.promptIds.includes(p.id));
  return {
    id: p.id,
    text: p.text,
    status: p.status,
    answers: activeAnswers(p).length,
    found,
    archived: !!p.archivedAt,
    live: last !== null && last === newest ? last : null,
    scheduled: queued?.puzzleNumber ?? null,
    lastDive: last,
    stamp,
  };
}

export async function runImport(b: ImportRequest, now = Date.now()) {
  if (typeof b.text !== "string") throw new GameError("missing_fields");
  if (b.overwrite !== undefined && typeof b.overwrite !== "string") throw new GameError("bad_body");
  if (b.keep !== undefined && typeof b.keep !== "boolean") throw new GameError("bad_body");
  const store = getStore();
  // a queued dive that is due is the live one
  await goLive(now);

  const parsed = parseImport(b.text);
  const { answers, rows, problems, text, category, note, links, completeSet: noted } = parsed;
  const completeSetBox = typeof b.completeSet === "boolean" ? b.completeSet : undefined;
  const all = await store.listPrompts();
  const same = text ? all.find((p) => normalize(p.text) === normalize(text)) : undefined;
  const save = b.save === true;
  const base = { text, category, note, links, rows, minAnswers: MIN_ANSWERS_TO_APPROVE, minCompleteSet: MIN_COMPLETE_SET_ANSWERS };

  // Overwriting: asked for by id, or offered by a preview whose wording matches a prompt.
  const targetId = typeof b.overwrite === "string" ? b.overwrite : !save && same ? same.id : undefined;
  if (targetId !== undefined) {
    const target = await store.getPrompt(targetId);
    if (!target) throw new GameError("prompt_not_found", 404);
    const stamp = (await store.promptStamp(target.id))!;
    const clash = same && same.id !== target.id ? same : undefined;
    const info = await describe(target, same?.id === target.id ? "text" : "picked", stamp);
    const both = await combineBoth(target, parsed, completeSetBox);
    const plans = { keep: plan(target, both.keep), exact: plan(target, both.exact) };

    if (!save) {
      const blockers = [clash ? MESSAGES.clash(clash.text) : "", info.archived ? MESSAGES.archived : "", info.live ? MESSAGES.live(info.live) : ""].filter(Boolean);
      return { ...base, completeSet: both.keep.prompt.completeSet === true, problems, existing: info, plans, blockers };
    }

    if (typeof b.stamp !== "string") throw new GameError("bad_body");
    if (problems.length) throw new GameError("has_problems", 400, { problems });
    if (clash) throw new GameError("duplicate_prompt_text", 409);
    if (target.archivedAt) throw new GameError("overwrite_archived", 409);
    const chosen = b.keep === false ? both.exact : both.keep;
    const min = minAnswersFor(chosen.prompt);
    if (target.status === "approved" && chosen.active < min) throw new GameError("overwrite_too_few", 400, { count: chosen.active, min });
    if (chosen.newWarnings.length) throw new GameError("answer_collides", 409);
    const { result, live } = await store.overwritePrompt(chosen.prompt, b.stamp);
    if (result === "not_found") throw new GameError("prompt_not_found", 404);
    if (result === "stale") throw new GameError("prompt_changed", 409);
    if (result === "archived") throw new GameError("overwrite_archived", 409);
    if (result === "live") throw new GameError(`overwrite_in_live_dive:${live}`, 409);
    const saved = activeAnswers(chosen.prompt);
    return { ok: true, id: target.id, overwritten: true, answers: saved.length, tiers: saved.map((a) => a.tier ?? a.rankTier), warnings: compileMatcher(chosen.prompt).warnings };
  }

  // A new prompt, saved as a draft. Existing text is refused: overwriting has to be asked for.
  const completeSet = completeSetBox ?? noted;
  const found: Problem[] = same ? [{ line: 1, message: "A prompt with this text already exists" }, ...problems] : problems;
  if (!save) {
    // nothing matched: the preview offers to overwrite a prompt whose wording differs
    const choices = all.filter((p) => !p.archivedAt).map((p) => ({ id: p.id, text: p.text, status: p.status }));
    return { ...base, completeSet, problems: found, choices };
  }
  if (found.length) throw new GameError("has_problems", 400, { problems: found });
  let id = slug(text);
  while (all.some((p) => p.id === id)) id += "x";
  const prompt: Prompt = { id, text, category, sourceNote: sourceNoteOf(note, links), asOf: pacificDate(), status: "draft", fillers: [], answers, ...(completeSet ? { completeSet } : {}) };
  await store.savePrompt(prompt);
  return { ok: true, id, answers: answers.length, warnings: compileMatcher(prompt).warnings };
}
