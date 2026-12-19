import { describe, expect, it } from "vitest";
import { parseImport } from "@/lib/importAnswers";
import { scoreAnswer, stampRankTiers } from "@/lib/scoring";
import type { Prompt } from "@/lib/types";

const EXAMPLE = `Name a UCLA residence hall
hill-housing
Hedrick Hall,Hedrick,common
De Neve Plaza,De Neve|DNP,uncommon
Rieber Terrace,Rieber,rare`;

const block = (...answers: string[]) => ["A prompt", "cat", ...answers].join("\n");
const problems = (text: string) => parseImport(text).problems.map((p) => `${p.line}: ${p.message}`);

describe("import block", () => {
  const NOTE = "Built from the Housing site, checked December 2026. 'UW' is left out, on purpose.";
  const LINKS = "https://housing.ucla.edu | https://en.wikipedia.org/wiki/List_of_UCLA_buildings";
  const read = (...rest: string[]) => {
    const r = parseImport(["A prompt", "cat", ...rest].join("\n"));
    return { note: r.note, links: r.links, names: r.answers.map((a) => a.canonical), problems: r.problems };
  };

  it("reads a source note and links before the answers", () => {
    expect(read(NOTE, LINKS, "Royce,,rare")).toEqual({ note: NOTE, links: LINKS.split(" | "), names: ["Royce"], problems: [] });
  });

  it("takes either line without the other", () => {
    expect(read(NOTE, "", "Royce,,rare")).toMatchObject({ note: NOTE, links: [], names: ["Royce"] });
    expect(read("https://ucla.edu", "Royce,,rare")).toMatchObject({ note: "", links: ["https://ucla.edu"], names: ["Royce"] });
    expect(read("Written from memory, needs a check", "https://ucla.edu", "Royce")).toMatchObject({ note: "Written from memory, needs a check", names: ["Royce"] });
  });

  it("spots a complete set in the note, even without a period or links", () => {
    for (const note of ["COMPLETE SET of all schools.", "complete set"]) {
      const r = parseImport(["A prompt", "cat", note, "Royce,,rare"].join("\n"));
      expect([r.completeSet, r.answers.length]).toEqual([true, 1]);
    }
    expect(parseImport(["A prompt", "cat", "An incomplete set.", "Royce"].join("\n")).completeSet).toBe(false);
  });

  it("still reads a block with neither", () => {
    expect(read("Royce", "Powell,,rare")).toMatchObject({ note: "", links: [], names: ["Royce", "Powell"] });
    expect(read("canonical,aliases,tier", "Royce,,rare")).toMatchObject({ note: "", names: ["Royce"] });
  });

  it("numbers problems by the pasted line", () => {
    expect(read(NOTE, LINKS, "Royce,,nope").problems[0].line).toBe(5);
  });

  it("reads the example", () => {
    const r = parseImport(EXAMPLE);
    expect(r.problems).toEqual([]);
    expect([r.text, r.category]).toEqual(["Name a UCLA residence hall", "hill-housing"]);
    expect(r.answers.map((a) => [a.canonical, a.aliases.map((x) => x.text), a.tier])).toEqual([
      ["Hedrick Hall", ["Hedrick"], "Common"],
      ["De Neve Plaza", ["De Neve", "DNP"], "Uncommon"],
      ["Rieber Terrace", ["Rieber"], "Rare"],
    ]);
  });

  it("gives each tier word its points, in any case", () => {
    const r = parseImport(block("aa,,COMMON", "bb,,Uncommon", "cc,,rare", "dd,,ePiC", "ee,,legendary"));
    const prompt = { answers: r.answers } as Prompt;
    expect(r.answers.map((a) => scoreAnswer(prompt, a.id).points)).toEqual([10, 30, 60, 85, 100]);
  });

  it("keeps a comma inside a quoted field", () => {
    const r = parseImport(block('"Ackerman Union, Level 1","Ackerman, L1|The ""Union""",rare'));
    expect(r.problems).toEqual([]);
    expect(r.answers[0].canonical).toBe("Ackerman Union, Level 1");
    expect(r.answers[0].aliases.map((a) => a.text)).toEqual(["Ackerman, L1", 'The "Union"']);
    expect(r.answers[0].tier).toBe("Rare");
  });

  it("accepts Windows and Mac line endings, a BOM and blank lines", () => {
    for (const eol of ["\r\n", "\r", "\n"]) {
      const r = parseImport("\uFEFF" + EXAMPLE.split("\n").join(eol + eol) + eol);
      expect(r.problems).toEqual([]);
      expect(r.answers).toHaveLength(3);
      expect(r.category).toBe("hill-housing");
    }
  });

  it("skips a header on line 3 only", () => {
    expect(parseImport(block("canonical,aliases,tier", "Royce,,")).answers.map((a) => a.canonical)).toEqual(["Royce"]);
    expect(problems(block("Royce,,", "canonical,aliases,tier"))).toEqual(['4: Unknown tier "tier" (use common, uncommon, rare, epic or legendary)']);
  });

  it("leaves blank or missing tiers unset, even once saved", () => {
    const r = parseImport(block("Royce,,", "Powell,Pow", "Pauley"));
    expect(r.problems).toEqual([]);
    const saved = stampRankTiers({ answers: r.answers } as Prompt);
    expect(saved.answers.map((a) => a.tier ?? a.rankTier)).toEqual([undefined, undefined, undefined]);
  });

  it("reports a missing prompt or category", () => {
    expect(problems("")).toEqual(["1: Missing prompt", "1: Missing category", "1: No answers"]);
    expect(problems("A prompt")).toContain("2: Missing category");
    expect(problems("A prompt\nRoyce,Royce Hall,common")).toEqual(["2: Missing category"]);
  });

  it("reports an unknown tier word", () => {
    expect(problems(block("Royce,,obvious"))).toEqual(['3: Unknown tier "obvious" (use common, uncommon, rare, epic or legendary)']);
  });

  it("reports an empty name", () => {
    expect(problems(block(",alias,common"))).toEqual(["3: Empty answer name"]);
    expect(problems(block("!!!,,"))).toEqual(["3: Empty answer name"]);
  });

  it("reports the same name twice", () => {
    expect(problems(block("De Neve,,", "deneve,,"))).toEqual(['4: "deneve" is the same name as line 3']);
  });

  it("reports an alias that collides with a name or alias", () => {
    expect(problems(block("Royce Hall,powell,", "Powell,,"))).toEqual(['3: Alias "powell" collides with "Powell" on line 4']);
    expect(problems(block("Royce,RH,", "Rolfe,r.h.,"))).toEqual(['4: Alias "r.h." collides with "Royce" on line 3']);
    // repeating your own name is harmless
    expect(problems(block("De Neve,deneve|DN|dn,"))).toEqual([]);
  });

  it("lists every problem, numbered by the line in the pasted text", () => {
    expect(problems("A prompt\ncat\n\nRoyce,,nope\n,,\nUnion, Level 1,,rare\n\"open,,")).toEqual([
      '4: Unknown tier "nope" (use common, uncommon, rare, epic or legendary)',
      "5: Empty answer name",
      expect.stringContaining("6: Too many fields"),
      "7: A quoted field is missing its closing quote",
    ]);
  });
});
