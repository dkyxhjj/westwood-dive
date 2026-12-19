import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetStore } from "@/lib/store";
import { finalizeDive, finishRun, getReveal, getRunPrompt, runState, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { firstSeven } from "./helpers";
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

afterEach(() => vi.unstubAllEnvs());

describe("dive flow", () => {
  beforeEach(() => {
    resetStore();
    used.clear();
  });

  it("plays a full run, enforces order, timeouts, reuse and one counted run", async () => {
    await publishNewDive(await firstSeven());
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
    expect(fin.share).toMatch(/^Bruin Dive #1 · \d+\/700( · 🏅 Full dive)?\n/);
    expect([...fin.share.split("\n")[1]].length).toBe(7);

    // a second run on the same dive does not count
    const again = await startRun({ playerId: "p1", ip: "1.1.1.1", now: now + 1000 });
    expect(again.counted).toBe(false);

    // review queue logged the nonsense input
    const queue = await getStore().listUnmatched();
    expect(queue.some((u) => u.normalized === "zzqxvflurb")).toBe(true);

    // the reveal waits for the next dive
    await expect(getReveal("1", now)).rejects.toThrow("not_available_yet");
    await publishNewDive(await firstSeven());
    const reveal = await getReveal("1", now);
    expect(reveal.prompts).toHaveLength(7);
    expect(reveal.prompts[0].top[0].count).toBe(1);
  });

  it("rejects reusing the same answer in one run", async () => {
    const store = getStore();
    const all = await store.listPrompts();
    // Pin the dive to two prompts that share an answer name, so the overlap is guaranteed.
    let shared: { a: number; b: number; name: string } | null = null;
    let pair: string[] = [];
    for (const p of all)
      for (const q of all) {
        const x = p.id < q.id && p.answers.find((a) => q.answers.some((b) => b.canonical === a.canonical));
        if (x && !shared) [shared, pair] = [{ a: 0, b: 1, name: x.canonical }, [p.id, q.id]];
      }
    expect(shared).not.toBeNull();
    await store.saveDaily({ date: "2026-12-18", puzzleNumber: 1, promptIds: pair, publishedAt: T0 });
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
    await store.saveDaily({ date: "2026-12-18", puzzleNumber: 1, promptIds: ["campus-building"], publishedAt: T0 });
    for (const playerId of ["a", "b", "c"]) {
      const start = await startRun({ playerId, ip: "3.3.3.3", now: T0 });
      const pr = await getRunPrompt(start.runId, 0, T0);
      expect(await submitAnswer(start.runId, 0, "Royce Hall", pr.previewEndsAt + 10)).toMatchObject({ tier: "Legendary", points: 100 });
    }
    const before = structuredClone(await store.getPrompt("campus-building"));
    await finalizeDive("2026-12-18");
    expect(await store.getPrompt("campus-building")).toEqual(before);
    expect((await store.getFinal("2026-12-18", "campus-building"))!.counts.royce).toBe(3);
  });
});
