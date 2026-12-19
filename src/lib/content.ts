/** Edits to a prompt's answer list, shared by the admin routes and report handling. */
import { GameError } from "./game";
import { aliasKind, slug } from "./importAnswers";
import { compileMatcher } from "./matcher";
import { normalize } from "./normalize";
import { getStore } from "./store";
import type { Answer, Prompt } from "./types";

export async function getPromptOr404(id: string): Promise<Prompt> {
  const p = await getStore().getPrompt(id);
  if (!p) throw new GameError("prompt_not_found", 404);
  return p;
}

/** Adds an alias, refusing one that already points at a different answer in this prompt. */
export function addAlias(p: Prompt, answerId: string, text: string): Prompt {
  const key = normalize(text);
  if (key.length < 2) throw new GameError("alias_too_short");
  const m = compileMatcher(p);
  const owner = m.exact.get(key);
  if (owner && owner !== answerId) throw new GameError(`alias_belongs_to:${owner}`, 409);
  if (owner === answerId) return p;
  return {
    ...p,
    answers: p.answers.map((a) => (a.id === answerId ? { ...a, aliases: [...a.aliases, { text: text.trim(), kind: aliasKind(text) }] } : a)),
  };
}

export function addAnswer(p: Prompt, canonical: string): { prompt: Prompt; id: string } {
  const key = normalize(canonical);
  if (key.length < 2) throw new GameError("answer_too_short");
  const owner = compileMatcher(p).exact.get(key);
  if (owner) throw new GameError(`already_matches:${owner}`, 409);
  let id = slug(canonical);
  while (p.answers.some((a) => a.id === id)) id += "x";
  const answer: Answer = { id, canonical: canonical.trim(), aliases: [], prior: 1 };
  return { prompt: { ...p, answers: [...p.answers, answer] }, id };
}
