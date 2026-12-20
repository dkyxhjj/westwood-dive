import { describe, expect, it } from "vitest";
import { answerLine, statusSave, tierLine, truncate } from "@/lib/promptToast";

describe("prompt toast", () => {
  it("cuts long prompt text to 60 characters", () => {
    expect(truncate("Name a UCLA residence hall")).toBe("Name a UCLA residence hall");
    expect(truncate("x".repeat(60))).toHaveLength(60);
    expect(truncate("x".repeat(61))).toBe(`${"x".repeat(59)}…`);
  });

  it("counts answers and tiers, lowest tier first", () => {
    expect(answerLine(205, "bruin-plate-ingredient")).toBe("205 answers · bruin-plate-ingredient");
    expect(answerLine(1, "food")).toBe("1 answer · food");
    expect(tierLine(["Legendary", "Common", "Rare", "Common", undefined])).toBe("2 common · 1 rare · 1 legendary · 1 needs a tier");
    expect(tierLine([])).toBe("");
  });

  it("names a status change after what it did", () => {
    expect(["approved", "draft", "retired"].map(statusSave)).toEqual(["published", "draft", "updated"]);
  });
});
