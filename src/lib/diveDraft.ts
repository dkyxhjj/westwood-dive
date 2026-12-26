/** The hand-picked next dive: a fixed row of slots, kept in the browser until it's published. */

export type Slots = (string | null)[];

/** A prompt as the picker lists it. The server sends approved prompts only. */
export interface BankPrompt {
  id: string;
  text: string;
  category: string;
  answers: number;
  completeSet: boolean;
  /** Number of the latest dive it was published in. */
  lastDive: number | null;
  /** In one of the last few dives. */
  recent: boolean;
  /** Number of the queued dive it's in: a prompt can only be in one. */
  queued: number | null;
}

const KEY = "wd_dive_draft";
type Saved = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Exactly `size` slots, dropping anything unknown (retired since it was picked) or repeated. */
export function tidy(ids: unknown, size: number, known: string[]): Slots {
  const list = Array.isArray(ids) ? ids : [];
  return Array.from({ length: size }, (_, i) => {
    const id = list[i];
    return typeof id === "string" && known.includes(id) && list.indexOf(id) === i ? id : null;
  });
}

/** The saved picks, or null if there are none. */
export function loadDraft(storage: Saved): unknown {
  try {
    const raw = storage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveDraft(storage: Saved, slots: Slots): void {
  try {
    if (slots.some(Boolean)) storage.setItem(KEY, JSON.stringify(slots));
    else storage.removeItem(KEY);
  } catch {
    // private browsing with storage off: the draft just won't survive a reload
  }
}

/** Puts a prompt in a slot. One already in another slot is refused. */
export function pick(slots: Slots, i: number, id: string): Slots {
  if (slots.some((x, j) => x === id && j !== i)) return slots;
  return slots.map((x, j) => (j === i ? id : x));
}

export const clearSlot = (slots: Slots, i: number): Slots => slots.map((x, j) => (j === i ? null : x));

/** Takes the slot at `from` and puts it at `to`, shifting the ones between. */
export function moveSlot(slots: Slots, from: number, to: number): Slots {
  if (from === to || from < 0 || to < 0 || from >= slots.length || to >= slots.length) return slots;
  const next = [...slots];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** The picker's two lists: prompts no dive has had yet, and the rest. */
export type BankShelf = "new" | "used";
export const bankShelf = (p: Pick<BankPrompt, "lastDive">): BankShelf => (p.lastDive === null ? "new" : "used");

export function searchBank(bank: BankPrompt[], query: string, category: string): BankPrompt[] {
  const q = query.trim().toLowerCase();
  return bank.filter((p) => (!category || p.category === category) && (!q || p.text.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)));
}
