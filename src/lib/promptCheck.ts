/**
 * Tries a prompt's matcher against generated inputs, decoys and pasted guesses. "Problems" are
 * inputs that are matched wrongly (they fail); "warnings" are lists that look risky.
 */
import { damerauLevenshtein } from "./damerau";
import { compileMatcher, countsAtOnce, maxEdits, type CompiledMatcher } from "./matcher";
import { normalize, tokens } from "./normalize";
import { activeAnswers, type Answer, type Guess, type Prompt } from "./types";

export const BUILT_IN_DECOYS = ["asdf", "test", "idk", "none", "ucla", "the", "science", "studies", "a", ""];

export type Fix = { type: "add_alias" | "remove_alias"; answerId: string; answer: string; text: string } | { type: "add_filler"; text: string };

export interface Issue {
  kind: "unreachable" | "collision" | "decoy" | "shared_alias" | "guess" | "short_alias" | "no_alias" | "near_name";
  input: string;
  /** Canonical names; null for no match. */
  matched: string | null;
  expected: string | null;
  note: string;
  fix: Fix | null;
}

export interface PassedTest {
  input: string;
  /** The canonical name it matched, as it should; null when it should match nothing. */
  expected: string | null;
}

export interface CheckReport {
  promptId: string;
  text: string;
  passed: number;
  failed: number;
  problems: Issue[];
  warnings: Issue[];
  passedTests: PassedTest[];
}

const names = (a: Answer) => [a.canonical, ...a.aliases.map((x) => x.text)];

/** The fewest letters a name needs before the matcher forgives a typo in it. */
const MIN_TYPO_LEN = 5;

/** A dropped, swapped and replaced letter, in the middle of one word. */
function wordTypos(words: string[], k: number): string[] {
  const w = words[k];
  if (w.length < 3) return [];
  let m = Math.floor(w.length / 2);
  if (w[m] === w[m - 1]) m = Math.max(1, m - 1);
  const put = (v: string) => words.map((x, i) => (i === k ? v : x)).join(" ");
  return [
    put(w.slice(0, m) + w.slice(m + 1)),
    put(w.slice(0, m - 1) + w[m] + w[m - 1] + w.slice(m + 1)),
    put(w.slice(0, m) + (w[m].toLowerCase() === "x" ? "z" : "x") + w.slice(m + 1)),
  ];
}

const longestWord = (words: string[]) => words.reduce((best, w, i) => (w.length > words[best].length ? i : best), 0);

/**
 * One-letter slips the matcher should forgive: in the first and the longest word, and a trailing
 * "s". None for names it only takes exactly, or where the slip leaves too few letters for that.
 */
function typos(name: string): string[] {
  if (normalize(name).length < MIN_TYPO_LEN) return [];
  const words = name.split(" ");
  const out = [...wordTypos(words, 0), ...wordTypos(words, longestWord(words))];
  // only after a letter: nobody types "Jr.s" or "1s"
  if (/\p{L}$/u.test(name) && !/s$/i.test(name)) out.push(`${name}s`);
  return out.filter((t) => maxEdits(normalize(t).length) >= 1);
}

/** The name with its spaces gone, and with one too many. */
function spacing(name: string): string[] {
  const words = name.split(" ");
  const out: string[] = [];
  for (let i = 1; i < words.length; i++) out.push([...words.slice(0, i - 1), words[i - 1] + words[i], ...words.slice(i + 1)].join(" "));
  const k = longestWord(words);
  const w = words[k];
  if (w.length >= 4) {
    const m = Math.floor(w.length / 2);
    out.push(words.map((x, i) => (i === k ? `${w.slice(0, m)} ${w.slice(m)}` : x)).join(" "));
  }
  return out;
}

/**
 * "Royce" for "Royce Hall" when "hall" is a filler here. Not when another answer's name starts
 * with what's left: the matcher keeps the word then, so as not to guess.
 */
function withoutFiller(name: string, fillers: string[], otherNames: string[][]): string[] {
  const words = name.split(" ");
  if (words.length < 2 || !fillers.flatMap(tokens).includes(normalize(words.at(-1)!))) return [];
  const short = words.slice(0, -1).join(" ");
  const left = tokens(short);
  if (normalize(short).length < 2 || otherNames.some((n) => left.every((w, i) => n[i] === w))) return [];
  return [short];
}

/** Everything a player might reasonably type for one listed name. */
function variants(name: string, abbr: boolean, fillers: string[], otherNames: string[][]): string[] {
  const out = [name, name.toLowerCase(), name.toUpperCase(), name.replace(/&/g, " ").replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " "), `the ${name}`];
  for (const f of fillers) out.push(`${f} ${name}`, `${name} ${f}`);
  if (!abbr) out.push(...typos(name), ...spacing(name), ...withoutFiller(name, fillers, otherNames));
  return out;
}

/** What the game makes of one typed input, for the admin's "Try a guess". */
export interface Preview {
  answerId: string | null;
  answer: string | null;
  /** "typo" and "exact" for a match; why not, otherwise. */
  result: "exact" | "typo" | "too_short" | "no_match" | "ambiguous";
  distance: number;
  /** The alias it hit, if it was one rather than the answer's own name. */
  alias: string | null;
  /** Other answers within reach. */
  close: string[];
  /** Counts the moment it's submitted: its own name, an alias or a clear one-slip typo (`countsAtOnce`). */
  scores: boolean;
  /** No match, but "Did you mean" would offer this one answer (a weak match). */
  weak: string | null;
  /** It hit a narrower alias (`isNarrower`), so the player is asked first even though it's on the list. */
  narrower: boolean;
}

export function previewGuess(prompt: Prompt, m: CompiledMatcher, input: string): Preview {
  const r = m.match(input);
  const close = (r.close ?? []).filter((id) => !r.ok || id !== r.answerId).map((id) => m.canonicalById.get(id)!);
  if (!r.ok) return { answerId: null, answer: null, result: r.reason, distance: 0, alias: null, close, scores: false, weak: r.weak ? m.canonicalById.get(r.weak)! : null, narrower: false };
  const answer = activeAnswers(prompt).find((a) => a.id === r.answerId)!;
  const fillers = new Set(m.fillers.flatMap(tokens));
  const strip = (text: string) => tokens(text).filter((t) => !fillers.has(t)).join("");
  const typed = [normalize(input), strip(input)].filter(Boolean);
  let alias: string | null = null;
  if (r.matchedBy === "exact") {
    if (r.alias) alias = answer.aliases.find((x) => typed.includes(normalize(x.text)) || typed.includes(strip(x.text)))?.text ?? null;
  } else {
    // the matcher doesn't say which name the typo was closest to; the answer's own wins a tie
    const far = (text: string) => Math.min(...typed.flatMap((t) => [normalize(text), strip(text)].filter(Boolean).map((k) => damerauLevenshtein(t, k, 2))));
    const best = answer.aliases.reduce((found, x) => (far(x.text) < found.d ? { d: far(x.text), text: x.text } : found), { d: far(answer.canonical), text: null as string | null });
    alias = best.text;
  }
  return { answerId: r.answerId, answer: r.canonical, result: r.matchedBy === "fuzzy" ? "typo" : "exact", distance: r.distance, alias, close, scores: countsAtOnce(r), weak: null, narrower: !!r.narrower };
}

export function checkPrompt(prompt: Prompt, others: Prompt[]): CheckReport {
  const m: CompiledMatcher = compileMatcher(prompt);
  const answers = activeAnswers(prompt);
  const canonical = (id: string) => m.canonicalById.get(id) ?? id;
  const problems: Issue[] = [];
  const warnings: Issue[] = [];
  const passedTests: PassedTest[] = [];
  /** The matcher only sees the words, so inputs with the same words are one test. */
  const tried = new Set<string>();
  const failedKeys = new Set<string>();
  let tests = 0;

  const aliasOf = (answerId: string, input: string) => {
    const keys = new Set([normalize(input), tokens(input).filter((t) => !m.fillers.flatMap(tokens).includes(t)).join("")]);
    return answers.find((a) => a.id === answerId)?.aliases.find((x) => keys.has(normalize(x.text)));
  };

  /** What would make `input` go to `expected` (null: to nothing). */
  function fixFor(input: string, expected: string | null, got: string | null): Fix | null {
    const key = normalize(input);
    const owner = m.exact.get(key);
    if (expected && key.length >= 2 && (!owner || owner === expected)) return { type: "add_alias", answerId: expected, answer: canonical(expected), text: input };
    const alias = got ? aliasOf(got, input) : undefined;
    return got && alias ? { type: "remove_alias", answerId: got, answer: canonical(got), text: alias.text } : null;
  }

  function run(input: string, expected: string | null, kind: "generated" | "decoy" | "guess") {
    const id = `${kind === "guess" ? "guess:" : ""}${tokens(input).join(" ")}>${expected}`;
    if (tried.has(id)) return;
    tried.add(id);
    tests++;
    const r = m.match(input);
    const got = r.ok ? r.answerId : null;
    if (got === expected) return void passedTests.push({ input, expected: expected && canonical(expected) });
    const found: Issue = {
      kind: kind === "guess" ? "guess" : kind === "decoy" ? "decoy" : got ? "collision" : "unreachable",
      input,
      matched: got && canonical(got),
      expected: expected && canonical(expected),
      note: !r.ok && r.reason === "ambiguous" ? "equally close to two answers" : "",
      fix: fixFor(input, expected, got),
    };
    const key = `${normalize(input)}>${expected}`;
    if (failedKeys.has(key)) return void tests--;
    failedKeys.add(key);
    problems.push(found);
  }

  for (const a of answers) {
    const otherNames = answers.filter((o) => o !== a).flatMap((o) => names(o).map(tokens));
    const listed = [{ text: a.canonical, kind: "canonical" }, ...a.aliases];
    for (const { text, kind } of listed) for (const input of variants(text, kind === "abbr", prompt.fillers, otherNames)) run(input, a.id, "generated");
  }

  // a name listed here is a right answer here, wherever else it's listed
  const own = new Set(answers.flatMap(names).map(normalize));
  for (const input of BUILT_IN_DECOYS) run(input, null, "decoy");
  for (const other of others) {
    if (other.id === prompt.id || other.status !== "approved") continue;
    for (const a of activeAnswers(other)) if (!own.has(normalize(a.canonical))) run(a.canonical, null, "decoy");
  }

  for (const g of prompt.guesses ?? []) {
    if (g.answerId && !m.canonicalById.has(g.answerId)) {
      tests++;
      problems.push({ kind: "guess", input: g.input, matched: null, expected: null, note: "expects an answer that has been deleted", fix: null });
    } else run(g.input, g.answerId, "guess");
  }

  // the same alias under two answers
  const holders = new Map<string, { answer: Answer; text: string }[]>();
  for (const a of answers) {
    for (const text of new Map(names(a).map((n) => [normalize(n), n])).values()) {
      const key = normalize(text);
      holders.set(key, [...(holders.get(key) ?? []), { answer: a, text }]);
    }
  }
  for (const list of holders.values()) {
    if (list.length < 2) continue;
    const [first, second] = list;
    const listed = second.answer.aliases.find((x) => x.text === second.text);
    tests++;
    problems.push({
      kind: "shared_alias",
      input: second.text,
      matched: first.answer.canonical,
      expected: second.answer.canonical,
      note: "listed under two answers",
      fix: listed ? { type: "remove_alias", answerId: second.answer.id, answer: second.answer.canonical, text: listed.text } : null,
    });
  }

  const warn = (kind: Issue["kind"], input: string, expected: string, matched: string | null, note: string) => warnings.push({ kind, input, expected, matched, note, fix: null });
  const all = answers.flatMap((a) => names(a).map((text, i) => ({ a, text, key: normalize(text), alias: i > 0 })));
  const seen = new Set<string>();
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const x = all[i];
      const y = all[j];
      if (x.a === y.a || damerauLevenshtein(x.key, y.key, 1) !== 1) continue;
      const short = x.alias && y.alias && Math.min(x.key.length, y.key.length) <= 4;
      const near = x.key.length >= 5 && y.key.length >= 5;
      const pair = `${short ? "short" : "near"}:${x.a.id}:${y.a.id}`;
      if ((!short && !near) || seen.has(pair)) continue;
      seen.add(pair);
      if (short) warn("short_alias", x.text, x.a.canonical, y.a.canonical, `one letter from “${y.text}”`);
      else warn("near_name", x.text, x.a.canonical, y.a.canonical, `one typo from “${y.text}”`);
    }
  }
  for (const a of answers) {
    if (a.aliases.length === 0 && tokens(a.canonical).length >= 3) warn("no_alias", a.canonical, a.canonical, null, "3 or more words and no alias; players will likely shorten it");
  }

  return { promptId: prompt.id, text: prompt.text, passed: tests - problems.length, failed: problems.length, problems, warnings, passedTests };
}

export const describeFix = (f: Fix) => (f.type === "add_filler" ? `add filler “${f.text}”` : `${f.type === "add_alias" ? "add" : "remove"} alias “${f.text}” ${f.type === "add_alias" ? "to" : "from"} ${f.answer}`);

export const describeIssue = (i: Issue) =>
  i.kind === "no_alias" || i.kind === "short_alias" || i.kind === "near_name"
    ? `${i.expected}: ${i.note}${i.matched ? ` (${i.matched})` : ""}`
    : `“${i.input}” matched ${i.matched ?? "nothing"}, should match ${i.expected ?? "nothing"}${i.note ? ` (${i.note})` : ""}`;

/**
 * Reads pasted "input => expected answer" and "input => none" lines. `errors` lists the lines
 * that can't be read or name no answer of this prompt.
 */
export function parseGuesses(prompt: Prompt, text: string): { guesses: Guess[]; errors: number[] } {
  const byName = new Map(activeAnswers(prompt).flatMap((a) => names(a).map((n) => [normalize(n), a.id] as const)));
  const guesses: Guess[] = [];
  const errors: number[] = [];
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const [input, expected, ...rest] = line.split("=>").map((s) => s.trim());
    const answerId = expected?.toLowerCase() === "none" ? null : byName.get(normalize(expected ?? ""));
    if (!input || input.length > 80 || rest.length || answerId === undefined) errors.push(i + 1);
    else guesses.push({ input, answerId });
  });
  return { guesses, errors };
}

export function formatGuesses(prompt: Prompt): string {
  const byId = new Map(prompt.answers.map((a) => [a.id, a.canonical]));
  return (prompt.guesses ?? []).map((g) => `${g.input} => ${g.answerId ? (byId.get(g.answerId) ?? g.answerId) : "none"}`).join("\n");
}
