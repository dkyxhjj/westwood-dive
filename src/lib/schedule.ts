import { GameError } from "./errors";
import { currentDive, finalizeDive, goLive, syncLastUsed } from "./game";
import { getStore } from "./store";
import { nextSlot } from "./time";
import type { Daily, Prompt, ScheduledDive } from "./types";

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

/** Can go in a dive: approved and not archived. */
export const pickable = (p: Prompt) => p.status === "approved" && !p.archivedAt;

async function checkPrompts(promptIds: unknown): Promise<string[]> {
  const all = await getStore().listPrompts();
  const approved = all.filter(pickable);
  if (approved.length === 0) throw new GameError("no_approved_prompts");
  // picked by hand, a dive is always full
  if (!Array.isArray(promptIds) || promptIds.length !== PROMPTS_PER_DIVE || new Set(promptIds).size !== PROMPTS_PER_DIVE) {
    throw new GameError("wrong_dive_size", 400, { count: PROMPTS_PER_DIVE });
  }
  for (const id of promptIds) {
    if (all.some((p) => p.id === id && p.archivedAt)) throw new GameError(`prompt_archived:${id}`);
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
  const previous = await currentDive(now);
  // the queue holds the next numbers, so its first dive is published from there
  if ((await getStore().getQueue()).dives.length > 0) throw new GameError("already_scheduled", 409);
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
  const daily = await currentDive(now);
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

/** The queued dive that has a prompt, if any. */
const queuedWith = (dives: ScheduledDive[], id: string) => dives.find((d) => d.promptIds.includes(id));

/** Refuses a prompt that is already in another queued dive (not `except`). */
function notQueued(promptIds: string[], dives: ScheduledDive[], except?: number) {
  for (const id of promptIds) {
    const other = queuedWith(
      dives.filter((d) => d.puzzleNumber !== except),
      id,
    );
    if (other) throw new GameError(`prompt_queued:${other.puzzleNumber}`, 409);
  }
}

/** Numbers follow on from the live dive, and times refill the queue's slots from the earliest. */
function renumber(order: ScheduledDive[], slots: number[], live: number): ScheduledDive[] {
  const times = [...slots].sort((a, b) => a - b);
  return order.map((d, i) => ({ puzzleNumber: live + 1 + i, promptIds: d.promptIds, at: times[i] }));
}

/**
 * Changes the queue in one step: `change` gets the queue as it is (after anything due went live)
 * and the live dive's number, and returns the new queue. If the queue or the live dive moved on in
 * between, it's read again and `change` runs again.
 */
async function changeQueue(now: number, change: (dives: ScheduledDive[], live: number) => ScheduledDive[]): Promise<ScheduledDive[]> {
  const store = getStore();
  for (let tries = 0; tries < 5; tries++) {
    await goLive(now);
    const { dives, version } = await store.getQueue();
    const live = (await store.listDailies()).at(-1)?.puzzleNumber ?? 0;
    const next = change(dives, live);
    if (await store.saveQueue(version, live, next)) return next;
  }
  throw new GameError("queue_busy", 409);
}

/** The queued dive `number`, if it still has the prompts the admin was shown (`was`). */
function find(dives: ScheduledDive[], number: unknown, was: unknown): number {
  const i = dives.findIndex((d) => d.puzzleNumber === number);
  if (i < 0 || (was !== undefined && (!Array.isArray(was) || was.join() !== dives[i].promptIds.join()))) throw new GameError("queue_changed", 409);
  return i;
}

/**
 * Adds a dive to the end of the queue: the next number, at the first 9 PM Pacific after both now
 * and the last queued dive. `expected` is the number the admin was shown.
 */
export async function queueDive(promptIds: unknown, expected?: unknown, now = Date.now()): Promise<ScheduledDive> {
  const ids = await checkPrompts(promptIds);
  const queue = await changeQueue(now, (dives, live) => {
    const puzzleNumber = live + 1 + dives.length;
    if (expected !== undefined && expected !== puzzleNumber) throw new GameError("dive_changed", 409);
    notQueued(ids, dives);
    return [...dives, { puzzleNumber, promptIds: ids, at: nextSlot(Math.max(now, dives.at(-1)?.at ?? 0)) }];
  });
  return queue.at(-1)!;
}

/** New prompts for a queued dive; its number and time stay. */
export async function editQueuedDive(number: unknown, promptIds: unknown, was: unknown, now = Date.now()) {
  const ids = await checkPrompts(promptIds);
  return changeQueue(now, (dives) => {
    const i = find(dives, number, was);
    notQueued(ids, dives, dives[i].puzzleNumber);
    return dives.map((d, j) => (j === i ? { ...d, promptIds: ids } : d));
  });
}

/** Takes a dive out of the queue; the ones after it move up a number and a night. */
export async function removeQueuedDive(number: unknown, was: unknown, now = Date.now()) {
  return changeQueue(now, (dives, live) => {
    const i = find(dives, number, was);
    return renumber(
      dives.filter((_, j) => j !== i),
      dives.map((d) => d.at),
      live,
    );
  });
}

/** Swaps a queued dive with the one before (-1) or after (1); numbers and times stay in their places. */
export async function moveQueuedDive(number: unknown, was: unknown, by: unknown, now = Date.now()) {
  if (by !== -1 && by !== 1) throw new GameError("bad_body");
  return changeQueue(now, (dives, live) => {
    const i = find(dives, number, was);
    const j = i + by;
    if (j < 0 || j >= dives.length) throw new GameError("queue_changed", 409);
    const order = [...dives];
    [order[i], order[j]] = [order[j], order[i]];
    return renumber(
      order,
      dives.map((d) => d.at),
      live,
    );
  });
}

/**
 * The admin's Delete on a prompt. Never used: gone for good. Used before: archived, so past
 * results stay as they were. In the live dive or a queued one: refused until it's swapped out.
 */
export async function removePrompt(id: string, now = Date.now()) {
  await goLive(now); // a queued dive that is due is the live one now
  const { result, usage } = await getStore().removePrompt(id, now);
  if (result === "not_found") throw new GameError("prompt_not_found", 404);
  if (result === "blocked") {
    const b = usage.blockedBy!;
    throw new GameError(`${b.scheduled ? "prompt_in_scheduled_dive" : "prompt_in_live_dive"}:${b.puzzleNumber}`, 409);
  }
  return { result, usage };
}

export async function restorePrompt(id: string) {
  if (!(await getStore().getPrompt(id))) throw new GameError("prompt_not_found", 404);
  if (!(await getStore().restorePrompt(id))) throw new GameError("not_archived", 409);
}

/**
 * Puts the first queued dive up now. `expected` is its number as the admin was shown it; the rest
 * of the queue keeps its times.
 */
export async function publishScheduledNow(expected?: unknown, now = Date.now()): Promise<Daily> {
  const first = (await getStore().getQueue()).dives[0];
  if (!first) throw new GameError("not_scheduled", 409);
  if (expected !== undefined && expected !== first.puzzleNumber) throw new GameError("queue_changed", 409);
  // it may have come due meanwhile: then it goes live at its own time, with any others due
  const due = await goLive(now);
  const daily = due.find((d) => d.puzzleNumber === first.puzzleNumber) ?? (await goLive(now, first.puzzleNumber))[0];
  if (!daily) throw new GameError("not_scheduled", 409);
  return daily;
}
