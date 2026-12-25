import { countsAtOnce, getMatcher, MAX_SUGGESTIONS, reuseKey } from "./matcher";
import { isDone } from "./runState";
import { scoreAnswer, TIERS } from "./scoring";
import { GameError } from "./errors";
import { hashIp, newId, runToken } from "./security";
import { savedTheme } from "./activeTheme";
import { shareFor } from "./tierThemes";
import { getStore } from "./store";
import { ANSWER_MS, GRACE_MS, pacificDate } from "./time";
import { rareNote, type RareNote } from "./rareLine";
import { activeAnswers, editionKey, type Daily, type Prompt, type PromptSlot, type Run, type TierName } from "./types";

const MAX_POINTS = TIERS[0].points;

export function siteUrl(): string {
  // Vercel sets the second one itself, so share links work without extra setup
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return process.env.NEXT_PUBLIC_SITE_URL ?? (vercel ? `https://${vercel}` : "http://localhost:3000");
}

async function promptOrThrow(id: string): Promise<Prompt> {
  const p = await getStore().getPrompt(id);
  if (!p) throw new GameError("prompt_missing", 500);
  return p;
}

/** An open slot whose deadline (plus grace) has passed becomes a timeout worth 0. */
function expireIfLate(slot: PromptSlot, now: number): boolean {
  if (slot.status === "open" && slot.deadline !== undefined && now > slot.deadline + GRACE_MS) {
    slot.status = "timeout";
    slot.points = 0;
    return true;
  }
  return false;
}

export { GameError };

/** What `saveRunIf` compares against: take it before changing any prompt. */
const statuses = (run: Run) => run.slots.map((s) => s.status);

/** A run is finished as soon as its last prompt is scored. Call before saving. */
function settle(run: Run, now: number): boolean {
  if (run.finishedAt || !isDone(run)) return false;
  run.finishedAt = now;
  return true;
}

/** Records on each prompt when it was last in a dive. */
export async function syncLastUsed() {
  const store = getStore();
  const dailies = await store.listDailies();
  for (const p of await store.listPrompts()) {
    const last = dailies.filter((d) => d.promptIds.includes(p.id)).at(-1);
    const on = last && pacificDate(last.publishedAt);
    if (p.lastUsedOn !== on) await store.setLastUsed(p.id, on);
  }
}

/**
 * Publishes every queued dive whose time has come, oldest first, each at its own time, and closes
 * the dive before each one. With `first`, only that dive instead, now, if it is first in the queue.
 * There is no timer: requests that look at the dives call this first. With nothing queued,
 * nothing ever publishes.
 */
export async function goLive(now = Date.now(), first?: number): Promise<Daily[]> {
  const store = getStore();
  const { dives } = await store.getQueue();
  if (dives.length === 0 || (first === undefined && dives[0].at > now)) return [];
  const published = await store.publishScheduled(now, first);
  if (published.length === 0) return []; // another request got there
  await syncLastUsed();
  const all = await store.listDailies();
  for (const daily of published) {
    const previous = all.filter((d) => d.puzzleNumber < daily.puzzleNumber).at(-1);
    if (previous) await finalizeDive(previous.date, daily.publishedAt, true);
  }
  return published;
}

/** Every published dive by number, with any that has come due among them. */
export async function publishedDives(now = Date.now()) {
  await goLive(now);
  return getStore().listDailies();
}

/** The most recently published dive, live until another is published. */
export async function currentDive(now = Date.now()) {
  return (await publishedDives(now)).at(-1);
}

export async function startRun(opts: { playerId: string; ip: string; now?: number }) {
  const now = opts.now ?? Date.now();
  const store = getStore();
  const daily = await currentDive(now);
  if (!daily || daily.promptIds.length === 0) throw new GameError("no_dive", 404);
  const date = daily.date;
  const version = daily.version ?? 1;
  const counted = await store.claimCountedRun(editionKey(date, version), opts.playerId);
  const run: Run = {
    id: newId(),
    date,
    puzzleNumber: daily.puzzleNumber,
    version,
    playerId: opts.playerId,
    ipHash: hashIp(opts.ip),
    counted,
    startedAt: now,
    slots: daily.promptIds.map((promptId) => ({ promptId, status: "pending" })),
    usedKeys: [],
    totalScore: 0,
  };
  try {
    await store.saveRun(run);
  } catch (e) {
    // without a run behind it, the claim would cost the player their one counted run
    if (counted) await store.releaseCountedRun(editionKey(date, version), opts.playerId).catch(() => {});
    throw e;
  }
  // counted on starting, so quits are in it; only a tally, so the run goes on without it
  await store.countRun(run.id, run.date).catch((e) => console.error("[game] run not tallied", e));
  return {
    runId: run.id,
    token: runToken(run.id, run.playerId),
    date,
    puzzleNumber: run.puzzleNumber,
    version,
    promptCount: run.slots.length,
    maxScore: run.slots.length * MAX_POINTS,
    counted,
  };
}

export async function loadRun(runId: string): Promise<Run> {
  const run = await getStore().getRun(runId);
  if (!run) throw new GameError("run_not_found", 404);
  return run;
}

/** A run that can still be played: one quit, or left unfinished on a replaced dive, is refused. */
async function liveRun(runId: string, now: number): Promise<Run> {
  const run = await loadRun(runId);
  if (!run.finishedAt) {
    if (run.quitAt !== undefined) throw new GameError("run_quit", 409);
    run.lastSeenAt = now;
    await getStore().touchRun(runId, now);
    const daily = await getStore().getDaily(run.date);
    if (daily && (daily.version ?? 1) !== (run.version ?? 1)) throw new GameError("dive_replaced", 409);
  }
  return run;
}

function slotResult(slot: PromptSlot) {
  if (slot.status !== "answered" && slot.status !== "timeout") return null;
  return {
    status: slot.status,
    answer: slot.answerText ?? null,
    tier: slot.tier ?? null,
    points: slot.points ?? 0,
  };
}

/** The Quit button. Does nothing to a run that has already played every prompt. */
export async function quitRun(runId: string, now = Date.now()) {
  const run = await loadRun(runId);
  if (!run.finishedAt && run.quitAt === undefined && !isDone(run)) {
    // an answer saved in between: read the run again rather than undo it
    if (!(await getStore().saveRunIf({ ...run, quitAt: now, lastSeenAt: now }, statuses(run)))) return quitRun(runId, now);
  }
  return { ok: true };
}

/** The share of the dive's other counted players scoring lower is only shown from this many runs. */
export const MIN_RUNS_FOR_RANK = 10;

/**
 * The share of counted runs scoring lower, and their average score (rounded). Both null for
 * practice and unfinished runs, and until enough counted runs have finished.
 */
export async function runRank(runId: string): Promise<{ betterThan: number | null; average: number | null }> {
  const run = await loadRun(runId);
  if (!run.counted || !run.finishedAt) return { betterThan: null, average: null };
  const store = getStore();
  const [{ count, lower }, scores] = await Promise.all([store.scoreRank(run.date, run.version ?? 1, run.totalScore), store.scoreStats(run.date, run.version ?? 1)]);
  if (count < MIN_RUNS_FOR_RANK) return { betterThan: null, average: null };
  return { betterThan: Math.floor((lower / (count - 1)) * 100), average: scores.count ? Math.round(scores.total / scores.count) : null };
}

/**
 * What the results page adds to a saved result: what was typed on missed prompts, and, once the
 * dive's reveal is open, the share of players who picked each of this run's answers.
 */
export async function runDetails(runId: string, now = Date.now()) {
  const store = getStore();
  const run = await loadRun(runId);
  if (!run.finishedAt) throw new GameError("run_not_finished", 409);
  const dailies = await publishedDives(now);
  const daily = dailies.find((d) => d.date === run.date);
  // the same rule as getReveal, and only for the version that was revealed
  const open = !!daily && daily !== dailies.at(-1) && (daily.version ?? 1) === (run.version ?? 1);
  if (open) await finalizeDive(run.date, now);
  const slots = await Promise.all(
    run.slots.map(async (s) => {
      const f = open && s.answerId ? await store.getFinal(editionKey(run.date, run.version), s.promptId) : undefined;
      return {
        promptId: s.promptId,
        typed: s.status === "answered" ? null : (s.rejected ?? null),
        percent: f?.total ? Math.round(((f.counts[s.answerId!] ?? 0) / f.total) * 1000) / 10 : null,
      };
    }),
  );
  return { slots };
}

/**
 * Releases prompt i (only once every earlier prompt is done) and starts its server clock. The clock
 * starts when the player asks, so time spent on the last result screen isn't taken from it.
 */
export async function getRunPrompt(runId: string, index: number, now = Date.now()): Promise<RunPrompt> {
  const store = getStore();
  const run = await liveRun(runId, now);
  const was = statuses(run);
  if (!Number.isInteger(index) || index < 0 || index >= run.slots.length) throw new GameError("bad_index");
  // only the last result card can still be asked for once the run is over
  if (run.finishedAt && index !== run.slots.length - 1) throw new GameError("run_finished", 409);

  let changed = false;
  for (let i = 0; i < index; i++) {
    changed = expireIfLate(run.slots[i], now) || changed;
    const s = run.slots[i].status;
    if (s === "pending" || s === "open") throw new GameError("previous_prompt_open", 409);
  }
  const slot = run.slots[index];
  changed = expireIfLate(slot, now) || changed;
  if (slot.status === "pending") {
    slot.startedAt = now;
    slot.deadline = now + ANSWER_MS;
    slot.status = "open";
    changed = true;
  }
  if ((settle(run, now) || changed) && !(await store.saveRunIf(run, was))) return getRunPrompt(runId, index, now);
  const prompt = await promptOrThrow(slot.promptId);
  return {
    index,
    promptCount: run.slots.length,
    text: prompt.text,
    category: prompt.category,
    startedAt: slot.startedAt!,
    deadline: slot.deadline!,
    serverNow: now,
    status: slot.status,
    result: slotResult(slot),
  };
}

export interface RunPrompt {
  index: number;
  promptCount: number;
  text: string;
  category: string;
  startedAt: number;
  deadline: number;
  serverNow: number;
  status: PromptSlot["status"];
  result: ReturnType<typeof slotResult>;
}

export type AnswerResponse =
  /** `rare`: only in this reply, on a counted run, once the prompt has enough answers (rareLine.ts). */
  /** `typed`: what was typed, when it counted as another name (an alias or a typo; see `countsAtOnce` and `closeAtTimeUp`). */
  | { valid: true; answer: string; tier: TierName; points: number; matchedBy: "exact" | "fuzzy"; done: true; rare?: RareNote; typed?: string }
  | { valid: false; reason: string; done: boolean }
  /** Not sure what was meant (a bigger typo, a tie, a weak match): nothing is scored. Tapping one submits its name. */
  | { status: "suggest"; valid: false; done: false; options: { id: string; answer: string }[] };

type OpenSlot =
  | { refused: AnswerResponse }
  | { refused?: undefined; run: Run; slot: PromptSlot; was: PromptSlot["status"][]; prompt: Prompt };

/** A run's prompt that can take an answer now, or the reason it can't. */
async function openSlot(runId: string, index: number, now: number): Promise<OpenSlot> {
  const run = await liveRun(runId, now);
  if (run.finishedAt) throw new GameError("run_finished", 409);
  const slot = run.slots[index];
  if (!slot) throw new GameError("bad_index");
  if (slot.status === "pending") throw new GameError("prompt_not_started", 409);
  if (slot.status !== "open") throw new GameError("already_done", 409);
  const was = statuses(run);
  if (expireIfLate(slot, now)) {
    settle(run, now);
    if (!(await getStore().saveRunIf(run, was))) return openSlot(runId, index, now);
    return { refused: { valid: false, reason: "time_up", done: true } };
  }
  return { run, slot, was, prompt: await promptOrThrow(slot.promptId) };
}

/** Locks an answer into its prompt and scores it. */
async function accept(run: Run, slot: PromptSlot, was: PromptSlot["status"][], prompt: Prompt, answerId: string, matchedBy: "exact" | "fuzzy", typed: string, now: number): Promise<AnswerResponse> {
  const store = getStore();
  const canonical = prompt.answers.find((a) => a.id === answerId)!.canonical;
  const s = scoreAnswer(prompt, answerId);

  Object.assign(slot, {
    status: "answered",
    answerId,
    answerText: canonical,
    matchedBy,
    tier: s.tier,
    points: s.points,
  } satisfies Partial<PromptSlot>);
  run.usedKeys.push(reuseKey(canonical));
  run.totalScore += s.points;
  settle(run, now);
  // Of several requests sent together only one gets to save; only that one is counted.
  if (!(await store.saveRunIf(run, was))) throw new GameError("already_done", 409);
  // Counts feed the reveal stats and the rare line only; they don't affect points.
  const counted = run.counted ? await store.incrementCount(editionKey(run.date, run.version), prompt.id, answerId) : null;
  const rare = counted && rareNote(counted.count, counted.total);
  await store.addSubmission({
    id: newId(), runId: run.id, date: run.date, promptId: prompt.id, rawText: typed, answerId,
    matchedBy, tier: s.tier, points: s.points, counted: run.counted, submittedAt: now,
  });
  return { valid: true, answer: canonical, tier: s.tier, points: s.points, matchedBy, done: true, ...(rare ? { rare } : {}) };
}

/**
 * How early a submit at time's up may arrive, for a browser clock a little ahead of the server's.
 * One sent earlier is an ordinary submit, so it can't be used to skip "Did you mean".
 */
export const FINAL_EARLY_MS = 1_000;

/**
 * `final`: the browser sends what was in the box when the timer reached 0 (once). The usual grace
 * period (`GRACE_MS`) still applies; see `closeAtTimeUp` for what counts.
 */
export async function submitAnswer(runId: string, index: number, rawText: string, now = Date.now(), final = false): Promise<AnswerResponse> {
  const store = getStore();
  const open = await openSlot(runId, index, now);
  if (open.refused) return open.refused;
  const { run, slot, was, prompt } = open;

  const text = String(rawText ?? "").slice(0, 80);
  if (final && slot.deadline !== undefined && now >= slot.deadline - FINAL_EARLY_MS) return closeAtTimeUp(run, slot, was, prompt, text, now);
  const m = getMatcher(prompt).match(text);
  const used = (canonical: string) => run.usedKeys.includes(reuseKey(canonical));

  // its own name, an alias or a clear one-slip typo counts at once; a used one falls through to already_used
  if (m.ok && countsAtOnce(m) && !used(m.canonical)) {
    const r = await accept(run, slot, was, prompt, m.answerId, m.matchedBy, text, now);
    const own = m.matchedBy === "exact" && !m.alias;
    return own || !r.valid ? r : { ...r, typed: text.trim() };
  }

  const canonical = getMatcher(prompt).canonicalById;
  const near = m.ok ? (m.matchedBy === "exact" ? [m.answerId] : (m.close ?? [])) : (m.close ?? (m.weak ? [m.weak] : []));
  const options = near.filter((id) => !used(canonical.get(id)!)).slice(0, MAX_SUGGESTIONS);
  if (near.length && !options.length) return { valid: false, reason: "already_used", done: false };

  // Offered or not, what was typed is turned down: an offer only counts once it is picked.
  if (m.ok || m.reason !== "too_short") {
    slot.rejected = text;
    // saved only while the prompt is still open, so this can't undo an answer accepted meanwhile
    if (!(await store.saveRunIf(run, was))) throw new GameError("already_done", 409);
    if (!options.length) await store.logUnmatched(run.date, prompt.id, m.normalized, text);
  }
  await store.addSubmission({
    id: newId(), runId, date: run.date, promptId: prompt.id, rawText: text, answerId: null,
    matchedBy: null, tier: null, points: 0, counted: run.counted, submittedAt: now,
  });
  if (options.length) return { status: "suggest", valid: false, done: false, options: options.map((id) => ({ id, answer: canonical.get(id)! })) };
  // every match left has an offer, so this is a miss
  return { valid: false, reason: m.ok ? "no_match" : m.reason, done: false };
}

/** Keeps the one time's up submit a prompt may send without a rate limit (see `timeUpPass`). */
const TIME_UP_CLAIM_MS = 86_400_000;

/**
 * Whether an answer request is the time's up submit (`final`, a started prompt, the clock within
 * `FINAL_EARLY_MS` of its deadline or past it, or the prompt already closed). Such a request is
 * never rate limited: at most one per prompt can do anything (it closes the prompt; one arriving
 * after that only reads `already_done`). A second one while the prompt is still open is refused
 * as `already_done`, so `final` can't be used to get past the limit. Anything else, including a
 * `final` sent early (an ordinary submit), goes through the usual limits.
 */
export async function timeUpPass(run: Run, index: number, final: boolean, now = Date.now()): Promise<boolean> {
  const slot = run.slots[index];
  if (!final || !slot || slot.status === "pending") return false;
  // closed (the run may be over too): submitAnswer refuses it without matching anything
  if (slot.status !== "open") return true;
  if (slot.deadline === undefined || now < slot.deadline - FINAL_EARLY_MS) return false;
  // atomic in both stores: of several sent together, one gets through
  if (!(await getStore().rateLimit(`timeup:${run.id}:${index}`, 1, TIME_UP_CLAIM_MS))) throw new GameError("already_done", 409);
  return true;
}

/**
 * What was in the box when time ran out, decided here and never in the browser. It closes the
 * prompt either way. It counts as the answer it matches (its own name, an alias, or a typo the
 * matcher accepts), or as the one answer "Did you mean" would offer. Several offers, none, or an
 * empty box: a miss, the same as a timeout, and a text already turned down on this prompt isn't
 * saved as a second turned-down guess.
 */
async function closeAtTimeUp(run: Run, slot: PromptSlot, was: PromptSlot["status"][], prompt: Prompt, text: string, now: number): Promise<AnswerResponse> {
  const store = getStore();
  const typed = text.trim();
  const matcher = getMatcher(prompt);
  const m = typed ? matcher.match(typed) : null;
  const used = (id: string) => run.usedKeys.includes(reuseKey(matcher.canonicalById.get(id)!));
  const near = !m ? [] : m.ok && (m.alias || m.matchedBy === "exact") ? [m.answerId] : (m.close ?? []);
  const options = near.filter((id) => !used(id));

  let pick: { id: string; by: "exact" | "fuzzy" } | null = null;
  if (m?.ok && !used(m.answerId)) pick = { id: m.answerId, by: m.matchedBy };
  else if (options.length === 1) pick = { id: options[0], by: "fuzzy" };
  if (pick) {
    const own = m!.ok && m!.matchedBy === "exact" && !m!.alias && m!.answerId === pick.id;
    const r = await accept(run, slot, was, prompt, pick.id, pick.by, text, now);
    return own || !r.valid ? r : { ...r, typed };
  }

  const turnedDown = !!m && (m.ok || m.reason !== "too_short");
  Object.assign(slot, { status: "timeout", points: 0, ...(turnedDown ? { rejected: typed } : {}) } satisfies Partial<PromptSlot>);
  settle(run, now);
  // an answer that got in first is never replaced
  if (!(await store.saveRunIf(run, was))) throw new GameError("already_done", 409);
  if (turnedDown) {
    const same = (await store.runSubmissions([run.id])).some((s) => s.promptId === prompt.id && s.answerId === null && s.rawText.trim().toLowerCase() === typed.toLowerCase());
    if (!same) {
      if (!options.length) await store.logUnmatched(run.date, prompt.id, m!.normalized, text);
      await store.addSubmission({
        id: newId(), runId: run.id, date: run.date, promptId: prompt.id, rawText: text, answerId: null,
        matchedBy: null, tier: null, points: 0, counted: run.counted, submittedAt: now,
      });
    }
  }
  return { valid: false, reason: "time_up", done: true };
}

/** Rarest answers counted players have found on this dive (smallest live counts first), with each one's tier. */
async function rarestFound(date: string, prompt: Prompt, limit = 3) {
  const { counts, total } = await getStore().getCounts(date, prompt.id);
  const byId = new Map(prompt.answers.map((a) => [a.id, a.canonical]));
  return Object.entries(counts)
    .filter(([, c]) => c > 0)
    .sort((a, b) => a[1] - b[1])
    .slice(0, limit)
    .map(([id, c]) => ({ answer: byId.get(id) ?? id, percent: total ? Math.round((c / total) * 1000) / 10 : 0, tier: scoreAnswer(prompt, id).tier }));
}

export interface RunState {
  runId: string;
  date: string;
  puzzleNumber: number;
  counted: boolean;
  finished: boolean;
  totalScore: number;
  maxScore: number;
  nextIndex: number;
  slots: { status: PromptSlot["status"]; result: ReturnType<typeof slotResult> }[];
}

export async function runState(runId: string, now = Date.now()): Promise<RunState> {
  const store = getStore();
  const run = await liveRun(runId, now);
  const was = statuses(run);
  let changed = false;
  for (const s of run.slots) changed = expireIfLate(s, now) || changed;
  if ((settle(run, now) || changed) && !(await store.saveRunIf(run, was))) return runState(runId, now);
  const next = run.slots.findIndex((s) => s.status === "pending" || s.status === "open");
  return {
    runId: run.id,
    date: run.date,
    puzzleNumber: run.puzzleNumber,
    counted: run.counted,
    finished: !!run.finishedAt,
    totalScore: run.totalScore,
    maxScore: run.slots.length * MAX_POINTS,
    nextIndex: next,
    slots: run.slots.map((s) => ({ status: s.status, result: slotResult(s) })),
  };
}

export async function finishRun(runId: string, now = Date.now()) {
  const store = getStore();
  let run = await liveRun(runId, now);
  // The last prompt counts as timed out right at its deadline: the client asks only once it has no
  // answer on the way, so there's no need to sit out the grace period.
  for (;;) {
    const was = statuses(run);
    run.slots.forEach((s, i) => expireIfLate(s, i === run.slots.length - 1 ? now + GRACE_MS + 1 : now));
    if (run.slots.some((s) => s.status === "pending" || s.status === "open")) throw new GameError("run_not_complete", 409);
    if (!settle(run, now) || (await store.saveRunIf(run, was))) break;
    run = await liveRun(runId, now); // an answer got in first
  }
  const prompts = await Promise.all(run.slots.map((s) => promptOrThrow(s.promptId)));
  // a run on an older dive gets no rarest answers for a prompt the live dive uses again
  const dailies = await publishedDives(now);
  const own = dailies.find((d) => d.date === run.date);
  const held = own ? await heldPrompts(own, dailies.at(-1)!, run.playerId) : new Set<string>();
  const slots = await Promise.all(
    run.slots.map(async (s, i) => ({
      prompt: prompts[i].text,
      category: prompts[i].category,
      answer: s.answerText ?? null,
      // the player's own last turned-down input, on a prompt they didn't get
      typed: s.status === "answered" ? null : (s.rejected ?? null),
      tier: s.tier ?? null,
      points: s.points ?? 0,
      rarestFound: held.has(s.promptId) ? [] : await rarestFound(editionKey(run.date, run.version), prompts[i]),
    })),
  );
  const maxScore = run.slots.length * MAX_POINTS;
  return {
    runId: run.id,
    date: run.date,
    puzzleNumber: run.puzzleNumber,
    version: run.version ?? 1,
    counted: run.counted,
    totalScore: run.totalScore,
    maxScore,
    slots,
    share: shareFor(await savedTheme(), { puzzle: run.puzzleNumber, total: run.totalScore, max: maxScore, tiers: slots.map((s) => s.tier), url: siteUrl() }),
  };
}

/**
 * Freezes a dive's counts for its reveal, when the next one is published. `refresh` recounts
 * what an earlier freeze saved; without it only what's missing is filled in.
 */
export async function finalizeDive(id: string, now = Date.now(), refresh = false) {
  const store = getStore();
  const daily = await store.getDaily(id);
  if (!daily) return { finalized: 0 };
  const key = editionKey(id, daily.version); // only the newest version
  let finalized = 0;
  for (const promptId of daily.promptIds) {
    if (!refresh && (await store.getFinal(key, promptId))) continue;
    const { counts, total } = await store.getCounts(key, promptId);
    await store.saveFinal({ date: key, promptId, counts, total, finalizedAt: now });
    finalized++;
  }
  return { finalized };
}

/**
 * The top and rarest answers of a dive, by number or id. Only once a later dive is published:
 * never for the current one. A prompt the live dive uses again is left out (counted in `held`)
 * until `playerId` may see the live dive's answers, the same rule as `allAnswers`.
 */
export async function getReveal(ref: string, now = Date.now(), playerId: string | null = null) {
  const store = getStore();
  const dailies = await publishedDives(now);
  const daily = dailies.find((d) => d.date === ref || String(d.puzzleNumber) === ref);
  if (!daily) throw new GameError("no_such_dive", 404);
  if (daily === dailies.at(-1)) throw new GameError("not_available_yet", 403);
  const date = daily.date;
  const held = await heldPrompts(daily, dailies.at(-1)!, playerId);
  await finalizeDive(date, now);
  const prompts = await Promise.all(
    daily.promptIds.filter((id) => !held.has(id)).map(async (id) => {
      const p = await promptOrThrow(id);
      const f = await store.getFinal(editionKey(date, daily.version), id);
      const total = f?.total ?? 0;
      const byId = new Map(p.answers.map((a) => [a.id, a.canonical]));
      const entries = Object.entries(f?.counts ?? {})
        .filter(([, c]) => c > 0)
        .map(([aid, c]) => ({ answer: byId.get(aid) ?? aid, count: c, percent: total ? Math.round((c / total) * 1000) / 10 : 0 }));
      const top = [...entries].sort((a, b) => b.count - a.count).slice(0, 5);
      const rarest = [...entries].sort((a, b) => a.count - b.count).slice(0, 5);
      return { text: p.text, category: p.category, players: total, validAnswers: activeAnswers(p).length, top, rarest };
    }),
  );
  return { date, puzzleNumber: daily.puzzleNumber, version: daily.version ?? 1, prompts, held: held.size };
}

/**
 * Whether a player may see answers to the prompts the live dive uses: they have a finished run
 * on it and no counted run on it still to play. `mine` is every run of theirs.
 */
function liveAnswersOpen(current: Daily, mine: Run[]): boolean {
  const runs = mine.filter((r) => r.date === current.date && (r.version ?? 1) === (current.version ?? 1));
  const midRun = runs.some((r) => r.counted && !isDone(r) && r.quitAt === undefined);
  return !midRun && runs.some(isDone);
}

/**
 * The prompts of a closed dive whose answers this player may not see yet: those the live dive
 * uses again, unless the player passes `liveAnswersOpen`. Empty for a dive sharing none.
 */
async function heldPrompts(daily: Daily, current: Daily, playerId: string | null): Promise<Set<string>> {
  const reused = daily.promptIds.filter((id) => current.promptIds.includes(id));
  if (daily === current || !reused.length) return new Set();
  if (playerId && liveAnswersOpen(current, await getStore().listPlayerRuns(playerId))) return new Set();
  return new Set(reused);
}

/**
 * Every accepted answer on one prompt of a dive (`index` is its place in the dive), with the ones
 * this player gave marked. A closed dive's are open to anyone. The live dive's go only to a player
 * with a finished run on it and no counted run still to play; the same goes for a closed dive's
 * prompt that the live dive uses again.
 */
export async function allAnswers(ref: string, index: number, playerId: string | null, now = Date.now()) {
  const store = getStore();
  const dailies = await publishedDives(now);
  const current = dailies.at(-1);
  const daily = dailies.find((d) => String(d.puzzleNumber) === ref);
  if (!daily) throw new GameError("no_such_dive", 404);
  const promptId = Number.isInteger(index) ? daily.promptIds[index] : undefined;
  if (promptId === undefined) throw new GameError("bad_index");

  const mine = playerId ? await store.listPlayerRuns(playerId) : [];
  const runsOn = (d: Daily) => mine.filter((r) => r.date === d.date && (r.version ?? 1) === (d.version ?? 1));
  const live = daily === current;
  if ((live || current!.promptIds.includes(promptId)) && !liveAnswersOpen(current!, mine)) throw new GameError("list_locked", 403);

  const version = daily.version ?? 1;
  const key = editionKey(daily.date, version);
  if (!live) await finalizeDive(daily.date, now);
  const counts = live ? await store.getCounts(key, promptId) : ((await store.getFinal(key, promptId)) ?? { counts: {} as Record<string, number>, total: 0 });
  const got = new Set(runsOn(daily).flatMap((r) => r.slots.filter((s) => s.promptId === promptId && s.status === "answered").map((s) => s.answerId)));
  const prompt = await promptOrThrow(promptId);
  const answers = activeAnswers(prompt)
    .map((a) => {
      const { tier, points } = scoreAnswer(prompt, a.id);
      const percent = counts.total ? Math.round(((counts.counts[a.id] ?? 0) / counts.total) * 1000) / 10 : 0;
      return { answer: a.canonical, tier, points, percent, found: got.has(a.id) };
    })
    .sort((a, b) => b.points - a.points || a.answer.localeCompare(b.answer));
  return { puzzleNumber: daily.puzzleNumber, version, completeSet: !!prompt.completeSet, found: answers.filter((a) => a.found).length, answers };
}
