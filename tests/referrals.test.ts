import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as finishRoute } from "@/app/api/run/[runId]/finish/route";
import { finishRun, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { chooseColor, CODE_ALPHABET, referralReport, cleanCode, myReferral, newCode, openReferral, REFERRAL_TTL, REFERRALS_SETTING, settleReferrals } from "@/lib/referrals";
import { publishNewDive } from "@/lib/schedule";
import { runToken } from "@/lib/security";
import { getStore, resetStore } from "@/lib/store";
import { firstSeven } from "./helpers";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));

const T0 = Date.parse("2026-12-20T20:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

/** Plays the current dive through, each prompt with its first answer that scores; returns the run. */
async function play(playerId: string, now = Date.now(), finish = true) {
  const start = await startRun({ playerId, ip: "1.1.1.1", now });
  let t = now;
  for (let i = 0; i < start.promptCount; i++) {
    const prompt = await getRunPrompt(start.runId, i, t);
    t = prompt.startedAt + 10;
    const slot = (await getStore().getRun(start.runId))!.slots[i];
    for (const a of (await getStore().getPrompt(slot.promptId))!.answers) if ((await submitAnswer(start.runId, i, a.canonical, t)).valid) break;
  }
  const summary = finish ? await finishRun(start.runId, t) : null;
  return { ...start, summary, end: t };
}

/** A player who has finished a counted dive, and so has a code. */
async function referrer(id = "referrer-000001", now = T0) {
  await play(id, now);
  await settleReferrals(id, now);
  const me = await myReferral(id, now);
  return me.code!;
}

beforeEach(async () => {
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  resetStore();
  await publishNewDive(await firstSeven());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("codes", () => {
  it("are six characters with no 0, O, 1 or I", () => {
    for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(CODE_ALPHABET).not.toMatch(/[0O1I]/);
    expect(cleanCode(" abc234 ")).toBe("ABC234");
    for (const bad of ["ABC23", "ABC2345", "ABCD0O", "ABCD1I", "", 123, null]) expect(cleanCode(bad)).toBeNull();
  });

  it("go to every player who finishes a counted dive, invited or not, and only once", async () => {
    expect((await myReferral("someone-000001")).code).toBeNull();
    const code = await referrer("someone-000001");
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    await settleReferrals("someone-000001");
    expect((await myReferral("someone-000001")).code).toBe(code);
    expect((await myReferral("someone-000001")).link).toMatch(new RegExp(`/\\?r=${code}$`));
  });

  it("aren't given for a run that wasn't finished, or a practice run alone", async () => {
    // started, nothing answered: not finished
    const start = await startRun({ playerId: "quitter-000001", ip: "1.1.1.1", now: T0 });
    await getRunPrompt(start.runId, 0, T0);
    await settleReferrals("quitter-000001");
    expect((await myReferral("quitter-000001")).code).toBeNull();
  });
});

describe("referrals", () => {
  it("count when a new player opens the link and finishes a counted dive", async () => {
    const code = await referrer();
    expect(await openReferral("friend-0000001", code, T0 + 1)).toEqual({ invited: true });
    expect((await myReferral("friend-0000001", T0 + 1)).invited).toBe(false); // not until they finish
    await play("friend-0000001", T0 + 2);
    await settleReferrals("friend-0000001", T0 + DAY);
    expect((await myReferral("referrer-000001")).friends).toBe(1);
    const friend = await myReferral("friend-0000001");
    expect(friend.invited).toBe(true);
    expect(friend.code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/); // and now they have their own
  });

  it("refuse a player's own code", async () => {
    const code = await referrer();
    expect(await openReferral("referrer-000001", code, T0 + 1)).toEqual({ invited: false });
    expect(await getStore().getReferral("referrer-000001")).toBeUndefined();
    // and the store itself won't take it
    expect(await getStore().openReferral({ inviteeId: "x-0000000001", referrerId: "x-0000000001", code, openedAt: T0 }, 0)).toBe(false);
  });

  it("don't count a player who had played before opening the link", async () => {
    const code = await referrer();
    await play("regular-000001", T0 + 1);
    expect(await openReferral("regular-000001", code, T0 + 2)).toEqual({ invited: false });
    await settleReferrals("regular-000001", T0 + 3);
    expect((await myReferral("referrer-000001")).friends).toBe(0);
  });

  it("don't count a practice run", async () => {
    const code = await referrer();
    expect((await openReferral("practice-00001", code, T0 + 1)).invited).toBe(true);
    // this dive's counted run is already claimed, so the run played is practice
    await getStore().claimCountedRun("dive-1", "practice-00001");
    const run = await play("practice-00001", T0 + 2);
    expect(run.counted).toBe(false);
    await settleReferrals("practice-00001", T0 + 3);
    expect((await myReferral("referrer-000001")).friends).toBe(0);
    expect((await getStore().getReferral("practice-00001"))?.countedAt).toBeUndefined();
  });

  it("count once however many times the finish is sent", async () => {
    const code = await referrer();
    await openReferral("double-0000001", code, T0 + 1);
    const run = await play("double-0000001", T0 + 2, false);
    const token = runToken(run.runId, "double-0000001");
    const finish = () => finishRoute(new Request("http://test/x", { method: "POST", headers: { "x-run-token": token } }), { params: Promise.resolve({ runId: run.runId }) });
    const responses = await Promise.all([finish(), finish(), finish()]);
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
    await Promise.all([settleReferrals("double-0000001"), settleReferrals("double-0000001")]);
    expect((await myReferral("referrer-000001")).friends).toBe(1);
  });

  it("keep the first code while it's valid; a newer one replaces it only after 7 days", async () => {
    const first = await referrer("first-00000001");
    const second = await referrer("second-0000001");
    expect((await openReferral("late-000000001", first, T0 + 1)).invited).toBe(true);
    expect((await openReferral("late-000000001", second, T0 + 2)).invited).toBe(true);
    expect((await getStore().getReferral("late-000000001"))?.referrerId).toBe("first-00000001");
    expect((await openReferral("late-000000001", second, T0 + 2 + REFERRAL_TTL)).invited).toBe(true);
    expect((await getStore().getReferral("late-000000001"))?.referrerId).toBe("second-0000001");
  });

  it("don't count a finish more than 7 days after the link was opened", async () => {
    const code = await referrer();
    await openReferral("slow-000000001", code, T0 + 1);
    vi.setSystemTime(T0 + 8 * DAY);
    await play("slow-000000001", T0 + 8 * DAY);
    await settleReferrals("slow-000000001", T0 + 8 * DAY);
    expect((await myReferral("referrer-000001")).friends).toBe(0);
  });

  it("ignore a code that doesn't exist or can't be one", async () => {
    await referrer();
    for (const bad of ["ZZZZZZ", "0OI1AB", "", 42, undefined]) expect(await openReferral("newbie-0000001", bad, T0 + 1)).toEqual({ invited: false });
    expect(await getStore().getReferral("newbie-0000001")).toBeUndefined();
  });

  it("stop, and hide everything, when the admin turns them off", async () => {
    const code = await referrer();
    await getStore().setSetting(REFERRALS_SETTING, "off");
    expect(await openReferral("friend-0000001", code, T0 + 1)).toEqual({ invited: false });
    expect(await myReferral("referrer-000001")).toMatchObject({ enabled: false, code: null, link: null });
  });

  it("never get in the way of the game: with every referral table failing, play, finish and results work", async () => {
    const code = await referrer();
    const store = getStore();
    const broken = () => Promise.reject(new Error('relation "wd_referrals" does not exist'));
    for (const m of ["referralCodeOf", "addReferralCode", "referralCodeOwner", "countReferralOpen", "openReferral", "creditReferral", "getReferral", "countReferrals"] as const) {
      vi.spyOn(store, m).mockImplementation(broken);
    }
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await openReferral("friend-0000001", code, T0 + 1)).toEqual({ invited: false });
    const run = await play("friend-0000001", T0 + 2, false);
    const res = await finishRoute(new Request("http://test/x", { method: "POST", headers: { "x-run-token": runToken(run.runId, "friend-0000001") } }), {
      params: Promise.resolve({ runId: run.runId }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).totalScore).toBeGreaterThan(0);
    await expect(settleReferrals("friend-0000001")).resolves.toBeUndefined();
    expect((await myReferral("friend-0000001")).enabled).toBe(false);
  });

  it("change no score: an invited player scores what anyone else does with the same answers", async () => {
    const code = await referrer();
    await openReferral("invited-000001", code, T0 + 1);
    const invited = await play("invited-000001", T0 + 2);
    const plain = await play("plain-00000001", T0 + 2);
    await settleReferrals("invited-000001");
    expect(invited.summary!.totalScore).toBe(plain.summary!.totalScore);
    expect(invited.summary!.slots.map((s) => [s.tier, s.points])).toEqual(plain.summary!.slots.map((s) => [s.tier, s.points]));
  });
});

/** Brings `n` friends in through this code, each finishing a counted dive. */
async function friends(code: string, n: number, from = 0) {
  for (let i = from; i < from + n; i++) {
    const id = `pal-${String(i).padStart(10, "0")}`;
    await openReferral(id, code, T0 + 1);
    await play(id, T0 + 2);
    await settleReferrals(id, T0 + 3);
  }
}

describe("report card colours", () => {
  it("unlock at 1, 3, 5 and 10 friends, each taking over once with one announcement", async () => {
    const code = await referrer();
    expect(await myReferral("referrer-000001")).toMatchObject({ friends: 0, color: "cream", newColor: null });
    const steps: [number, string, string][] = [
      [1, "blue", "Blue"],
      [3, "mint", "Mint"],
      [5, "peach", "Peach"],
      [10, "gold", "Gold"],
    ];
    let have = 0;
    for (const [n, id, name] of steps) {
      await friends(code, n - 1 - have + 1, have);
      have = n;
      expect(await myReferral("referrer-000001")).toMatchObject({ friends: n, color: id, newColor: name });
      // said once: the next look has no announcement and keeps the colour
      expect(await myReferral("referrer-000001")).toMatchObject({ color: id, newColor: null });
    }
  }, 30_000);

  it("agree when two pages ask at once right after an unlock", async () => {
    const code = await referrer();
    await friends(code, 1);
    await myReferral("referrer-000001");
    await friends(code, 2, 1);
    const both = await Promise.all([myReferral("referrer-000001"), myReferral("referrer-000001")]);
    expect(both.map((r) => r.color)).toEqual(["mint", "mint"]);
    expect(both.filter((r) => r.newColor === "Mint")).toHaveLength(1);
  });

  it("refuse a colour that isn't unlocked, or doesn't exist", async () => {
    const code = await referrer();
    await friends(code, 1);
    await expect(chooseColor("referrer-000001", "mint")).rejects.toThrow("color_locked");
    await expect(chooseColor("referrer-000001", "purple")).rejects.toThrow("bad_color");
    await expect(chooseColor(null, "blue")).rejects.toThrow("color_locked");
    expect((await myReferral("referrer-000001")).color).toBe("blue");
  });

  it("save the player's choice, and keep it until a newer colour unlocks", async () => {
    const code = await referrer();
    await friends(code, 1);
    await myReferral("referrer-000001"); // Blue is announced and applied
    await chooseColor("referrer-000001", "cream");
    expect((await myReferral("referrer-000001")).color).toBe("cream");
    await chooseColor("referrer-000001", "blue");
    expect((await myReferral("referrer-000001")).color).toBe("blue");
    await chooseColor("referrer-000001", "cream");
    await friends(code, 2, 1); // Mint unlocks and takes over
    expect(await myReferral("referrer-000001")).toMatchObject({ color: "mint", newColor: "Mint" });
  });

  it("are off with the rest of referrals", async () => {
    const code = await referrer();
    await friends(code, 1);
    await getStore().setSetting(REFERRALS_SETTING, "off");
    expect(await myReferral("referrer-000001")).toMatchObject({ enabled: false, color: "cream", newColor: null, friends: 0 });
    await expect(chooseColor("referrer-000001", "blue")).rejects.toThrow("referrals_off");
  });

  it("change no score: a player with every colour scores what they would have", async () => {
    const code = await referrer();
    await friends(code, 10);
    await myReferral("referrer-000001");
    const before = await play("plain-00000002", T0 + 4);
    const after = await play("referrer-000001", T0 + 4); // a practice run now; same answers
    expect(after.summary!.slots.map((s) => [s.tier, s.points])).toEqual(before.summary!.slots.map((s) => [s.tier, s.points]));
    expect(after.summary!.totalScore).toBe(before.summary!.totalScore);
  }, 30_000);
});

describe("the admin's referral card", () => {
  it("counts opens and friends who joined, by code", async () => {
    const code = await referrer();
    await friends(code, 2);
    expect(await referralReport()).toMatchObject({ enabled: true, opens: 2, joined: 2, top: [{ code, opens: 2, joined: 2 }] });
  });

  it("shows zeros, not an error, when the referral tables are missing", async () => {
    vi.spyOn(getStore(), "referralStats").mockRejectedValue(new Error("relation does not exist"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await referralReport()).toMatchObject({ opens: 0, joined: 0, fromReferrals: null, cameBack: null, top: [] });
  });
});
