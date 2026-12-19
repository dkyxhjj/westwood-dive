/**
 * Tries a prompt's matcher against generated inputs, decoys and pasted guesses. "Problems" are
 * inputs that are matched wrongly (they fail); "warnings" are lists that look risky.
 */
import { damerauLevenshtein } from "./damerau";
import { compileMatcher, type CompiledMatcher } from "./matcher";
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

export interface CheckReport {
  promptId: string;
  text: string;
  passed: number;
  failed: number;
  problems: Issue[];
  warnings: Issue[];
}

const names = (a: Answer) => [a.canonical, ...a.aliases.map((x) => x.text)];

/** A dropped, swapped and replaced letter, in the middle of the longest word. */
function typos(name: string): string[] {
  const words = name.split(" ");
  const k = words.reduce((best, w, i) => (w.length > words[best].length ? i : best), 0);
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

/** Everything a player might reasonably type for one listed name. */
function variants(name: string, fillers: string[]): string[] {
  const out = [name, name.toLowerCase(), name.toUpperCase(), name.replace(/&/g, " ").replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " "), `the ${name}`];
  for (const f of fillers) out.push(`${f} ${name}`, `${name} ${f}`);
  if (normalize(name).length > 8) out.push(...typos(name));
  return out;
}

export function checkPrompt(prompt: Prompt, others: Prompt[]): CheckReport {
  const m: CompiledMatcher = compileMatcher(prompt);
  const answers = activeAnswers(prompt);
  const canonical = (id: string) => m.canonicalById.get(id) ?? id;
  const problems: Issue[] = [];
  const warnings: Issue[] = [];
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
    if (got === expected) return;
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

  for (const a of answers) for (const name of names(a)) for (const input of variants(name, prompt.fillers)) run(input, a.id, "generated");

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

  return { promptId: prompt.id, text: prompt.text, passed: tests - problems.length, failed: problems.length, problems, warnings };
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
