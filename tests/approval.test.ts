import { afterEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { errorMessage, FALLBACK_MESSAGE } from "@/lib/errorMessages";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }) };
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Loads the admin route fresh with MIN_ANSWERS set, over an in-memory store. */
async function admin(min?: string) {
  vi.stubEnv("MIN_ANSWERS", min);
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  vi.resetModules();
  const route = await import("@/app/api/admin/[...path]/route");
  const { getStore, resetStore } = await import("@/lib/store");
  resetStore();
  const store = getStore();
  const [seed] = await store.listPrompts();
  await store.savePrompt({ ...seed, id: "draft", status: "draft", answers: seed.answers.slice(0, 12) });
  return {
    store,
    async save(text: string, extra: object = { save: true }) {
      const req = new Request("http://test", { method: "POST", body: JSON.stringify({ text, ...extra }) });
      return (await route.POST(req, { params: Promise.resolve({ path: ["import"] }) })).json();
    },
    async patch(change: object) {
      const req = new Request("http://test", { method: "PATCH", body: JSON.stringify(change) });
      const res = await route.PATCH(req, { params: Promise.resolve({ path: ["prompts", "draft"] }) });
      return { status: res.status, body: await res.json() };
    },
    approve() {
      return this.patch({ status: "approved" });
    },
    async resize(n: number, completeSet: boolean) {
      const p = (await store.listPrompts()).find((x) => x.id === "draft")!;
      const [seed] = await store.listPrompts();
      await store.savePrompt({ ...p, completeSet, answers: seed.answers.slice(0, n) });
    },
    async get(section: string) {
      return (await route.GET(new Request("http://test"), { params: Promise.resolve({ path: [section] }) })).json();
    },
  };
}

describe("minimum answers to approve", () => {
  it.each([
    [undefined, 17],
    ["", 17],
    ["abc", 17],
    ["0", 17],
    ["2.5", 17],
    ["5", 5],
    ["20", 20],
  ])("MIN_ANSWERS=%s means %i", async (raw, want) => {
    vi.stubEnv("MIN_ANSWERS", raw);
    vi.resetModules();
    expect((await import("@/lib/approval")).MIN_ANSWERS_TO_APPROVE).toBe(want);
  });

  it("refuses with the current count, and leaves the prompt a draft", async () => {
    const a = await admin();
    const r = await a.approve();
    expect(r).toEqual({ status: 400, body: { error: "too_few_answers", count: 12, min: 17 } });
    expect(errorMessage(r.body)).toBe("This prompt has 12 answers. It needs 17 to be approved.");
    expect((await a.store.listPrompts()).find((p) => p.id === "draft")!.status).toBe("draft");
    expect((await a.get("prompts")).normalMin).toBe(17);
  });

  it("approves at the configured minimum", async () => {
    const a = await admin("12");
    expect((await a.approve()).status).toBe(200);
  });
});

describe("complete set", () => {
  it("approves 13 answers when complete, not otherwise", async () => {
    const a = await admin();
    await a.resize(13, false);
    expect((await a.approve()).body).toEqual({ error: "too_few_answers", count: 13, min: 17 });
    expect((await a.patch({ completeSet: true })).status).toBe(200);
    expect((await a.approve()).status).toBe(200);
  });

  it.each([true, false])("refuses fewer than 5 (complete set: %s)", async (completeSet) => {
    const a = await admin();
    await a.resize(4, completeSet);
    const r = await a.approve();
    expect(r.status).toBe(400);
    expect(errorMessage(r.body)).toBe(`This prompt has 4 answers. It needs ${completeSet ? 5 : 17} to be approved.`);
  });

  it("approves exactly 5, in one request with the tick", async () => {
    const a = await admin();
    await a.resize(5, false);
    expect((await a.patch({ status: "approved", completeSet: true })).status).toBe(200);
  });

  it("won't let an approved prompt be unticked below the normal minimum", async () => {
    const a = await admin();
    await a.resize(13, true);
    await a.approve();
    expect((await a.patch({ completeSet: false })).body).toEqual({ error: "too_few_answers", count: 13, min: 17 });
    // unrelated edits still save
    expect((await a.patch({ sourceNote: "checked" })).status).toBe(200);
  });

  it("is ticked by the source note, and can be unticked before saving", async () => {
    const a = await admin();
    const block = (title: string) => `${title}\ncat\nThe Complete Set of them.\nRoyce,,rare`;
    expect((await a.save(block("One"), {})).completeSet).toBe(true);
    expect((await a.save(block("One"), { completeSet: false })).completeSet).toBe(false);
    const kept = await a.save(block("Two"));
    const unticked = await a.save(block("Three"), { save: true, completeSet: false });
    const saved = await a.store.listPrompts();
    expect(saved.find((p) => p.id === kept.id)!.completeSet).toBe(true);
    expect(saved.find((p) => p.id === unticked.id)!.completeSet).toBeUndefined();
  });
});

describe("renaming a prompt", () => {
  it("saves a new name, and refuses a blank or taken one", async () => {
    const a = await admin();
    const text = async () => (await a.store.listPrompts()).find((p) => p.id === "draft")!.text;
    expect((await a.patch({ text: "  A better name  " })).status).toBe(200);
    expect(await text()).toBe("A better name");
    const [other] = await a.store.listPrompts();
    expect((await a.patch({ text: "   " })).body).toEqual({ error: "empty_prompt_text" });
    expect((await a.patch({ text: other.text.toUpperCase() })).body).toEqual({ error: "duplicate_prompt_text" });
    expect(await text()).toBe("A better name");
  });
});

describe("import save", () => {
  it("keeps the source note and links with the draft", async () => {
    const a = await admin();
    const { id } = await a.save("A new prompt\ncat\nChecked in December.\nhttps://ucla.edu | https://example.org\nRoyce,,rare");
    const saved = (await a.store.listPrompts()).find((p) => p.id === id)!;
    expect(saved.sourceNote).toBe("Checked in December.\nSources: https://ucla.edu | https://example.org");
    expect(saved.answers).toHaveLength(1);
  });
});

describe("error messages", () => {
  it("has a sentence for every code the server throws", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    const codes = files.flatMap((f) => [...readFileSync(`src/${f}`, "utf8").matchAll(/GameError\(["`]([^"`]+)["`]/g)].map((m) => m[1]));
    // codes built from a report field name
    for (const name of ["typed", "suggested", "note"]) codes.push(`bad_${name}`, `missing_${name}`, `${name}_too_long`);
    codes.push("server_error", "has_problems", "network");
    expect(codes.length).toBeGreaterThan(40);
    for (const code of codes.filter((c) => !c.includes("${"))) {
      expect(errorMessage({ error: code }), code).not.toBe(FALLBACK_MESSAGE);
    }
  });

  it("never shows an unknown code", () => {
    expect(errorMessage({ error: "brand_new_code" })).toBe(FALLBACK_MESSAGE);
    expect(errorMessage({ error: "constructor" })).toBe(FALLBACK_MESSAGE);
    expect(errorMessage({})).toBe(FALLBACK_MESSAGE);
  });
});
