import { GameError } from "./errors";
import { currentDive, finalizeDive, goLive, syncLastUsed } from "./game";
import { getStore } from "./store";
import { fromPacific } from "./time";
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
  // it holds the next number, so it has to be published or cancelled first
  if (await getStore().getScheduled()) throw new GameError("already_scheduled", 409);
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

/** A Pacific "YYYY-MM-DDTHH:MM" that is still to come, as UTC ms. */
function futureTime(local: unknown, now: number): number {
  const at = typeof local === "string" ? fromPacific(local) : null;
  if (at === null) throw new GameError("bad_time");
  if (at <= now) throw new GameError("time_in_past");
  return at;
}

/** Sets the next dive to go live at a time. `expected` is the number the admin was shown. */
export async function scheduleDive(promptIds: unknown, local: unknown, expected?: unknown, now = Date.now()): Promise<ScheduledDive> {
  const puzzleNumber = ((await currentDive(now))?.puzzleNumber ?? 0) + 1;
  if (expected !== undefined && expected !== puzzleNumber) throw new GameError("dive_changed", 409);
  const scheduled = { puzzleNumber, at: futureTime(local, now), promptIds: await checkPrompts(promptIds) };
  if (!(await getStore().addScheduled(scheduled))) throw new GameError("already_scheduled", 409);
  return scheduled;
}

export async function rescheduleDive(local: unknown, now = Date.now()) {
  await goLive(now); // one that is already due can't be moved
  if (!(await getStore().setScheduledTime(futureTime(local, now)))) throw new GameError("not_scheduled", 409);
}

export async function cancelScheduledDive(now = Date.now()) {
  await goLive(now);
  if (!(await getStore().removeScheduled())) throw new GameError("not_scheduled", 409);
}

/**
 * The admin's Delete on a prompt. Never used: gone for good. Used before: archived, so past
 * results stay as they were. In the live or scheduled dive: refused until it's swapped out.
 */
export async function removePrompt(id: string, now = Date.now()) {
  await goLive(now); // a scheduled dive that is due is the live one now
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

export async function publishScheduledNow(now = Date.now()): Promise<Daily> {
  const daily = (await goLive(now)) ?? (await goLive(now, true));
  if (!daily) throw new GameError("not_scheduled", 409);
  return daily;
}
