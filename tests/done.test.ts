import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as myStats } from "@/app/api/stats/me/route";
import { GET as publicStats } from "@/app/api/stats/public/route";
import { DoneView, nextLine, tierLine, type MyStats, type PublicStats } from "@/components/DoneHome";
import { planPrompts, publishDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import type { Run } from "@/lib/types";
import type { FinishSummary } from "@/store/game";

const who = vi.hoisted(() => ({ id: "player-0000000001" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: who.id }) }) }));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const DAY = "2026-12-18";

beforeEach(async () => {
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  resetStore();
  await publishDive(DAY, await planPrompts(1));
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
const render = (mine: MyStats | null, runs: PublicStats | null) =>
  renderToStaticMarkup(createElement(DoneView, { played, streak: { last: DAY, current: 1, best: 3 }, mine, runs, next: "Next dive coming soon", copy: "idle", onShare: () => {}, onPractice: () => {} }))
    .replace(/<!-- -->/g, "")
    .replace(/&#x27;/g, "'");
const me = async (): Promise<MyStats> => (await myStats()).json();
const open = async () => (await publicStats()).json();

const finished = (n: number, score: number): Run => ({ id: `run${n}`, date: DAY, puzzleNumber: 1, playerId: n ? `other-player-${n}` : who.id, ipHash: "h", counted: true, startedAt: T0, finishedAt: T0, slots: [], usedKeys: [], totalScore: score });

describe("the finished screen", () => {
  it("shows the score, squares, tier counts and stats", () => {
    const html = render({ dives: 12, average: 241, nextPublished: false, msToReset: 1 }, { total: 12345, today: 67 });
    for (const text of ["Dive #4 · Done", ">305<", "/ 700", "🟥", "🟧", "🟩", "⬛", "1 Epic · 2 Rare · 3 Uncommon · 1 missed", "Today's average: 241", "🔥 1", "best 3", "Your dives", ">12<", "Dives played", "12,345", "+67 today", "Share result", "See answers", "Practice run", "How to play"]) {
      expect(html, text).toContain(text);
    }
    expect(html).not.toContain("Rarest right answer wins");
  });

  it("words the tiers and the next dive", () => {
    expect(tierLine(played.slots)).toBe("1 Epic · 2 Rare · 3 Uncommon · 1 missed");
    expect(nextLine(true, 3 * 3_600_000 + 12 * 60_000)).toBe("Next dive in 3h 12m");
    expect(nextLine(true, 30_000)).toBe("Next dive in 1m");
    expect(nextLine(false, 1)).toBe("Next dive coming soon");
  });

  it("hides today's average under 5 counted runs", async () => {
    const store = getStore();
    for (let n = 0; n < 4; n++) await store.saveRun(finished(n, 100 + n));
    expect((await me()).average).toBeNull();
    expect(render(await me(), null)).not.toContain("average");
    await store.saveRun(finished(4, 700));
    expect(await me()).toMatchObject({ average: 221, dives: 1, nextPublished: false });
  });

  it("hides the run count when SHOW_RUN_COUNT is false", async () => {
    await getStore().countFinishedRun("x", DAY);
    expect(await open()).toEqual({ total: 1, today: 1 });
    vi.stubEnv("SHOW_RUN_COUNT", "false");
    expect(await open()).toEqual({ total: null, today: null });
    expect(render(null, await open())).not.toContain("Dives played");
  });

  it("gives out only the two counts in public, cached for 30 seconds", async () => {
    await getStore().saveRun(finished(0, 100));
    const res = await publicStats();
    expect(Object.keys(await res.json()).sort()).toEqual(["today", "total"]);
    expect(res.headers.get("cache-control")).toContain("s-maxage=30");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
