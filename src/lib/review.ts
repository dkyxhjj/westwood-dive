/**
 * The admin review queue: inputs the matcher turned down, one item per dive, prompt and
 * normalized text. Built from the saved submissions each time, so an input that matches by now
 * is simply gone, and nothing has to run when a dive is published.
 */
import { GameError } from "./errors";
import { countsAtOnce, getMatcher, type CompiledMatcher } from "./matcher";
import { normalize } from "./normalize";
import { getStore } from "./store";
import { activeAnswers, type Prompt, type ReviewMark } from "./types";

export type ReviewView = "open" | "filtered" | "archived" | "dismissed";

/** One player typing the same input more often than this in a run is treated as junk. */
const MAX_REPEATS = 3;

interface Item {
  id: string;
  date: string;
  puzzleNumber?: number;
  promptId: string;
  promptText: string;
  promptCategory: string;
  normalized: string;
  /** The spelling most players used. */
  example: string;
  players: number;
  /** The runs that typed it. */
  runIds: string[];
  lastAt: number;
  /** Why it's in Filtered. */
  reason?: string;
  view: ReviewView;
}

export interface Dismissal {
  key: string;
  example: string;
  /** Null when it was dismissed on every prompt. */
  promptText: string | null;
}

/** Counted the moment it's typed (`countsAtOnce`): anything else near only gets a "did you mean". */
function takes(matcher: CompiledMatcher, text: string): boolean {
  let known = verdicts.get(matcher);
  if (!known) verdicts.set(matcher, (known = new Map()));
  let taken = known.get(text);
  if (taken === undefined) known.set(text, (taken = countsAtOnce(matcher.match(text))));
  return taken;
}
/** Verdicts so far. A prompt that changes gets a new matcher (`getMatcher`), so they never go stale. */
const verdicts = new WeakMap<CompiledMatcher, Map<string, boolean>>();

function junkReason(normalized: string, example: string, mostInARun: number): string | undefined {
  if (!/\p{L}/u.test(normalized)) return "No letters";
  if (normalized.length < 3) return "Under 3 characters";
  if (/(\S)\1{3,}/u.test(example.toLowerCase())) return "One character repeated";
  if (/[a-z]/.test(normalized) && !/[aeiouy]/.test(normalized)) return "No vowels";
  if (mostInARun > MAX_REPEATS) return `Typed more than ${MAX_REPEATS} times in a run`;
}

/** Everything typed that isn't on an answer list, sorted into views. */
async function queue() {
  const store = getStore();
  const [listed, dailies, marks, unmatched, rejected] = await Promise.all([store.listPrompts(), store.listDailies(), store.listReviewMarks(), store.listUnmatched(), store.listRejected()]);
  const prompts = new Map(listed.map((p) => [p.id, p]));
  // looked up once a prompt: finding out whether it changed reads its whole list
  const matchers = new Map<string, CompiledMatcher>();
  const taken = (prompt: Prompt | undefined, text: string) => {
    if (!prompt) return false;
    let m = matchers.get(prompt.id);
    if (!m) matchers.set(prompt.id, (m = getMatcher(prompt)));
    return takes(m, text);
  };
  const numbers = new Map(dailies.map((d) => [d.date, d.puzzleNumber]));
  const current = dailies.at(-1);

  const restored = new Set(marks.filter((m) => m.kind === "restored" && m.at >= (current?.publishedAt ?? 0)).map((m) => m.id));
  // keyed by "prompt:input", "*" for every prompt
  const dismissed = new Map<string, Dismissal>();
  const dismiss = (key: string, promptId: string | null, example: string) =>
    dismissed.set(key, { key, example, promptText: promptId === null ? null : (prompts.get(promptId)?.text ?? promptId) });
  for (const m of marks) if (m.kind === "dismissed") dismiss(m.id, m.promptId, m.example);
  // handled before there were marks
  for (const u of unmatched) {
    if (u.resolved && !taken(prompts.get(u.promptId), u.example)) dismiss(`${u.promptId}:${u.normalized}`, u.promptId, u.example);
  }

  const groups = new Map<string, { date: string; promptId: string; normalized: string; lastAt: number; spellings: Map<string, Set<string>>; runs: Map<string, number> }>();
  for (const r of rejected) {
    const text = r.text.trim();
    if (!text) continue;
    const normalized = normalize(text) || text;
    const id = `${r.date}:${r.promptId}:${normalized}`;
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { date: r.date, promptId: r.promptId, normalized, lastAt: 0, spellings: new Map(), runs: new Map() }));
    g.lastAt = Math.max(g.lastAt, r.at);
    g.spellings.set(text, (g.spellings.get(text) ?? new Set()).add(r.playerId));
    g.runs.set(r.runId, (g.runs.get(r.runId) ?? 0) + 1);
  }

  const items: Item[] = [];
  for (const [id, g] of groups) {
    const prompt: Prompt | undefined = prompts.get(g.promptId);
    const example = [...g.spellings].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))[0][0];
    // added since it was typed: the game would take it now
    if (taken(prompt, example)) continue;
    const reason = junkReason(g.normalized, example, Math.max(...g.runs.values()));
    const view: ReviewView =
      dismissed.has(`${g.promptId}:${g.normalized}`) || dismissed.has(`*:${g.normalized}`)
        ? "dismissed"
        : reason
          ? "filtered"
          : g.date !== current?.date && !restored.has(id)
            ? "archived"
            : "open";
    items.push({
      id,
      date: g.date,
      puzzleNumber: numbers.get(g.date),
      promptId: g.promptId,
      promptText: prompt?.text ?? g.promptId,
      promptCategory: prompt?.category ?? "",
      normalized: g.normalized,
      example,
      players: new Set([...g.spellings.values()].flatMap((s) => [...s])).size,
      runIds: [...g.runs.keys()],
      lastAt: g.lastAt,
      ...(view === "filtered" ? { reason } : {}),
      view,
    });
  }
  items.sort((a, b) => b.players - a.players || b.lastAt - a.lastAt || a.example.localeCompare(b.example));
  return { items, dismissed: [...dismissed.values()].sort((a, b) => a.example.localeCompare(b.example)), dailies, prompts };
}

export interface ReviewQuery {
  /** A dive number; default the current one. Open and Filtered are per dive. */
  dive?: string | null;
  view?: string | null;
  /** Include inputs only one player typed. */
  all?: boolean;
}

export async function reviewQueue({ dive, view, all }: ReviewQuery) {
  const { items, dismissed, dailies, prompts } = await queue();
  const daily = dive ? dailies.find((d) => String(d.puzzleNumber) === dive) : dailies.at(-1);
  if (dive && !daily) throw new GameError("no_such_dive", 404);
  const shownView: ReviewView = view === "filtered" || view === "archived" || view === "dismissed" ? view : "open";

  const here = items.filter((i) => i.date === daily?.date);
  const open = here.filter((i) => i.view === "open");
  const archived = items.filter((i) => i.view === "archived");
  let shown = shownView === "archived" ? archived : shownView === "dismissed" ? [] : here.filter((i) => i.view === shownView);
  let hidden = 0;
  if (shownView === "open" && !all) {
    shown = shown.filter((i) => i.players >= 2);
    hidden = open.length - shown.length;
  }

  // names only: every alias of every prompt is megabytes, and only Rename needs them
  const answers: Record<string, { id: string; canonical: string }[]> = {};
  for (const i of shown) {
    answers[i.promptId] ??= activeAnswers(prompts.get(i.promptId) ?? { answers: [] })
      .map((a) => ({ id: a.id, canonical: a.canonical }))
      .sort((a, b) => a.canonical.localeCompare(b.canonical));
  }

  // what those players got accepted on the same prompt afterwards
  const accepted = new Map<string, string[]>();
  for (const s of await getStore().acceptedInputs([...new Set(shown.flatMap((i) => i.runIds))])) {
    const key = `${s.runId} ${s.promptId}`;
    accepted.set(key, [...(accepted.get(key) ?? []), s.rawText]);
  }
  const withSubmitted = shown.map(({ runIds, ...item }) => {
    const texts = new Map<string, number>();
    for (const id of runIds) for (const text of accepted.get(`${id} ${item.promptId}`) ?? []) texts.set(text, (texts.get(text) ?? 0) + 1);
    return { ...item, submitted: [...texts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([text, n]) => ({ text, players: n })) };
  });

  return {
    dive: daily?.puzzleNumber ?? null,
    dives: dailies.map((d) => ({ number: d.puzzleNumber, open: items.filter((i) => i.date === d.date && i.view === "open").length })).reverse(),
    view: shownView,
    counts: { open: open.length, filtered: here.filter((i) => i.view === "filtered").length, archived: archived.length, dismissed: dismissed.length },
    hidden,
    items: withSubmitted,
    dismissed: shownView === "dismissed" ? dismissed : [],
    answers,
  };
}

/** One input by its id, whichever view it's in. */
export async function reviewItem(id: string) {
  const item = (await queue()).items.find((i) => i.id === id);
  if (item) return item;
  const u = (await getStore().listUnmatched()).find((x) => x.id === id);
  if (!u) throw new GameError("not_found", 404);
  return u;
}

async function itemsById(ids: unknown) {
  if (!Array.isArray(ids) || ids.length === 0) throw new GameError("bad_body");
  const wanted = new Set(ids);
  return (await queue()).items.filter((i) => wanted.has(i.id));
}

const dismissal = (promptId: string | null, normalized: string, example: string, at: number): ReviewMark => ({
  id: `${promptId ?? "*"}:${normalized}`,
  kind: "dismissed",
  promptId,
  example,
  at,
});

/** Dismissed on this prompt, on this dive and every later one. */
export async function dismissInputs(ids: unknown, now = Date.now()) {
  await getStore().saveReviewMarks((await itemsById(ids)).map((i) => dismissal(i.promptId, i.normalized, i.example, now)));
}

export async function dismissEverywhere(id: unknown, now = Date.now()) {
  const item = await reviewItem(String(id));
  await getStore().saveReviewMarks([dismissal(null, item.normalized, item.example, now)]);
}

/** Every open input on the dive that only one player typed. */
export async function dismissOneOffs(dive: unknown, now = Date.now()) {
  const { items, dailies } = await queue();
  const daily = dailies.find((d) => d.puzzleNumber === dive);
  if (!daily) throw new GameError("no_such_dive", 404);
  const ones = items.filter((i) => i.date === daily.date && i.view === "open" && i.players < 2);
  await getStore().saveReviewMarks(ones.map((i) => dismissal(i.promptId, i.normalized, i.example, now)));
  return { dismissed: ones.length };
}

/** Puts archived items back in their dive's open list, until the next dive is published. */
export async function restoreInputs(ids: unknown, now = Date.now()) {
  await getStore().saveReviewMarks((await itemsById(ids)).map((i) => ({ id: i.id, kind: "restored" as const, promptId: i.promptId, example: i.example, at: now })));
}

export async function undoDismissal(key: unknown) {
  if (typeof key !== "string") throw new GameError("bad_body");
  const store = getStore();
  await store.deleteReviewMark(key);
  for (const u of await store.listUnmatched()) if (u.resolved && `${u.promptId}:${u.normalized}` === key) await store.unresolveUnmatched(u.id);
}
