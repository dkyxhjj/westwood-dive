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
  | {
      ok: true;
      answerId: string;
      canonical: string;
      matchedBy: "exact" | "fuzzy";
      normalized: string;
      distance: number;
      close?: string[];
      alias?: boolean;
      /** It matched a narrower alias (`isNarrower`): asked about first, never counted at once. */
      narrower?: boolean;
      /** A typo: the form of what was typed that matched, and the words of the name it matched. */
      via?: { typed: string[]; name: string[] };
    }
  | {
      ok: false;
      reason: "too_short" | "no_match" | "ambiguous";
      normalized: string;
      close?: string[];
      /** No match, but one answer is a likely meaning (`weakMatch`): only ever offered, never counted. */
      weak?: string;
    };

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

/** Small words that never make two names different. */
const SMALL = new Set(
  "a an and as at by for from in into of on or the to up with i me my our we you your it is was were am be been got get getting had have has just really so too very did do ucla".split(" "),
);
/** Words that only say where something is or what kind of place or thing it is. */
const KIND = new Set(
  "westwood la building hall center campus school college university community city county national state park beach island district village restaurant cafe shop store truck apartment apt fee cost charge jr sr ii iii day weekend dj men women".split(" "),
);

/** A word without its plural ending, for comparing names. */
function singular(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  return w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
}

/**
 * Whether an alias is a narrower thing filed under a broader answer: it has every word of the
 * answer's own name plus a word that adds meaning ("Diddy Riese Cookie" under "Cookie"). `plain`
 * are words that add none on this prompt: its own wording and its fillers.
 */
export function isNarrower(alias: string[], name: string[], plain: Set<string>): boolean {
  const has = new Set(alias.map(singular));
  const own = new Set(name.map(singular));
  const key = [...own].filter((w) => !SMALL.has(w));
  if (!key.length || !key.every((w) => has.has(w))) return false;
  return [...has].some((w) => !own.has(w) && !SMALL.has(w) && !KIND.has(w) && !plain.has(w) && w.length > 1 && !/\p{N}/u.test(w));
}

/** A Roman numeral, as typed in a name ("iv", "xii"). */
const ROMAN = /^(?=[mdclxvi])m*(c[md]|d?c{0,3})(x[cl]|l?x{0,3})(i[xv]|v?i{0,3})$/;

/**
 * Whether the typed last word lets a one-slip typo count at once. A word of the matched name
 * always does. Otherwise: 1 or 2 letters, a digit or a Roman numeral never do (so "Engineering V"
 * or "Engineering 5" doesn't become "Engineering IV"); 3 letters only when the name's last word
 * has 4 or more ("Boelter Hal"); 4 or more letters always do.
 */
export function lastWordCounts(last: string, name: string[]): boolean {
  if (name.includes(last)) return true;
  if (last.length <= 2 || /\p{N}/u.test(last) || ROMAN.test(last)) return false;
  if (last.length === 3) return (name.at(-1)?.length ?? 0) >= 4;
  return true;
}

/**
 * Whether a match counts the moment it's submitted: the answer's own name, a listed alias, or a
 * clear-winner typo of one slip, when what was typed has 6 or more letters, keeps the name's first
 * letter, and its last word passes `lastWordCounts`. Anything else near gets "Did you mean".
 */
export function countsAtOnce(m: MatchResult): boolean {
  if (!m.ok || m.narrower) return false;
  if (m.matchedBy === "exact") return true;
  if (m.distance !== 1 || !m.via) return false;
  const typed = m.via.typed.join("");
  const name = m.via.name.join("");
  return typed.length >= 6 && typed[0] === name[0] && lastWordCounts(m.via.typed.at(-1)!, m.via.name);
}

/** Edits allowed for a weak match of this length: 2 for 7 to 11 letters, 3 for 12 or more. */
export function weakEdits(len: number): number {
  if (len < 7) return 0;
  if (len <= 11) return 2;
  return 3;
}

/** `a` and `b` differ only by two neighbouring letters swapped. */
function swapped(a: string, b: string): boolean {
  if (a.length !== b.length || a === b) return false;
  const i = [...a].findIndex((c, k) => c !== b[k]);
  return i < a.length - 1 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

const letters = (words: string[]) => words.reduce((n, w) => n + w.length, 0);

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
  /** Keys of aliases that are narrower than their answer. */
  const narrow = new Set<string>();
  const plain = new Set([...fillerSet, ...tokens(prompt.text)].map(singular));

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
      else if (!own.has(key) && isNarrower(words, tokens(a.canonical), plain)) narrow.add(key);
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
      return { ok: true, answerId: id, canonical: canonicalById.get(id)!, matchedBy: "exact", normalized: full, distance: 0, alias: !named, ...(!named && narrow.has(key) ? { narrower: true } : {}) };
    }

    // Fuzzy: best distance per answer, within the edit limit for the input's length.
    // An input that only adds or drops whole words ("Michigan St" vs "Michigan") is not a typo.
    const best = new Map<string, { d: number; typed: string[]; name: string[] }>();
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
          if (prev === undefined || d < prev.d) best.set(fk.answerId, { d, typed: fw, name: fk.words });
        }
      }
    }
    if (best.size === 0) {
      const weak = weakMatch(forms);
      return { ok: false, reason: "no_match", normalized: full, ...(weak ? { weak } : {}) };
    }
    const ranked = [...best].sort((a, b) => a[1].d - b[1].d || canonicalById.get(a[0])!.localeCompare(canonicalById.get(b[0])!));
    // every answer within reach, closest first, for the player to choose from
    const close = ranked.map(([id]) => id);
    // Accept a single candidate, or a clear winner. Two equally close answers: reject.
    if (ranked.length > 1 && ranked[0][1].d === ranked[1][1].d) return { ok: false, reason: "ambiguous", normalized: full, close };
    const [id, { d, typed, name }] = ranked[0];
    return { ok: true, answerId: id, canonical: canonicalById.get(id)!, matchedBy: "fuzzy", normalized: full, distance: d, close, via: { typed, name }, ...(narrow.has(name.join("")) ? { narrower: true } : {}) };
  }

  /**
   * Tried only when nothing else matched: the one answer what was typed most likely means, or
   * nothing when none or several fit, so a vague word never lists answers.
   */
  function weakMatch(forms: [string, string[]][]): string | undefined {
    const fits = new Set<string>();
    for (const [form, fw] of forms) {
      for (const n of names) {
        const key = n.words.join("");
        // two neighbours swapped in a short name ("csni" for CNSI)
        if (form.length >= 3 && form.length <= 5 && swapped(form, key)) fits.add(n.answerId);
        // one final "s" missing or extra
        if (form === `${key}s` || key === `${form}s`) fits.add(n.answerId);
        // two or more words, all whole words of the name, at least half its letters
        if (fw.length >= 2 && fw.every((w) => n.words.includes(w)) && letters(fw) * 2 >= key.length) fits.add(n.answerId);
        // the name's every word, said at more length, the name at least half of it
        if (fw.length >= 2 && fw.length > n.words.length && n.words.every((w) => fw.includes(w)) && key.length * 2 >= form.length) fits.add(n.answerId);
      }
      // one more edit than a typo gets, with the same first letter
      const limit = weakEdits(form.length);
      if (limit === 0) continue;
      for (const fk of fuzzy) {
        if (fk.key[0] !== form[0] || startsWithWords(fw, fk.words) || startsWithWords(fk.words, fw)) continue;
        if (damerauLevenshtein(form, fk.key, limit) <= limit) fits.add(fk.answerId);
      }
    }
    return fits.size === 1 ? [...fits][0] : undefined;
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
