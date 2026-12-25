/**
 * The roast on the finished page: one mean line about a counted run's worst answer, said by the
 * bear. Pure, so it can be tested; the page keeps what was picked in localStorage (`wd_roasts`).
 * The lines make fun of the answer or the score, never of who the player is.
 */
import type { TierName } from "./types";

export const ROASTS = {
  allA: [
    { id: "allA-1", text: "Go outside." },
    { id: "allA-2", text: "All A's. The bear would like to see your student ID." },
    { id: "allA-3", text: "All A's. Nobody likes the one who breaks the curve." },
  ],
  mostlyF: [
    { id: "mostlyF-1", text: "Do you even go here?" },
    { id: "mostlyF-2", text: "That's a lot of Fs. The bear paid its respects." },
    { id: "mostlyF-3", text: "The bear brought a snorkel. You brought nothing." },
    { id: "mostlyF-4", text: "You were technically present." },
    { id: "mostlyF-5", text: "This report card is getting lost in the mail." },
  ],
  mostlyD: [
    { id: "mostlyD-1", text: "You answered like a campus tour." },
    { id: "mostlyD-2", text: "This report card is in D major." },
    { id: "mostlyD-3", text: "You share one brain with the whole freshman class." },
    { id: "mostlyD-4", text: "Mostly Ds. The bear never left the shallow end." },
    { id: "mostlyD-5", text: "You played like there was a prize for the most popular answer." },
  ],
  d: [
    { id: "d-1", text: "You said {x}. Groundbreaking." },
    { id: "d-2", text: "You said {x}. The bear yawned." },
    { id: "d-3", text: "You said {x}. Did the campus tour write that for you?" },
    { id: "d-4", text: "You said {x}. Even USC would've gotten that one." },
    { id: "d-5", text: "You said {x}. Bold choice. For 1919." },
    { id: "d-6", text: "You said {x}. That's the free space on the bingo card." },
    { id: "d-7", text: "30 seconds to think, and you said {x}." },
    { id: "d-8", text: "{x}? The bear came all the way up for that?" },
    { id: "d-9", text: "You said {x}. Your Uber driver knew that one." },
    { id: "d-10", text: "You said {x}. The whole lecture hall said it with you." },
    { id: "d-11", text: "You said {x}. About as rare as a UCLA hoodie on Bruin Walk." },
    { id: "d-12", text: "You said {x}. As surprising as a flyer on Bruin Walk." },
    { id: "d-13", text: "You said {x}. That's the plain bagel of answers." },
    { id: "d-14", text: "You said {x}. The squirrels knew that one." },
    { id: "d-15", text: "You said {x}. Do you also put \"hard worker\" on your resume?" },
    { id: "d-16", text: "You said {x}. The bear is still in the shallow end." },
    { id: "d-17", text: "You said {x}. Your TA would write \"go deeper.\"" },
    { id: "d-18", text: "Autocomplete called. It wants {x} back." },
    { id: "d-19", text: "You said {x}. With your whole chest, too." },
    { id: "d-20", text: "You said {x}. The bear was hoping for a second thought." },
    { id: "d-21", text: "You said {x}. A tourist would've said that." },
    { id: "d-22", text: "You typed {x} and felt good about it." },
    { id: "d-23", text: "You said {x}. The bear mouthed it along with you." },
    { id: "d-24", text: "{x}. Wow. Tell the bear another secret." },
  ],
  typed: [
    { id: "typed-1", text: "You typed “{x}”. The bear checked the list twice." },
    { id: "typed-2", text: "You typed “{x}”. The list said no. The bear said wow." },
    { id: "typed-3", text: "“{x}”. Confident. Zero points." },
    { id: "typed-4", text: "You typed “{x}”. The bear needs a minute." },
    { id: "typed-5", text: "You typed “{x}”. Points for creativity. Actually, no points." },
    { id: "typed-6", text: "You typed “{x}”. The bear framed it." },
    { id: "typed-7", text: "“{x}”? The bear has questions." },
    { id: "typed-8", text: "You typed “{x}”. That was certainly a group of letters." },
    { id: "typed-9", text: "You typed “{x}”. The bear is telling everyone." },
    { id: "typed-10", text: "You typed “{x}” and hit enter. On purpose." },
  ],
  blank: [
    { id: "blank-1", text: "30 seconds. Nothing. Not even a guess." },
    { id: "blank-2", text: "You left one blank. Very minimalist." },
    { id: "blank-3", text: "You stared at a question for 30 seconds. It won." },
    { id: "blank-4", text: "You left one blank. The bear drew itself in the space." },
  ],
  c: [
    { id: "c-1", text: "You said {x}. The bear nodded politely." },
    { id: "c-2", text: "Cs get degrees. Not applause." },
    { id: "c-3", text: "Your worst answer was {x}. The bear has seen worse. Today." },
    { id: "c-4", text: "You said {x}. Safe. Like decaf." },
    { id: "c-5", text: "You said {x}. The bear wrote \"fine\" and moved on." },
    { id: "c-6", text: "{x} was your low point. The bear wanted to be meaner." },
  ],
  b: [
    { id: "b-1", text: "Your worst answer was a B. Go enjoy that somewhere else." },
    { id: "b-2", text: "{x} was your worst answer. Show-off." },
    { id: "b-3", text: "Not one bad answer. The bear is annoyed." },
  ],
} as const;

export type RoastGroup = keyof typeof ROASTS;
export type RoastLine = (typeof ROASTS)[RoastGroup][number];

/** What a roast needs from a slot of the saved summary. `typed` is missing on results saved before it was sent. */
export interface RoastSlot {
  answer: string | null;
  typed?: string | null;
  tier: TierName | null;
}

/** The roast chosen for one run: the line, and the prompt it's about (null for a line about the whole run). */
export interface RoastPick {
  id: string;
  index: number | null;
}

/** `{x}` is cut to this many characters, "…" included, so the bubble stays small. */
export const ROAST_X_MAX = 40;
/** The localStorage key, and how many runs it remembers. */
export const ROAST_KEY = "wd_roasts";
export const ROAST_RUNS_KEPT = 20;

const LINES: Record<string, RoastLine> = Object.fromEntries(Object.values(ROASTS).flatMap((group) => group.map((l) => [l.id, l])));
const GROUP_OF: Record<string, RoastGroup> = Object.fromEntries(
  (Object.keys(ROASTS) as RoastGroup[]).flatMap((g) => ROASTS[g].map((l) => [l.id, g])),
);

export const roastLine = (id: string): RoastLine | undefined => LINES[id];

const typedText = (s: RoastSlot) => (s.typed ?? "").trim();
const isA = (t: TierName | null) => t === "Legendary" || t === "Epic";
const indices = (slots: RoastSlot[], keep: (s: RoastSlot) => boolean) => slots.flatMap((s, i) => (keep(s) ? [i] : []));

/**
 * The group a run's roast comes from, and the prompts its `{x}` can be about. The first rule that
 * fits wins; a D comes before an F on purpose. "Mostly" is more than half (4 of 7).
 */
export function roastGroup(slots: RoastSlot[]): { group: RoastGroup; candidates: number[] } | null {
  if (slots.length === 0) return null;
  const half = slots.length / 2;
  const fs = indices(slots, (s) => s.tier === null);
  const ds = indices(slots, (s) => s.tier === "Common");
  if (slots.every((s) => isA(s.tier))) return { group: "allA", candidates: [] };
  if (fs.length > half) return { group: "mostlyF", candidates: [] };
  if (ds.length > half) return { group: "mostlyD", candidates: [] };
  if (ds.length) return { group: "d", candidates: ds };
  const typed = fs.filter((i) => typedText(slots[i]) !== "");
  if (typed.length) return { group: "typed", candidates: typed };
  if (fs.length) return { group: "blank", candidates: fs };
  const cs = indices(slots, (s) => s.tier === "Uncommon");
  if (cs.length) return { group: "c", candidates: cs };
  return { group: "b", candidates: indices(slots, (s) => s.tier === "Rare") };
}

/** Cut to ROAST_X_MAX characters with "…", counting by character so an emoji isn't split. */
export function shortX(x: string): string {
  const chars = Array.from(x.trim());
  return chars.length > ROAST_X_MAX ? `${chars.slice(0, ROAST_X_MAX - 1).join("")}…` : chars.join("");
}

/** What `{x}` stands for in a pick: what was typed in the `typed` group, else the answer; cut short. */
export function roastX(pick: RoastPick, slots: RoastSlot[]): string {
  const slot = pick.index === null ? undefined : slots[pick.index];
  if (!slot) return "";
  return shortX(GROUP_OF[pick.id] === "typed" ? typedText(slot) : (slot.answer ?? ""));
}

/** A line split around `{x}`: strings, with `null` where `{x}` goes. Drawn as text, never as HTML. */
export function roastParts(id: string): (string | null)[] {
  const text = LINES[id]?.text ?? "";
  return text.split("{x}").flatMap((part, i) => (i === 0 ? [part] : [null, part])).filter((p) => p !== "");
}

/** The whole line as plain text, with `{x}` filled in. */
export function roastText(pick: RoastPick, slots: RoastSlot[]): string {
  const x = roastX(pick, slots);
  return roastParts(pick.id)
    .map((p) => (p === null ? x : p))
    .join("");
}

/** What the browser remembers: the roast of each of the latest runs, and the lines seen in each group. */
export interface RoastMemory {
  runs: ({ runId: string } & RoastPick)[];
  seen: Partial<Record<RoastGroup, string[]>>;
}

export const emptyMemory = (): RoastMemory => ({ runs: [], seen: {} });

/** A memory read back from storage, or an empty one if it isn't the right shape. */
export function readMemory(raw: string | null): RoastMemory {
  try {
    const m = JSON.parse(raw ?? "null");
    if (!m || !Array.isArray(m.runs) || typeof m.seen !== "object" || m.seen === null) return emptyMemory();
    const runs = m.runs.filter((r: unknown): r is RoastMemory["runs"][number] => {
      const x = r as RoastMemory["runs"][number];
      return !!x && typeof x.runId === "string" && typeof x.id === "string" && !!LINES[x.id] && (x.index === null || Number.isInteger(x.index));
    });
    return { runs, seen: m.seen };
  } catch {
    return emptyMemory();
  }
}

/**
 * The roast for this run. A run already picked keeps its roast. Otherwise a random line of its
 * group the player hasn't seen; once the group runs out it starts over, but not with the last
 * line seen. Returns the new memory to save (the same object back when nothing changed).
 */
export function pickRoast(runId: string, slots: RoastSlot[], memory: RoastMemory, random: () => number = Math.random): { pick: RoastPick | null; memory: RoastMemory } {
  const kept = memory.runs.find((r) => r.runId === runId);
  if (kept) return { pick: { id: kept.id, index: kept.index }, memory };
  const fit = roastGroup(slots);
  if (!fit) return { pick: null, memory };
  const lines = ROASTS[fit.group].map((l) => l.id as string);
  const seen = (memory.seen[fit.group] ?? []).filter((id) => lines.includes(id));
  let left = lines.filter((id) => !seen.includes(id));
  let seenNow = seen;
  if (left.length === 0) {
    const last = seen.at(-1);
    left = lines.filter((id) => id !== last);
    seenNow = [];
  }
  const id = left[Math.min(left.length - 1, Math.floor(random() * left.length))];
  const index = fit.candidates.length ? fit.candidates[Math.min(fit.candidates.length - 1, Math.floor(random() * fit.candidates.length))] : null;
  const pick = { id, index };
  return {
    pick,
    memory: {
      runs: [...memory.runs, { runId, ...pick }].slice(-ROAST_RUNS_KEPT),
      seen: { ...memory.seen, [fit.group]: [...seenNow, id] },
    },
  };
}

/** A string's FNV-1a hash, for a pick that stays the same on reload without storage. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** When localStorage can't be used: the same roast for the same run, chosen from a hash of its id. */
export function hashedRoast(runId: string, slots: RoastSlot[]): RoastPick | null {
  const fit = roastGroup(slots);
  if (!fit) return null;
  const h = hash(runId);
  const lines = ROASTS[fit.group];
  return { id: lines[h % lines.length].id, index: fit.candidates.length ? fit.candidates[(h >>> 8) % fit.candidates.length] : null };
}

/** The roast for a run, kept in storage so a reload (or a second effect run) shows the same one. */
export function rememberRoast(runId: string, slots: RoastSlot[], storage: Pick<Storage, "getItem" | "setItem"> | null, random: () => number = Math.random): RoastPick | null {
  try {
    if (!storage) throw new Error("no storage");
    const before = readMemory(storage.getItem(ROAST_KEY));
    const { pick, memory } = pickRoast(runId, slots, before, random);
    if (memory !== before) storage.setItem(ROAST_KEY, JSON.stringify(memory));
    return pick;
  } catch {
    return hashedRoast(runId, slots);
  }
}
