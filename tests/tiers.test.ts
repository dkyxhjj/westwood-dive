import { describe, expect, it } from "vitest";
import { announce } from "@/components/tiers/announce";
import { TIERS } from "@/lib/scoring";

describe("screen reader announcement", () => {
  it("names the tier and points", () => {
    expect(announce({ tier: "Rare", points: 60 })).toBe("Rare, plus 60 points");
    for (const t of TIERS) expect(announce({ tier: t.name, points: t.points })).toContain(`${t.name}, plus ${t.points}`);
  });

  it("says when time ran out", () => {
    expect(announce({ timeout: true, points: 0 })).toBe("Out of time, 0 points. Rare answers are still out there");
  });
});
