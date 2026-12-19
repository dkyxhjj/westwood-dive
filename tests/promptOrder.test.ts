import { describe, expect, it } from "vitest";
import { byUse, useCounts } from "@/lib/schedule";
import type { Prompt } from "@/lib/types";

const prompt = (id: string, text: string) => ({ id, text }) as Prompt;

describe("Prompts tab order", () => {
  it("counts each dive once per prompt", () => {
    const uses = useCounts([{ promptIds: ["a", "b"] }, { promptIds: ["a"] }]);
    expect(uses.get("a")).toBe(2);
    expect(uses.get("b")).toBe(1);
    expect(uses.get("c")).toBeUndefined();
  });

  it("puts least used first, then sorts A to Z", () => {
    const uses = useCounts([{ promptIds: ["used1", "used2"] }, { promptIds: ["used2"] }]);
    const prompts = [
      prompt("used2", "Name a UCLA major"),
      prompt("used1", "Name a boba shop"),
      prompt("z", "name a UCLA dorm"),
      prompt("y", "Name a dining hall"),
    ];
    expect(prompts.sort(byUse(uses)).map((p) => p.id)).toEqual(["y", "z", "used1", "used2"]);
  });
});
