import { describe, expect, it } from "vitest";
import { DEFAULT_TIER, scoreAnswer, stampRankTiers, tierByName, TIERS } from "@/lib/scoring";
import { upgrade } from "@/lib/store/local";
import { SEED_PROMPTS } from "@/content/prompts";
import type { Prompt, TierName } from "@/lib/types";

const building = () => structuredClone(SEED_PROMPTS.find((x) => x.id === "campus-building")!);

describe("answer tiers", () => {
  it("has the five tiers and their points", () => {
    expect(TIERS.map((t) => [t.name, t.points])).toEqual([["Legendary", 100], ["Epic", 85], ["Rare", 60], ["Uncommon", 30], ["Common", 10]]);
  });
  it("a hand-set tier sets the points", () => {
    for (const t of TIERS) {
      const p = building();
      p.answers.find((a) => a.id === "royce")!.tier = t.name;
      expect(scoreAnswer(p, "royce")).toEqual({ tier: t.name, points: t.points });
    }
  });
  it("an answer with no tier at all scores as the default tier", () => {
    const p = building();
    expect(scoreAnswer(p, p.answers[0].id).tier).toBe(DEFAULT_TIER);
  });
  it("reads the old Obvious tier as Common", () => {
    expect(tierByName("Obvious" as TierName).name).toBe("Common");
  });
});

const prompt = (priors: number[]): Prompt => ({
  ...building(),
  answers: priors.map((prior, i) => ({ id: `a${i}`, canonical: `Answer ${i}`, aliases: [], prior })),
});
const count = (p: Prompt) => TIERS.map((t) => p.answers.filter((a) => a.rankTier === t.name).length).reverse();

describe("rank buckets", () => {
  it("splits 15/25/30/20/10 by prior, highest first", () => {
    // listed lowest first, so the order of the list isn't doing the work
    const out = stampRankTiers(prompt(Array.from({ length: 20 }, (_, i) => i + 1)));
    expect(count(out)).toEqual([3, 5, 6, 4, 2]);
    expect(out.answers[19].rankTier).toBe("Common");
    expect(out.answers[0].rankTier).toBe("Legendary");
  });
  it("leaves a prompt with equal priors unset", () => {
    expect(count(stampRankTiers(prompt(Array(20).fill(1))))).toEqual([0, 0, 0, 0, 0]);
  });
  it("is stamped once, and a hand-set tier wins", () => {
    const out = stampRankTiers(prompt([9, 5, 3, 2, 1, 1]));
    const first = out.answers[0].rankTier;
    out.answers[0].prior = 0.1;
    expect(stampRankTiers(out).answers[0].rankTier).toBe(first);
    out.answers[0].tier = "Legendary";
    expect(scoreAnswer(out, "a0").points).toBe(100);
  });
  it("puts Royce Hall in Common", () => {
    expect(scoreAnswer(stampRankTiers(building()), "royce").tier).toBe("Common");
  });
  it("upgrades stored prompts without losing hand-set tiers", () => {
    const old = prompt([9, 5, 3, 2, 1, 1]);
    Object.assign(old.answers[0], { tier: "Obvious", defaultTier: "Uncommon" });
    old.answers[1].tier = "Epic";
    const out = upgrade(old);
    expect(out.answers.map((a) => a.tier).slice(0, 2)).toEqual(["Common", "Epic"]);
    expect(out.answers[0]).not.toHaveProperty("defaultTier");
    expect(out.answers.every((a) => a.rankTier)).toBe(true);
  });
});


describe("rank buckets on small sets", () => {
  it.each([5, 6, 7, 9, 13, 16])("gives every tier at least one of %i answers", (n) => {
    const answers = Array.from({ length: n }, (_, i) => ({ id: `a${i}`, canonical: `a${i}`, aliases: [], prior: n - i }));
    const stamped = stampRankTiers({ answers } as unknown as Parameters<typeof stampRankTiers>[0]).answers.map((a) => a.rankTier);
    expect(new Set(stamped).size).toBe(5);
    expect([stamped[0], stamped[n - 1]]).toEqual(["Common", "Legendary"]);
  });
});
