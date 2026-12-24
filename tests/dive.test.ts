import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResultsSummary } from "@/components/ResultsSummary";
import { TierThemeProvider } from "@/components/theme/TierThemeProvider";
import { seaSlice } from "@/components/tiers/DiveScene";
import { TierGraphic } from "@/components/tiers/TierGraphic";
import { depthBefore, depthsAfter, diveKind, JUMP_SECONDS, landMs, SEA_STOPS, SINK_SECONDS } from "@/lib/dive";
import { OVERALL_FLOORS, OVERALL_OUT_OF } from "@/lib/reportCard";
import { TIERS, tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";
import type { FinishSummary } from "@/store/game";

const html = (id: string, node: ReactNode) => renderToStaticMarkup(createElement(TierThemeProvider, { id, children: node })).replace(/<!-- -->/g, "");
const pts = (t: TierName) => tierByName(t).points;
/** What the store keeps per prompt: points, or a miss. */
const results = (...tiers: (TierName | null)[]) => tiers.map((t) => ({ points: t ? pts(t) : 0 }));
const card = (props: Parameters<typeof TierGraphic>[0]) => html("report-card", createElement(TierGraphic, props));

describe("depth is the run's score", () => {
  it("10 and then 10 more is 20 ft", () => {
    const r = results("Common", "Common");
    expect(depthBefore(r, 1)).toBe(10);
    expect(depthBefore(r, 2)).toBe(20);
    expect(depthsAfter(r.map((x) => x.points))).toEqual([10, 20]);
  });

  it("a miss keeps the depth, and a miss on question 1 stays at 0", () => {
    expect(depthsAfter(results(null, "Rare", null, "Common").map((x) => x.points))).toEqual([0, 60, 60, 70]);
    expect(depthBefore(results(null), 1)).toBe(0);
  });

  it("ends at the total score, and a perfect run on the floor", () => {
    const r = results("Legendary", null, "Epic", "Uncommon", "Common", "Rare", "Legendary");
    const total = r.reduce((s, x) => s + x.points, 0);
    expect(depthsAfter(r.map((x) => x.points)).at(-1)).toBe(total);
    expect(depthBefore(r, r.length)).toBe(total);
    expect(depthsAfter(Array(7).fill(pts("Legendary"))).at(-1)).toBe(OVERALL_OUT_OF);
  });

  it("names how each answer goes in", () => {
    expect([diveKind(0, 10), diveKind(10, 10), diveKind(0, 0), diveKind(20, 0)]).toEqual(["jump", "tip", "flop", "stay"]);
  });

  it("times every grade, taking the feet from TIERS", () => {
    for (const t of TIERS) expect(SINK_SECONDS[t.name]).toBeGreaterThan(0);
    expect(SINK_SECONDS).toEqual({ Common: 0.6, Uncommon: 0.9, Rare: 1.2, Epic: 1.5, Legendary: 1.8 });
    expect(landMs("jump", "Legendary")).toBeCloseTo((JUMP_SECONDS + 1.8) * 1000 - 120);
  });

  it("changes the water's colour at the overall grade ranges", () => {
    const feet = SEA_STOPS.map(([f]) => f);
    expect(feet).toEqual([...feet].sort((a, b) => a - b));
    expect(feet[0]).toBe(0);
    expect(feet.at(-1)).toBe(OVERALL_OUT_OF);
    for (const g of OVERALL_FLOORS) expect(feet).toContain(g.from);
  });

  it("draws only the slice of sea the dive passes through", () => {
    const shallow = seaSlice(0, 10, 700);
    const deep = seaSlice(600, 700, 700);
    expect(shallow.h).toBeLessThan(1000);
    expect(deep.h).toBeLessThan(1000);
    expect(shallow.art).toContain("sea-ray"); // the sky and the board
    expect(deep.art).not.toContain("sea-ray");
    expect(deep.art).toContain("#8a4b1c"); // the treasure chest on the floor
    expect(shallow.art).not.toContain("#8a4b1c");
  });
});

describe("the Report Card answer card", () => {
  it("sinks from the depth before the answer to the depth after it", () => {
    const out = card({ tier: "Common", answer: "Irvine", points: 10, depth: 10, max: 700 });
    expect(out).toContain('data-depth="20"');
    expect(out).toContain("--sea-from:10");
    expect(out).toContain("--sea-ft:20");
    expect(out).toContain("sea-tip");
    expect(out).toContain("Irvine");
    expect(out).toContain("+10 pts");
    expect(out).toContain(">D</text>");
  });

  it("keeps the depth on a miss, shaking where it is", () => {
    const out = card({ timeout: true, depth: 20, max: 700 });
    expect(out).toContain('data-depth="20"');
    expect(out).toContain("sea-stay");
    expect(out).toContain(">F</text>");
  });

  it("belly flops at 0 ft on a miss on question 1", () => {
    const out = card({ timeout: true, depth: 0, max: 700 });
    expect(out).toContain('data-depth="0"');
    expect(out).toContain("sea-flop");
  });

  it("starts at 0 with no run, as in the admin's preview, and shows a reloaded card landed", () => {
    expect(card({ tier: "Legendary", answer: "Kelps", points: 100 })).toContain("sea-jump");
    expect(card({ tier: "Legendary", answer: "Kelps", points: 100, depth: 300, landed: true })).toContain("tg-skip");
  });

  it("leaves Classic as it was", () => {
    const plain = html("classic", createElement(TierGraphic, { tier: "Epic", answer: "Kelps", points: 85 }));
    const deep = html("classic", createElement(TierGraphic, { tier: "Epic", answer: "Kelps", points: 85, depth: 300, max: 700 }));
    expect(deep).toBe(plain);
    expect(plain).not.toContain("sea-");
    expect(html("classic", createElement(TierGraphic, { timeout: true, depth: 300 }))).toContain("Out of air");
  });
});

describe("the whole dive on the results", () => {
  const slots = (["Epic", null, "Common"] as const).map((tier, i) => ({ prompt: `prompt ${i}`, category: "c", answer: null, tier, points: tier ? pts(tier) : 0, rarestFound: [] }));
  const summary: FinishSummary = { runId: "r", date: "dive-1", puzzleNumber: 1, counted: false, totalScore: 95, maxScore: 300, share: "s", slots };

  it("shows the final depth and the depth after each question, from the saved slots", () => {
    const out = html("report-card", createElement(ResultsSummary, { summary }));
    expect(out).toContain("You dove 95 ft");
    expect(out).toContain('aria-label="Depth after each question: 85, 85, 95 feet"');
    expect(out).toContain("300 ft"); // the floor is the most this run could score
    // between the grades and the total
    expect(out.indexOf("You dove")).toBeGreaterThan(out.indexOf("prompt 2"));
    expect(out.indexOf("You dove")).toBeLessThan(out.lastIndexOf("95"));
    // nothing is drawing when the run isn't the one that just finished here
    expect(out).not.toContain("sea-draw");
  });

  it("is only on the Report Card", () => {
    expect(html("classic", createElement(ResultsSummary, { summary }))).not.toContain("You dove");
  });
});
