import { describe, expect, it } from "vitest";
import { mascotMood, overallTier, tiltOf } from "@/lib/reportCard";

describe("the overall grade", () => {
  it("is the grade whose points sit closest to the average a prompt", () => {
    const max = 700;
    const at = (pct: number) => overallTier((pct / 100) * max, max);
    expect([100, 93, 92, 73, 72, 45, 44, 20, 19, 5, 4, 0].map(at)).toEqual([
      "Legendary",
      "Legendary",
      "Epic",
      "Epic",
      "Rare",
      "Rare",
      "Uncommon",
      "Uncommon",
      "Common",
      "Common",
      null,
      null,
    ]);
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
