import { afterEach, describe, expect, it, vi } from "vitest";
import { beatKey, beatLine, beatLink, parseBeat, savedBeat } from "@/lib/beat";
import { REPORT_CARD, CLASSIC } from "@/lib/tierThemes";
import { shareOf } from "@/components/ResultsSummary";
import type { FinishSummary } from "@/store/game";

const summary = (over: Partial<FinishSummary> = {}): FinishSummary => ({
  runId: "r1",
  date: "dive-5",
  puzzleNumber: 5,
  counted: true,
  totalScore: 430,
  maxScore: 700,
  share: "Bruin Dive #5\nhttps://bruindive.com",
  slots: Array.from({ length: 7 }, () => ({ prompt: "p", category: "c", answer: null, tier: null, points: 0, rarestFound: [] })),
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("beat links in the share text", () => {
  it("puts 'Beat my N:' over the link and beat=dive-score on it, for a counted run", () => {
    const text = shareOf(REPORT_CARD, summary());
    const lines = text.split("\n");
    expect(lines.at(-2)).toBe("Beat my 430:");
    expect(lines.at(-1)).toBe("https://bruindive.com/?beat=5-430");
    // the grades and total stay
    expect(text).toContain("Total: 430/700");
  });

  it("keeps the referral code and builds the link with URL", () => {
    const link = shareOf(CLASSIC, summary(), "https://bruindive.com/?r=AB2CD3").split("\n").at(-1)!;
    const url = new URL(link);
    expect(url.searchParams.get("r")).toBe("AB2CD3");
    expect(url.searchParams.get("beat")).toBe("5-430");
  });

  it("leaves a practice run's text as it was", () => {
    const text = shareOf(REPORT_CARD, summary({ counted: false }));
    expect(text).not.toContain("Beat my");
    expect(text.split("\n").at(-1)).toBe("https://bruindive.com");
  });

  it("shares without it when the address isn't a full one", () => {
    expect(beatLink("bruindive", 5, 430)).toBeNull();
    expect(shareOf(REPORT_CARD, summary({ share: "x\nnot a url" }))).not.toContain("Beat my");
  });
});

describe("opening a beat link", () => {
  it("takes a whole score from 0 to the maximum on the current dive", () => {
    expect(parseBeat("5-430", 5, 700)).toEqual({ dive: 5, score: 430 });
    expect(parseBeat("5-0", 5, 700)).toEqual({ dive: 5, score: 0 });
    expect(parseBeat("5-700", 5, 700)).toEqual({ dive: 5, score: 700 });
  });

  it("ignores broken ones", () => {
    for (const bad of [null, "", "5", "5-", "-430", "5-430.5", "5-4e2", "5--1", "5-701", "five-430", "5-430-1", " 5-430"]) expect(parseBeat(bad, 5, 700), String(bad)).toBeNull();
  });

  it("ignores one from an old dive, or when no dive is up", () => {
    expect(parseBeat("4-430", 5, 700)).toBeNull();
    expect(parseBeat("5-430", null, null)).toBeNull();
  });

  it("reads back a saved score only while it is valid for that dive", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    expect(savedBeat(5, 700)).toBeNull();
    store.set(beatKey(5), "430");
    expect(savedBeat(5, 700)).toBe(430);
    expect(savedBeat(6, 700)).toBeNull();
    store.set(beatKey(5), "9000");
    expect(savedBeat(5, 700)).toBeNull();
  });

  it("words the result against the friend", () => {
    expect(beatLine(475, 430)).toBe("You beat your friend by 45");
    expect(beatLine(400, 430)).toBe("Your friend is ahead by 30");
    expect(beatLine(430, 430)).toBe("Tied with your friend");
  });
});
