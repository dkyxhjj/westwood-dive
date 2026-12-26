import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/[...path]/route";
import { promptRow, shelfOf, tierList } from "@/lib/promptList";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { activeAnswers } from "@/lib/types";
import { firstSeven } from "./helpers";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers(),
}));

const get = async (path: string) => {
  const res = await GET(new Request(`http://test/api/admin/${path}`), { params: Promise.resolve({ path: path.split("?")[0].split("/") }) });
  return { status: res.status, data: await res.json() };
};

beforeEach(async () => {
  vi.stubEnv("ADMIN_PASSWORD", "first-password");
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  resetStore();
  jar.clear();
  await POST(new Request("http://test/api/admin/login", { method: "POST", body: JSON.stringify({ password: "first-password" }) }), { params: Promise.resolve({ path: ["login"] }) });
});

describe("the Prompts tab's list", () => {
  it("sends every prompt without its answers, only how many there are", async () => {
    const { prompts } = (await get("prompts")).data;
    const stored = await getStore().listPrompts();
    expect(prompts).toHaveLength(stored.length);
    for (const row of prompts) {
      expect(row).not.toHaveProperty("answers");
      const active = activeAnswers(stored.find((p) => p.id === row.id)!);
      expect(row.answerCount).toBe(active.length);
      expect(tierList(row.tiers)).toHaveLength(active.length);
    }
  });

  it("sends one prompt with its answers, but not the hidden ones", async () => {
    const p = (await getStore().listPrompts())[0];
    await getStore().savePrompt({ ...p, answers: p.answers.map((a, i) => (i ? a : { ...a, hidden: true })) });
    const { prompt, row } = (await get(`prompts/${p.id}`)).data;
    expect(prompt.answers.map((a: { id: string }) => a.id)).toEqual(p.answers.slice(1).map((a) => a.id));
    expect(row).toMatchObject({ id: p.id, answerCount: p.answers.length - 1, timesUsed: 0 });
    expect((await get("prompts/nope")).status).toBe(404);
  });

  it("sends only the prompts asked for, leaving out ones that are gone", async () => {
    const [a, b] = await firstSeven();
    const { prompts } = (await get(`prompts?ids=${b},nope,${a}`)).data;
    expect(prompts.map((p: { id: string }) => p.id)).toEqual([b, a]);
    expect(prompts[0].answers.length).toBeGreaterThan(0);
    expect((await get("prompts?ids=1,2,3,4,5,6,7,8")).status).toBe(400);
  });

  it("needs a signed-in admin", async () => {
    jar.clear();
    for (const path of ["prompts", "prompts/x", "prompts?ids=x", "session"]) expect((await get(path)).status).toBe(401);
  });

  it("moves a prompt to Used once it is in a dive", async () => {
    const seven = await firstSeven();
    await publishNewDive(seven);
    const { prompts } = (await get("prompts")).data;
    for (const p of prompts) expect(shelfOf(p) === "used").toBe(seven.includes(p.id));
  });

  it("keeps archived and retired prompts in the archive, used or not", async () => {
    const p = (await getStore().listPrompts())[0];
    expect(shelfOf(promptRow({ ...p, status: "approved" }, 0))).toBe("new");
    expect(shelfOf(promptRow({ ...p, status: "approved" }, 2))).toBe("used");
    expect(shelfOf(promptRow({ ...p, status: "retired" }, 0))).toBe("archive");
    expect(shelfOf(promptRow({ ...p, status: "approved", archivedAt: 1 }, 2))).toBe("archive");
  });
});
