import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, PATCH, POST } from "@/app/api/admin/[...path]/route";
import { getReveal, getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { compileMatcher } from "@/lib/matcher";
import { publishNewDive } from "@/lib/schedule";
import { firstSeven, freshSeven } from "./helpers";
import { getStore, resetStore } from "@/lib/store";
import { activeAnswers, type Answer } from "@/lib/types";

vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => ({ value: makeAdminSession() }) };
  },
}));

const T0 = Date.parse("2026-12-18T20:00:00Z");
const DAY = "dive-1"; // the first dive published
const NAMES = ["Royce Quad", "Powell Steps", "Kerckhoff Patio", "Janss Terrace", "Sculpture Garden", "Inverted Fountain"];

beforeEach(async () => {
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
  resetStore();
  const [seed] = await getStore().listPrompts();
  const answers: Answer[] = NAMES.map((canonical, i) => ({ id: `a${i}`, canonical, aliases: i === 1 ? [{ text: "Tongva", kind: "alias" }] : [], prior: 1, tier: "Rare" }));
  await getStore().savePrompt({ ...seed, id: "spots", text: "Name a campus spot", status: "approved", completeSet: true, fillers: [], answers });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

const prompt = async () => (await getStore().getPrompt("spots"))!;
const matches = async (text: string) => {
  const m = compileMatcher(await prompt()).match(text);
  return m.ok ? m.answerId : null;
};
type Handler = typeof POST;
async function call(handler: Handler, path: string[], body?: object, query = "") {
  const req = new Request(`http://test/${query}`, { method: "POST", body: body && JSON.stringify(body) });
  const res = await handler(req, { params: Promise.resolve({ path }) });
  return { status: res.status, body: await res.json() };
}
const rename = (id: string, body: object) => call(PATCH, ["prompts", "spots", "answers", id], body);
const remove = (id: string, confirmed = false) => call(DELETE, ["prompts", "spots", "answers", id], undefined, confirmed ? "?confirmed=1" : "");

/** Publishes the prompt as today's dive; with `text`, someone answers it. */
async function dive(text?: string) {
  await publishNewDive(["spots", ...(await firstSeven()).filter((id) => id !== "spots")].slice(0, 7));
  if (!text) return;
  const { runId } = await startRun({ playerId: "p1", ip: "1.1.1.1", now: T0 });
  const p = await getRunPrompt(runId, 0, T0);
  expect((await submitAnswer(runId, 0, text, p.startedAt + 10)).valid).toBe(true);
}

describe("renaming an answer", () => {
  it("keeps the id, and the old name still matches", async () => {
    expect((await rename("a0", { name: "Dickson Plaza", keepOld: true })).status).toBe(200);
    const a = (await prompt()).answers.find((x) => x.id === "a0")!;
    expect([a.canonical, a.tier, a.aliases.map((x) => x.text)]).toEqual(["Dickson Plaza", "Rare", ["Royce Quad"]]);
    expect([await matches("Dickson Plaza"), await matches("royce quad")]).toEqual(["a0", "a0"]);
  });

  it("drops the old name when asked", async () => {
    await rename("a0", { name: "Dickson Plaza", keepOld: false });
    expect(await matches("Royce Quad")).toBeNull();
  });

  it("refuses another answer's name or alias, and changes nothing", async () => {
    const before = structuredClone(await prompt());
    expect((await rename("a0", { name: "powell steps!" })).body).toEqual({ error: "already_matches:Powell Steps" });
    expect((await rename("a0", { name: "Tongva" })).body).toEqual({ error: "already_matches:Powell Steps" });
    expect((await rename("a0", { aliases: ["Kerckhoff Patio"] })).body).toEqual({ error: "alias_belongs_to:Kerckhoff Patio" });
    expect(await prompt()).toEqual(before);
  });
});

describe("deleting an answer", () => {
  it("removes one nobody has scored", async () => {
    expect((await remove("a0")).body).toEqual({ ok: true, hidden: false });
    expect((await prompt()).answers.some((a) => a.id === "a0")).toBe(false);
  });

  it("hides one with past points, keeping it in the reveal", async () => {
    await dive("Royce Quad");
    expect((await remove("a0")).body).toEqual({ error: "delete_warning" });
    expect((await remove("a0", true)).body).toEqual({ ok: true, hidden: true });
    expect((await prompt()).answers.find((a) => a.id === "a0")).toMatchObject({ canonical: "Royce Quad", hidden: true });
    expect(activeAnswers(await prompt())).toHaveLength(5);
    expect(await matches("Royce Quad")).toBeNull();
    const listed = await (await GET(new Request("http://test"), { params: Promise.resolve({ path: ["prompts", "spots"] }) })).json();
    expect(listed.prompt.answers).toHaveLength(5);
    expect(listed.row.answerCount).toBe(5);
    await publishNewDive(await freshSeven()); // closes the first dive
    const reveal = await getReveal("1");
    expect(reveal.prompts[0].top.map((a) => a.answer)).toEqual(["Royce Quad"]);
    expect(reveal.prompts[0].validAnswers).toBe(5);
  });

  it("refuses to take an approved prompt below its minimum, but not a draft", async () => {
    await remove("a0");
    expect((await remove("a1")).body).toEqual({ error: "drop_below_min", count: 4, min: 5 });
    expect(activeAnswers(await prompt())).toHaveLength(5);
    await getStore().savePrompt({ ...(await prompt()), status: "draft" });
    expect((await remove("a1")).status).toBe(200);
  });
});

describe("review tab", () => {
  const review = async (body: object) => {
    await getStore().logUnmatched(DAY, "spots", "bruinbare", "bruin bare");
    const [item] = await getStore().listUnmatched();
    return call(POST, ["review"], { id: item.id, ...body });
  };

  it("saves a new answer under the edited name, with the typed text as an alias", async () => {
    expect((await review({ action: "new-answer", name: "Bruin Bear", keepTyped: true, tier: "Epic", text: "Name a spot on campus" })).status).toBe(200);
    const p = await prompt();
    expect(p.text).toBe("Name a spot on campus");
    expect(p.answers.at(-1)).toMatchObject({ canonical: "Bruin Bear", tier: "Epic", aliases: [{ text: "bruin bare" }] });
    expect((await getStore().listUnmatched())[0].resolved).toBe(true);
  });

  it("leaves the typed text out when unticked", async () => {
    await review({ action: "new-answer", name: "Bruin Bear", keepTyped: false });
    expect((await prompt()).answers.at(-1)!.aliases).toEqual([]);
  });

  it("renames an existing answer while mapping the input to it", async () => {
    expect((await review({ action: "alias", answerId: "a0", name: "Royce Lawn" })).status).toBe(200);
    expect((await prompt()).answers[0].aliases.map((x) => x.text)).toEqual(["Royce Quad", "bruin bare"]);
    expect((await getStore().listUnmatched())[0].resolved).toBe(true);
  });

  it("keeps the item open when the rename is refused", async () => {
    expect((await review({ action: "alias", answerId: "a0", name: "Powell Steps" })).status).toBe(409);
    expect((await getStore().listUnmatched())[0].resolved).toBe(false);
    expect((await prompt()).answers[0].canonical).toBe("Royce Quad");
  });
});
