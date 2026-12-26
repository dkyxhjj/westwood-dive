import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as myStats } from "@/app/api/stats/me/route";
import { GET as publicStats } from "@/app/api/stats/public/route";
import { DoneView, tierLine, type MyStats, type PublicStats } from "@/components/DoneHome";
import { RateDive } from "@/components/RateDive";
import { TierThemeProvider } from "@/components/theme/TierThemeProvider";
import { publishNewDive } from "@/lib/schedule";
import { nextDiveIn } from "@/lib/time";
import { firstSeven } from "./helpers";
import { getStore, resetStore } from "@/lib/store";
import type { Run } from "@/lib/types";
import type { FinishSummary } from "@/store/game";

const who = vi.hoisted(() => ({ id: "player-0000000001" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: who.id }) }) }));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const DAY = "dive-1"; // the first dive published

beforeEach(async () => {
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  resetStore();
  await publishNewDive(await firstSeven());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

const tiers = ["Epic", "Rare", "Rare", "Uncommon", "Uncommon", "Uncommon", null] as const;
const played: FinishSummary = {
  runId: "r",
  date: DAY,
  puzzleNumber: 4,
  counted: true,
  totalScore: 305,
  maxScore: 700,
  share: "",
  slots: tiers.map((tier) => ({ prompt: "p", category: "c", answer: null, tier, points: 0, rarestFound: [] })),
};
const render = (mine: MyStats | null, runs: PublicStats | null, theme = "classic") =>
  renderToStaticMarkup(createElement(TierThemeProvider, { id: theme, children: createElement(DoneView, { played, streak: { last: 4, current: 1, best: 3 }, mine, runs, copy: "idle", onShare: () => {}, onPractice: () => {} }) }))
    .replace(/<!-- -->/g, "")
    .replace(/&#x27;/g, "'");
const me = async (): Promise<MyStats> => (await myStats()).json();
const open = async () => (await publicStats()).json();

const finished = (n: number, score: number): Run => ({ id: `run${n}`, date: DAY, puzzleNumber: 1, playerId: n ? `other-player-${n}` : who.id, ipHash: "h", counted: true, startedAt: T0, finishedAt: T0, slots: [], usedKeys: [], totalScore: score });

describe("the finished screen", () => {
  it("shows the score, squares, tier counts and stats", () => {
    const html = render({ dives: 12, average: 241 }, { total: 12345, dive: 67 });
    for (const text of ["Dive #4", ">305<", "/ 700", "Prompt 1: Epic", "Prompt 7: Missed", ">1 Epic<", ">2 Rare<", ">3 Uncommon<", ">1 missed<", "You 305", "Avg 241", "Streak", "best 3", "Your dives", ">12<", "Dives played", "12,345", "67 on this dive", "Next dive coming soon", "Share result", "See answers", "Practice run", "How to play"]) {
      expect(html, text).toContain(text);
    }
    expect(html).not.toContain("Rarest right answer wins");
  });

  it("keeps a report card to the grades, the score and one average line", () => {
    const full = { ...played, slots: played.slots.map((s) => ({ ...s, tier: "Legendary" as const })) };
    const html = renderToStaticMarkup(
      createElement(TierThemeProvider, { id: "report-card", children: createElement(DoneView, { played: full, streak: null, mine: { dives: 1, average: 370 }, runs: null, betterThan: 62, copy: "idle", onShare: () => {}, onPractice: () => {} }) }),
    ).replace(/<!-- -->/g, "");
    for (const text of ["Report card", "Overall grade C", "Grade A+", "/700", "Avg this dive: 370"]) expect(html, text).toContain(text);
    expect(html).not.toMatch(/Full dive|Better than|You 305|Avg 370/);
    expect(render({ dives: 1, average: null }, null, "report-card")).not.toContain("Avg this dive");
  });

  it("orders a report card's page: card, share, rating, next dive, links, with each answer on the card once", () => {
    const html = renderToStaticMarkup(
      createElement(TierThemeProvider, {
        id: "report-card",
        children: createElement(DoneView, { played: { ...played, token: "t" }, streak: null, mine: { dives: 1, average: 300 }, runs: null, copy: "idle", onShare: () => {}, onPractice: () => {} }),
      }),
    ).replace(/<!-- -->/g, "");
    const order = ["Report card", "Your answers", ">Share<", "How was this dive", "Next dive", "Practice run", "How to play"].map((t) => html.indexOf(t));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).not.toMatch(/Full results|See answers|href="\/results|Share result|See all answers|Your dives|Dives played|Friends invited/);
    expect(html.match(/>Share/g)).toHaveLength(1);
    // everything on it turns cream
    expect(html).toContain("rc-page");
  });

  it("says what the next dive does for the streak, and leaves it out with no streak", () => {
    const view = (current: number, reminders = false) =>
      renderToStaticMarkup(
        createElement(TierThemeProvider, {
          id: "report-card",
          children: createElement(DoneView, { played, streak: { last: played.puzzleNumber, current, best: 3 }, mine: null, runs: null, reminders, copy: "idle", onShare: () => {}, onPractice: () => {} }),
        }),
      ).replace(/<!-- -->|<\/?span[^>]*>/g, "");
    const html = view(1);
    expect(html).toContain(`Play Dive #${played.puzzleNumber + 1} to make it a 2-dive streak`);
    expect(html.indexOf(">Share<")).toBeLessThan(html.indexOf("to make it a"));
    expect(view(7)).toContain("to make it an 8-dive streak");
    expect(view(4)).toContain("to make it a 5-dive streak");
    expect(view(0)).not.toContain("to make it a");
    expect(view(0)).not.toMatch(/keep your streak/i);
  });

  it("offers Remind me only when the admin has it on", () => {
    const view = (reminders: boolean) =>
      renderToStaticMarkup(createElement(TierThemeProvider, { id: "classic", children: createElement(DoneView, { played, streak: null, mine: null, runs: null, reminders, copy: "idle", onShare: () => {}, onPractice: () => {} }) }));
    expect(view(false)).not.toContain("Remind me");
    const on = view(true);
    expect(on).toContain("Remind me");
    expect(on).toContain('href="/api/reminder"');
  });

  it("asks for a rating on a gold card, 1 to 5, under both themes", () => {
    for (const id of ["report-card", "classic"] as const) {
      const html = renderToStaticMarkup(createElement(TierThemeProvider, { id, children: createElement(RateDive, { runId: "r", token: "t" }) })).replace(/<!-- -->/g, "");
      for (const text of ["rate-card", "How was this dive?", "Takes 2 seconds. It helps pick future prompts.", ">meh<", ">loved it<"]) expect(html, text).toContain(text);
      expect(html.match(/class="rate-key/g)).toHaveLength(5);
      expect(html).not.toMatch(/>(6|7|8|9|10)</);
      // no Send until a number is tapped
      expect(html).not.toContain("Send");
    }
  });

  it("leaves Classic's page as it was, with no answers or rating", () => {
    const html = render({ dives: 1, average: 300 }, null);
    expect(html).not.toMatch(/Your answers|How was this dive|rc-page/);
    expect(html.indexOf("Streak")).toBeLessThan(html.indexOf("Share result"));
  });

  it("counts down to the next dive when its time is known", () => {
    const html = renderToStaticMarkup(
      createElement(TierThemeProvider, { id: "classic", children: createElement(DoneView, { played, streak: null, mine: null, runs: null, nextAt: T0 + (3 * 60 + 12) * 60_000, copy: "idle", onShare: () => {}, onPractice: () => {} }) }),
    );
    expect(html).toContain("Next dive in 3h 12m");
    expect(html).not.toContain("Next dive:");
  });

  it("words the time left to the minute", () => {
    const min = 60_000;
    expect([nextDiveIn(T0 + 192 * min, T0), nextDiveIn(T0 + 59 * min + 1, T0), nextDiveIn(T0 + 30_000, T0), nextDiveIn(T0 + (26 * 60 + 5) * min, T0), nextDiveIn(T0, T0)]).toEqual([
      "Next dive in 3h 12m",
      "Next dive in 1h 0m",
      "Next dive in 1m",
      "Next dive in 1d 2h",
      "Next dive is on its way",
    ]);
  });

  it("words the tiers", () => {
    expect(tierLine(played.slots)).toBe("1 Epic · 2 Rare · 3 Uncommon · 1 missed");
  });

  it("hides the dive's average under 5 counted runs", async () => {
    const store = getStore();
    for (let n = 0; n < 4; n++) await store.saveRun(finished(n, 100 + n));
    expect((await me()).average).toBeNull();
    expect(render(await me(), null)).not.toContain("Avg ");
    await store.saveRun(finished(4, 700));
    expect(await me()).toMatchObject({ average: 221, dives: 1 });
  });

  it("hides the run count when SHOW_RUN_COUNT is false", async () => {
    await getStore().countRun("x", DAY);
    expect(await open()).toEqual({ total: 1, dive: 1 });
    vi.stubEnv("SHOW_RUN_COUNT", "false");
    expect(await open()).toEqual({ total: null, dive: null });
    expect(render(null, await open())).not.toContain("Dives played");
  });

  it("gives out only the two counts in public, cached for 30 seconds", async () => {
    await getStore().saveRun(finished(0, 100));
    const res = await publicStats();
    expect(Object.keys(await res.json()).sort()).toEqual(["dive", "total"]);
    expect(res.headers.get("cache-control")).toContain("s-maxage=30");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
