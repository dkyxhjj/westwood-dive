import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { firstGrade, GradeTabs } from "@/components/theme/GradeTabs";
import { TierThemeProvider } from "@/components/theme/TierThemeProvider";
import type { TierName } from "@/lib/types";

const row = (answer: string, tier: TierName, points: number, found = false) => ({ answer, tier, points, percent: 1, found });
const answers = [row("Birdhouse", "Legendary", 100), row("AirPods Case", "Epic", 85), row("Ornament", "Rare", 60), row("Keychain", "Uncommon", 30, true), row("Hoodie", "Common", 10)];
const html = (list = answers) =>
  renderToStaticMarkup(createElement(TierThemeProvider, { id: "report-card", children: createElement(GradeTabs, { list: { version: 1, completeSet: false, found: 1, answers: list } }) })).replace(/<!-- -->/g, "");

describe("an opened row's grade tabs", () => {
  it("shows five grades, best first, with A+ picked and only its answers", () => {
    const out = html();
    expect([...out.matchAll(/aria-label="([^"]+): \d+ answer/g)].map((m) => m[1])).toEqual(["A+", "A", "B", "C", "D"]);
    expect(out).toMatch(/aria-pressed="true" aria-label="A\+:/);
    expect(out.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(out).toContain("Birdhouse");
    expect(out).not.toMatch(/AirPods|Keychain|Hoodie/);
    expect(out).toContain("1 answer, 100 points each");
    // the player's own grade is marked, since its answers start out of sight
    expect(out).toContain("C: 1 answer, yours is here");
  });

  it("starts on the best grade there is when nothing is an A+", () => {
    expect(firstGrade(answers.slice(1))).toBe("Epic");
    expect(html(answers.slice(1))).toContain("AirPods Case");
  });
});
