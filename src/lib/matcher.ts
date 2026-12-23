import { damerauLevenshtein } from "./damerau";
import { GLOBAL_FILLERS, normalize, tokens } from "./normalize";
import { activeAnswers, type Prompt } from "./types";

/**
 * Server-side answer matcher, following the PRD order:
 * 1. normalize  2. strip per-prompt filler words (unless that makes two answers collide)
 * 3. exact match on a normalized alias map  4. strict Damerau-Levenshtein fuzzy match
 * 5. guardrails: inputs under 2 chars rejected, no prefix matching, short aliases exact-only.
 */

export type MatchResult =
  | { ok: true; answerId: string; canonical: string; matchedBy: "exact" | "fuzzy"; normalized: string; distance: number; close?: string[]; alias?: boolean }
  | { ok: false; reason: "too_short" | "no_match" | "ambiguous"; normalized: string; close?: string[] };

export interface CompiledMatcher {
  promptId: string;
  exact: Map<string, string>;
  fuzzy: { key: string; words: string[]; answerId: string }[];
  canonicalById: Map<string, string>;
  fillers: string[];
  /** Content problems found while compiling (duplicate aliases across answers, etc.). */
  warnings: string[];
  match(input: string): MatchResult;
}

/** How many "did you mean" choices a typo can get. */
export const MAX_SUGGESTIONS = 3;

/** Shortest alias that may take part in fuzzy matching. 4 chars or fewer is exact-only. */
const MIN_FUZZY_LEN = 5;

/** Max edits allowed for an input of this (normalized) length. */
export function maxEdits(len: number): number {
  if (len <= 4) return 0;
  if (len <= 8) return 1;
  return 2;
}

interface KeyInfo {
  key: string;
  words: string[];
  answerId: string;
}

function startsWithWords(longer: string[], shorter: string[]): boolean {
  if (longer.length <= shorter.length) return false;
  return shorter.every((w, i) => longer[i] === w);
}

export function compileMatcher(prompt: Prompt): CompiledMatcher {
  const fillers = [...GLOBAL_FILLERS, ...prompt.fillers];
  const fillerSet = new Set(fillers.flatMap((f) => tokens(f)));
  const exact = new Map<string, string>();
  /** The keys that are an answer's own name, as opposed to one of its aliases. */
  const own = new Set<string>();
  const canonicalById = new Map<string, string>();
  const warnings: string[] = [];
  const fuzzyKeys = new Map<string, KeyInfo>();

  // Pass 1: full normalized keys for every name (canonical + aliases).
  const names: { answerId: string; text: string; words: string[]; abbr: boolean; canonical: boolean }[] = [];
  for (const a of activeAnswers(prompt)) {
    canonicalById.set(a.id, a.canonical);
    for (const n of [{ text: a.canonical, kind: "canonical" as const }, ...a.aliases]) {
      const words = tokens(n.text);
      const key = words.join("");
      if (!key) continue;
      const abbr = n.kind === "abbr" || key.length < MIN_FUZZY_LEN;
      const canonical = n.kind === "canonical";
      names.push({ answerId: a.id, text: n.text, words, abbr, canonical });
      const existing = exact.get(key);
      if (existing && existing !== a.id) {
        warnings.push(`"${n.text}" (${key}) is listed under both ${existing} and ${a.id}; kept ${existing}`);
        continue;
      }
      exact.set(key, a.id);
      if (canonical) own.add(key);
      if (!abbr) fuzzyKeys.set(key, { key, words, answerId: a.id });
    }
  }

  // Pass 2: filler-stripped keys, only when they stay unambiguous: no two answers strip to the
  // same key, and the stripped words aren't the start of another answer's name ("Bruin" from
  // "Bruin Plaza" would also be the start of "Bruin Walk", so the filler word is kept).
  const stripped = new Map<string, { ids: Set<string>; words: string[]; canonical: boolean }>();
  for (const n of names) {
    if (n.abbr) continue;
    const words = n.words.filter((w) => !fillerSet.has(w));
    const s = words.join("");
    if (!s || words.length === n.words.length) continue;
    const e = stripped.get(s) ?? { ids: new Set<string>(), words, canonical: false };
    e.ids.add(n.answerId);
    e.canonical ||= n.canonical;
    stripped.set(s, e);
  }
  for (const [s, { ids, words, canonical }] of stripped) {
    if (ids.size > 1) continue;
    const id = [...ids][0];
    const existing = exact.get(s);
    if (existing && existing !== id) continue;
    if (names.some((n) => n.answerId !== id && startsWithWords(n.words, words))) continue;
    exact.set(s, id);
    if (canonical) own.add(s);
    if (s.length >= MIN_FUZZY_LEN && !fuzzyKeys.has(s)) fuzzyKeys.set(s, { key: s, words, answerId: id });
  }

  const fuzzy = [...fuzzyKeys.values()];

  function match(input: string): MatchResult {
    const words = tokens(input);
    const full = words.join("");
    if (full.length < 2) return { ok: false, reason: "too_short", normalized: full };
    const bareWords = words.filter((w) => !fillerSet.has(w));
    const bare = bareWords.join("");

    // What was typed, word for word, beats the same with filler words taken out: "The Young" that
    // is one answer's alias stays that answer even when "Young" alone is another's own name.
    const key = exact.has(full) ? full : bare && exact.has(bare) ? bare : null;
    if (key) {
      const id = exact.get(key)!;
      // the answer's own name, where either form is it (for this same answer)
      const named = own.has(key) || (key === full && !!bare && exact.get(bare) === id && own.has(bare));
      return { ok: true, answerId: id, canonical: canonicalById.get(id)!, matchedBy: "exact", normalized: full, distance: 0, alias: !named };
    }

    // Fuzzy: best distance per answer, within the edit limit for the input's length.
    // An input that only adds or drops whole words ("Michigan St" vs "Michigan") is not a typo.
    const best = new Map<string, number>();
    const forms: [string, string[]][] = [[full, words]];
    if (bare && bare !== full) forms.push([bare, bareWords]);
    for (const [form, fw] of forms) {
      const limit = maxEdits(form.length);
      if (limit === 0) continue;
      for (const fk of fuzzy) {
        if (startsWithWords(fw, fk.words) || startsWithWords(fk.words, fw)) continue;
        const d = damerauLevenshtein(form, fk.key, limit);
        if (d <= limit) {
          const prev = best.get(fk.answerId);
          if (prev === undefined || d < prev) best.set(fk.answerId, d);
        }
      }
    }
    if (best.size === 0) return { ok: false, reason: "no_match", normalized: full };
    const ranked = [...best].sort((a, b) => a[1] - b[1] || canonicalById.get(a[0])!.localeCompare(canonicalById.get(b[0])!));
    // every answer within reach, closest first, for the player to choose from
    const close = ranked.map(([id]) => id);
    // Accept a single candidate, or a clear winner. Two equally close answers: reject.
    if (ranked.length > 1 && ranked[0][1] === ranked[1][1]) return { ok: false, reason: "ambiguous", normalized: full, close };
    const [id, d] = ranked[0];
    return { ok: true, answerId: id, canonical: canonicalById.get(id)!, matchedBy: "fuzzy", normalized: full, distance: d, close };
  }

  return { promptId: prompt.id, exact, fuzzy, canonicalById, fillers, warnings, match };
}

/** Per-instance cache, keyed by prompt id + a content signature so admin edits rebuild it. */
const cache = new Map<string, { sig: string; m: CompiledMatcher }>();

function signature(p: Prompt): string {
  const s = JSON.stringify([p.fillers, activeAnswers(p).map((a) => [a.id, a.canonical, a.aliases])]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return `${s.length}:${h >>> 0}`;
}

export function getMatcher(p: Prompt): CompiledMatcher {
  const sig = signature(p);
  const hit = cache.get(p.id);
  if (hit && hit.sig === sig) return hit.m;
  const m = compileMatcher(p);
  cache.set(p.id, { sig, m });
  return m;
}

/** The key used for the "no reuse within a run" rule. */
export function reuseKey(canonical: string): string {
  return normalize(canonical);
}
