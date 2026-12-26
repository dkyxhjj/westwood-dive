import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DoneView } from "@/components/DoneHome";
import { TierThemeProvider } from "@/components/theme/TierThemeProvider";
import { ROASTS } from "@/lib/roast";
import { BAR, BAR_EM, BUBBLE_SIZES, pictureTexts, roastPictureSpec, wrapBubble } from "@/lib/roastPicture";
import type { FinishSummary } from "@/store/game";

const ANSWER = "Powell Library";
const TYPED = "Pauley Pavillion (the big one)";
const played: FinishSummary = {
  runId: "run-roast",
  date: "dive-7",
  puzzleNumber: 7,
  counted: true,
  totalScore: 200,
  maxScore: 700,
  share: "Bruin Dive #7\nhttps://bruindive.com/",
  slots: [
    { prompt: "Name a UCLA library", category: "c", answer: ANSWER, tier: "Common", points: 10, rarestFound: [] },
    { prompt: "Name a UCLA arena", category: "c", answer: null, typed: TYPED, tier: null, points: 0, rarestFound: [] },
    ...Array.from({ length: 5 }, () => ({ prompt: "p", category: "c", answer: "B answer", tier: "Rare" as const, points: 60, rarestFound: [] })),
  ],
};

const view = (theme: string, props: { roasts?: boolean; counted?: boolean } = {}) => {
  const { counted = true, ...rest } = props;
  return renderToStaticMarkup(
    createElement(TierThemeProvider, {
      id: theme,
      children: createElement(DoneView, { played: { ...played, counted }, streak: null, mine: null, runs: null, copy: "idle", onShare: () => {}, onPractice: () => {}, ...rest }),
    }),
  );
};
/** The small bear on the card's top corner. */
const CORNER = "absolute -top-8 right-4";

describe("the roast on the finished page", () => {
  it("hides the corner bear on a counted Report Card run with the switch on", () => {
    expect(view("report-card")).toContain(CORNER);
    expect(view("report-card", { roasts: true })).not.toContain(CORNER);
  });

  it("changes nothing with the switch off", () => {
    expect(view("report-card", { roasts: false })).toBe(view("report-card"));
    expect(view("classic", { roasts: false })).toBe(view("classic"));
  });

  it("leaves practice runs and Classic alone", () => {
    expect(view("report-card", { roasts: true, counted: false })).toBe(view("report-card", { counted: false }));
    expect(view("report-card", { roasts: true, counted: false })).toContain(CORNER);
    expect(view("classic", { roasts: true })).toBe(view("classic"));
    expect(view("classic", { roasts: true })).not.toContain("Share the roast");
  });

  it("has one Share button, roast or not", () => {
    for (const roasts of [true, false]) expect(view("report-card", { roasts }).match(/>Share/g)).toHaveLength(1);
    expect(view("classic")).toContain("Share result");
  });
});

describe("the shared picture", () => {
  const all = Object.values(ROASTS).flat();

  it("never holds the answer, what was typed or a prompt, whatever the line", () => {
    for (const line of all) {
      for (const index of [0, 1, null]) {
        const spec = roastPictureSpec({ dive: 7, total: 200, max: 700, tiers: played.slots.map((s) => s.tier), pick: { id: line.id, index } });
        const text = pictureTexts(spec).join(" ");
        for (const secret of [ANSWER, "Powell", TYPED, "Pauley", "Name a UCLA"]) expect(text, line.id).not.toContain(secret);
        // {x} is the bar, the same however long the answer is
        expect(text.includes(BAR), line.id).toBe(line.text.includes("{x}"));
        expect(JSON.stringify(spec)).not.toContain(ANSWER);
      }
    }
  });

  it("gives the title, the score, the overall grade, every grade and the site", () => {
    const spec = roastPictureSpec({ dive: 7, total: 200, max: 700, tiers: played.slots.map((s) => s.tier), pick: { id: "d-1", index: 0 } });
    expect(spec).toMatchObject({ title: "Bruin Dive #7", subtitle: "Report card: 200/700", overall: "Uncommon", footer: "bruindive.com" });
    expect(spec.grades).toEqual(played.slots.map((s) => s.tier));
    expect(spec.words).toEqual(["You", "said", `${BAR}.`, "Groundbreaking."]);
  });

  it("wraps every line inside the bubble, stepping the size down for long ones", () => {
    // a generous width per character, so this errs on the wide side
    const measure = (word: string, size: number) => word.split(BAR).reduce((w, part, i) => w + Array.from(part).length * size * 0.62 + (i > 0 ? BAR_EM * size : 0), 0);
    const width = 1080 - 2 * 85 - 2 * 58;
    const sizes = new Map<string, number>();
    for (const line of all) {
      const spec = roastPictureSpec({ dive: 7, total: 200, max: 700, tiers: [], pick: { id: line.id, index: 0 } });
      const { size, lines } = wrapBubble(spec.words, width, measure);
      sizes.set(line.id, size);
      expect(lines.length, line.id).toBeLessThanOrEqual(3);
      for (const l of lines) expect(l.reduce((w, word, i) => w + measure(word, size) + (i ? measure(" ", size) : 0), 0), line.id).toBeLessThanOrEqual(width);
    }
    expect(sizes.get("allA-1")).toBe(BUBBLE_SIZES[0]);
    expect(sizes.get("mostlyD-5")).toBeLessThan(BUBBLE_SIZES[0]);
  });
});
