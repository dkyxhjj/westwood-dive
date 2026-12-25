/**
 * The pure parts of the Schedule tab's "Test this dive" screen (`src/app/admin/DiveTest.tsx`):
 * what a guess would do in a run, and how typed or pasted guesses join the list.
 */
import { countsAtOnce, MAX_SUGGESTIONS, type CompiledMatcher } from "./matcher";
import { normalize } from "./normalize";
import { scoreAnswer } from "./scoring";
import type { Prompt, TierName } from "./types";

/** The longest answer a player can send (`submitAnswer` cuts what's typed to this). */
export const MAX_GUESS = 80;

export type Verdict =
  /** Scores at once; `own` when it was the answer's own name. */
  | { kind: "counts"; answerId: string; answer: string; own: boolean; tier: TierName; points: number }
  /** "Did you mean": the options a run would offer, in its order. */
  | { kind: "asks"; options: { id: string; answer: string }[] }
  | { kind: "miss"; tooShort: boolean };

/**
 * What `submitAnswer` would do with this guess as the first answer of a run (nothing used yet):
 * the same match, the same "counts at once" rule, the same options, order and limit.
 */
export function verdict(prompt: Prompt, matcher: CompiledMatcher, guess: string): Verdict {
  const m = matcher.match(guess.slice(0, MAX_GUESS));
  if (m.ok && countsAtOnce(m)) {
    const { tier, points } = scoreAnswer(prompt, m.answerId);
    return { kind: "counts", answerId: m.answerId, answer: m.canonical, own: m.matchedBy === "exact" && !m.alias, tier, points };
  }
  const near = m.ok ? (m.matchedBy === "exact" ? [m.answerId] : (m.close ?? [])) : (m.close ?? (m.weak ? [m.weak] : []));
  const options = near.slice(0, MAX_SUGGESTIONS).map((id) => ({ id, answer: matcher.canonicalById.get(id)! }));
  if (options.length) return { kind: "asks", options };
  return { kind: "miss", tooShort: !m.ok && m.reason === "too_short" };
}

/** Two guesses are the same when they normalize the same (or, with nothing left, read the same). */
export const guessKey = (guess: string) => normalize(guess) || guess.trim().toLowerCase();

/** The guesses in a paste: one a line, or one per comma when it's all on one line. Blanks go; repeats count once. */
export function splitGuesses(text: string): string[] {
  const parts = /[\r\n]/.test(text) ? text.split(/\r?\n|\r/) : text.split(",");
  const out: string[] = [];
  for (const part of parts) {
    const guess = part.trim().slice(0, MAX_GUESS).trim();
    if (guess && !out.some((g) => guessKey(g) === guessKey(guess))) out.push(guess);
  }
  return out;
}

/** The list with these guesses at the top, newest first; trying a guess again replaces the old one. */
export function addGuesses(list: string[], guesses: string[]): string[] {
  let next = list;
  for (const g of guesses) next = [g, ...next.filter((x) => guessKey(x) !== guessKey(g))];
  return next;
}

/** Order of the rows under the newest one: what got nothing first, then the asked, then what counted. */
export const VERDICT_ORDER: Record<Verdict["kind"], number> = { miss: 0, asks: 1, counts: 2 };
