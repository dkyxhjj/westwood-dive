import { describe, expect, it } from "vitest";
import { compileMatcher, countsAtOnce, lastWordCounts, weakEdits, type MatchResult } from "@/lib/matcher";
import type { Answer, Prompt } from "@/lib/types";

const ans = (id: string, canonical: string, aliases: string[] = [], abbr: string[] = []): Answer => ({
  id,
  canonical,
  aliases: [...aliases.map((text) => ({ text, kind: "alias" as const })), ...abbr.map((text) => ({ text, kind: "abbr" as const }))],
  prior: 1,
});

const prompt = (answers: Answer[], fillers: string[] = []): Prompt => ({
  id: "t",
  text: "test",
  category: "Campus",
  sourceNote: "",
  asOf: "2026-01-01",
  status: "approved",
  fillers,
  answers,
});

const CLUBS = prompt([
  ans("kasa", "Korean American Students Association", ["KASA at UCLA"], ["KASA"]),
  ans("boelter", "Boelter Hall", ["Boelter"]),
  ans("eng4", "Engineering IV"),
  ans("cnsi", "California NanoSystems Institute", [], ["CNSI"]),
  ans("pen", "Pen"),
  ans("pab", "Physics and Astronomy Building", ["Physics and Astronomy"]),
  ans("indian", "Indian"),
  ans("cola", "Sparkling Cherry Cola"),
  ans("cherry-pie", "Cherry Pie"),
  ans("royce", "Royce Hall"),
  ans("lifesci", "Life Sciences"),
  ans("bear", "Bruin Bear"),
  ans("walk", "Bruin Walk"),
], ["hall"]);
const m = compileMatcher(CLUBS);

/** What happens to `input`: counted at once as an answer, offered, or nothing. */
function outcome(r: MatchResult): string {
  if (countsAtOnce(r)) return `now:${r.ok && r.answerId}`;
  if (r.ok) return `ask:${r.answerId}`;
  if (r.weak) return `ask:${r.weak}`;
  if (r.close?.length) return `ask:${r.close.join("|")}`;
  return "none";
}
const of = (input: string) => outcome(m.match(input));

describe("counts at once", () => {
  it("the answer's own name", () => expect(of("Boelter Hall")).toBe("now:boelter"));

  it("any listed alias, abbreviations included", () => {
    expect(of("kasa at ucla")).toBe("now:kasa");
    expect(of("kasa")).toBe("now:kasa");
  });

  it("a clear one-slip typo of 6 or more letters that keeps the first letter", () => {
    expect(of("boulter hall")).toBe("now:boelter");
    expect(of("Boelterr")).toBe("now:boelter");
  });

  it("not under 6 letters", () => {
    expect(of("Royse")).toBe("ask:royce"); // 5 letters
    expect(of("Boelte")).toBe("now:boelter"); // 6
  });

  it("not when the first letter changes", () => expect(of("Voelter")).toBe("ask:boelter"));

  it("a typed last word that is a word of the name always can", () => {
    expect(of("Engineerng IV")).toBe("now:eng4");
    expect(of("Boultr Hall")).toBe("ask:boelter"); // two slips: no
  });

  it("not with a last word of 1 or 2 letters, a digit or a Roman numeral", () => {
    expect(of("Engineering V")).toBe("ask:eng4");
    expect(of("Engineering 5")).toBe("ask:eng4");
    expect(of("Life Science 1")).toBe("ask:lifesci");
    expect(of("Life Science B")).toBe("ask:lifesci");
    expect(of("Engineering IVV")).toBe("ask:eng4");
  });

  it("a 3-letter last word only when the name's last word has 4 or more letters", () => {
    expect(of("Boelter Hal")).toBe("now:boelter");
    expect(of("Royce Hal")).toBe("now:royce");
  });

  it("a last word of 4 or more letters", () => expect(of("Life Sciencs")).toBe("now:lifesci"));

  it("lastWordCounts, rule by rule", () => {
    expect(lastWordCounts("iv", ["engineering", "iv"])).toBe(true); // in the name
    expect(lastWordCounts("v", ["engineering", "iv"])).toBe(false); // 1 letter
    expect(lastWordCounts("hi", ["boelter", "hall"])).toBe(false); // 2 letters
    expect(lastWordCounts("4th", ["boelter", "hall"])).toBe(false); // a digit
    expect(lastWordCounts("xii", ["boelter", "hall"])).toBe(false); // Roman numeral
    expect(lastWordCounts("hal", ["boelter", "hall"])).toBe(true); // 3 letters, name ends in 4
    expect(lastWordCounts("ivv", ["engineering", "iv"])).toBe(false); // 3 letters, name ends in 2
    expect(lastWordCounts("halls", ["boelter", "hall"])).toBe(true); // 4 or more
  });

});

describe("weak matches: offered only, when nothing else matched and exactly one answer fits", () => {
  it("two neighbours swapped in 3 to 5 letters", () => {
    expect(of("csni")).toBe("ask:cnsi");
    expect(of("aksa")).toBe("ask:kasa");
    // 6 letters is a typo's business, not this rule's
    expect(m.match("cnsiii").ok).toBe(false);
  });

  it("one missing or extra final s", () => {
    expect(of("pens")).toBe("ask:pen");
    expect(of("indians")).toBe("now:indian"); // 7 letters: an ordinary one-slip typo
  });

  it("one more edit than a typo gets, with the same first letter", () => {
    expect(weakEdits(6)).toBe(0);
    expect(weakEdits(7)).toBe(2);
    expect(weakEdits(11)).toBe(2);
    expect(weakEdits(12)).toBe(3);
    expect(of("Boulterr")).toBe("ask:boelter"); // 8 letters, 2 edits
    expect(of("Coulterr")).toBe("none"); // same, but the first letter changed
  });

  it("whole words of one answer's name or alias, at least half its letters", () => {
    expect(of("physics and astronomy")).toBe("now:pab"); // the alias itself
    expect(of("physics astronomy")).toBe("ask:pab");
    expect(of("astronomy building")).toBe("ask:pab");
    // too little of the name
    expect(of("and building")).toBe("none");
  });

  it("a longer way of saying a name, the name at least half of it", () => {
    expect(of("indian naan")).toBe("ask:indian");
    expect(of("indian food truck")).toBe("none"); // Indian is under half of it
  });

  it("never for a single word", () => {
    expect(of("cherry")).toBe("none");
    expect(of("sparkling")).toBe("none");
  });

  it("never when two answers fit", () => {
    // every word of Bruin Bear, and of Bruin Walk
    expect(of("bruin bear walk")).toBe("none");
    // every word of Cherry Pie only
    expect(of("cherry cola pie")).toBe("ask:cherry-pie");
  });

  it("never counts by itself, and isn't one of the close answers time's up uses", () => {
    const r = m.match("csni");
    expect(r.ok).toBe(false);
    expect(countsAtOnce(r)).toBe(false);
    expect(r.close).toBeUndefined();
  });
});
