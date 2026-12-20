import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, PATCH, POST, PUT } from "@/app/api/admin/[...path]/route";
import { currentDive } from "@/lib/game";
import { parseImport } from "@/lib/importAnswers";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { firstSeven } from "./helpers";

/** The browser's cookies. */
const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers(),
}));

const call = async (handler: typeof GET, path: string, body?: unknown) => {
  const res = await handler(new Request(`http://test/api/admin/${path}`, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }), {
    params: Promise.resolve({ path: path.split("/") }),
  });
  return { status: res.status, data: await res.json() };
};
const login = () => call(POST, "login", { password: process.env.ADMIN_PASSWORD });
const session = () => call(GET, "session");
const prompt = async () => (await getStore().listPrompts())[0];

beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("ADMIN_PASSWORD", "first-password");
  resetStore();
  jar.clear();
  await login();
});

describe("admin sessions", () => {
  it("logging out ends a copied cookie too", async () => {
    const copy = jar.get("wd_admin")!;
    await call(POST, "logout");
    jar.set("wd_admin", copy);
    expect((await session()).status).toBe(401);
    await login();
    expect((await session()).status).toBe(200);
  });

  it("a logout without a session signs nobody out", async () => {
    const mine = jar.get("wd_admin")!;
    jar.clear();
    await call(POST, "logout");
    jar.set("wd_admin", mine);
    expect((await session()).status).toBe(200);
  });

  it("changing the password ends the session", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "second-password");
    expect((await session()).status).toBe(401);
  });
});

describe("publishing", () => {
  it("only PUT /schedule publishes, not a path under it", async () => {
    const body = { promptIds: await firstSeven(), number: 1 };
    for (const path of ["schedule/next", "schedule/publish", "schedule/anything"]) expect((await call(PUT, path, body)).status).toBe(404);
    expect(await currentDive()).toBeUndefined();
    expect((await call(PUT, "schedule", body)).status).toBe(200);
  });
});

describe("answer fields", () => {
  it("refuses null and objects instead of saving them as text", async () => {
    const p = await prompt();
    const one = `prompts/${p.id}/answers/${p.answers[0].id}`;
    for (const body of [{ name: null }, { name: { a: 1 } }, { category: null }, { text: null }, { aliases: [{ x: 1 }] }, { aliases: [null] }]) {
      expect(await call(PATCH, one, body)).toMatchObject({ status: 400, data: { error: "bad_body" } });
    }
    for (const body of [{ name: null }, { name: { a: 1 } }, { name: "Fine name", aliases: [7] }]) {
      expect(await call(POST, `prompts/${p.id}/answers`, body)).toMatchObject({ status: 400, data: { error: "bad_body" } });
    }
    expect(await prompt()).toEqual(p);
  });

  it("refuses a name longer than a player can type", async () => {
    const p = await prompt();
    expect(await call(POST, `prompts/${p.id}/answers`, { name: "q".repeat(81) })).toMatchObject({ status: 400, data: { error: "name_too_long" } });
    expect((await call(POST, `prompts/${p.id}/answers`, { name: "q".repeat(80) })).status).toBe(200);
    expect(parseImport(`Prompt\nCategory\n${"q".repeat(81)},,`).problems).toHaveLength(1);
  });
});

describe("inputs that used to fail with a 500", () => {
  it("a numeric alias is a 400", async () => {
    const p = await prompt();
    expect(await call(POST, `prompts/${p.id}/aliases`, { answerId: p.answers[0].id, alias: 123 })).toMatchObject({ status: 400, data: { error: "bad_body" } });
  });

  it("an id that names an object property is just not found", async () => {
    await publishNewDive(await firstSeven(), 1);
    expect(await getStore().getRun("constructor")).toBeUndefined();
    expect(await getStore().getPrompt("__proto__")).toBeUndefined();
    const res = await GET(new Request("http://test/api/admin/stats/run?id=constructor"), { params: Promise.resolve({ path: ["stats", "run"] }) });
    expect(res.status).toBe(404);
    expect((await call(DELETE, "prompts/constructor/answers/x")).status).toBe(404);
  });
});
