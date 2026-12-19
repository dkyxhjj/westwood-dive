import { GameError } from "./errors";
import { getStore } from "./store";
import { isDateString, pacificDate } from "./time";
import type { Daily, Prompt } from "./types";

export const PROMPTS_PER_DAY = 7;

/** Off by default: dives exist only when the admin publishes them. */
export const autoPublish = () => process.env.AUTO_PUBLISH === "true";

/** Dive order: admin position, unset last, ties by id. */
export function byPosition(a: Prompt, b: Prompt): number {
  const pa = a.position ?? Number.MAX_SAFE_INTEGER;
  const pb = b.position ?? Number.MAX_SAFE_INTEGER;
  return pa - pb || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const approvedPrompts = async () => (await getStore().listPrompts()).filter((p) => p.status === "approved").sort(byPosition);

/** Dive #N takes the next 7 approved prompts in dive order, wrapping at the end. */
export async function planPrompts(number: number): Promise<string[]> {
  const approved = await approvedPrompts();
  const count = approved.length;
  if (count === 0) return [];
  const start = ((number - 1) * PROMPTS_PER_DAY) % count;
  return Array.from({ length: Math.min(PROMPTS_PER_DAY, count) }, (_, i) => approved[(start + i) % count].id);
}

/** The number a dive published for this date would get: one more than the dive before it. */
export function numberFor(date: string, dailies: Daily[]): number {
  const earlier = dailies.filter((d) => d.date < date).sort((a, b) => a.date.localeCompare(b.date));
  return (earlier.at(-1)?.puzzleNumber ?? 0) + 1;
}

/**
 * Closes gaps and makes room after a publish or unpublish. A played dive keeps its number
 * for good (it's in shared results); unplayed ones follow on from the dive before.
 */
async function renumber() {
  const store = getStore();
  let number = 0;
  const played = new Set(await store.listRunDates());
  for (const d of await store.listDailies()) {
    if (played.has(d.date)) number = d.puzzleNumber;
    else {
      number++;
      if (d.puzzleNumber !== number) await store.saveDaily({ ...d, puzzleNumber: number });
    }
  }
}

async function syncLastUsed() {
  const store = getStore();
  const dailies = await store.listDailies();
  for (const p of await store.listPrompts()) {
    const last = dailies.filter((d) => d.promptIds.includes(p.id)).at(-1)?.date;
    if (p.lastUsedOn !== last) await store.savePrompt({ ...p, lastUsedOn: last });
  }
}

async function save(daily: Daily) {
  await getStore().saveDaily(daily);
  await renumber();
  await syncLastUsed();
  return (await getStore().getDaily(daily.date))!;
}

/**
 * The dive players get on a date, or undefined if none is published. Only with
 * AUTO_PUBLISH=true does asking for one create it.
 */
export async function diveFor(date: string): Promise<Daily | undefined> {
  const store = getStore();
  const existing = await store.getDaily(date);
  if (existing || !autoPublish()) return existing;
  const number = numberFor(date, await store.listDailies());
  return save({ date, puzzleNumber: number, promptIds: await planPrompts(number), publishedAt: Date.now(), auto: true });
}

/** Why a published dive can't be changed or removed; null when it can. */
export async function lockReasons(date: string): Promise<{ edit: string | null; unpublish: string | null }> {
  const played = await getStore().listRunDates();
  if (played.includes(date)) return { edit: "dive_played", unpublish: "dive_played" };
  // removing this one would change the number of a dive people have already played
  if (played.some((d) => d > date)) return { edit: null, unpublish: "later_dive_played" };
  return { edit: null, unpublish: null };
}

async function checkPrompts(promptIds: unknown): Promise<string[]> {
  const approved = await approvedPrompts();
  if (approved.length === 0) throw new GameError("no_approved_prompts");
  // picked by hand, a dive is always full
  if (!Array.isArray(promptIds) || promptIds.length !== PROMPTS_PER_DAY || new Set(promptIds).size !== PROMPTS_PER_DAY) {
    throw new GameError("wrong_dive_size", 400, { count: PROMPTS_PER_DAY });
  }
  for (const id of promptIds) {
    if (!approved.some((p) => p.id === id)) throw new GameError(`not_approved:${id}`);
  }
  return promptIds as string[];
}

export async function publishDive(date: unknown, promptIds: unknown, now = Date.now()): Promise<Daily> {
  if (typeof date !== "string" || !isDateString(date)) throw new GameError("bad_date");
  if (date < pacificDate(now)) throw new GameError("only_today_or_later");
  const store = getStore();
  if (await store.getDaily(date)) throw new GameError("already_published", 409);
  const ids = await checkPrompts(promptIds);
  return save({ date, puzzleNumber: numberFor(date, await store.listDailies()), promptIds: ids, publishedAt: now, auto: false });
}

/** Players who have started the version of the dive that's up now. */
export async function playerCount(daily: Daily): Promise<number> {
  const runs = await getStore().listRuns(daily.date);
  return new Set(runs.filter((r) => (r.version ?? 1) === (daily.version ?? 1)).map((r) => r.playerId)).size;
}

/**
 * Puts new prompts up for today, played or not. Same number, next version. Earlier runs stay
 * saved under their version; unfinished ones stop counting.
 */
export async function replaceToday(promptIds: unknown, now = Date.now()): Promise<Daily> {
  const store = getStore();
  const daily = await store.getDaily(pacificDate(now));
  if (!daily) throw new GameError("not_published", 404);
  const ids = await checkPrompts(promptIds);
  const next = await save({ ...daily, promptIds: ids, version: (daily.version ?? 1) + 1, publishedAt: now, auto: false });
  for (const run of await store.listRuns(daily.date)) {
    if (!run.finishedAt && run.counted) await store.saveRun({ ...run, counted: false });
  }
  return next;
}

export async function editDive(date: unknown, promptIds: unknown): Promise<Daily> {
  const daily = typeof date === "string" ? await getStore().getDaily(date) : undefined;
  if (!daily) throw new GameError("not_published", 404);
  const reason = (await lockReasons(daily.date)).edit;
  if (reason) throw new GameError(reason, 409);
  return save({ ...daily, promptIds: await checkPrompts(promptIds), auto: false });
}

export async function unpublishDive(date: string): Promise<void> {
  const store = getStore();
  if (!(await store.getDaily(date))) throw new GameError("not_published", 404);
  const reason = (await lockReasons(date)).unpublish;
  if (reason) throw new GameError(reason, 409);
  await store.deleteDaily(date);
  await renumber();
  await syncLastUsed();
}
