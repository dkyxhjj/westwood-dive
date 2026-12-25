import { beforeEach, describe, expect, it } from "vitest";
import { getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { compileMatcher, countsAtOnce, isNarrower, type MatchResult } from "@/lib/matcher";
import { previewGuess } from "@/lib/promptCheck";
import { quickCheck } from "@/lib/quickCheck";
import { reviewQueue } from "@/lib/review";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import { ANSWER_MS } from "@/lib/time";
import type { Answer, Prompt } from "@/lib/types";
import { firstSeven } from "./helpers";

const ans = (id: string, canonical: string, aliases: string[] = []): Answer => ({
  id,
  canonical,
  aliases: aliases.map((text) => ({ text, kind: "alias" as const })),
  prior: 1,
});

const prompt = (text: string, answers: Answer[], fillers: string[] = []): Prompt => ({
  id: "t",
  text,
  category: "Campus",
  sourceNote: "",
  asOf: "2026-01-01",
  status: "approved",
  fillers,
  answers,
});

const DESSERTS = [
  ans("cookie", "Cookie", ["Diddy Riese Cookie", "Insomnia Cookie", "Biscuit"]),
  ans("ice-cream", "Ice Cream", ["Strawberry Ice Cream"]),
  ans("ccc", "Chocolate Chip Cookie"),
  ans("froyo", "Frozen Yogurt", ["Froyo"]),
];
const BUILDINGS = [
  ans("boelter", "Boelter Hall", ["Boelter"]),
  ans("pauley", "Pauley Pavilion", ["Pauley"]),
  ans("powell", "Powell Library", ["Powell", "Powell Library Building"]),
];
const PLACES = [
  ans("bplate", "Bruin Plate", ["BPlate"]),
  ans("pike", "Pi Kappa Alpha", ["Pike"]),
];

/** What happens to `input`: counted at once as an answer, offered, or nothing. */
function outcome(r: MatchResult): string {
  if (countsAtOnce(r)) return `now:${r.ok && r.answerId}`;
  if (r.ok) return `ask:${r.answerId}`;
  if (r.weak) return `ask:${r.weak}`;
  if (r.close?.length) return `ask:${r.close.join("|")}`;
  return "none";
}

describe("a narrower alias asks first", () => {
  const desserts = compileMatcher(prompt("Name a dessert", DESSERTS));
  const buildings = compileMatcher(prompt("Name a building on campus", BUILDINGS, ["hall"]));
  const places = compileMatcher(prompt("Name a dining hall or a frat", PLACES));
  const of = (m: typeof desserts) => (input: string) => outcome(m.match(input));

  it.each(["diddy riese cookies", "diddy riese cookie", "diddy reise cookies", "insomnia cookies"])("%s asks: Cookie", (g) =>
    expect(of(desserts)(g)).toBe("ask:cookie"),
  );

  it("strawberry ice cream asks: Ice Cream", () => expect(of(desserts)("strawberry ice cream")).toBe("ask:ice-cream"));

  it.each(["cookies", "cookei", "biscuit"])("%s counts: Cookie", (g) => expect(of(desserts)(g)).toBe("now:cookie"));

  it("chocolate chip cookie counts as its own answer", () => expect(of(desserts)("chocolate chip cookie")).toBe("now:ccc"));

  it("froyo counts: Frozen Yogurt", () => expect(of(desserts)("froyo")).toBe("now:froyo"));

  it.each([
    ["boulter hall", "boelter"],
    ["pauley", "pauley"],
    ["powell library building", "powell"],
  ])("building: %s counts", (g, id) => expect(of(buildings)(g)).toBe(`now:${id}`));

  it.each([
    ["bplate", "bplate"],
    ["pike", "pike"],
  ])("dining, frats: %s counts", (g, id) => expect(of(places)(g)).toBe(`now:${id}`));

  it("isNarrower, rule by rule", () => {
    const none = new Set<string>();
    expect(isNarrower(["diddy", "riese", "cookie"], ["cookie"], none)).toBe(true);
    expect(isNarrower(["cookies"], ["cookie"], none)).toBe(false); // a plural is the same word
    expect(isNarrower(["biscuit"], ["cookie"], none)).toBe(false); // not every word of the name
    expect(isNarrower(["powell", "library", "building"], ["powell", "library"], none)).toBe(false); // a kind of place
    expect(isNarrower(["the", "cookie"], ["cookie"], none)).toBe(false); // a small word
    expect(isNarrower(["cookie", "2"], ["cookie"], none)).toBe(false); // a digit
    expect(isNarrower(["cookie", "b"], ["cookie"], none)).toBe(false); // a single letter
    expect(isNarrower(["dessert", "cookie"], ["cookie"], new Set(["dessert"]))).toBe(false); // the prompt's own word
  });
});

describe("through submitAnswer", () => {
  const T0 = Date.parse("2026-12-18T20:00:00Z");
  let runId: string;

  beforeEach(async () => {
    resetStore(new LocalStore(null));
    const ids = await firstSeven();
    const p = (await getStore().getPrompt(ids[0]))!;
    await getStore().savePrompt({ ...p, fillers: [], answers: DESSERTS.map((a) => ({ ...a, tier: "Rare" as const })) });
    await publishNewDive(ids);
    ({ runId } = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 }));
    await getRunPrompt(runId, 0, T0);
  });
  const run = async () => (await getStore().getRun(runId))!;

  it("scores nothing until the offer is taken, then scores once", async () => {
    const r = await submitAnswer(runId, 0, "diddy riese cookies", T0 + 10);
    expect(r).toEqual({ status: "suggest", valid: false, done: false, options: [{ id: "cookie", answer: "Cookie" }] });
    expect((await run()).totalScore).toBe(0);
    expect((await run()).slots[0].status).toBe("open");
    const taken = await submitAnswer(runId, 0, "Cookie", T0 + 20);
    expect(taken).toMatchObject({ valid: true, answer: "Cookie", tier: "Rare", done: true });
    expect((await run()).totalScore).toBe((taken as { points: number }).points);
    // it was turned down when typed, so Review lists it, as it does any guess that was only offered
    expect((await reviewQueue({ all: true })).items.map((i) => i.example)).toEqual(["diddy riese cookies"]);
  });

  it("asks for the exact alias too", async () => {
    expect(await submitAnswer(runId, 0, "Diddy Riese Cookie", T0 + 10)).toMatchObject({ status: "suggest", options: [{ id: "cookie" }] });
  });

  it("at time's up it counts as Cookie, and says what was typed", async () => {
    const r = await submitAnswer(runId, 0, "diddy riese cookies", T0 + ANSWER_MS + 200, true);
    expect(r).toMatchObject({ valid: true, answer: "Cookie", done: true, typed: "diddy riese cookies" });
  });

  it("says it's already used when Cookie is", async () => {
    await getStore().saveRun({ ...(await run()), usedKeys: ["cookie"] });
    expect(await submitAnswer(runId, 0, "diddy riese cookies", T0 + 10)).toEqual({ valid: false, reason: "already_used", done: false });
    expect(await submitAnswer(runId, 0, "Diddy Riese Cookie", T0 + 11)).toEqual({ valid: false, reason: "already_used", done: false });
  });
});

describe("admin tools follow it", () => {
  const p = prompt("Name a dessert", DESSERTS);
  const m = compileMatcher(p);

  it("Try a guess says it asks first", () => {
    expect(previewGuess(p, m, "Diddy Riese Cookie")).toMatchObject({ answer: "Cookie", result: "exact", alias: "Diddy Riese Cookie", scores: false, narrower: true });
    expect(previewGuess(p, m, "diddy riese cookies")).toMatchObject({ answer: "Cookie", result: "typo", scores: false, narrower: true });
    expect(previewGuess(p, m, "biscuit")).toMatchObject({ scores: true, narrower: false });
  });

  it("a saved guess for Cookie still passes the dive test, offered or typed", () => {
    const withGuesses = { ...p, guesses: [{ input: "Diddy Riese Cookie", answerId: "cookie" }, { input: "diddy riese cookies", answerId: "cookie" }] };
    expect(quickCheck(withGuesses, [withGuesses], new Map([[withGuesses.id, compileMatcher(withGuesses)]]))).toEqual([]);
  });
});
