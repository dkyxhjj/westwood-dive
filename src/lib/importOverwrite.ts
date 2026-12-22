/**
 * An import that overwrites a prompt that already exists: how the file's list and the stored one
 * combine, what changes, and the stored prompt written back out in the import format (to undo).
 * Pure: the caller reads the store, saves the result and checks the rules that need the server.
 */
import type { ParsedImport } from "./importAnswers";
import { slug } from "./importAnswers";
import { compileMatcher } from "./matcher";
import { normalize } from "./normalize";
import { DEFAULT_TIER } from "./scoring";
import { activeAnswers, type Alias, type Answer, type Prompt, type TierName } from "./types";

/** The tier an answer scores: set by hand, else its rank bucket, else the default. */
export const effectiveTier = (a: Answer): TierName => a.tier ?? a.rankTier ?? DEFAULT_TIER;

export interface ImportChanges {
  /** Names in the file that weren't active answers; `restored` ones come back under their old id. */
  added: { name: string; restored: boolean }[];
  /** Active answers whose name isn't in the file; `kept` says whether they stay. */
  answersNotInFile: { name: string; kept: boolean }[];
  /** Aliases of answers that stay, left out of the file. */
  aliasesNotInFile: { alias: string; answer: string; kept: boolean }[];
  /** Aliases the file gives to a different answer, or makes an answer of their own. */
  aliasesMoved: { alias: string; from: string; to: string }[];
  /** Answers in both whose tier changes, as scored (rank buckets included). */
  tiers: { answer: string; from: TierName; to: TierName }[];
}

export interface CombineOptions {
  /** "Keep answers and aliases that aren't in this file". Off: the file replaces the list exactly. */
  keep: boolean;
  /** The preview's complete-set box; left out, it starts ticked if the prompt or the file says so. */
  completeSet?: boolean;
  /** Pacific date for asOf. */
  today: string;
  /** Ids of active answers that have ever scored: those are hidden when they go, never removed. */
  scored: ReadonlySet<string>;
}

export interface CombinedImport {
  prompt: Prompt;
  changes: ImportChanges;
  /** Active answers once saved. */
  active: number;
  /** Matching warnings the result has that the stored prompt didn't. Any one refuses the save. */
  newWarnings: string[];
}

const withoutHidden = ({ hidden: _, ...a }: Answer): Answer => a;

/** The note and links lines as one stored source note, as a new import saves them. */
export const sourceNoteOf = (note: string, links: string[]) => [note, links.length ? `Sources: ${links.join(" | ")}` : ""].filter(Boolean).join("\n");

/**
 * The stored prompt with the file's list. Same record: id, status, position, lastUsedOn, fillers,
 * guesses and sourceUrl stay, so dives, runs, counts and reports keep pointing at it.
 *
 * Answers match by normalized name only, never by alias, since a file may make an old alias an
 * answer of its own. A match keeps its id, prior and rankTier; the file's spelling wins, and its
 * tier unless blank. A hidden answer named again comes back under its old id without its old
 * aliases (as addAnswer does). The file wins every clash: a kept alias that the file uses
 * elsewhere goes, and an old answer whose name the file uses as an alias can't be kept.
 */
export function combineImport(old: Prompt, file: ParsedImport, opts: CombineOptions): CombinedImport {
  const { keep, scored } = opts;
  const oldActive = activeAnswers(old);
  const activeByKey = new Map(oldActive.map((a) => [normalize(a.canonical), a]));
  const hiddenByKey = new Map(old.answers.filter((a) => a.hidden).map((a) => [normalize(a.canonical), a]));

  /** Every name and alias in the file -> the file answer (index) it belongs to. */
  const claimed = new Map<string, number>();
  file.answers.forEach((f, i) => {
    for (const text of [f.canonical, ...f.aliases.map((x) => x.text)]) if (!claimed.has(normalize(text))) claimed.set(normalize(text), i);
  });

  const usedIds = new Set(old.answers.map((a) => a.id));
  const matched = new Set<string>();
  const restoredIds = new Set<string>();
  const fromFile: Answer[] = file.answers.map((f) => {
    const key = normalize(f.canonical);
    const was = activeByKey.get(key);
    if (was) {
      matched.add(was.id);
      // an alias the file repeats keeps its stored kind
      const aliases: Alias[] = f.aliases.map((x) => was.aliases.find((o) => o.text === x.text) ?? x);
      if (keep) {
        for (const o of was.aliases) {
          const k = normalize(o.text);
          // listed in the file (for this answer or another one): the file says where it goes
          if (claimed.has(k) || aliases.some((x) => normalize(x.text) === k)) continue;
          aliases.push(o);
        }
      }
      return { ...was, canonical: f.canonical, aliases, tier: f.tier ?? was.tier };
    }
    const gone = hiddenByKey.get(key);
    if (gone) {
      restoredIds.add(gone.id);
      return { ...withoutHidden(gone), canonical: f.canonical, aliases: f.aliases, tier: f.tier };
    }
    // parseImport only kept ids apart within the file: none may equal one on the prompt
    let id = slug(f.canonical);
    while (usedIds.has(id)) id += "x";
    usedIds.add(id);
    return { id, canonical: f.canonical, aliases: f.aliases, prior: 1, ...(f.tier ? { tier: f.tier } : {}) };
  });

  const kept: Answer[] = [];
  const hiddenNow: Answer[] = [];
  const answersNotInFile: ImportChanges["answersNotInFile"] = [];
  for (const o of oldActive) {
    if (matched.has(o.id)) continue;
    // an answer whose name is now an alias of another in the file can't stay
    const stays = keep && !claimed.has(normalize(o.canonical));
    answersNotInFile.push({ name: o.canonical, kept: stays });
    if (stays) kept.push({ ...o, aliases: o.aliases.filter((x) => !claimed.has(normalize(x.text))) });
    else if (scored.has(o.id)) hiddenNow.push({ ...o, hidden: true });
  }
  const stillHidden = old.answers.filter((a) => a.hidden && !restoredIds.has(a.id));

  const answers = [...fromFile, ...kept, ...stillHidden, ...hiddenNow];
  const completeSet = opts.completeSet ?? (!!old.completeSet || file.completeSet);
  const { completeSet: _c, ...rest } = old;
  const prompt: Prompt = {
    ...rest,
    text: file.text,
    category: file.category,
    // a file with no note or links keeps the old note
    sourceNote: file.note || file.links.length ? sourceNoteOf(file.note, file.links) : old.sourceNote,
    asOf: opts.today,
    answers,
    ...(completeSet ? { completeSet: true } : {}),
  };

  // What changes, for the preview.
  const resultById = new Map(answers.map((a) => [a.id, a]));
  const added = fromFile.filter((a) => !matched.has(a.id)).map((a) => ({ name: a.canonical, restored: restoredIds.has(a.id) }));
  const aliasesNotInFile: ImportChanges["aliasesNotInFile"] = [];
  const aliasesMoved: ImportChanges["aliasesMoved"] = [];
  const tiers: ImportChanges["tiers"] = [];
  for (const o of oldActive) {
    const now = resultById.get(o.id);
    const staysActive = !!now && !now.hidden;
    for (const x of o.aliases) {
      const owner = claimed.get(normalize(x.text));
      if (owner !== undefined) {
        const to = fromFile[owner];
        if (to.id !== o.id) aliasesMoved.push({ alias: x.text, from: o.canonical, to: normalize(to.canonical) === normalize(x.text) ? `${to.canonical} (its own answer)` : to.canonical });
      } else if (staysActive) {
        // aliases of an answer that goes are listed with the answer
        aliasesNotInFile.push({ alias: x.text, answer: now.canonical, kept: now.aliases.includes(x) });
      }
    }
    if (matched.has(o.id) && now && effectiveTier(o) !== effectiveTier(now)) tiers.push({ answer: now.canonical, from: effectiveTier(o), to: effectiveTier(now) });
  }

  const before = new Set(compileMatcher(old).warnings);
  return {
    prompt,
    changes: { added, answersNotInFile, aliasesNotInFile, aliasesMoved, tiers },
    active: activeAnswers(prompt).length,
    newWarnings: compileMatcher(prompt).warnings.filter((w) => !before.has(w)),
  };
}

/** A CSV field, quoted when it holds a comma or a quote mark. */
function field(s: string): string {
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * The prompt as it is now, in the import format: importing it with "keep" unticked brings back
 * the same active answers, aliases and tiers. Each tier is written as it scores (rank buckets
 * included), so a tier the file changed goes back too.
 */
export function importText(p: Prompt): string {
  const links: string[] = [];
  const noteParts: string[] = [];
  for (const line of p.sourceNote.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = /^Sources:\s*(.*)$/i.exec(line);
    const urls = m ? m[1].split("|").map((s) => s.trim()).filter(Boolean) : [];
    if (urls.length && urls.every((u) => /^https?:\/\/\S+$/i.test(u))) links.push(...urls);
    else noteParts.push(line);
  }
  let note = noteParts.join(" ");
  // the reader only takes a third line as the note if links follow it or it ends like a sentence
  if (note && !links.length && !/[.!?]$/.test(note)) note += ".";
  const lines = [p.text, p.category];
  if (note) lines.push(note);
  if (links.length) lines.push(links.join(" | "));
  lines.push("canonical,aliases,tier");
  for (const a of activeAnswers(p)) lines.push([field(a.canonical), field(a.aliases.map((x) => x.text).join("|")), effectiveTier(a).toLowerCase()].join(","));
  return `${lines.join("\n")}\n`;
}
