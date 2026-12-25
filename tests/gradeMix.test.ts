import { describe, expect, it } from "vitest";
import { gradeMix } from "@/app/admin/stats/gradeMix";
import { CLASSIC, REPORT_CARD } from "@/lib/tierThemes";

// the shape Stats sends: tiers by name, then Miss and Timed out
const tiers = [
  { name: "Legendary", count: 9 },
  { name: "Epic", count: 40 },
  { name: "Rare", count: 70 },
  { name: "Uncommon", count: 60 },
  { name: "Common", count: 41 },
  { name: "Miss", count: 30 },
  { name: "Timed out", count: 51 },
];

describe("the admin's grade mix", () => {
  it("is A+, A, B, C, D, F in Report Card's labels and colours", () => {
    const { slices } = gradeMix(tiers);
    expect(slices.map((s) => s.label)).toEqual(["A+", "A", "B", "C", "D", "F"]);
    expect(slices.map((s) => s.color)).toEqual([...Object.values(REPORT_CARD.tiers).map((t) => t.color), REPORT_CARD.missed.color]);
    expect(slices.map((s) => s.label)).not.toContain(CLASSIC.missed.label);
  });

  it("joins misses and time-outs into one F, adding counts before the percent", () => {
    const { all, slices } = gradeMix(tiers);
    expect(all).toBe(301);
    const f = slices.at(-1)!;
    expect(f).toMatchObject({ key: "F", count: 81, percent: 26.9 });
    expect(f.tip).toBe("F: 81 of 301 (26.9%), 30 wrong or skipped, 51 timed out");
    expect(slices[0].tip).toBe("A+: 9 of 301 (3%)");
  });

  it("still gives every grade at 0, and nothing divides by zero", () => {
    const { all, slices } = gradeMix([]);
    expect(all).toBe(0);
    expect(slices.map((s) => [s.label, s.count, s.percent])).toEqual(["A+", "A", "B", "C", "D", "F"].map((l) => [l, 0, 0]));
  });
});
