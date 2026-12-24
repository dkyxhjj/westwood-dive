/** Admin statistics. Everything here is for the admin routes only; players are shown by tag. */
import { GameError } from "./errors";
import { getMatcher } from "./matcher";
import { reached, runStatus, slotOutcome, afterMiss } from "./runState";
import { scoreAnswer, TIERS, tierByName } from "./scoring";
import { CLASSIC, styleOf } from "./tierThemes";
import { fivePoint, MAX_RATING } from "./ratings";
import { playerTag, ratingKey } from "./security";
import { OVERALL_FLOORS, overallTier } from "./reportCard";
import { getStore } from "./store";
import { liveStreak, nextStreak, type Streak } from "./streak";
import { activeAnswers, type Daily, type Run, type Submission } from "./types";

export const RUNS_PER_PAGE = 50;
const EXPORT_BATCH = 500;
/** The overall grade's ranges, lowest first: F … A+. */
const GRADES = [...OVERALL_FLOORS].reverse();

const percent = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : 0);
const average = (sum: number, n: number) => (n ? Math.round((sum / n) * 10) / 10 : null);

/** The dive with this number, or the current one. */
async function diveFor(number: string | null): Promise<{ daily: Daily; dives: number[]; before?: Daily; dailies: Daily[] }> {
  const dailies = await getStore().listDailies();
  const daily = number ? dailies.find((d) => String(d.puzzleNumber) === number) : dailies.at(-1);
  if (!daily) throw new GameError(number ? "no_such_dive" : "no_dive", 404);
  const before = dailies.find((d) => d.puzzleNumber === daily.puzzleNumber - 1);
  return { daily, dives: dailies.map((d) => d.puzzleNumber).reverse(), before, dailies };
}

/** How many dives the "coming back" chart shows. */
export const HISTORY_DIVES = 8;

/**
 * Players per dive for the latest HISTORY_DIVES dives, oldest first, and how many of them also
 * played the dive numbered one lower (null when there is none). A dive older than those is shown
 * among the eight that end on the dive after it, so its column and the one it's compared with are there.
 */
async function diveHistory(dailies: Daily[], selected: Daily) {
  const sorted = [...dailies].sort((a, b) => a.puzzleNumber - b.puzzleNumber);
  const at = sorted.findIndex((d) => d.puzzleNumber === selected.puzzleNumber);
  const end = at >= sorted.length - HISTORY_DIVES ? sorted.length : at + 2;
  const shown = sorted.slice(Math.max(0, end - HISTORY_DIVES), end);
  const byNumber = new Map(sorted.map((d) => [d.puzzleNumber, d]));
  // players are matched by id inside the store; only counts come back
  const counts = await getStore().diveReturns(shown.map((d) => ({ date: d.date, before: byNumber.get(d.puzzleNumber - 1)?.date ?? null })));
  return shown.map((d, i) => ({ dive: d.puzzleNumber, ...counts[i] }));
}

/** The middle of scores given as sorted [score, runs] pairs. */
function median(scores: [number, number][], n: number): number | null {
  if (!n) return null;
  const at = (i: number) => {
    let seen = 0;
    return scores.find(([, runs]) => (seen += runs) > i)![0];
  };
  return (at(Math.floor((n - 1) / 2)) + at(Math.floor(n / 2))) / 2;
}

/** The newest version of one dive. Averages, scores and picks are counted runs only. */
export async function diveSummary(number: string | null, now = Date.now()) {
  const store = getStore();
  const { daily, dives, before, dailies } = await diveFor(number);
  const version = daily.version ?? 1;
  // players are matched by id inside the store; only the two counts come back
  const back = before ? { dive: before.puzzleNumber, ...(await store.cameBack(before.date, daily.date)) } : null;
  const { groups, players } = await store.diveRunGroups(daily.date, version, now);
  // the same run counter /api/stats/public gives as "dive": every run started, practice and quits included
  const totals = await store.getRunTotals(["all", daily.date]);
  const sum = (keep: (g: (typeof groups)[number]) => boolean) => groups.filter(keep).reduce((n, g) => n + g.runs, 0);

  const finished = groups.filter((g) => g.counted && g.done);
  const n = sum((g) => g.counted && g.done);
  const byScore = new Map<number, number>();
  for (const g of finished) byScore.set(g.score, (byScore.get(g.score) ?? 0) + g.runs);
  const scores = [...byScore].sort((a, b) => a[0] - b[0]);
  // runs by the overall grade they earned, F first; graded as the player saw it
  const spread = GRADES.map(() => 0);
  const most = daily.promptIds.length * TIERS[0].points;
  for (const [score, runs] of scores) spread[GRADES.findIndex((g) => g.tier === overallTier(score, most))] += runs;

  const stopped = groups.filter((g) => g.counted && !g.done && (g.quit || !g.active));
  const stops = stopped.reduce((t, g) => t + g.runs, 0);
  const dropOff = daily.promptIds.map((_, i) => sum((g) => g.counted && g.reached > i));
  // where quit and abandoned runs stopped; a run still going is in no prompt's count
  const leftAt = daily.promptIds.map(() => 0);
  for (const g of stopped) if (g.reached > 0) leftAt[Math.min(g.reached, leftAt.length) - 1] += g.runs;

  const slots = await store.diveSlotGroups(daily.date, version, now);
  const played = slots.filter((s) => s.outcome !== "unreached");
  const total = (rows: typeof slots) => rows.reduce((t, s) => t + s.runs, 0);
  const all = total(played);
  const tiers = [
    ...TIERS.map((t) => ({ name: t.name as string, count: total(played.filter((s) => s.outcome === "answered" && tierByName(s.tier!).name === t.name)) })),
    { name: "Miss", count: total(played.filter((s) => s.outcome === "miss")) },
    { name: "Timed out", count: total(played.filter((s) => s.outcome === "timeout")) },
  ].map((t) => ({ ...t, percent: percent(t.count, all) }));

  const prompts = await Promise.all(
    daily.promptIds.map(async (promptId) => {
      const prompt = await store.getPrompt(promptId);
      const rows = played.filter((s) => s.promptId === promptId);
      const count = total(rows);
      const picks = new Map<string, number>();
      for (const s of rows) if (s.outcome === "answered") picks.set(s.answerId!, (picks.get(s.answerId!) ?? 0) + s.runs);
      const top = [...picks].sort((a, b) => b[1] - a[1])[0];
      return {
        promptId,
        text: prompt?.text ?? promptId,
        players: count,
        acceptedPercent: percent(total(rows.filter((s) => s.outcome === "answered")), count),
        averagePoints: average(rows.reduce((t, s) => t + s.points, 0), count),
        topAnswer: top ? { name: prompt?.answers.find((a) => a.id === top[0])?.canonical ?? top[0], count: top[1] } : null,
        misses: total(rows.filter((s) => s.outcome === "miss")),
      };
    }),
  );

  const ratings = await store.listRatings(daily.puzzleNumber);
  const rated = {
    count: ratings.length,
    average: average(ratings.reduce((t, r) => t + fivePoint(r), 0), ratings.length),
    /** How many gave 1, 2 … 5. */
    spread: Array.from({ length: MAX_RATING }, (_, i) => ratings.filter((r) => fivePoint(r) === i + 1).length),
    comments: ratings
      .filter((r) => r.comment)
      .sort((a, b) => b.at - a.at)
      .map((r) => ({ player: r.playerHash.slice(0, 6), rating: fivePoint(r), comment: r.comment!, at: r.at })),
  };

  return {
    ratings: rated,
    dives,
    dive: daily.puzzleNumber,
    version,
    tiles: {
      /** Every run started on this dive, practice and quits included; only the headline uses it. */
      plays: totals[daily.date] ?? 0,
      counted: sum((g) => g.counted),
      practice: sum((g) => !g.counted),
      players,
      average: average(finished.reduce((t, g) => t + g.score * g.runs, 0), n),
      median: median(scores, n),
      highest: scores.at(-1)?.[0] ?? null,
      quitButton: sum((g) => g.counted && g.quit),
      abandoned: sum((g) => g.counted && !g.done && !g.quit && !g.active),
      allTime: totals.all ?? 0,
    },
    /** Players of the dive before who started any run on this one; null on the first dive. */
    cameBack: back,
    /** Counted runs that finished. */
    finished: n,
    /** The most a run of this dive can score. */
    maxScore: most,
    spread,
    dropOff,
    /** Counted runs that were quit or abandoned on each prompt. */
    leftAt,
    /** The latest dives, oldest first: different players, and how many also played the dive before. */
    history: await diveHistory(dailies, daily),
    quitsAfterMiss: stops ? Math.round((stopped.reduce((t, g) => t + (g.afterMiss ? g.runs : 0), 0) / stops) * 100) : null,
    tiers,
    prompts,
  };
}

/** Who picked what on one prompt, and what was turned down. Counted runs only. */
export async function promptPicks(number: string | null, promptId: string | null, now = Date.now()) {
  const store = getStore();
  const { daily } = await diveFor(number);
  const version = daily.version ?? 1;
  const prompt = daily.promptIds.includes(promptId ?? "") ? await store.getPrompt(promptId!) : undefined;
  if (!prompt) throw new GameError("prompt_not_found", 404);

  const picks = new Map<string, number>();
  for (const s of await store.diveSlotGroups(daily.date, version, now)) {
    if (s.promptId === prompt.id && s.outcome === "answered") picks.set(s.answerId!, (picks.get(s.answerId!) ?? 0) + s.runs);
  }
  // every live answer, plus any deleted one that was picked
  const live = new Set(activeAnswers(prompt).map((a) => a.id));
  const answers = [...new Set([...live, ...picks.keys()])]
    .map((id) => ({
      id,
      name: prompt.answers.find((a) => a.id === id)?.canonical ?? id,
      tier: scoreAnswer(prompt, id).tier,
      count: picks.get(id) ?? 0,
      deleted: !live.has(id),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // spellings that normalize alike are one input, as in the review queue
  const matcher = getMatcher(prompt);
  const inputs = new Map<string, { example: string; runs: Set<string> }>();
  for (const { runId, text } of await store.rejectedInputs(daily.date, version, prompt.id)) {
    const key = matcher.match(text).normalized;
    if (key.length < 2) continue;
    const input = inputs.get(key) ?? { example: text, runs: new Set<string>() };
    input.runs.add(runId);
    inputs.set(key, input);
  }
  const rejected = [...inputs]
    .map(([normalized, { example, runs }]) => {
      const m = matcher.match(example);
      return { id: `${daily.date}:${prompt.id}:${normalized}`, example, count: runs.size, matchesNow: m.ok && m.matchedBy === "exact" ? m.canonical : null };
    })
    .sort((a, b) => b.count - a.count || a.example.localeCompare(b.example));

  return {
    promptId: prompt.id,
    text: prompt.text,
    category: prompt.category,
    answers,
    rejected,
    choices: activeAnswers(prompt)
      .map((a) => ({ id: a.id, canonical: a.canonical, aliases: a.aliases.map((x) => x.text), tier: a.tier }))
      .sort((a, b) => a.canonical.localeCompare(b.canonical)),
  };
}

const MAX_MISSES = 200;

/**
 * Everything turned down on a prompt in counted runs, on every dive and version it has been in,
 * most players first. Spellings that normalize alike are one input, as in the review queue.
 */
export async function promptMisses(promptId: string) {
  const store = getStore();
  const prompt = await store.getPrompt(promptId);
  if (!prompt) throw new GameError("prompt_not_found", 404);
  const matcher = getMatcher(prompt);
  const inputs = new Map<string, { example: string; runs: Set<string> }>();
  for (const daily of await store.listDailies()) {
    // an earlier version may have had the prompt even if the newest doesn't
    for (let version = 1; version <= (daily.version ?? 1); version++) {
      for (const { runId, text } of await store.rejectedInputs(daily.date, version, promptId)) {
        const key = matcher.match(text).normalized;
        if (key.length < 2) continue;
        const input = inputs.get(key) ?? { example: text, runs: new Set<string>() };
        input.runs.add(runId);
        inputs.set(key, input);
      }
    }
  }
  const misses = [...inputs.values()].map(({ example, runs }) => ({ example, count: runs.size })).sort((a, b) => b.count - a.count || a.example.localeCompare(b.example));
  return { misses: misses.slice(0, MAX_MISSES), total: misses.length };
}

function square(run: Run, i: number, now: number): string {
  const slot = run.slots[i];
  const outcome = slotOutcome(slot, now, run.quitAt !== undefined);
  if (outcome === "answered") return styleOf(CLASSIC, slot.tier).emoji;
  return outcome === "unreached" ? "⬜" : CLASSIC.missed.emoji;
}

const runRow = (run: Run, now: number) => {
  const status = runStatus(run, now);
  const left = status === "quit" || status === "abandoned";
  return {
  id: run.id,
  player: playerTag(run.playerId),
  dive: run.puzzleNumber,
  version: run.version ?? 1,
  startedAt: run.startedAt,
  counted: run.counted,
  score: run.totalScore,
  status,
  /** The prompt (1 to 7) a quit or abandoned run stopped on. */
  stoppedAt: left ? reached(run) : null,
  afterMiss: left && afterMiss(run),
  squares: run.slots.map((_, i) => square(run, i, now)),
  };
};

export interface RunFilter {
  dive: string | null;
  countedOnly: boolean;
  /** The start of a player tag. */
  search: string;
}

/** Player tags are hex, so anything else in a search can't match. */
const tagSearch = (s: string) => (/^[0-9a-f]{0,6}$/i.test(s.trim()) ? s.trim().toLowerCase() : "-");

/** Every run on the dive, all versions, newest first. */
export async function diveRunPage(filter: RunFilter, page: number, now = Date.now()) {
  const { daily } = await diveFor(filter.dive);
  const at = Number.isInteger(page) && page > 0 ? page : 1;
  const { runs, total } = await getStore().pageRuns(daily.date, {
    countedOnly: filter.countedOnly,
    tag: tagSearch(filter.search),
    limit: RUNS_PER_PAGE,
    offset: (at - 1) * RUNS_PER_PAGE,
  });
  return { dive: daily.puzzleNumber, currentVersion: daily.version ?? 1, page: at, pages: Math.max(1, Math.ceil(total / RUNS_PER_PAGE)), total, runs: runs.map((r) => runRow(r, now)) };
}

/** Each prompt of a run with what was typed for it. */
function answerRows(run: Run, submissions: Submission[], now: number) {
  return run.slots.map((slot) => {
    const mine = submissions.filter((s) => s.runId === run.id && s.promptId === slot.promptId);
    const accepted = mine.find((s) => s.answerId !== null);
    const turnedDown = mine.filter((s) => s.answerId === null).map((s) => s.rawText);
    return {
      promptId: slot.promptId,
      outcome: slotOutcome(slot, now, run.quitAt !== undefined),
      typed: accepted?.rawText ?? turnedDown.at(-1) ?? "",
      turnedDown,
      matched: slot.answerText ?? null,
      tier: slot.tier ?? null,
      points: slot.points ?? 0,
    };
  });
}

async function promptTexts(ids: string[], known = new Map<string, string>()) {
  for (const id of ids) if (!known.has(id)) known.set(id, (await getStore().getPrompt(id))?.text ?? id);
  return known;
}

export async function runDetail(runId: string | null, now = Date.now()) {
  const store = getStore();
  const run = await store.getRun(runId ?? "");
  if (!run) throw new GameError("run_not_found", 404);
  const texts = await promptTexts(run.slots.map((s) => s.promptId));
  const answers = answerRows(run, await store.runSubmissions([run.id]), now);
  return { ...runRow(run, now), answers: answers.map((a) => ({ ...a, prompt: texts.get(a.promptId)! })) };
}

/**
 * One player across dives, found by one of their runs so their real id stays on the server.
 * The streak counts finished counted runs, as the player's own screen does.
 */
export async function playerHistory(runId: string | null, now = Date.now()) {
  const store = getStore();
  const run = await store.getRun(runId ?? "");
  if (!run) throw new GameError("run_not_found", 404);
  const runs = await store.listPlayerRuns(run.playerId);
  let streak: Streak = { last: null, current: 0, best: 0 };
  for (const n of runs.filter((r) => r.counted && r.finishedAt).map((r) => r.puzzleNumber).sort((a, b) => a - b)) streak = nextStreak(streak, n);
  const current = (await store.listDailies()).at(-1)?.puzzleNumber ?? 0;
  const counted = runs.filter((r) => r.counted && r.finishedAt).map((r) => r.totalScore);
  return {
    player: playerTag(run.playerId),
    streak: liveStreak(streak, current),
    bestStreak: streak.best,
    bestScore: counted.length ? Math.max(...counted) : null,
    runs: runs.sort((a, b) => b.startedAt - a.startedAt).map((r) => runRow(r, now)),
  };
}

/** Quoted, and typed text can't turn into a spreadsheet formula. */
function cell(value: string | number): string {
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}

/** One line per prompt a run got to, in batches so a big dive is never held all at once. */
export async function exportRuns(filter: RunFilter, now = Date.now()) {
  const store = getStore();
  const { daily } = await diveFor(filter.dive);
  async function* lines() {
    yield "dive,player id,prompt,typed,matched answer,tier,points,rating,comment\r\n";
    // on one line per player only, so a column of ratings averages correctly
    const ratings = new Map((await store.listRatings(daily.puzzleNumber)).map((r) => [r.playerHash, r]));
    const texts = new Map<string, string>();
    // a run started mid-export shifts the pages, so one can come round twice
    const written = new Set<string>();
    for (let offset = 0; ; offset += EXPORT_BATCH) {
      const { runs } = await store.pageRuns(daily.date, { countedOnly: filter.countedOnly, tag: tagSearch(filter.search), limit: EXPORT_BATCH, offset });
      const submissions = new Map<string, Submission[]>();
      for (const s of await store.runSubmissions(runs.map((r) => r.id))) submissions.set(s.runId, [...(submissions.get(s.runId) ?? []), s]);
      let chunk = "";
      for (const run of runs) {
        if (written.has(run.id)) continue;
        written.add(run.id);
        await promptTexts(run.slots.map((s) => s.promptId), texts);
        for (const a of answerRows(run, submissions.get(run.id) ?? [], now)) {
          if (a.outcome === "unreached" && !a.typed) continue;
          const key = ratingKey(run.playerId);
          const r = ratings.get(key);
          ratings.delete(key);
          chunk += [run.puzzleNumber, playerTag(run.playerId), texts.get(a.promptId)!, a.typed, a.matched ?? "", a.tier ?? "", a.points, r ? fivePoint(r) : "", r?.comment ?? ""].map(cell).join(",") + "\r\n";
        }
      }
      if (chunk) yield chunk;
      if (runs.length < EXPORT_BATCH) return;
    }
  }
  return { filename: `bruin-dive-${daily.puzzleNumber}.csv`, lines: lines() };
}
