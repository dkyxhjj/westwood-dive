import { describe, expect, it } from "vitest";
import prompts from "@/content/prompts.json";
import { categoryIcon, FALLBACK_ICON, mascotMood, overallTier, tiltOf } from "@/lib/reportCard";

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

describe("row details", () => {
  it("tilts each row the same way every time, never flat", () => {
    const tilts = Array.from({ length: 7 }, (_, i) => tiltOf(i));
    expect(tilts).toEqual(Array.from({ length: 7 }, (_, i) => tiltOf(i)));
    expect(tilts).not.toContain(0);
    expect(new Set(tilts).size).toBeGreaterThan(3);
  });

  it("has its own icon for every category in the content", () => {
    for (const p of prompts as { category: string }[]) expect(categoryIcon(p.category), p.category).not.toBe(FALLBACK_ICON);
  });

  it("guesses from a word in a new slug, and falls back", () => {
    expect(categoryIcon("ucla-ge-course")).toBe("📖");
    expect(categoryIcon("late-night-food")).toBe("🍽️");
    expect(categoryIcon("Campus Building")).toBe("🏛️");
    expect(categoryIcon("college-bridge")).toBe(FALLBACK_ICON);
    expect(categoryIcon("")).toBe(FALLBACK_ICON);
    expect(categoryIcon(undefined)).toBe(FALLBACK_ICON);
  });
});
