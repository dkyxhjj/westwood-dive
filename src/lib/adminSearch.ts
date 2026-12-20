/** The admin's search bars: plain "contains", ignoring case and spaces at the ends. */
import type { Answer, Prompt } from "./types";

function contains(query: string) {
  const q = query.trim().toLowerCase();
  return (...texts: string[]) => !q || texts.some((t) => t.toLowerCase().includes(q));
}

export const promptMatches = (p: Pick<Prompt, "text" | "category">, query: string) => contains(query)(p.text, p.category);

export const answerMatches = (a: Pick<Answer, "canonical" | "aliases">, query: string) => contains(query)(a.canonical, ...a.aliases.map((x) => x.text));
