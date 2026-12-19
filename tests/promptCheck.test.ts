import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST, PUT } from "@/app/api/admin/[...path]/route";
import { errorMessage } from "@/lib/errorMessages";
import { checkPrompt, formatGuesses, parseGuesses } from "@/lib/promptCheck";
import { getStore, resetStore } from "@/lib/store";
import type { Answer, Prompt } from "@/lib/types";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }) };
  },
}));

const answer = (id: string, canonical: string, ...aliases: string[]): Answer => ({ id, canonical, aliases: aliases.map((text) => ({ text, kind: "alias" })), prior: 1 });
const prompt = (answers: Answer[], extra: Partial<Prompt> = {}): Prompt => ({ id: "p", text: "Name one", category: "c", sourceNote: "", asOf: "2026-12-18", status: "approved", fillers: [], answers, ...extra });

describe("matching check", () => {
  it("passes a list with nothing wrong", () => {
    const r = checkPrompt(prompt([answer("a", "Kerckhoff", "KH"), answer("b", "Ackerman", "AU")]), []);
    expect([r.problems, r.failed, r.passed > 10]).toEqual([[], 0, true]);
  });

  it("reports a collision and an alias two answers share", () => {
    const r = checkPrompt(prompt([answer("a", "Royce Hall", "The Hall"), answer("b", "Haines Hall", "The Hall")]), []);
    expect(r.problems).toContainEqual(expect.objectContaining({ kind: "collision", input: "The Hall", matched: "Royce Hall", expected: "Haines Hall" }));
    expect(r.problems).toContainEqual(expect.objectContaining({ kind: "shared_alias", fix: expect.objectContaining({ type: "remove_alias", answerId: "b", text: "The Hall" }) }));
  });

  it("reports an unreachable answer, with the alias to add", () => {
    // the ampersand reads as "and", so leaving it out misses
    const r = checkPrompt(prompt([answer("a", "Saffron & Rose")]), []);
    expect(r.problems).toEqual([expect.objectContaining({ kind: "unreachable", input: "Saffron Rose", matched: null, expected: "Saffron & Rose", fix: { type: "add_alias", answerId: "a", answer: "Saffron & Rose", text: "Saffron Rose" } })]);
  });

  it("reports a decoy that matches, and leaves alone what is listed on both prompts", () => {
    const cities = prompt([answer("a", "Chino"), answer("b", "Westwood")]);
    const countries = prompt([answer("x", "China"), answer("y", "Westwood"), answer("z", "Peru")], { id: "q" });
    const r = checkPrompt(cities, [cities, countries]);
    expect(r.problems).toEqual([expect.objectContaining({ kind: "decoy", input: "China", matched: "Chino", expected: null })]);
    expect(checkPrompt(cities, [{ ...countries, status: "draft" }]).problems).toEqual([]);
  });

  it("reports a pasted guess that goes wrong", () => {
    const p = prompt([answer("a", "Powell Library", "Powell"), answer("b", "Royce Hall")]);
    const { guesses, errors } = parseGuesses(p, "the big library => powell library\n\nnight powell => none\nPowell => none");
    expect(errors).toEqual([]);
    const r = checkPrompt({ ...p, guesses }, []);
    expect(r.problems.map((i) => [i.kind, i.input, i.matched, i.expected])).toEqual([
      ["guess", "the big library", null, "Powell Library"],
      ["guess", "Powell", "Powell Library", null],
    ]);
    expect(formatGuesses({ ...p, guesses })).toBe("the big library => Powell Library\nnight powell => none\nPowell => none");
    expect(parseGuesses(p, "no arrow\nx => Nobody").errors).toEqual([1, 2]);
  });

  it("warns about risky lists without failing them", () => {
    const r = checkPrompt(prompt([answer("a", "Computer Science", "CS"), answer("b", "Civil Engineering", "CE"), answer("c", "Labor and Workplace Studies")]), []);
    expect(r.warnings.map((w) => w.kind).sort()).toEqual(["no_alias", "short_alias"]);
    expect(r.failed).toBe(0);
  });
});

describe("the admin routes", () => {
  beforeEach(async () => {
    vi.stubEnv("ADMIN_PASSWORD", "test-password");
    resetStore();
    await getStore().savePrompt(prompt([answer("a", "Powell Library", "Powell")], { id: "libs" }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetStore();
  });
  const send = async (handler: typeof POST, path: string[], body: object) => {
    const res = await handler(new Request("http://test", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ path }) });
    return { status: res.status, body: await res.json() };
  };

  it("saves guesses with the prompt and runs them in the check", async () => {
    expect((await send(PUT, ["prompts", "libs", "guesses"], { text: "the stacks => Powell" })).status).toBe(200);
    expect((await getStore().getPrompt("libs"))!.guesses).toEqual([{ input: "the stacks", answerId: "a" }]);
    const { body } = await send(POST, ["check"], { promptIds: ["libs"] });
    expect(body.reports[0].problems).toContainEqual(expect.objectContaining({ kind: "guess", input: "the stacks" }));
  });

  it("refuses lines it can't read, and saves nothing", async () => {
    const res = await send(PUT, ["prompts", "libs", "guesses"], { text: "the stacks => Royce" });
    expect(errorMessage(res.body)).toContain("line 1");
    expect((await getStore().getPrompt("libs"))!.guesses).toBeUndefined();
  });
});
