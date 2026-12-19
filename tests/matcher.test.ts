import { minAnswersFor } from "@/lib/approval";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SEED_PROMPTS } from "@/content/prompts";
import { compileMatcher, maxEdits } from "@/lib/matcher";
import { damerauLevenshtein } from "@/lib/damerau";
import { normalize, stripFillers } from "@/lib/normalize";

function parseCsv(text: string) {
  const [header, ...rows] = text.trim().split(/\r?\n/);
  const cols = header.split(",");
  return rows.map((r) => {
    const parts = r.split(",");
    // the note column may contain commas; everything after column 3 is the note
    const rec: Record<string, string> = {};
    cols.forEach((c, i) => (rec[c] = i === cols.length - 1 ? parts.slice(i).join(",") : parts[i]));
    return rec;
  });
}

const cases = parseCsv(fs.readFileSync(path.join(__dirname, "matcher-cases.csv"), "utf8")).filter((c) => c.expected !== "SKIP");
const matchers = new Map(SEED_PROMPTS.map((p) => [p.id, compileMatcher(p)]));

describe("matcher test set (tests/matcher-cases.csv)", () => {
  it.each(cases.map((c) => [c.prompt_id, c.input, c.expected, c.note]))("%s: %j -> %s (%s)", (promptId, input, expected) => {
    const m = matchers.get(promptId);
    expect(m, `unknown prompt ${promptId}`).toBeDefined();
    const r = m!.match(input);
    if (expected === "REJECT") expect(r.ok, JSON.stringify(r)).toBe(false);
    else expect(r.ok && r.answerId, JSON.stringify(r)).toBe(expected);
  });
});

describe("content integrity", () => {
  it.each(SEED_PROMPTS.map((p) => [p.id, p]))("%s compiles without alias collisions", (_id, p) => {
    expect(compileMatcher(p).warnings).toEqual([]);
  });
  it.each(SEED_PROMPTS.map((p) => [p.id, p]))("%s has unique answer ids and a source note", (_id, p) => {
    const ids = p.answers.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(p.sourceNote.length).toBeGreaterThan(20);
    expect(p.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("approved prompts have at least the minimum answers", () => {
    for (const p of SEED_PROMPTS.filter((p) => p.status === "approved")) expect(p.answers.length, p.id).toBeGreaterThanOrEqual(minAnswersFor(p));
  });
  it("there are at least 7 approved prompts", () => {
    expect(SEED_PROMPTS.filter((p) => p.status === "approved").length).toBeGreaterThanOrEqual(7);
  });
});

describe("normalize", () => {
  it("lowercases, strips accents, spaces and punctuation", () => {
    expect(normalize("De Névé")).toBe("deneve");
    expect(normalize("  Charles E. Young ")).toBe("charleseyoung");
    expect(normalize("MECH&AE")).toBe("mechandae");
    expect(normalize("UCLA's")).toBe("uclas");
  });
  it("strips filler words", () => {
    expect(stripFillers("The Royce Hall", ["the", "hall"])).toBe("royce");
  });
});

describe("damerau-levenshtein", () => {
  it("counts edits", () => {
    expect(damerauLevenshtein("royce", "royce")).toBe(0);
    expect(damerauLevenshtein("royce", "roice")).toBe(1);
    expect(damerauLevenshtein("boelter", "boetler")).toBe(1); // transposition
    expect(damerauLevenshtein("abc", "")).toBe(3);
    expect(damerauLevenshtein("kitten", "sitting")).toBe(3);
  });
  it("edit limits follow the PRD", () => {
    expect(maxEdits(4)).toBe(0);
    expect(maxEdits(5)).toBe(1);
    expect(maxEdits(8)).toBe(1);
    expect(maxEdits(9)).toBe(2);
  });
});
