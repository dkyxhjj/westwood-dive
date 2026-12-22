import { describe, expect, it } from "vitest";
import { newestColor, REPORT_COLORS, tallyGroups } from "@/lib/reportColors";

/** WCAG relative luminance and contrast ratio. */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("report card colours", () => {
  it("are the five asked for, unlocking at 0, 1, 3, 5 and 10 friends", () => {
    expect(REPORT_COLORS.map((c) => [c.name, c.color.toUpperCase(), c.friends])).toEqual([
      ["Cream", "#FFF8E7", 0],
      ["Blue", "#E3F0FB", 1],
      ["Mint", "#E3F5E8", 3],
      ["Peach", "#FDE9DC", 5],
      ["Gold", "#FFF1BF", 10],
    ]);
  });

  it("keep the card's text (navy, and the muted grey) at 4.5:1 or more on every colour", () => {
    for (const c of REPORT_COLORS) {
      for (const text of ["#0b1b33", "#3b4a66"]) expect(contrast(text, c.color), `${text} on ${c.name}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("pick the newest one unlocked", () => {
    expect([0, 1, 2, 3, 4, 5, 9, 10, 40].map((n) => newestColor(n).id)).toEqual(["cream", "blue", "blue", "mint", "mint", "peach", "peach", "gold", "gold"]);
  });
});

describe("tally marks", () => {
  it("come in fives, and give way to the number past 10", () => {
    expect(tallyGroups(0)).toEqual([]);
    expect(tallyGroups(1)).toEqual([1]);
    expect(tallyGroups(3)).toEqual([3]);
    expect(tallyGroups(5)).toEqual([5]);
    expect(tallyGroups(7)).toEqual([5, 2]);
    expect(tallyGroups(10)).toEqual([5, 5]);
    expect(tallyGroups(11)).toBeNull();
    expect(tallyGroups(10)!.reduce((a, b) => a + b, 0)).toBe(10);
  });
});
