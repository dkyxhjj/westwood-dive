import { minAnswersFor } from "@/lib/approval";
import { activeAnswers } from "@/lib/types";
import { describe, expect, it } from "vitest";
import { compileMatcher } from "@/lib/matcher";
import { TIERS } from "@/lib/scoring";
// relative path on purpose: this checks the live content, not the test fixture
import { SEED_PROMPTS } from "../src/content/prompts";

describe("live content", () => {
  it("approved prompts have the minimum answers and no name clashes", () => {
    for (const p of SEED_PROMPTS.filter((x) => x.status === "approved")) {
      expect(p.answers.length, p.id).toBeGreaterThanOrEqual(minAnswersFor(p));
      expect(compileMatcher(p).warnings, p.id).toEqual([]);
      for (const a of p.answers) if (a.tier) expect(TIERS.map((t) => t.name)).toContain(a.tier);
    }
  });
});

// "Did you mean" fills the input with an answer's name, so submitting that name must score it
it("takes every answer's own name at once, as that answer", () => {
  const wrong = SEED_PROMPTS.flatMap((p) => {
    const m = compileMatcher(p);
    return activeAnswers(p).flatMap((a) => {
      const r = m.match(a.canonical);
      return r.ok && r.matchedBy === "exact" && !r.alias && r.answerId === a.id && a.canonical.length <= 80 ? [] : [`${p.id}: ${a.canonical}`];
    });
  });
  expect(wrong).toEqual([]);
});
