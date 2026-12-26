import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResultsSummary } from "@/components/ResultsSummary";
import { TierThemeProvider } from "@/components/theme/TierThemeProvider";
import { finishRun, getRunPrompt, runDetails, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import type { FinishSummary } from "@/store/game";
import { firstSeven } from "./helpers";

const T0 = Date.parse("2026-12-18T20:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  resetStore();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

/** Answers the first prompt, mistypes on the second, says nothing on the rest. */
async function play() {
  const ids = await firstSeven();
  await publishNewDive(ids);
  const first = (await getStore().getPrompt(ids[0]))!.answers[0].canonical;
  const { runId } = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
  let now = T0;
  for (let i = 0; i < 7; i++) {
    const p = await getRunPrompt(runId, i, now);
    if (i === 0) await submitAnswer(runId, 0, first, p.startedAt + 10);
    if (i === 1) await submitAnswer(runId, 1, "Zorbleville", p.startedAt + 10);
    now = i === 0 ? p.startedAt + 20 : p.deadline + 60_000;
  }
  return { runId, first, summary: (await finishRun(runId, now)) as FinishSummary };
}

describe("results details", () => {
  it("gives back what was typed on a miss, and no pick shares while the dive is current", async () => {
    const { runId, summary } = await play();
    expect(summary.slots.map((s) => s.typed).slice(0, 3)).toEqual([null, "Zorbleville", null]);
    const { slots } = await runDetails(runId);
    expect(slots.map((s) => s.typed).slice(0, 3)).toEqual([null, "Zorbleville", null]);
    expect(slots.every((s) => s.percent === null)).toBe(true);
  });

  it("gives the share who picked each answer once the reveal is open", async () => {
    const { runId } = await play();
    await publishNewDive(await firstSeven());
    const { slots } = await runDetails(runId);
    expect(slots.slice(0, 2).map((s) => s.percent)).toEqual([100, null]);
  });
});

describe("results page", () => {
  it("shows each prompt in full with its answer, miss or timeout", async () => {
    const { summary, first } = await play();
    const html = renderToStaticMarkup(createElement(TierThemeProvider, { id: "classic", children: createElement(ResultsSummary, { summary }) })).replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
    for (const text of ["Your answers", "Dive #1", first, "Zorbleville", "line-through", "No match", "Out of air", "No answer", "+0", "Report a missed answer", "6 missed"]) expect(html).toContain(text);
    for (const s of summary.slots) expect(html).toContain(s.prompt.replace(/&/g, "&amp;"));
    expect(html).not.toContain("truncate");
    expect(html).not.toContain("/results/");
    // only once there's a counted run to go back to
    expect(html).not.toContain("Back to your results");
    expect(renderToStaticMarkup(createElement(ResultsSummary, { summary, onBack: () => {} }))).toContain("Back to your results");
  });
});
