import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { RARE_MIN_ANSWERS, rareNote, rareText } from "@/lib/rareLine";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { activeAnswers, editionKey } from "@/lib/types";
import { firstSeven } from "./helpers";

const T0 = Date.parse("2026-12-18T20:00:00Z");

describe("rare line wording", () => {
  it("needs 20 accepted answers, this one included", () => {
    expect(RARE_MIN_ANSWERS).toBe(20);
    expect(rareNote(1, 19)).toBeNull();
    expect(rareNote(1, 20)).toEqual({ first: true });
  });
  it("says first when nobody gave it before, a number at 5% or less, nothing above", () => {
    expect(rareNote(2, 40)).toEqual({ first: false, count: 2, total: 40 }); // exactly 5%
    expect(rareNote(3, 59)).toBeNull(); // 5.08%
    expect(rareNote(2, 39)).toBeNull(); // 5.13%
    expect(rareNote(15, 20)).toBeNull();
    // the count includes the player's own answer, so the line counts the others
    expect(rareText({ first: true }, "Anaheim")).toBe("You're the first to say Anaheim!");
    expect(rareText({ first: false, count: 2, total: 58 }, "Anaheim")).toBe("Only 1 other person said Anaheim");
    expect(rareText({ first: false, count: 4, total: 80 }, "Anaheim")).toBe("Only 3 others said Anaheim");
    // a name too long for two lines at 320px, or none, says "this"
    expect(rareText({ first: true }, "Ackerman Union Bruin Reception Hall")).toBe("You're the first to say this!");
    expect(rareText({ first: false, count: 4, total: 80 })).toBe("Only 3 others said this");
  });
});

describe("rare line in play", () => {
  beforeEach(() => {
    vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
    resetStore();
  });
  afterEach(() => vi.unstubAllEnvs());

  /** Gives the first prompt `others` accepted answers by other players, `same` of them the one we'll give. */
  async function setUp(others: number, same: number) {
    const daily = await publishNewDive(await firstSeven(), undefined, T0 - 1000);
    const prompt = (await getStore().getPrompt(daily.promptIds[0]))!;
    const [mine, other] = activeAnswers(prompt);
    for (let i = 0; i < others; i++) await getStore().incrementCount(editionKey(daily.date, daily.version), prompt.id, i < same ? mine.id : other.id);
    return { name: mine.canonical, mine };
  }
  async function answer(playerId: string, name: string) {
    const { runId, counted } = await startRun({ playerId, ip: "1.1.1.1", now: T0 });
    await getRunPrompt(runId, 0, T0);
    return { counted, reply: await submitAnswer(runId, 0, name, T0 + 1000) };
  }

  it("stays hidden at 19 accepted answers, even for a first", async () => {
    const { name } = await setUp(18, 0);
    const at19 = (await answer("player-a-00001", name)).reply;
    expect(at19).toMatchObject({ valid: true });
    expect(at19).not.toHaveProperty("rare");
    const { reply } = await answer("player-b-00001", name); // 20 now, but 2 of 20 is 10%
    expect(reply).toMatchObject({ valid: true });
    expect(reply).not.toHaveProperty("rare");
  });

  it("says first at 20 when nobody had given it", async () => {
    const { name } = await setUp(19, 0);
    expect((await answer("player-a-00001", name)).reply).toMatchObject({ valid: true, rare: { first: true } });
  });

  it("shows the count at 5% and nothing just over", async () => {
    const { name } = await setUp(39, 1); // this one makes 2 of 40
    expect((await answer("player-a-00001", name)).reply).toMatchObject({ rare: { first: false, count: 2, total: 40 } });
    expect((await answer("player-b-00001", name)).reply).not.toHaveProperty("rare"); // 3 of 41
  });

  it("never shows on a practice run, and doesn't change points", async () => {
    const { name, mine } = await setUp(19, 0);
    const first = await answer("player-a-00001", "zz-not-an-answer"); // uses up the counted run
    expect(first.counted).toBe(true);
    const practice = await answer("player-a-00001", name);
    expect(practice.counted).toBe(false);
    expect(practice.reply).toMatchObject({ valid: true });
    expect(practice.reply).not.toHaveProperty("rare");
    const counted = await answer("player-c-00001", name);
    expect(counted.reply).toMatchObject({ rare: { first: true } });
    expect((counted.reply as { points: number }).points).toBe((practice.reply as { points: number }).points);
    expect(mine.id).toBeTruthy();
  });
});
