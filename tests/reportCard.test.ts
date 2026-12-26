import { describe, expect, it } from "vitest";
import { mascotMood, OVERALL_FLOORS, OVERALL_OUT_OF, overallTier, tiltOf } from "@/lib/reportCard";

describe("the overall grade", () => {
  it("uses the fixed ranges out of 700, at every boundary", () => {
    const at = (score: number) => overallTier(score, 700);
    expect([0, 49, 50, 199, 200, 349, 350, 424, 425, 499, 500, 700].map(at)).toEqual([
      null,
      null,
      "Common",
      "Common",
      "Uncommon",
      "Uncommon",
      "Rare",
      "Rare",
      "Epic",
      "Epic",
      "Legendary",
      "Legendary",
    ]);
  });

  it("keeps its ranges in one place", () => {
    expect(OVERALL_OUT_OF).toBe(700);
    expect(OVERALL_FLOORS.map((g) => g.from)).toEqual([500, 425, 350, 200, 50, 0]);
  });

  it("scales a dive worth a different total to 700", () => {
    expect(overallTier(40, 100)).toBe("Uncommon"); // 280 of 700
  });

  it("is an F with nothing to score", () => {
    expect(overallTier(0, 0)).toBeNull();
  });

  it("picks the mascot's mood", () => {
    expect((["Legendary", "Epic", "Rare", "Uncommon", "Common", null] as const).map(mascotMood)).toEqual(["great", "great", "ok", "ok", "rough", "rough"]);
  });
});

describe("row tilt", () => {
  it("leans each row a little, alternating left and right", () => {
    expect([0, 1, 2, 3].map(tiltOf)).toEqual([-3, 3, -3, 3]);
  });
});
