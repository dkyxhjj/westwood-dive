import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { AddDialog, Confirm } from "@/app/admin/ScheduleTab";
import { addGuesses, splitGuesses, verdict, type Verdict } from "@/lib/diveTest";
import { getRunPrompt, startRun, submitAnswer } from "@/lib/game";
import { compileMatcher, type CompiledMatcher } from "@/lib/matcher";
import { quickCheck, type Finding } from "@/lib/quickCheck";
import { publishNewDive } from "@/lib/schedule";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";
import type { Answer, Guess, Prompt, TierName } from "@/lib/types";
import { firstSeven } from "./helpers";

const ans = (id: string, canonical: string, aliases: string[] = [], tier?: TierName): Answer => ({
  id,
  canonical,
  aliases: aliases.map((text) => ({ text, kind: "alias" as const })),
  prior: 1,
  ...(tier ? { tier } : {}),
});
const prompt = (id: string, answers: Answer[], guesses?: Guess[]): Prompt => ({
  id,
  text: `Prompt ${id}`,
  category: "Campus",
  sourceNote: "",
  asOf: "2026-01-01",
  status: "approved",
  fillers: [],
  answers,
  ...(guesses ? { guesses } : {}),
});

describe("what a guess does agrees with submitAnswer", () => {
  const HALLS = [
    ans("kerckhoff", "Kerckhoff", ["Coffee House"], "Common"),
    ans("danning", "Danning", [], "Rare"),
    ans("manning", "Manning", [], "Rare"),
    ans("fanning", "Fanning", [], "Rare"),
    ans("canning", "Canning", [], "Rare"),
  ];
  const T0 = Date.parse("2026-12-18T20:00:00Z");
  let p: Prompt;
  let m: CompiledMatcher;
  let player = 0;

  beforeEach(async () => {
    resetStore(new LocalStore(null));
    const ids = await firstSeven();
    const saved = (await getStore().getPrompt(ids[0]))!;
    p = { ...saved, fillers: [], answers: HALLS };
    await getStore().savePrompt(p);
    await publishNewDive(ids);
    m = compileMatcher(p);
  });

  /** The same guess as a run's first answer on that prompt, read back in the screen's terms. */
  async function inRun(guess: string): Promise<Verdict> {
    const { runId } = await startRun({ playerId: `p${++player}`, ip: "1.1.1.1", now: T0 });
    await getRunPrompt(runId, 0, T0);
    const r = await submitAnswer(runId, 0, guess, T0 + 10);
    if ("status" in r && r.status === "suggest") return { kind: "asks", options: r.options };
    // the reply names the answer; its id is the one with that name
    const idOf = (name: string) => [...m.canonicalById].find(([, n]) => n === name)![0];
    if (r.valid) return { kind: "counts", answerId: idOf(r.answer), answer: r.answer, own: !r.typed, tier: r.tier!, points: r.points };
    return { kind: "miss", tooShort: "reason" in r && r.reason === "too_short" };
  }

  it.each([
    ["own name", "Kerckhoff", "counts"],
    ["alias", "coffee house", "counts"],
    ["one-slip typo", "Kerckhof", "counts"],
    ["bigger typo", "Kirckhaff", "asks"],
    ["tie", "Lanning", "asks"],
    ["weak match", "Kerckhoff Building", "asks"],
    ["too short", "K", "miss"],
    ["no match", "Royce Hall", "miss"],
  ])("%s", async (_name, guess, kind) => {
    const shown = verdict(p, m, guess);
    expect(shown.kind).toBe(kind);
    expect(shown).toEqual(await inRun(guess));
  });

  it("reads like the screen says it", () => {
    expect(verdict(p, m, "Kerckhoff")).toMatchObject({ own: true, answer: "Kerckhoff", points: 10 });
    expect(verdict(p, m, "coffee house")).toMatchObject({ own: false, answer: "Kerckhoff" });
    // a tie offers what the game offers: the first three, by name
    expect(verdict(p, m, "Lanning")).toEqual({ kind: "asks", options: ["canning", "danning", "fanning"].map((id) => ({ id, answer: m.canonicalById.get(id) })) });
    expect(verdict(p, m, "K")).toEqual({ kind: "miss", tooShort: true });
  });
});

describe("quickCheck", () => {
  const run = (dive: Prompt[]) => {
    const ms = new Map(dive.map((p) => [p.id, compileMatcher(p)]));
    return new Map(dive.map((p) => [p.id, quickCheck(p, dive, ms)]));
  };
  const only = (dive: Prompt[], id: string): Finding[] => run(dive).get(id)!;

  it("an answer of another prompt that scores here at once", () => {
    const venues = prompt("venues", [ans("pauley", "Pauley Pavillion"), ans("royce", "Royce Hall")]);
    const arenas = prompt("arenas", [ans("pp", "Pauley Pavilion"), ans("crypto", "Crypto.com Arena")]);
    expect(only([venues, arenas], "venues")).toEqual([{ kind: "wrong", input: "Pauley Pavilion", answer: "Pauley Pavillion", answerId: "pauley", from: "Prompt arenas" }]);
  });

  it("a name under two answers", () => {
    const halls = prompt("halls", [ans("royce", "Royce Hall", ["The Big Hall"]), ans("haines", "Haines Hall", ["The Big Hall"])]);
    expect(only([halls], "halls")).toEqual([{ kind: "shared", input: "The Big Hall", answer: "Royce Hall", answerId: "royce", other: "Haines Hall", otherId: "haines" }]);
  });

  it("a saved guess that no longer does what it should, and one that's offered the right answer", () => {
    const halls = prompt("halls", [ans("kerckhoff", "Kerckhoff"), ans("royce", "Royce Hall")], [
      { input: "Cerckhoff", answerId: "kerckhoff" }, // asked "Did you mean Kerckhoff": fine
      { input: "Kerckhoff", answerId: null }, // counts, but shouldn't
      { input: "Bruin Plate", answerId: "royce" }, // nothing, but should be Royce Hall
    ]);
    expect(only([halls], "halls")).toEqual([
      { kind: "guess", input: "Kerckhoff", answer: "Kerckhoff", expected: null },
      { kind: "guess", input: "Bruin Plate", answer: null, expected: "Royce Hall" },
    ]);
  });

  it("the same answer on another prompt", () => {
    const halls = prompt("halls", [ans("royce", "Royce Hall"), ans("kerckhoff", "Kerckhoff")]);
    const venues = prompt("venues", [ans("r", "Royce Hall"), ans("pauley", "Pauley Pavilion")]);
    expect(only([halls, venues], "halls")).toEqual([{ kind: "reuse", input: "Royce Hall", from: "Prompt venues" }]);
  });

  it("not a typo that only gets Did you mean", () => {
    const buildings = prompt("b", [ans("e4", "Engineering IV"), ans("royce", "Royce Hall")]);
    const others = prompt("o", [ans("e5", "Engineering V"), ans("kerckhoff", "Kerckhoff")]);
    expect(compileMatcher(buildings).match("Engineering V")).toMatchObject({ ok: true, matchedBy: "fuzzy", distance: 1 });
    expect(only([buildings, others], "b")).toEqual([]);
  });

  it("nothing for a list with nothing wrong", () => {
    const halls = prompt("halls", [ans("royce", "Royce Hall", ["Royce"]), ans("kerckhoff", "Kerckhoff")], [{ input: "Roice Hall", answerId: "royce" }]);
    const food = prompt("food", [ans("bplate", "Bruin Plate", ["BPlate"]), ans("epic", "Epicuria")]);
    expect([...run([halls, food]).values()].flat()).toEqual([]);
  });
});

describe("pasting guesses", () => {
  it("one a line", () => expect(splitGuesses("Royce Hall\nKerckhoff\r\nPowell")).toEqual(["Royce Hall", "Kerckhoff", "Powell"]));
  it("one per comma when it's all on one line", () => expect(splitGuesses("Royce Hall, Kerckhoff,Powell")).toEqual(["Royce Hall", "Kerckhoff", "Powell"]));
  it("lines win over commas", () => expect(splitGuesses("Hall, Royce\nPowell")).toEqual(["Hall, Royce", "Powell"]));
  it("blanks go", () => expect(splitGuesses("\n  Royce \n\n ,\n")).toEqual(["Royce", ","]));
  it("repeats count once, however they're typed", () => expect(splitGuesses("Royce Hall\nroyce hall\nROYCE  HALL!")).toEqual(["Royce Hall"]));
  it("cut to what a player can type", () => expect(splitGuesses("x".repeat(100))).toEqual(["x".repeat(80)]));
  it("the same guess again replaces the old one, at the top", () => {
    expect(addGuesses(["Powell", "royce hall", "Kerckhoff"], ["Royce Hall"])).toEqual(["Royce Hall", "Powell", "Kerckhoff"]);
    expect(addGuesses([], ["a1", "b2"])).toEqual(["b2", "a1"]);
  });
});

describe("queueing never waits for a test", () => {
  const disabled = (html: string, label: string) => new RegExp(`<button[^>]* disabled=""[^>]*>${label}<`).test(html);
  it("Add to queue and Publish now", () => {
    const html = renderToStaticMarkup(createElement(AddDialog, { number: 8, at: Date.now(), first: true, goesLive: "", busy: false, onAdd: () => {}, onNow: () => {}, onClose: () => {} }));
    expect(html).toContain("Add to queue");
    expect(disabled(html, "Add to queue")).toBe(false);
    expect(disabled(html, "Publish now")).toBe(false);
    expect(html).not.toMatch(/matching/i);
  });
  it.each([["Yes, replace"], ["Yes, save"]])("%s", (yes) => {
    const html = renderToStaticMarkup(createElement(Confirm, { question: "Sure?", yes, onYes: () => {}, onNo: () => {}, busy: false }));
    expect(disabled(html, yes)).toBe(false);
  });
});
