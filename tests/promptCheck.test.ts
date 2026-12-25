import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST, PUT } from "@/app/api/admin/[...path]/route";
import { errorMessage } from "@/lib/errorMessages";
import { compileMatcher } from "@/lib/matcher";
import { checkPrompt, formatGuesses, parseGuesses, previewGuess } from "@/lib/promptCheck";
import { finishRun, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { publishNewDive, replaceCurrentDive } from "@/lib/schedule";
import { firstSeven } from "./helpers";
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

describe("generated inputs", () => {
  const tried = (answers: Answer[], extra: Partial<Prompt> = {}) => {
    const r = checkPrompt(prompt(answers, extra), []);
    return { r, inputs: [...r.passedTests, ...r.problems].map((t) => t.input) };
  };

  it("lists every passed test", () => {
    const { r } = tried([answer("a", "Kerckhoff", "KH")]);
    expect(r.passedTests).toHaveLength(r.passed);
    expect(r.passedTests).toContainEqual({ input: "Kerckhoff", expected: "Kerckhoff" });
    expect(r.passedTests).toContainEqual({ input: "asdf", expected: null });
  });

  it("tries one-letter typos in names of 5 to 8 letters, only where the game would forgive them", () => {
    const { r, inputs } = tried([answer("a", "Royce")]);
    // a replaced letter and a trailing "s" keep 5 letters or more; a dropped one leaves 4
    expect(inputs).toEqual(expect.arrayContaining(["Roxce", "Royces"]));
    expect(inputs).not.toContain("Roce");
    expect(r.problems).toEqual([]);
  });

  it("tries no typos for short names and codes", () => {
    const { inputs } = tried([{ id: "a", canonical: "Haul", aliases: [{ text: "HAULLL", kind: "abbr" }], prior: 1 }]);
    for (const typo of ["Hauls", "HAULLLs", "HAUxLL"]) expect(inputs).not.toContain(typo);
  });

  it("puts a typo in the first word as well as the longest", () => {
    const { inputs } = tried([answer("a", "Sunset Recreation")]);
    expect(inputs).toEqual(expect.arrayContaining(["Sunxet Recreation", "Sunset Recretion"]));
  });

  it("drops a space and adds one", () => {
    const { r, inputs } = tried([answer("a", "Bruin Walk")]);
    expect(inputs).toEqual(expect.arrayContaining(["BruinWalk", "Br uin Walk"]));
    expect(r.problems).toEqual([]);
  });

  it("leaves off a trailing filler word, unless another answer starts the same way", () => {
    expect(tried([answer("a", "Haines Hall")], { fillers: ["hall"] }).inputs).toContain("Haines");
    expect(tried([answer("a", "Haines Hall")]).inputs).not.toContain("Haines");
    const two = tried([answer("a", "Bruin Plaza"), answer("b", "Bruin Walk")], { fillers: ["plaza"] });
    expect(two.inputs).not.toContain("Bruin");
  });
});

describe("trying a guess", () => {
  const p = prompt([answer("a", "Powell Library", "Night Powell"), answer("b", "Chino"), answer("c", "China")]);
  const preview = (input: string) => previewGuess(p, compileMatcher(p), input);

  it("says which name matched, and how", () => {
    expect(preview("powell library")).toMatchObject({ answer: "Powell Library", result: "exact", alias: null, scores: true });
    // an alias and a clear one-slip typo count at once
    expect(preview("night powell")).toMatchObject({ answer: "Powell Library", result: "exact", alias: "Night Powell", scores: true });
    expect(preview("powell librry")).toMatchObject({ answer: "Powell Library", result: "typo", distance: 1, alias: null, scores: true });
    expect(preview("nigt powell")).toMatchObject({ result: "typo", alias: "Night Powell" });
    // a first letter changed is only offered
    expect(preview("fowell library")).toMatchObject({ answer: "Powell Library", result: "typo", distance: 1, scores: false });
  });

  it("says why nothing matched", () => {
    expect(preview("x")).toMatchObject({ result: "too_short", answer: null });
    expect(preview("zebra")).toMatchObject({ result: "no_match", close: [] });
    expect(preview("chinx")).toMatchObject({ result: "ambiguous", close: ["China", "Chino"] });
  });
});

describe("real misses", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetStore();
  });

  it("groups what counted runs had turned down, across dives and versions", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "test-password");
    resetStore();
    const miss = async (playerId: string, text: string) => {
      const { runId } = await startRun({ playerId, ip: "1.1.1.1" });
      await getRunPrompt(runId, 0);
      await submitAnswer(runId, 0, text);
      return runId;
    };
    const ids = await firstSeven();
    await publishNewDive(ids);
    const first = await miss("player-000001", "Zzyzx Spot");
    // finished, so replacing the dive leaves it counted
    const run = (await getStore().getRun(first))!;
    for (const slot of run.slots) slot.status = "timeout";
    await getStore().saveRun(run);
    await finishRun(first);
    await miss("player-000001", "practice only"); // a second run isn't counted
    await replaceCurrentDive(ids);
    await miss("player-000002", "zzyzx-spot");
    await publishNewDive(ids);
    await miss("player-000003", "another thing");

    const res = await GET(new Request("http://test"), { params: Promise.resolve({ path: ["prompts", ids[0], "misses"] }) });
    expect(await res.json()).toEqual({ total: 2, misses: [{ example: "Zzyzx Spot", count: 2 }, { example: "another thing", count: 1 }] });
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
