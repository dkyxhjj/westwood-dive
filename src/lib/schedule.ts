import { GameError } from "./errors";
import { currentDive, finalizeDive } from "./game";
import { getStore } from "./store";
import { pacificDate } from "./time";
import type { Daily, Prompt } from "./types";

export const PROMPTS_PER_DIVE = 7;

/** Admin position, unset last, ties by id. Used by the matching check and tests. */
export function byPosition(a: Prompt, b: Prompt): number {
  const pa = a.position ?? Number.MAX_SAFE_INTEGER;
  const pb = b.position ?? Number.MAX_SAFE_INTEGER;
  return pa - pb || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** How many published dives each prompt has been in, by prompt id. */
export function useCounts(dailies: Pick<Daily, "promptIds">[]): Map<string, number> {
  const uses = new Map<string, number>();
  for (const d of dailies) for (const id of new Set(d.promptIds)) uses.set(id, (uses.get(id) ?? 0) + 1);
  return uses;
}

/** The Prompts tab's order: least used first, then A to Z by text. */
export function byUse(uses: Map<string, number>) {
  return (a: Prompt, b: Prompt): number =>
    (uses.get(a.id) ?? 0) - (uses.get(b.id) ?? 0) ||
    a.text.localeCompare(b.text, "en", { sensitivity: "base", numeric: true }) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

async function syncLastUsed() {
  const store = getStore();
  const dailies = await store.listDailies();
  for (const p of await store.listPrompts()) {
    const last = dailies.filter((d) => d.promptIds.includes(p.id)).at(-1);
    const on = last && pacificDate(last.publishedAt);
    if (p.lastUsedOn !== on) await store.savePrompt({ ...p, lastUsedOn: on });
  }
}

async function checkPrompts(promptIds: unknown): Promise<string[]> {
  const approved = (await getStore().listPrompts()).filter((p) => p.status === "approved");
  if (approved.length === 0) throw new GameError("no_approved_prompts");
  // picked by hand, a dive is always full
  if (!Array.isArray(promptIds) || promptIds.length !== PROMPTS_PER_DIVE || new Set(promptIds).size !== PROMPTS_PER_DIVE) {
    throw new GameError("wrong_dive_size", 400, { count: PROMPTS_PER_DIVE });
  }
  for (const id of promptIds) {
    if (!approved.some((p) => p.id === id)) throw new GameError(`not_approved:${id}`);
  }
  return promptIds as string[];
}

/** Players who have started the version of the dive that's up now. */
export async function playerCount(daily: Daily): Promise<number> {
  const runs = await getStore().listRuns(daily.date);
  return new Set(runs.filter((r) => (r.version ?? 1) === (daily.version ?? 1)).map((r) => r.playerId)).size;
}

/**
 * Publishes the next number and makes it current; the dive before it is closed and its answers
 * open up. `expected` is the number the admin confirmed, so a stale page or a second click
 * can't publish a different one.
 */
export async function publishNewDive(promptIds: unknown, expected?: unknown, now = Date.now()): Promise<Daily> {
  const previous = await currentDive();
  const puzzleNumber = (previous?.puzzleNumber ?? 0) + 1;
  if (expected !== undefined && expected !== puzzleNumber) throw new GameError("dive_changed", 409);
  const daily: Daily = { date: `dive-${puzzleNumber}`, puzzleNumber, promptIds: await checkPrompts(promptIds), publishedAt: now };
  await getStore().saveDaily(daily);
  await syncLastUsed();
  if (previous) await finalizeDive(previous.date, now, true);
  return daily;
}

/**
 * Puts new prompts up on the current dive, played or not. Same number, next version. Earlier
 * runs stay saved under their version; unfinished ones stop counting.
 */
export async function replaceCurrentDive(promptIds: unknown, expected?: unknown, now = Date.now()): Promise<Daily> {
  const store = getStore();
  const daily = await currentDive();
  if (!daily) throw new GameError("not_published", 404);
  if (expected !== undefined && expected !== daily.puzzleNumber) throw new GameError("dive_changed", 409);
  const next: Daily = { ...daily, promptIds: await checkPrompts(promptIds), version: (daily.version ?? 1) + 1, publishedAt: now };
  await store.saveDaily(next);
  await syncLastUsed();
  for (const run of await store.listRuns(daily.date)) {
    if (!run.finishedAt && run.counted) await store.saveRun({ ...run, counted: false });
  }
  return next;
}
