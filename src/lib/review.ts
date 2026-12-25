/**
 * The admin review queue: inputs the matcher turned down, one item per dive, prompt and
 * normalized text. Built from the saved submissions each time, so an input that matches by now
 * is simply gone, and nothing has to run when a dive is published.
 */
import { GameError } from "./errors";
import { countsAtOnce, getMatcher } from "./matcher";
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
function takes(prompt: Prompt, text: string): boolean {
  return countsAtOnce(getMatcher(prompt).match(text));
}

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
  const prompts = new Map((await store.listPrompts()).map((p) => [p.id, p]));
  const dailies = await store.listDailies();
  const numbers = new Map(dailies.map((d) => [d.date, d.puzzleNumber]));
  const current = dailies.at(-1);
  const marks = await store.listReviewMarks();

  const restored = new Set(marks.filter((m) => m.kind === "restored" && m.at >= (current?.publishedAt ?? 0)).map((m) => m.id));
  // keyed by "prompt:input", "*" for every prompt
  const dismissed = new Map<string, Dismissal>();
  const dismiss = (key: string, promptId: string | null, example: string) =>
    dismissed.set(key, { key, example, promptText: promptId === null ? null : (prompts.get(promptId)?.text ?? promptId) });
  for (const m of marks) if (m.kind === "dismissed") dismiss(m.id, m.promptId, m.example);
  // handled before there were marks
  for (const u of await store.listUnmatched()) {
    const prompt = prompts.get(u.promptId);
    if (u.resolved && !(prompt && takes(prompt, u.example))) dismiss(`${u.promptId}:${u.normalized}`, u.promptId, u.example);
  }

  const groups = new Map<string, { date: string; promptId: string; normalized: string; lastAt: number; spellings: Map<string, Set<string>>; runs: Map<string, number> }>();
  for (const r of await store.listRejected()) {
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
    if (prompt && takes(prompt, example)) continue;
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

  const answers: Record<string, { id: string; canonical: string; aliases: string[]; tier?: string }[]> = {};
  for (const i of shown) {
    answers[i.promptId] ??= activeAnswers(prompts.get(i.promptId) ?? { answers: [] })
      .map((a) => ({ id: a.id, canonical: a.canonical, aliases: a.aliases.map((x) => x.text), tier: a.tier }))
      .sort((a, b) => a.canonical.localeCompare(b.canonical));
  }

  // what those players got accepted on the same prompt afterwards
  const accepted = (await getStore().runSubmissions([...new Set(shown.flatMap((i) => i.runIds))])).filter((s) => s.answerId !== null);
  const withSubmitted = shown.map(({ runIds, ...item }) => {
    const runs = new Set(runIds);
    const texts = new Map<string, number>();
    for (const s of accepted) if (s.promptId === item.promptId && runs.has(s.runId)) texts.set(s.rawText, (texts.get(s.rawText) ?? 0) + 1);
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
