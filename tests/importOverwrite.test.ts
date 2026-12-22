import { describe, expect, it } from "vitest";
import { parseImport } from "@/lib/importAnswers";
import { combineImport, effectiveTier, importText } from "@/lib/importOverwrite";
import { activeAnswers, type Answer, type Prompt } from "@/lib/types";

const answer = (id: string, canonical: string, aliases: string[] = [], extra: Partial<Answer> = {}): Answer => ({
  id,
  canonical,
  aliases: aliases.map((text) => ({ text, kind: "alias" })),
  prior: 1,
  ...extra,
});

const stored = (answers: Answer[], extra: Partial<Prompt> = {}): Prompt => ({
  id: "la-hoods",
  text: "Name an LA neighborhood (ex. Westwood)",
  category: "la-neighborhood",
  sourceNote: "Old note.",
  sourceUrl: "https://example.com/old",
  asOf: "2026-01-01",
  status: "approved",
  fillers: ["district"],
  guesses: [{ input: "dtla", answerId: "downtown" }],
  position: 4,
  lastUsedOn: "dive-3",
  answers,
  ...extra,
});

const file = (lines: string[], head = ["Name an LA neighborhood", "la-neighborhood"]) => {
  const parsed = parseImport([...head, ...lines].join("\n"));
  expect(parsed.problems).toEqual([]);
  return parsed;
};

const opts = (keep: boolean, scored: string[] = []) => ({ keep, today: "2026-12-22", scored: new Set(scored) });
const names = (p: Prompt) => activeAnswers(p).map((a) => a.canonical);
const byName = (p: Prompt, name: string) => p.answers.find((a) => a.canonical === name)!;

describe("combineImport", () => {
  const old = stored([
    answer("downtown", "Downtown", ["DTLA", "Little Tokyo"], { prior: 5, rankTier: "Common" }),
    answer("westwood", "Westwood", ["Westwood Village"], { tier: "Uncommon", prior: 3, rankTier: "Uncommon" }),
    answer("echo", "Echo Park", ["Echo"], { prior: 2, rankTier: "Rare" }),
    answer("silverlake", "Silver Lake", [], { hidden: true }),
  ]);

  it("keeps the record, its answer ids, priors and rank tiers, and takes the file's wording", () => {
    const { prompt } = combineImport(old, file(["downtown,DTLA,common", "WESTWOOD,Westwood Village,rare", "Echo Park,Echo,"]), opts(true));
    expect(prompt).toMatchObject({ id: "la-hoods", status: "approved", position: 4, lastUsedOn: "dive-3", fillers: ["district"], sourceUrl: "https://example.com/old" });
    expect(prompt.guesses).toEqual(old.guesses);
    expect(prompt.text).toBe("Name an LA neighborhood");
    expect(prompt.asOf).toBe("2026-12-22");
    // no note or links in the file: the old note stays
    expect(prompt.sourceNote).toBe("Old note.");
    expect(byName(prompt, "downtown")).toMatchObject({ id: "downtown", prior: 5, rankTier: "Common", tier: "Common" });
    // the file's spelling and tier win
    expect(byName(prompt, "WESTWOOD")).toMatchObject({ id: "westwood", prior: 3, tier: "Rare" });
  });

  it("keeps the old tier when the file's is blank", () => {
    const { prompt, changes } = combineImport(old, file(["Downtown,,", "Westwood,,", "Echo Park,,"]), opts(true));
    expect(byName(prompt, "Westwood").tier).toBe("Uncommon");
    expect(byName(prompt, "Echo Park").tier).toBeUndefined();
    expect(effectiveTier(byName(prompt, "Echo Park"))).toBe("Rare");
    expect(changes.tiers).toEqual([]);
  });

  it("lists tier changes as scored, old to new", () => {
    const { changes } = combineImport(old, file(["Downtown,,epic", "Westwood,,uncommon", "Echo Park,,"]), opts(true));
    expect(changes.tiers).toEqual([{ answer: "Downtown", from: "Common", to: "Epic" }]);
  });

  it("matches by name only, so an old alias can become an answer of its own", () => {
    const { prompt, changes } = combineImport(old, file(["Downtown,DTLA,common", "Little Tokyo,,rare", "Westwood,,", "Echo Park,,"]), opts(true));
    expect(byName(prompt, "Little Tokyo")).toMatchObject({ id: "littletokyo", prior: 1, tier: "Rare" });
    expect(byName(prompt, "Downtown").aliases.map((a) => a.text)).toEqual(["DTLA"]);
    expect(changes.aliasesMoved).toEqual([{ alias: "Little Tokyo", from: "Downtown", to: "Little Tokyo (its own answer)" }]);
    expect(changes.added).toEqual([{ name: "Little Tokyo", restored: false }]);
  });

  it("brings a hidden answer back under its old id, without its old aliases", () => {
    const withAliases = stored([...old.answers.slice(0, 3), answer("silverlake", "Silver Lake", ["Silverlake"], { hidden: true, tier: "Epic" })]);
    const { prompt, changes } = combineImport(withAliases, file(["Downtown,,", "Westwood,,", "Echo Park,,", "Silver Lake,SL,"]), opts(true));
    const back = byName(prompt, "Silver Lake");
    expect(back.id).toBe("silverlake");
    expect(back.hidden).toBeUndefined();
    expect(back.aliases.map((a) => a.text)).toEqual(["SL"]);
    expect(prompt.answers.filter((a) => a.id === "silverlake")).toHaveLength(1);
    expect(changes.added).toEqual([{ name: "Silver Lake", restored: true }]);
  });

  it("never gives a new answer an id already on the prompt, hidden ones included", () => {
    // a hidden answer holds the id "silverlake" under another name, so the new one can't take it
    const clash = stored([answer("silverlake", "Old Name Here", [], { hidden: true }), answer("downtown", "Downtown")]);
    const { prompt } = combineImport(clash, file(["Downtown,,", "Silver Lake,,"]), opts(true));
    const ids = prompt.answers.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(byName(prompt, "Silver Lake").id).toBe("silverlakex");
  });

  it("keeps answers and aliases that aren't in the file when asked, and says so", () => {
    const { prompt, changes } = combineImport(old, file(["Downtown,,", "Westwood,,"]), opts(true));
    expect(names(prompt)).toEqual(["Downtown", "Westwood", "Echo Park"]);
    expect(byName(prompt, "Downtown").aliases.map((a) => a.text)).toEqual(["DTLA", "Little Tokyo"]);
    expect(changes.answersNotInFile).toEqual([{ name: "Echo Park", kept: true }]);
    expect(changes.aliasesNotInFile).toEqual([
      { alias: "DTLA", answer: "Downtown", kept: true },
      { alias: "Little Tokyo", answer: "Downtown", kept: true },
      { alias: "Westwood Village", answer: "Westwood", kept: true },
      { alias: "Echo", answer: "Echo Park", kept: true },
    ]);
  });

  it("replaces the list exactly when unticked: gone answers hidden if they scored, removed if not", () => {
    const { prompt, changes } = combineImport(old, file(["Downtown,,", "Mid-City,,"]), opts(false, ["westwood"]));
    expect(names(prompt)).toEqual(["Downtown", "Mid-City"]);
    expect(byName(prompt, "Downtown").aliases).toEqual([]);
    expect(byName(prompt, "Westwood")).toMatchObject({ id: "westwood", hidden: true });
    expect(prompt.answers.some((a) => a.id === "echo")).toBe(false);
    // already hidden stays hidden
    expect(byName(prompt, "Silver Lake").hidden).toBe(true);
    expect(changes.answersNotInFile).toEqual([
      { name: "Westwood", kept: false },
      { name: "Echo Park", kept: false },
    ]);
    expect(changes.aliasesNotInFile).toEqual([
      { alias: "DTLA", answer: "Downtown", kept: false },
      { alias: "Little Tokyo", answer: "Downtown", kept: false },
    ]);
  });

  it("lets the file win every clash, even with the box ticked", () => {
    // the file gives "Echo" to Silver Lake, and makes "Westwood" an alias of Mid-City
    const { prompt, changes } = combineImport(old, file(["Downtown,,", "Echo Park,,", "Mid-City,Westwood|Westwood Village,", "Silver Lake,Echo,"]), opts(true));
    expect(prompt.answers.find((a) => a.id === "westwood" && !a.hidden)).toBeUndefined();
    expect(changes.answersNotInFile).toEqual([{ name: "Westwood", kept: false }]);
    expect(byName(prompt, "Echo Park").aliases).toEqual([]);
    expect(changes.aliasesMoved).toEqual(
      expect.arrayContaining([
        { alias: "Westwood Village", from: "Westwood", to: "Mid-City" },
        { alias: "Echo", from: "Echo Park", to: "Silver Lake" },
      ]),
    );
  });

  it("drops a kept alias the file uses for another answer", () => {
    const { prompt } = combineImport(old, file(["Downtown,,", "Arts District,DTLA,"]), opts(true));
    expect(byName(prompt, "Downtown").aliases.map((a) => a.text)).toEqual(["Little Tokyo"]);
    expect(byName(prompt, "Arts District").aliases.map((a) => a.text)).toEqual(["DTLA"]);
  });

  it("takes the note and links from the file, and ticks complete set if either says so", () => {
    const withNote = file(["Downtown,,"], ["Name an LA neighborhood", "la-neighborhood", "Checked December 2026, complete set.", "https://a.example | https://b.example"]);
    const { prompt } = combineImport(old, withNote, opts(true));
    expect(prompt.sourceNote).toBe("Checked December 2026, complete set.\nSources: https://a.example | https://b.example");
    expect(prompt.completeSet).toBe(true);
    expect(combineImport({ ...old, completeSet: true }, file(["Downtown,,"]), opts(true)).prompt.completeSet).toBe(true);
    expect(combineImport(old, file(["Downtown,,"]), opts(true)).prompt.completeSet).toBeUndefined();
    expect(combineImport({ ...old, completeSet: true }, file(["Downtown,,"]), { ...opts(true), completeSet: false }).prompt.completeSet).toBeUndefined();
  });

  it("adds no matching warnings", () => {
    expect(combineImport(old, file(["Downtown,,", "Little Tokyo,,"]), opts(true)).newWarnings).toEqual([]);
  });
});

describe("importText", () => {
  const p = stored(
    [
      answer("downtown", "Downtown", ["DTLA", "Little Tokyo"], { prior: 5, rankTier: "Common" }),
      answer("westwood", "Westwood, Village", ['The "Village"'], { tier: "Rare", prior: 3, rankTier: "Uncommon" }),
      answer("echo", "Echo Park", [], { prior: 2, rankTier: "Epic" }),
      answer("gone", "Gone Place", [], { hidden: true }),
    ],
    { sourceNote: "Built from the city map\nSources: https://a.example | https://b.example" },
  );

  it("reads back without problems, notes and links included", () => {
    const parsed = parseImport(importText(p));
    expect(parsed.problems).toEqual([]);
    expect(parsed.text).toBe(p.text);
    expect(parsed.note).toBe("Built from the city map");
    expect(parsed.links).toEqual(["https://a.example", "https://b.example"]);
    expect(parsed.rows.map((r) => r.canonical)).toEqual(["Downtown", "Westwood, Village", "Echo Park"]);
  });

  it("undoes an overwrite: the downloaded file, unticked, brings back the same answers, aliases and tiers", () => {
    const undo = importText(p);
    const changed = combineImport(p, file(["Downtown,Little Tokyo,legendary", "Mid-City,DTLA,common", "Echo Park,Echo,"]), opts(false, ["westwood"])).prompt;
    const back = combineImport(changed, parseImport(undo), opts(false)).prompt;
    const view = (x: Prompt) => activeAnswers(x).map((a) => ({ id: a.id, canonical: a.canonical, aliases: a.aliases.map((y) => y.text), tier: effectiveTier(a) }));
    expect(view(back)).toEqual(view(p));
    expect(back.sourceNote).toBe(p.sourceNote);
  });

  it("writes a note the reader will take as a note", () => {
    const parsed = parseImport(importText({ ...p, sourceNote: "Built from the city map" }));
    expect(parsed.problems).toEqual([]);
    expect(parsed.note).toBe("Built from the city map.");
  });
});
