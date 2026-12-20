/** Edits to a prompt's answer list, shared by the admin routes and report handling. */
import { minAnswersFor } from "./approval";
import { GameError } from "./game";
import { aliasKind, slug } from "./importAnswers";
import { compileMatcher } from "./matcher";
import { normalize } from "./normalize";
import { currentDive } from "./game";
import { playerCount } from "./schedule";
import { TIERS } from "./scoring";
import { getStore } from "./store";
import { activeAnswers, type Answer, type Prompt } from "./types";

export const MAX_NAME_LENGTH = 80;

/** A text field as sent: anything else is refused, not saved as "null" or "[object Object]". */
export function str(value: unknown): string {
  if (typeof value !== "string") throw new GameError("bad_body");
  return value;
}

export async function getPromptOr404(id: string): Promise<Prompt> {
  const p = await getStore().getPrompt(id);
  if (!p) throw new GameError("prompt_not_found", 404);
  return p;
}

/**
 * Adds an alias, refusing one that already points at a different answer in this prompt. Text the
 * game already accepts for this answer is still stored (it keeps matching if filler words or
 * other answers change). Only text already listed adds nothing: then `already` names the answer.
 */
export function addAlias(p: Prompt, answerId: string, text: string): { prompt: Prompt; already?: string } {
  const key = normalize(text);
  if (key.length < 2) throw new GameError("alias_too_short");
  const answer = activeAnswers(p).find((a) => a.id === answerId);
  if (!answer) throw new GameError("answer_not_found", 404);
  const m = compileMatcher(p);
  const owner = m.exact.get(key);
  if (owner && owner !== answerId) throw new GameError(`alias_belongs_to:${m.canonicalById.get(owner)}`, 409);
  const added = text.trim();
  if (added === answer.canonical || answer.aliases.some((a) => a.text === added)) return { prompt: p, already: answer.canonical };
  return {
    prompt: { ...p, answers: p.answers.map((a) => (a.id === answerId ? { ...a, aliases: [...a.aliases, { text: added, kind: aliasKind(added) }] } : a)) },
  };
}

export function addAnswer(p: Prompt, canonical: string): { prompt: Prompt; id: string } {
  const key = normalize(canonical);
  if (key.length < 2) throw new GameError("answer_too_short");
  const m = compileMatcher(p);
  const owner = m.exact.get(key);
  if (owner) throw new GameError(`already_matches:${m.canonicalById.get(owner)}`, 409);
  // adding back a deleted answer restores it, so its history stays in one place
  const gone = p.answers.find((a) => a.hidden && normalize(a.canonical) === key);
  if (gone) {
    const back: Answer = { ...gone, canonical: canonical.trim(), aliases: [], tier: undefined, hidden: undefined };
    return { prompt: { ...p, answers: p.answers.map((a) => (a.id === gone.id ? back : a)) }, id: gone.id };
  }
  let id = slug(canonical);
  while (p.answers.some((a) => a.id === id)) id += "x";
  const answer: Answer = { id, canonical: canonical.trim(), aliases: [], prior: 1 };
  return { prompt: { ...p, answers: [...p.answers, answer] }, id };
}

/** What the "add answer" dialog sends. `text` and `category` edit the prompt in the same save. */
export interface NewAnswerInput {
  name?: unknown;
  aliases?: unknown;
  tier?: unknown;
  text?: unknown;
  category?: unknown;
  /** Set once the admin has accepted that players already saw the old wording. */
  confirmed?: unknown;
}

async function editWording(p: Prompt, input: NewAnswerInput): Promise<Prompt> {
  const next = { ...p };
  if (input.category !== undefined) {
    next.category = str(input.category).trim();
    if (!next.category) throw new GameError("empty_category");
  }
  if (input.text === undefined) return next;
  next.text = str(input.text).trim();
  if (next.text === p.text) return next;
  if (!next.text) throw new GameError("empty_prompt_text");
  const store = getStore();
  if ((await store.listPrompts()).some((o) => o.id !== p.id && normalize(o.text) === normalize(next.text))) {
    throw new GameError("duplicate_prompt_text", 409);
  }
  const current = await currentDive();
  if (input.confirmed !== true && current?.promptIds.includes(p.id) && (await playerCount(current)) > 0) {
    throw new GameError("wording_seen", 409);
  }
  return next;
}

/**
 * The prompt as it would be with the new answer and any wording change. Saves nothing: the caller
 * saves the result once, so a refusal of either part leaves both untouched.
 */
export async function withNewAnswer(p: Prompt, input: NewAnswerInput): Promise<{ prompt: Prompt; id: string }> {
  const edited = await editWording(p, input);
  const name = input.name === undefined ? "" : str(input.name);
  // players can't type more, so a longer name could never be matched
  if (name.trim().length > MAX_NAME_LENGTH) throw new GameError("name_too_long");
  const added = addAnswer(edited, name);
  let prompt = added.prompt;
  if (input.tier !== undefined && input.tier !== "") {
    const tier = TIERS.find((t) => t.name === input.tier)?.name;
    if (!tier) throw new GameError("bad_tier");
    prompt = { ...prompt, answers: prompt.answers.map((a) => (a.id === added.id ? { ...a, tier } : a)) };
  }
  for (const alias of Array.isArray(input.aliases) ? input.aliases.map(str) : []) {
    if (alias.trim()) prompt = addAlias(prompt, added.id, alias).prompt;
  }
  // the whole list again: nothing may clash that didn't before
  const before = new Set(compileMatcher(p).warnings);
  if (compileMatcher(prompt).warnings.some((w) => !before.has(w))) throw new GameError("answer_collides", 409);
  return { prompt, id: added.id };
}

export interface EditAnswerInput extends NewAnswerInput {
  /** On a rename, keep the old name matching. On unless false. */
  keepOld?: unknown;
}

/**
 * Changes an answer's name, aliases or tier; anything left out stays. The id never changes, so
 * counts, submissions and reports stay linked.
 */
function editAnswer(p: Prompt, answerId: string, input: EditAnswerInput): Prompt {
  const old = activeAnswers(p).find((a) => a.id === answerId);
  if (!old) throw new GameError("answer_not_found", 404);
  const name = input.name === undefined ? old.canonical : str(input.name).trim();
  if (normalize(name).length < 2) throw new GameError("answer_too_short");
  if (name !== old.canonical && name.length > MAX_NAME_LENGTH) throw new GameError("name_too_long");

  const texts = (Array.isArray(input.aliases) ? input.aliases.map(str) : old.aliases.map((x) => x.text)).map((t) => t.trim()).filter(Boolean);
  if (name !== old.canonical && input.keepOld !== false) texts.push(old.canonical);

  // only what's new can be refused, so an old clash doesn't block an unrelated edit
  const had = new Set([old.canonical, ...old.aliases.map((x) => x.text)].map(normalize));
  const others = compileMatcher({ ...p, answers: p.answers.filter((a) => a.id !== answerId) });
  const ownerOf = (key: string) => others.canonicalById.get(others.exact.get(key) ?? "");
  const nameOwner = had.has(normalize(name)) ? undefined : ownerOf(normalize(name));
  if (nameOwner) throw new GameError(`already_matches:${nameOwner}`, 409);

  const seen = new Set([normalize(name)]);
  const aliases: Answer["aliases"] = [];
  for (const text of texts) {
    const key = normalize(text);
    if (seen.has(key)) continue;
    if (!had.has(key)) {
      if (key.length < 2) throw new GameError("alias_too_short");
      const owner = ownerOf(key);
      if (owner) throw new GameError(`alias_belongs_to:${owner}`, 409);
    }
    seen.add(key);
    aliases.push(old.aliases.find((x) => x.text === text) ?? { text, kind: aliasKind(text) });
  }

  let tier = old.tier;
  if (input.tier !== undefined) {
    tier = TIERS.find((t) => t.name === input.tier)?.name;
    if (!tier && input.tier !== null && input.tier !== "") throw new GameError("bad_tier");
  }
  const next = { ...p, answers: p.answers.map((a) => (a.id === answerId ? { ...a, canonical: name, aliases, tier } : a)) };
  const before = new Set(compileMatcher(p).warnings);
  if (compileMatcher(next).warnings.some((w) => !before.has(w))) throw new GameError("answer_collides", 409);
  return next;
}

/** An answer edit and any wording change, as one prompt for the caller to save once. */
export async function withEditedAnswer(p: Prompt, answerId: string, input: EditAnswerInput): Promise<Prompt> {
  return editAnswer(await editWording(p, input), answerId, input);
}

/**
 * Deletes an answer. One that has ever scored is hidden instead, so past results still show it.
 */
export async function deleteAnswer(p: Prompt, answerId: string, confirmed: boolean): Promise<{ hidden: boolean }> {
  if (!activeAnswers(p).some((a) => a.id === answerId)) throw new GameError("answer_not_found", 404);
  const left = activeAnswers(p).length - 1;
  const min = minAnswersFor(p);
  if (p.status === "approved" && left < min) throw new GameError("drop_below_min", 400, { count: left, min });
  const store = getStore();
  const current = await currentDive();
  if (!confirmed && current?.promptIds.includes(p.id)) throw new GameError("delete_warning", 409);
  const hidden = await store.answerScored(p.id, answerId);
  await store.savePrompt({
    ...p,
    answers: hidden ? p.answers.map((a) => (a.id === answerId ? { ...a, hidden: true } : a)) : p.answers.filter((a) => a.id !== answerId),
  });
  return { hidden };
}
