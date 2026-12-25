/**
 * The dive test's list check: only what would go wrong for a player. A typo that gets "Did you
 * mean" is fine, so it isn't listed. Runs in the browser in well under a second for a whole dive.
 */
import { damerauLevenshtein } from "./damerau";
import { countsAtOnce, reuseKey, type CompiledMatcher } from "./matcher";
import { normalize, tokens } from "./normalize";
import { activeAnswers, type Prompt } from "./types";

export type Finding =
  /** An answer of another prompt in the dive, one slip from a name here, so it scores here. */
  | { kind: "wrong"; input: string; answer: string; answerId: string; from: string }
  /** A name listed under two answers; only `answer` ever gets it. */
  | { kind: "shared"; input: string; answer: string; answerId: string; other: string; otherId: string }
  /** A saved test guess that no longer does what it should. */
  | { kind: "guess"; input: string; answer: string | null; expected: string | null }
  /** The same answer on another prompt of the dive: a player can only use it once a run. */
  | { kind: "reuse"; input: string; from: string };

const names = (p: Prompt) => activeAnswers(p).flatMap((a) => [a.canonical, ...a.aliases.map((x) => x.text)].map((text) => ({ a, text })));

/** `matchers` holds a compiled matcher for every prompt of `dive`, by id. */
export function quickCheck(prompt: Prompt, dive: Prompt[], matchers: Map<string, CompiledMatcher>): Finding[] {
  const m = matchers.get(prompt.id)!;
  const out: Finding[] = [];
  const canonical = (id: string) => m.canonicalById.get(id)!;

  const seen = new Set<string>();
  for (const { a, text } of names(prompt)) {
    const key = normalize(text);
    const owner = m.exact.get(key);
    if (!owner || owner === a.id || seen.has(`${key}:${a.id}`)) continue;
    seen.add(`${key}:${a.id}`);
    out.push({ kind: "shared", input: text, answer: canonical(owner), answerId: owner, other: a.canonical, otherId: a.id });
  }

  // only a name with the same first letter, one edit away, can count at once: skip the full match for the rest
  const byLetter = new Map<string, string[]>();
  for (const { key } of m.fuzzy) byLetter.set(key[0], [...(byLetter.get(key[0]) ?? []), key]);
  const fillers = new Set(m.fillers.flatMap(tokens));
  const near = (form: string) => form.length >= 6 && (byLetter.get(form[0]) ?? []).some((k) => Math.abs(k.length - form.length) <= 1 && damerauLevenshtein(form, k, 1) === 1);
  const mine = new Set(activeAnswers(prompt).map((a) => reuseKey(a.canonical)));
  const tried = new Set<string>();
  for (const other of dive) {
    if (other.id === prompt.id) continue;
    for (const { canonical: input } of activeAnswers(other)) {
      if (mine.has(reuseKey(input))) {
        out.push({ kind: "reuse", input, from: other.text });
        continue;
      }
      const words = tokens(input);
      const full = words.join("");
      if (tried.has(full)) continue;
      tried.add(full);
      if (!near(full) && !near(words.filter((w) => !fillers.has(w)).join(""))) continue;
      const r = m.match(input);
      if (r.ok && r.matchedBy === "fuzzy" && countsAtOnce(r)) out.push({ kind: "wrong", input, answer: r.canonical, answerId: r.answerId, from: other.text });
    }
  }

  for (const g of prompt.guesses ?? []) {
    const r = m.match(g.input);
    const counted = r.ok && countsAtOnce(r) ? r.answerId : null;
    const offered = r.ok ? (r.matchedBy === "exact" ? [r.answerId] : (r.close ?? [])) : (r.close ?? (r.weak ? [r.weak] : []));
    const fine = g.answerId === null ? counted === null : counted === g.answerId || (counted === null && offered.includes(g.answerId));
    if (!fine) out.push({ kind: "guess", input: g.input, answer: counted && canonical(counted), expected: g.answerId && (canonical(g.answerId) ?? "a deleted answer") });
  }
  return out;
}
