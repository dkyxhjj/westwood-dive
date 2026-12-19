import { minAnswersFor } from "@/lib/approval";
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
