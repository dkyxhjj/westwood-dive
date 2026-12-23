import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ringColor } from "@/components/CountdownRing";
import { TierThemeProvider } from "@/components/theme/TierThemeProvider";
import { TierGraphic } from "@/components/tiers/TierGraphic";
import { TitleScreen } from "@/components/TitleScreen";
import { QuitDialog } from "@/components/QuitDialog";
import { categoryLabel } from "@/lib/categoryLabel";
import { TIERS } from "@/lib/scoring";

const title = (props: Partial<Parameters<typeof TitleScreen>[0]>) =>
  renderToStaticMarkup(createElement(TierThemeProvider, { id: "classic", children: createElement(TitleScreen, { dive: 3, streak: 0, played: 86, onStart: () => {}, ...props }) })).replace(/<!-- -->/g, "");

describe("title page", () => {
  it("shows the dive, how it works, every tier's points and both chips", () => {
    const html = title({});
    for (const text of ["Dive #3", "Read the prompt", "Answer in 30 seconds", "Rarer = more points", "Finish to start a streak", "86 dives played", "Start the dive"]) expect(html).toContain(text);
    for (const t of TIERS) expect(html).toContain(`>${t.name}</span>`);
  });

  it("shows a streak when there is one, and no count when it is hidden", () => {
    const html = title({ streak: 3, played: null });
    expect(html).toContain("3-dive streak");
    expect(html).not.toContain("dives played");
    expect(html).not.toContain("start a streak");
    // no streak: nothing about keeping one
    expect(title({})).not.toMatch(/keep your streak/i);
  });
});

describe("a dive", () => {
  it("reads category slugs as words", () => {
    expect(["home-country", "ucla-ge-course", "socal-city", "Athletics"].map(categoryLabel)).toEqual(["Home country", "UCLA GE course", "SoCal city", "Athletics"]);
    // "la" is a word of its own only: "plaza" and "salad" stay as they are
    expect(["la-late-night-food", "best-la-tacos", "plaza-salad"].map(categoryLabel)).toEqual(["LA late night food", "Best LA tacos", "Plaza salad"]);
  });

  it("turns the ring amber at 10 seconds and coral at 5", () => {
    expect([11, 10, 6, 5].map(ringColor)).toEqual(["#0f1f3a", "#c27803", "#c27803", "#ff8a5b"]);
  });

  it("puts the answer, tier and points on every result card", () => {
    for (const t of TIERS) {
      const html = renderToStaticMarkup(createElement(TierThemeProvider, { id: "classic", children: createElement(TierGraphic, { tier: t.name, answer: "Northwestern", points: t.points }) }));
      for (const text of ["Northwestern", `>${t.name}</p>`, `--tg-to:${t.points}`]) expect(html).toContain(text);
    }
    expect(renderToStaticMarkup(createElement(TierThemeProvider, { id: "classic", children: createElement(TierGraphic, { timeout: true }) }))).toContain("Out of air");
  });
});

describe("during a dive", () => {
  it("says the timer keeps running behind the quit dialog", () => {
    for (const counted of [true, false]) expect(renderToStaticMarkup(createElement(QuitDialog, { counted, onStay: () => {}, onQuit: () => {} }))).toContain("The timer keeps running.");
  });

  it("puts the prompt along the top of the feedback card, for every result", () => {
    const card = (props: Parameters<typeof TierGraphic>[0]) => renderToStaticMarkup(createElement(TierThemeProvider, { id: "classic", children: createElement(TierGraphic, props) }));
    for (const props of [{ tier: "Epic" as const, answer: "Royce Hall", points: 85 }, { timeout: true }]) {
      expect(card({ ...props, prompt: "A building on campus" })).toContain('<p class="tg-prompt">A building on campus</p>');
      expect(card(props)).not.toContain("tg-prompt");
    }
  });
});
