import { minAnswersFor } from "@/lib/approval";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SEED_PROMPTS } from "@/content/prompts";
import { compileMatcher, countsAtOnce, maxEdits } from "@/lib/matcher";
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
    const [how, id] = expected.includes(":") ? expected.split(":") : [null, expected];
    // now:<id> counts at once; ask:<id> is only offered ("Did you mean"); NONE offers nothing at all
    if (how === "now") expect([r.ok && r.answerId, countsAtOnce(r)], JSON.stringify(r)).toEqual([id, true]);
    else if (how === "ask") expect([r.ok ? r.answerId : r.weak, countsAtOnce(r)], JSON.stringify(r)).toEqual([id, false]);
    else if (expected === "NONE") expect([r.ok, r.ok || r.weak || r.close?.length || null], JSON.stringify(r)).toEqual([false, null]);
    else if (expected === "REJECT") expect(r.ok, JSON.stringify(r)).toBe(false);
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

describe("full input before the filler-stripped one", () => {
  const landmark = SEED_PROMPTS.find((p) => p.id === "campus-landmark")!;
  const m = compileMatcher(landmark);

  it("keeps an alias typed in full on its own answer, as an alias", () => {
    // "Bruin Bear" alone is another answer's own name; it used to win and score at once
    expect(m.match("Bruin Bear Plaza")).toMatchObject({ ok: true, answerId: "bruinplaza", matchedBy: "exact", alias: true });
    expect(m.match("Bruin Bear")).toMatchObject({ ok: true, answerId: "bear", alias: false });
  });

  it("still reads an answer's own name when only the stripped form is it", () => {
    // "the bruin bear": the full input is no key; without "the" it is the bear's own name
    expect(m.match("The Bruin Bear")).toMatchObject({ ok: true, answerId: "bear", alias: false });
    // both forms the same answer: its own name wins over the alias
    expect(m.match("The Inverted Fountain")).toMatchObject({ ok: true, answerId: "inverted", alias: false });
  });
});
