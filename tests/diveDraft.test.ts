import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/[...path]/route";
import { clearSlot, loadDraft, moveSlot, pick, saveDraft, searchBank, tidy, type BankPrompt } from "@/lib/diveDraft";
import { planPrompts, publishDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }) };
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

const known = ["a", "b", "c", "d", "e", "f", "g", "h"];
const storage = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
};

async function schedule() {
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  return (await GET(new Request("http://test"), { params: Promise.resolve({ path: ["schedule"] }) })).json();
}

describe("the next dive's draft", () => {
  it("starts empty", async () => {
    vi.stubEnv("AUTO_PUBLISH", undefined);
    const { next, perDay, approved } = await schedule();
    expect(next).toEqual([]);
    expect(tidy(loadDraft(storage()) ?? next, perDay, approved.map((p: BankPrompt) => p.id))).toEqual(Array(7).fill(null));
  });

  it("is still planned from the dive order with auto publish on", async () => {
    vi.stubEnv("AUTO_PUBLISH", "true");
    expect((await schedule()).next).toEqual(await planPrompts(1));
  });

  it("won't take the same prompt twice", () => {
    const one = pick(tidy([], 7, known), 0, "a");
    expect(pick(one, 1, "a")).toBe(one);
    expect(pick(one, 0, "a")).toEqual(one);
    expect(tidy(["a", "a", "gone", "b"], 7, known)).toEqual(["a", null, null, "b", null, null, null]);
  });

  it("swaps, clears and moves", () => {
    const slots = tidy(["a", "b", "c"], 7, known);
    expect(pick(slots, 1, "d").slice(0, 3)).toEqual(["a", "d", "c"]);
    expect(clearSlot(slots, 1).slice(0, 3)).toEqual(["a", null, "c"]);
    expect(moveSlot(slots, 2, 0).slice(0, 3)).toEqual(["c", "a", "b"]);
    expect(moveSlot(slots, 0, -1)).toBe(slots);
  });

  it("survives a reload, and is gone once cleared", () => {
    const saved = storage();
    const slots = pick(tidy([], 7, known), 3, "c");
    saveDraft(saved, slots);
    expect(tidy(loadDraft(saved), 7, known)).toEqual(slots);
    saveDraft(saved, clearSlot(slots, 3));
    expect(loadDraft(saved)).toBeNull();
    saved.setItem("wd_dive_draft", "not json");
    expect(loadDraft(saved)).toBeNull();
  });

  it("can't be published with fewer than 7, or with a repeat", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-18T20:00:00Z"), toFake: ["Date"] });
    const ids = await planPrompts(1);
    for (const bad of [[], ids.slice(0, 6), [...ids.slice(0, 6), ids[0]]]) {
      await expect(publishDive("2026-12-18", bad)).rejects.toThrow("wrong_dive_size");
    }
    // still 7 when fewer are approved
    for (const p of (await getStore().listPrompts()).slice(3)) await getStore().savePrompt({ ...p, status: "draft" });
    await expect(publishDive("2026-12-18", ids.slice(0, 3))).rejects.toThrow("wrong_dive_size");
  });
});

describe("the prompt picker", () => {
  it("lists approved prompts only, with when they were last used", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-18T20:00:00Z"), toFake: ["Date"] });
    const ids = await planPrompts(1);
    await publishDive("2026-12-18", ids);
    const all = await getStore().listPrompts();
    await getStore().savePrompt({ ...all[0], id: "extra", status: "draft" });
    await getStore().savePrompt({ ...all[0], id: "old", status: "retired" });
    const bank: BankPrompt[] = (await schedule()).approved;
    expect(bank.map((p) => p.id).sort()).toEqual(all.filter((p) => p.status === "approved").map((p) => p.id).sort());
    expect(bank.some((p) => p.id === "extra" || p.id === "old")).toBe(false);
    expect(bank.find((p) => p.id === ids[0])).toMatchObject({ lastDive: 1, recent: true });
    expect(bank.find((p) => !ids.includes(p.id))).toMatchObject({ lastDive: null, recent: false });
  });

  it("searches text and category, and filters by category", () => {
    const row = (id: string, text: string, category: string): BankPrompt => ({ id, text, category, answers: 20, completeSet: false, lastDive: null, recent: false });
    const bank = [row("a", "Name a boba shop", "food"), row("b", "Name a GE course", "classes")];
    const find = (q: string, c = "") => searchBank(bank, q, c).map((p) => p.id);
    expect([find("BOBA"), find("class"), find("name", "food"), find("zzz")]).toEqual([["a"], ["b"], ["a"], []]);
  });
});
