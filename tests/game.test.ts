import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetStore } from "@/lib/store";
import { finalizeDay, finishRun, getReveal, getRunPrompt, runState, startRun, submitAnswer } from "@/lib/game";
import { diveFor, planPrompts } from "@/lib/schedule";
import { ANSWER_MS, GRACE_MS } from "@/lib/time";
import { getStore } from "@/lib/store";

const T0 = Date.parse("2026-12-18T20:00:00Z"); // noon Pacific

const used = new Set<string>();
async function answerFor(promptId: string): Promise<string> {
  const p = await getStore().getPrompt(promptId);
  const a = p!.answers.find((x) => !used.has(x.canonical.toLowerCase()))!;
  used.add(a.canonical.toLowerCase());
  return a.canonical;
}

// these play dives that auto planning creates
beforeEach(() => vi.stubEnv("AUTO_PUBLISH", "true"));
afterEach(() => vi.unstubAllEnvs());

describe("daily dive flow", () => {
  beforeEach(() => {
    resetStore();
    used.clear();
  });

  it("plays a full run, enforces order, timeouts, reuse and one counted run", async () => {
    const start = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
    expect(start.promptCount).toBe(7);
    expect(start.counted).toBe(true);
    expect(start.maxScore).toBe(700);

    // cannot skip ahead
    await expect(getRunPrompt(start.runId, 1, T0)).rejects.toThrow("previous_prompt_open");

    let now = T0;
    const run = await getStore().getRun(start.runId);
    for (let i = 0; i < 7; i++) {
      const pr = await getRunPrompt(start.runId, i, now);
      expect(pr.deadline - pr.previewEndsAt).toBe(ANSWER_MS);
      // answering during the preview is refused
      expect(await submitAnswer(start.runId, i, "x y z", now)).toMatchObject({ valid: false, reason: "too_early" });
      now = pr.previewEndsAt + 1000;
      if (i === 6) {
        // let the last prompt time out
        now = pr.deadline + GRACE_MS + 1;
        const late = await submitAnswer(start.runId, i, await answerFor(run!.slots[i].promptId), now);
        expect(late).toMatchObject({ valid: false, reason: "time_up", done: true });
        continue;
      }
      const bad = await submitAnswer(start.runId, i, "zzqxv flurb", now);
      expect(bad).toMatchObject({ valid: false, done: false });
      const good = await submitAnswer(start.runId, i, await answerFor(run!.slots[i].promptId), now + 100);
      expect(good.valid).toBe(true);
      now += 2000;
    }

    const state = await runState(start.runId, now);
    expect(state.nextIndex).toBe(-1);
    const fin = await finishRun(start.runId, now);
    expect(fin.slots[6].tier).toBeNull();
    expect(fin.share).toMatch(/^Bruin Dive #1 · \d+\/700\n/);
    expect([...fin.share.split("\n")[1]].length).toBe(7);

    // second run the same day does not count
    const again = await startRun({ playerId: "p1", ip: "1.1.1.1", now: now + 1000 });
    expect(again.counted).toBe(false);

    // review queue logged the nonsense input
    const queue = await getStore().listUnmatched();
    expect(queue.some((u) => u.normalized === "zzqxvflurb")).toBe(true);

    // reveal is hidden today, visible tomorrow
    await expect(getReveal("2026-12-18", now)).rejects.toThrow("not_available_yet");
    const reveal = await getReveal("2026-12-18", T0 + 86_400_000);
    expect(reveal.prompts).toHaveLength(7);
    expect(reveal.prompts[0].top[0].count).toBe(1);
  });

  it("rejects reusing the same answer in one run", async () => {
    const store = getStore();
    const all = await store.listPrompts();
    // Pin today's dive to two prompts that share an answer name, so the overlap is guaranteed.
    let shared: { a: number; b: number; name: string } | null = null;
    let pair: string[] = [];
    for (const p of all)
      for (const q of all) {
        const x = p.id < q.id && p.answers.find((a) => q.answers.some((b) => b.canonical === a.canonical));
        if (x && !shared) [shared, pair] = [{ a: 0, b: 1, name: x.canonical }, [p.id, q.id]];
      }
    expect(shared).not.toBeNull();
    await store.saveDaily({ date: "2026-12-18", puzzleNumber: 1, promptIds: pair, publishedAt: T0, auto: false });
    const start = await startRun({ playerId: "p2", ip: "2.2.2.2", now: T0 });
    const run = (await store.getRun(start.runId))!;
    const prompts = await Promise.all(run.slots.map((s) => store.getPrompt(s.promptId)));
    let now = T0;
    for (let i = 0; i <= shared!.b; i++) {
      const pr = await getRunPrompt(start.runId, i, now);
      now = pr.previewEndsAt + 10;
      const text = i === shared!.a || i === shared!.b ? shared!.name : prompts[i]!.answers[1].canonical;
      const r = await submitAnswer(start.runId, i, text, now);
      if (i === shared!.b) expect(r).toMatchObject({ valid: false, reason: "already_used" });
      else expect(r.valid).toBe(true);
      if (i === shared!.b) break;
    }
  });

  it("scores from the hand-set tier, whatever others answered, and never rewrites the prompt", async () => {
    const store = getStore();
    const p = (await store.getPrompt("campus-building"))!;
    await store.savePrompt({ ...p, answers: p.answers.map((a) => (a.id === "royce" ? { ...a, tier: "Legendary" as const } : a)) });
    await store.saveDaily({ date: "2026-12-18", puzzleNumber: 1, promptIds: ["campus-building"], publishedAt: T0, auto: false });
    for (const playerId of ["a", "b", "c"]) {
      const start = await startRun({ playerId, ip: "3.3.3.3", now: T0 });
      const pr = await getRunPrompt(start.runId, 0, T0);
      expect(await submitAnswer(start.runId, 0, "Royce Hall", pr.previewEndsAt + 10)).toMatchObject({ tier: "Legendary", points: 100 });
    }
    const before = structuredClone(await store.getPrompt("campus-building"));
    await finalizeDay("2026-12-18");
    expect(await store.getPrompt("campus-building")).toEqual(before);
    expect((await store.getFinal("2026-12-18", "campus-building"))!.counts.royce).toBe(3);
  });
});

describe("auto planning", () => {
  beforeEach(() => resetStore());

  const approvedIds = async () => (await getStore().listPrompts()).filter((p) => p.status === "approved").map((p) => p.id).sort();

  it("follows position, 7 in a row, wrapping at the end", async () => {
    const store = getStore();
    const order = (await approvedIds()).reverse();
    for (const [position, id] of order.entries()) await store.savePrompt({ ...(await store.getPrompt(id))!, position });
    for (let n = 1; n <= 10; n++) {
      const start = ((n - 1) * 7) % order.length;
      const expected = Array.from({ length: 7 }, (_, i) => order[(start + i) % order.length]);
      expect(await planPrompts(n)).toEqual(expected);
    }
  });

  it("puts unset positions last, by id", async () => {
    const store = getStore();
    const ids = await approvedIds();
    const last = ids[ids.length - 1];
    await store.savePrompt({ ...(await store.getPrompt(last))!, position: 0 });
    expect(await planPrompts(1)).toEqual([last, ...ids.slice(0, 6)]);
  });

  it("leaves a published day alone after a reorder", async () => {
    const store = getStore();
    const published = (await diveFor("2026-12-18"))!;
    const id = (await approvedIds()).pop()!;
    await store.savePrompt({ ...(await store.getPrompt(id))!, position: 0 });
    expect((await diveFor("2026-12-18"))!.promptIds).toEqual(published.promptIds);
  });
});
