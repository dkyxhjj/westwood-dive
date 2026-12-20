import { normalize } from "./normalize";
import { TIERS } from "./scoring";
import type { Answer, TierName } from "./types";

export function aliasKind(text: string): "abbr" | "alias" {
  return normalize(text).length <= 4 || (/[A-Z]/.test(text) && text === text.toUpperCase()) ? "abbr" : "alias";
}

export function slug(s: string) {
  return normalize(s).slice(0, 40) || `a${Date.now()}`;
}

export interface Problem {
  /** Line number in the pasted text, counting blank lines. */
  line: number;
  message: string;
}

export interface PreviewRow {
  line: number;
  canonical: string;
  aliases: string[];
  /** Tier name, the unknown word as typed, or "" when blank. */
  tier: string;
}

export interface ParsedImport {
  text: string;
  category: string;
  /** Line 3, for whoever reviews the list; "" when left out. */
  note: string;
  /** Line 4's source links; empty when left out. */
  links: string[];
  /** The note says "complete set". */
  completeSet: boolean;
  rows: PreviewRow[];
  answers: Answer[];
  problems: Problem[];
}

/** Splits one CSV line. A quoted field may hold commas, and "" inside it is a quote mark. */
function csvFields(line: string): string[] | null {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (line[i + 1] === '"') field += line[++i];
      else quoted = false;
    } else if (ch === '"' && !field.trim()) {
      field = "";
      quoted = true;
    } else if (ch === ",") {
      fields.push(field.trim());
      field = "";
    } else field += ch;
  }
  if (quoted) return null;
  fields.push(field.trim());
  return fields;
}

const findTier = (word: string): TierName | undefined => TIERS.find((t) => t.name.toLowerCase() === word.toLowerCase())?.name;

/** True for a line shaped like "name,aliases,tier", which means the category line was left out. */
function looksLikeAnswer(line: string): boolean {
  const f = csvFields(line);
  return f?.length === 3 && (f[2] === "" || !!findTier(f[2]));
}

/** The links on a "https://a | https://b" line, or none if it holds anything else. */
function sourceLinks(line: string): string[] {
  const parts = line.split("|").map((s) => s.trim()).filter(Boolean);
  return parts.every((p) => /^https?:\/\/\S+$/i.test(p)) ? parts : [];
}

const saysCompleteSet = (note: string) => /\bcomplete set\b/i.test(note);

/**
 * Reads the import block: prompt text, category, an optional source note line, an optional
 * line of source links separated by |, then one "canonical,aliases,tier" per line.
 * A third line counts as the note if links follow it or it ends like a sentence.
 * Blank lines are skipped. Every problem found is reported; nothing is saved here.
 */
export function parseImport(input: string): ParsedImport {
  const lines = input
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\r|\n/)
    .map((text, i) => ({ text: text.trim(), line: i + 1 }))
    .filter((l) => l.text);
  const problems: Problem[] = [];
  const rows: PreviewRow[] = [];
  const answers: Answer[] = [];

  const [first, second] = lines;
  const noCategory = !!second && looksLikeAnswer(second.text);
  if (!first) problems.push({ line: 1, message: "Missing prompt" });
  if (!second || noCategory) problems.push({ line: second?.line ?? (first?.line ?? 0) + 1, message: "Missing category" });

  let body = lines.slice(noCategory ? 1 : 2);
  let note = "";
  const head = body[0]?.text ?? "";
  if (head && !sourceLinks(head).length && (head.endsWith(".") || sourceLinks(body[1]?.text ?? "").length || (saysCompleteSet(head) && !looksLikeAnswer(head)))) {
    note = head;
    body = body.slice(1);
  }
  const links = sourceLinks(body[0]?.text ?? "");
  if (links.length) body = body.slice(1);
  if (body[0]?.text === "canonical,aliases,tier") body = body.slice(1);

  /** normalized name or alias -> the answer that claimed it first */
  const names = new Map<string, number>();
  const taken = new Map<string, { line: number; canonical: string }>();
  const parsed: { line: number; canonical: string; aliases: string[] }[] = [];

  for (const { text, line } of body) {
    const problem = (message: string) => problems.push({ line, message });
    const fields = csvFields(text);
    if (!fields) {
      problem("A quoted field is missing its closing quote");
      continue;
    }
    if (fields.length > 3) problem('Too many fields; put quotes around a name that has a comma ("Name, with comma")');
    const [canonical = "", aliasField = "", word = ""] = fields;
    const aliases = aliasField.split("|").map((s) => s.trim()).filter(Boolean);
    const tier = word ? findTier(word) : undefined;
    rows.push({ line, canonical, aliases, tier: tier ?? word });
    if (word && !tier) problem(`Unknown tier "${word}" (use common, uncommon, rare, epic or legendary)`);

    const key = normalize(canonical);
    if (!key) {
      problem("Empty answer name");
      continue;
    }
    if (key.length < 2) problem(`"${canonical}" is too short to be typed as an answer`);
    if (canonical.length > 80) problem(`"${canonical}" is longer than the 80 characters a player can type`);
    const earlier = names.get(key);
    if (earlier !== undefined) problem(`"${canonical}" is the same name as line ${earlier}`);
    else names.set(key, line);
    parsed.push({ line, canonical, aliases });

    let id = slug(canonical);
    while (answers.some((a) => a.id === id)) id += "x";
    answers.push({ id, canonical, aliases: [], prior: 1, ...(tier ? { tier } : {}) });
  }

  // Names first, so an alias is checked against every answer's name, including later ones.
  for (const p of parsed) if (!taken.has(normalize(p.canonical))) taken.set(normalize(p.canonical), p);
  parsed.forEach((p, i) => {
    for (const alias of p.aliases) {
      const key = normalize(alias);
      if (key.length < 2) {
        problems.push({ line: p.line, message: `Alias "${alias}" is too short to be typed` });
        continue;
      }
      const owner = taken.get(key);
      if (owner && normalize(owner.canonical) !== normalize(p.canonical)) {
        problems.push({ line: p.line, message: `Alias "${alias}" collides with "${owner.canonical}" on line ${owner.line}` });
        continue;
      }
      taken.set(key, p);
      // An alias that only repeats the name (or another alias) adds nothing.
      if (key !== normalize(p.canonical) && !answers[i].aliases.some((a) => normalize(a.text) === key)) {
        answers[i].aliases.push({ text: alias, kind: aliasKind(alias) });
      }
    }
  });

  if (body.length === 0) problems.push({ line: (lines[lines.length - 1]?.line ?? 0) + 1, message: "No answers" });
  problems.sort((a, b) => a.line - b.line);
  return { text: first?.text ?? "", category: noCategory ? "" : (second?.text ?? ""), note, links, completeSet: saysCompleteSet(note), rows, answers, problems };
}
