import { describe, expect, it } from "vitest";
import { emptyMemory, hashedRoast, pickRoast, rememberRoast, ROAST_KEY, ROAST_RUNS_KEPT, roastGroup, roastParts, roastText, roastX, ROASTS, shortX, type RoastSlot } from "@/lib/roast";
import type { TierName } from "@/lib/types";

const G: Record<string, TierName | null> = { "A+": "Legendary", A: "Epic", B: "Rare", C: "Uncommon", D: "Common", F: null };
/** A run from grades: "A+ A B C D F F". An F with `=text` was typed; others are blank. */
const run = (grades: string): RoastSlot[] =>
  grades.split(" ").map((g, i) => {
    const [grade, typed] = g.split("=");
    return { tier: G[grade], answer: G[grade] === null ? null : `Answer ${i}`, typed: typed ?? null };
  });

/** A localStorage stand-in. */
function memoryStorage(fail = false) {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => {
      if (fail) throw new Error("blocked");
      return data.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (fail) throw new Error("blocked");
      data.set(k, v);
    },
  };
}

describe("the roast lines", () => {
  it("are 60, each with its own id", () => {
    const ids = Object.values(ROASTS).flatMap((g) => g.map((l) => l.id));
    expect(ids).toHaveLength(60);
    expect(new Set(ids).size).toBe(60);
  });

  it("put {x} only where a prompt is roasted", () => {
    for (const g of ["allA", "mostlyF", "mostlyD", "blank"] as const) for (const l of ROASTS[g]) expect(l.text, l.id).not.toContain("{x}");
  });
});

describe("picking the group", () => {
  const cases: [string, string, number[]][] = [
    ["A+ A A A+ A A A", "allA", []],
    ["F F F F=x D D D", "mostlyF", []],
    ["D D D D F F F", "mostlyD", []],
    ["A B D C F=nope F D", "d", [2, 6]],
    ["A B C C F=nope F B", "typed", [4]],
    ["A B C C F F B", "blank", [4, 5]],
    ["A B C A+ B C A", "c", [2, 5]],
    ["A B A+ A B A A", "b", [1, 4]],
  ];
  it.each(cases)("%s is %s", (grades, group, candidates) => {
    expect(roastGroup(run(grades))).toEqual({ group, candidates });
  });

  it("takes the first rule that fits when two do", () => {
    // 4 Fs and 3 Ds: mostlyF beats d
    expect(roastGroup(run("F F F F D D D"))?.group).toBe("mostlyF");
    // a D and a typed F: the D wins
    expect(roastGroup(run("D F=Powell A A A A A"))?.group).toBe("d");
    // a typed F and a blank F: typed wins, and only the typed one is roasted
    expect(roastGroup(run("F F=xyz A A A A A"))).toEqual({ group: "typed", candidates: [1] });
  });

  it("calls 'mostly' more than half on another length", () => {
    expect(roastGroup(run("F F F D D"))?.group).toBe("mostlyF"); // 3 of 5
    expect(roastGroup(run("F F D D"))?.group).toBe("d"); // 2 of 4 isn't more than half
  });

  it("treats whitespace typed as nothing typed", () => {
    expect(roastGroup(run("F=   A A"))?.group).toBe("blank");
  });
});

describe("filling {x}", () => {
  it("uses the answer, or what was typed in the typed group, cut to 40 characters", () => {
    const slots = run("A D F=Powell A A A A");
    expect(roastText({ id: "d-1", index: 1 }, slots)).toBe("You said Answer 1. Groundbreaking.");
    expect(roastText({ id: "typed-3", index: 2 }, slots)).toBe("“Powell”. Confident. Zero points.");
    const long = "x".repeat(60);
    expect(shortX(long)).toBe(`${"x".repeat(39)}…`);
    expect(Array.from(shortX(long))).toHaveLength(40);
    expect(shortX("x".repeat(40))).toBe("x".repeat(40));
    expect(roastX({ id: "typed-1", index: 0 }, [{ tier: null, answer: null, typed: "<b>hi</b>" }])).toBe("<b>hi</b>");
  });

  it("splits a line around {x}", () => {
    expect(roastParts("d-1")).toEqual(["You said ", null, ". Groundbreaking."]);
    expect(roastParts("d-8")).toEqual([null, "? The bear came all the way up for that?"]);
    expect(roastParts("allA-1")).toEqual(["Go outside."]);
  });
});

describe("no repeats", () => {
  it("goes through a group before any line comes back, and doesn't start over with the last one", () => {
    let memory = emptyMemory();
    const slots = run("A A A+ A A A A");
    const seen: string[] = [];
    let n = 0;
    for (let i = 0; i < 3; i++) {
      const r = pickRoast(`run-${n++}`, slots, memory);
      memory = r.memory;
      seen.push(r.pick!.id);
    }
    expect(new Set(seen).size).toBe(3);
    // the group has run out: the next is never the line seen last
    for (let i = 0; i < 30; i++) {
      const last = memory.seen.allA!.at(-1);
      const r = pickRoast(`run-${n++}`, slots, memory);
      expect(r.pick!.id).not.toBe(last);
      memory = r.memory;
    }
  });

  it("uses all 24 D lines before repeating one", () => {
    let memory = emptyMemory();
    const ids = new Set<string>();
    for (let i = 0; i < 24; i++) {
      const r = pickRoast(`d-run-${i}`, run("D A A A A A A"), memory);
      memory = r.memory;
      ids.add(r.pick!.id);
    }
    expect(ids.size).toBe(24);
  });

  it("keeps the latest 20 runs", () => {
    let memory = emptyMemory();
    for (let i = 0; i < 25; i++) memory = pickRoast(`r${i}`, run("D A A A A A A"), memory).memory;
    expect(memory.runs.map((r) => r.runId)).toEqual(Array.from({ length: ROAST_RUNS_KEPT }, (_, i) => `r${i + 5}`));
  });
});

describe("same run, same roast", () => {
  it("shows the same roast after a reload, and a second effect run uses up nothing", () => {
    const storage = memoryStorage();
    const slots = run("A D C D A A A");
    const first = rememberRoast("run-1", slots, storage);
    const saved = storage.data.get(ROAST_KEY);
    expect(rememberRoast("run-1", slots, storage)).toEqual(first);
    expect(storage.data.get(ROAST_KEY)).toBe(saved);
    expect(JSON.parse(saved!).seen.d).toEqual([first!.id]);
  });

  it("falls back to a hash of the run id when storage fails, still the same on reload", () => {
    const slots = run("A D C D A A A");
    const a = rememberRoast("run-x", slots, memoryStorage(true));
    expect(a).toEqual(rememberRoast("run-x", slots, memoryStorage(true)));
    expect(a).toEqual(hashedRoast("run-x", slots));
    expect(rememberRoast("run-x", slots, null)).toEqual(a);
    expect([1, 3]).toContain(a!.index);
  });

  it("ignores a broken saved value", () => {
    const storage = memoryStorage();
    storage.data.set(ROAST_KEY, "{not json");
    expect(rememberRoast("run-2", run("B A A A A A A"), storage)?.id).toMatch(/^b-/);
  });
});
