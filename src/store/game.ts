"use client";

import { create } from "zustand";
import type { TierName } from "@/lib/types";
import type { RareNote } from "@/lib/rareLine";
import { nextStreak, type Streak } from "@/lib/streak";
import { GRACE_MS } from "@/lib/time";

export { liveStreak, nextStreak, type Streak } from "@/lib/streak";

export type Phase = "idle" | "loading" | "answering" | "feedback" | "done" | "error";

export interface RunInfo {
  runId: string;
  token: string;
  date: string;
  puzzleNumber: number;
  version?: number;
  promptCount: number;
  maxScore: number;
  counted: boolean;
}

export interface PromptInfo {
  index: number;
  text: string;
  category: string;
  deadline: number; // server ms
}

export interface Feedback {
  valid: boolean;
  answer?: string;
  tier?: TierName;
  points?: number;
  timeout?: boolean;
  /** How rare the answer was on this dive; only in the reply to the answer, so a refresh drops it. */
  rare?: RareNote;
  /** What was in the box at time's up, when the server counted it as another name (`answer`). Reply only. */
  typed?: string;
  /** The server has closed this prompt, so the next one needn't wait out the grace period. */
  closed?: boolean;
  /** Brought back by a reload, not just answered: its card shows landed, without diving again. */
  restored?: boolean;
}

export interface FinishSummary {
  runId: string;
  date: string;
  puzzleNumber: number;
  version?: number;
  counted: boolean;
  totalScore: number;
  maxScore: number;
  share: string;
  /** Run token, kept with the result so a report can be sent later. */
  token?: string;
  slots: {
    prompt: string;
    category: string;
    answer: string | null;
    /** The last turned-down input on a missed prompt; results saved before this don't have it. */
    typed?: string | null;
    tier: TierName | null;
    points: number;
    /** `tier` is missing from results saved before it was sent. */
    rarestFound: { answer: string; percent: number; tier?: TierName }[];
  }[];
}

/** A "did you mean" offer for something the server wasn't sure of. Tapping one submits it. */
export interface Suggestion {
  text: string;
  /** Closest first. */
  options: { id: string; answer: string }[];
  /** When it was shown (`Date.now()`), so Enter right after it can be ignored (`PICK_ENTER_MS`). */
  at: number;
}

/** Enter takes a lone "Did you mean" only after this long, so a fast double Enter can't pick a name nobody read. */
export const PICK_ENTER_MS = 500;

/** What Enter submits while "Did you mean" is up: its only name, once up `PICK_ENTER_MS`; with several, nothing. */
export function enterTakes(s: Suggestion, now = Date.now()): string | null {
  return s.options.length === 1 && now - s.at >= PICK_ENTER_MS ? s.options[0].answer : null;
}

type AnswerReply =
  | { status: "suggest"; options: Suggestion["options"] }
  | { status?: undefined; valid: boolean; reason?: string; answer?: string; tier?: TierName; points?: number; done: boolean; rare?: RareNote; typed?: string };

/** Each try of the time's up submit gives up after this; the second only starts inside the grace period. */
export const FINAL_TRY_MS = 900;


/** Local storage keys: the server is the source of truth, this only lets a refresh resume. */
export const runKey = (date: string) => `wd_run_${date}`; // `date` is the dive's id
export const resultKey = (date: string) => `wd_result_${date}`;
const STREAK_KEY = "wd_streak";
/** Session storage: the run started in this tab, so a reload goes back to it even if it's practice. */
const TAB_KEY = "wd_tab_run";
/** The server's word that a prompt is closed. On the last one an accepted answer ends the run. */
const CLOSED = ["already_done", "run_finished"];
/** The saved run can't be played any more. Anything else (no connection, a server error) may pass. */
const RUN_GONE = ["run_not_found", "bad_token", "run_quit", "dive_replaced"];
/** How long to wait before asking again about an answer the server is still saving. */
const SAVING_MS = 300;

export function readStreak(): Streak {
  try {
    const s = { last: null, current: 0, best: 0, ...JSON.parse(localStorage.getItem(STREAK_KEY) ?? "{}") };
    // saved when streaks followed days: the saved result for that date knows its dive number
    if (typeof s.last === "string") s.last = JSON.parse(localStorage.getItem(resultKey(s.last)) ?? "null")?.puzzleNumber ?? null;
    return s;
  } catch {
    return { last: null, current: 0, best: 0 };
  }
}

function bumpStreak(dive: number) {
  localStorage.setItem(STREAK_KEY, JSON.stringify(nextStreak(readStreak(), dive)));
}

/**
 * Marks the saved run as sitting on its last result card, so a reload shows the card again rather
 * than the finished screen. Cleared by "See results".
 */
function markLastCard(run: RunInfo, on: boolean) {
  const saved = JSON.parse(localStorage.getItem(runKey(run.date)) ?? "null") as (RunInfo & { lastCard?: boolean }) | null;
  if (saved?.runId === run.runId) localStorage.setItem(runKey(run.date), JSON.stringify({ ...saved, lastCard: on }));
}

export function onLastCard(date: string): boolean {
  return !!JSON.parse(localStorage.getItem(runKey(date)) ?? "null")?.lastCard;
}

/** Whether the saved run was started in this tab and is still being played: a reload, not a new visit. */
export function inThisTab(date: string): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(runKey(date)) ?? "null") as (RunInfo & { lastCard?: boolean }) | null;
    return !!saved && saved.lastCard === undefined && sessionStorage.getItem(TAB_KEY) === saved.runId;
  } catch {
    return false;
  }
}

/** Drops the saved run of a replaced dive, so a reload doesn't bring it back. */
function replaced(e: unknown, run: RunInfo): boolean {
  if ((e as Error).message !== "dive_replaced") return false;
  localStorage.removeItem(runKey(run.date));
  return true;
}

export interface GameState {
  phase: Phase;
  run: RunInfo | null;
  prompt: PromptInfo | null;
  clockOffset: number; // serverNow - Date.now()
  feedback: Feedback | null;
  results: Feedback[];
  summary: FinishSummary | null;
  error: string | null;
  invalidMsg: string | null;
  shake: number;
  /** The last answer the list turned down, for the struck-through graphic. */
  rejected: string | null;
  /** "Not on the list" replies on the open prompt. */
  noMatches: number;
  /** What the open prompt has turned down so far, oldest first, each once. */
  tried: string[];
  submitting: boolean;
  /**
   * The timer reached 0: the box is locked and its text, `closingText`, goes to the server once
   * (after any submit still on its way). Ends with the prompt's card.
   */
  closing: boolean;
  closingText: string;
  /** Next has been pressed and the following screen isn't up yet. */
  advancing: boolean;
  suggestion: Suggestion | null;
  serverNow: () => number;
  start: () => Promise<void>;
  resume: (date: string, version: number) => Promise<boolean>;
  loadPrompt: (i: number) => Promise<void>;
  submit: (text: string) => Promise<void>;
  /** Closes a "did you mean" offer; `edit` is the "No, edit" button, which says what to do next. */
  dismissSuggestion: (edit?: boolean) => void;
  /** At 0: `text` is what the box shows right then. */
  timeUp: (text?: string) => void;
  /** The button on a result card: the next prompt, or after the last, the results. */
  advance: () => Promise<void>;
  reset: () => void;
  /** The Quit button, once confirmed. */
  quit: () => Promise<void>;
}

async function api<T>(url: string, run: RunInfo | null, options?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const { timeoutMs, ...init } = options ?? {};
  const abort = new AbortController();
  const timer = timeoutMs ? setTimeout(() => abort.abort(new Error("timed_out")), timeoutMs) : undefined;
  try {
    const res = await fetch(url, {
      ...(timeoutMs ? { signal: abort.signal } : {}),
      ...init,
      headers: { "content-type": "application/json", ...(run ? { "x-run-token": run.token } : {}), ...(init.headers ?? {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data as { error?: string }).error ?? `http_${res.status}`);
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export const EMPTY_TEXT = "Type an answer first.";
export const EDIT_TEXT = "Keep typing, or try another answer.";
/** A second "not on the list" on the same prompt, worded differently so it reads as a new reply. */
export const NO_MATCH_AGAIN = "Still not on the list. Try another.";

const INVALID_TEXT: Record<string, string> = {
  no_match: "Not on the list. Try another.",
  already_used: "You already used that one this run.",
  too_short: "Too short.",
};

export const useGame = create<GameState>((set, get) => {
  /** The finishing of the run now ending, so it's only done once. */
  let ending: { runId: string; done: Promise<void> } | null = null;

  /** Saves the result and streak of a run whose last prompt has just been scored. */
  async function record(run: RunInfo) {
    // keepalive: a tab closed right now still gets the request out
    const post = () => api<FinishSummary>(`/api/run/${run.runId}/finish`, run, { method: "POST", keepalive: true });
    const summary: FinishSummary = {
      ...(await post().catch(async (e: Error) => {
        if (e.message !== "run_not_complete") throw e;
        // this clock ran a little ahead of the server's
        await new Promise((done) => setTimeout(done, GRACE_MS + 300));
        return post();
      })),
      token: run.token,
    };
    if (summary.counted || !localStorage.getItem(resultKey(summary.date))) localStorage.setItem(resultKey(summary.date), JSON.stringify(summary));
    // only a finished counted run: a practice run after quitting doesn't earn the dive back
    if (summary.counted) bumpStreak(summary.puzzleNumber);
    markLastCard(run, true);
    if (get().run?.runId === run.runId) set({ summary });
  }

  function complete(run: RunInfo): Promise<void> {
    if (ending?.runId !== run.runId) {
      const done = record(run).catch((e) => {
        ending = null; // "See results" tries again
        throw e;
      });
      ending = { runId: run.runId, done };
    }
    return ending.done;
  }

  /** The time's up card for the open prompt. `closed`: the server has said so. */
  function showTimeUp(index: number, closed = false) {
    const { phase, prompt } = get();
    if (phase !== "answering" || prompt?.index !== index) return;
    const fb: Feedback = { valid: false, timeout: true, points: 0, ...(closed ? { closed } : {}) };
    set((s) => ({ phase: "feedback", feedback: fb, results: [...s.results, fb], invalidMsg: null, rejected: null, suggestion: null, closing: false }));
    finishIfLast(index);
  }

  function showAnswer(index: number, r: Extract<AnswerReply, { valid: boolean }>) {
    const fb: Feedback = { valid: true, answer: r.answer, tier: r.tier, points: r.points, closed: true, ...(r.rare ? { rare: r.rare } : {}), ...(r.typed ? { typed: r.typed } : {}) };
    set((s) => ({ phase: "feedback", feedback: fb, results: [...s.results, fb], invalidMsg: null, rejected: null, suggestion: null, closing: false }));
    finishIfLast(index);
  }

  /**
   * Sends what was in the box at 0, once, and shows the card the server decides on. One retry if it
   * fails or is slow, only while the grace period lasts; after that, or with an empty box, time's up.
   */
  async function closePrompt() {
    const { run, prompt, closingText } = get();
    if (!run || !prompt) return;
    const here = () => get().run?.runId === run.runId && get().prompt?.index === prompt.index && get().phase === "answering";
    const text = closingText.trim();
    if (!text) return showTimeUp(prompt.index);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0 && get().serverNow() >= prompt.deadline + GRACE_MS) break;
      try {
        const r = await api<AnswerReply>(`/api/run/${run.runId}/answer`, run, { method: "POST", body: JSON.stringify({ index: prompt.index, text: closingText, final: true }), timeoutMs: FINAL_TRY_MS });
        if (!here()) return;
        if (r.status !== "suggest" && r.valid) return showAnswer(prompt.index, r);
        return showTimeUp(prompt.index, r.status !== "suggest" && r.done);
      } catch (e) {
        if (replaced(e, run)) return set({ phase: "error", error: "dive_replaced", closing: false });
        if (!here()) return;
        // the first try got in after all (or a submit just before 0 did): show what the server has
        if (CLOSED.includes((e as Error).message)) break;
      }
    }
    // no reply either way: an answer may still have counted
    if (!(await showSaved(prompt.index)) && here()) showTimeUp(prompt.index);
  }

  /**
   * Shows the card the server holds for a closed prompt. False if there's none to show. At time's
   * up the first submit may still be being saved, so an open prompt is asked about again until its
   * grace period ends, when the server closes it.
   */
  async function showSaved(index: number): Promise<boolean> {
    const { run, prompt } = get();
    if (!run || !prompt) return false;
    try {
      for (;;) {
        const p = await api<{ status: string; result: (Feedback & { status: string }) | null }>(`/api/run/${run.runId}/prompt/${index}`, run, { timeoutMs: 3_000 });
        if (get().run?.runId !== run.runId || get().phase !== "answering" || get().prompt?.index !== index) return false;
        if (p.status === "answered" && p.result) {
          const r = p.result;
          showAnswer(index, { valid: true, answer: r.answer ?? undefined, tier: r.tier ?? undefined, points: r.points ?? 0, done: true });
          return true;
        }
        if (p.status === "timeout") {
          showTimeUp(index, true);
          return true;
        }
        if (!get().closing || get().serverNow() > prompt.deadline + GRACE_MS + 2 * SAVING_MS) return false;
        await new Promise((done) => setTimeout(done, SAVING_MS));
      }
    } catch {
      return false;
    }
  }

  /** Call when a prompt has just been scored or timed out. */
  function finishIfLast(index: number) {
    const { run } = get();
    if (run && index === run.promptCount - 1) complete(run).catch(() => {});
  }

  return {
  phase: "idle",
  run: null,
  prompt: null,
  clockOffset: 0,
  feedback: null,
  results: [],
  summary: null,
  error: null,
  invalidMsg: null,
  shake: 0,
  rejected: null,
  noMatches: 0,
  tried: [],
  submitting: false,
  closing: false,
  closingText: "",
  advancing: false,
  suggestion: null,

  serverNow: () => Date.now() + get().clockOffset,

  reset: () => {
    ending = null;
    set({ phase: "idle", run: null, prompt: null, feedback: null, results: [], summary: null, error: null, invalidMsg: null, suggestion: null, advancing: false, closing: false });
  },

  quit: async () => {
    const { run } = get();
    if (!run) return;
    try {
      await api(`/api/run/${run.runId}/quit`, run, { method: "POST" });
    } catch (e) {
      set({ invalidMsg: "Couldn't quit. Try again." });
      if (!replaced(e, run)) return;
    }
    localStorage.removeItem(runKey(run.date));
    get().reset();
  },

  start: async () => {
    ending = null;
    set({ phase: "loading", error: null, results: [], summary: null, feedback: null });
    try {
      const run = await api<RunInfo>("/api/run/start", null, { method: "POST" });
      localStorage.setItem(runKey(run.date), JSON.stringify(run));
      try {
        sessionStorage.setItem(TAB_KEY, run.runId);
      } catch {}
      set({ run });
      await get().loadPrompt(0);
    } catch (e) {
      set({ phase: "error", error: (e as Error).message });
    }
  },

  resume: async (date, version) => {
    const raw = localStorage.getItem(runKey(date));
    if (!raw) return false;
    try {
      const run = JSON.parse(raw) as RunInfo;
      const st = await api<{ finished: boolean; nextIndex: number; slots: { status: string; result: Feedback & { status: string } | null }[] }>(`/api/run/${run.runId}`, run);
      const results: Feedback[] = st.slots
        .filter((s) => s.result)
        .map((s) => ({ valid: s.status === "answered", answer: s.result?.answer ?? undefined, tier: s.result?.tier ?? undefined, points: s.result?.points ?? 0, timeout: s.status === "timeout" }));
      // finished on a version that has since been replaced: nothing to resume
      if (st.finished && (run.version ?? 1) !== version) {
        localStorage.removeItem(runKey(date));
        return false;
      }
      set({ run, results, phase: "loading" });
      const next = st.nextIndex;
      if (st.finished) {
        // its last card, where "See results" is
        await get().loadPrompt(st.slots.length - 1);
      } else if (next === 0 || st.slots[next]?.status === "open") {
        await get().loadPrompt(next);
      } else {
        // between prompts: back to the last result card, so only Next starts the next clock
        await get().loadPrompt(next - 1);
      }
      return true;
    } catch (e) {
      const code = (e as Error).message;
      // a bad connection must not cost the player their run: it stays saved, to try again
      if (!(e instanceof SyntaxError) && !RUN_GONE.includes(code)) {
        set({ phase: "error", error: "resume_failed", run: null });
        return true;
      }
      localStorage.removeItem(runKey(date));
      if (code === "dive_replaced") set({ phase: "error", error: "dive_replaced", run: null });
      else set({ phase: "idle", run: null });
      return false;
    }
  },

  loadPrompt: async (i) => {
    const { run } = get();
    if (!run) return;
    set({ phase: "loading", invalidMsg: null, rejected: null, noMatches: 0, tried: [], feedback: null, suggestion: null, closing: false, closingText: "" });
    try {
      const t0 = Date.now();
      const p = await api<PromptInfo & { serverNow: number; status: string; result: (Feedback & { status: string }) | null }>(`/api/run/${run.runId}/prompt/${i}`, run);
      const t1 = Date.now();
      if (get().run?.runId !== run.runId) return; // quit while loading
      const clockOffset = p.serverNow - (t0 + t1) / 2;
      set({ clockOffset, prompt: { index: p.index, text: p.text, category: p.category, deadline: p.deadline } });
      if (p.status === "answered" || p.status === "timeout") {
        // resumed onto a prompt that is already done (or that ran out while away): show its card
        const r = p.result;
        const fb: Feedback = { valid: p.status === "answered", answer: r?.answer ?? undefined, tier: r?.tier ?? undefined, points: r?.points ?? 0, timeout: p.status === "timeout", restored: true };
        set((s) => ({ phase: "feedback", feedback: fb, results: s.results.length > p.index ? s.results : [...s.results, fb] }));
        finishIfLast(p.index);
        return;
      }
      set({ phase: "answering" });
    } catch (e) {
      if (get().run?.runId !== run.runId) return;
      replaced(e, run);
      set({ phase: "error", error: (e as Error).message });
    }
  },

  submit: async (text) => {
    const { run, prompt, phase, submitting, closing } = get();
    const typed = text.trim();
    // after 0 the box is locked: only the time's up submit goes
    if (!run || !prompt || phase !== "answering" || submitting || closing) return;
    if (!typed) {
      set((s) => ({ shake: s.shake + 1, invalidMsg: EMPTY_TEXT, rejected: null }));
      return;
    }
    set({ submitting: true });
    const here = () => get().run?.runId === run.runId && get().prompt?.index === prompt.index;
    try {
      const r = await api<AnswerReply>(`/api/run/${run.runId}/answer`, run, { method: "POST", body: JSON.stringify({ index: prompt.index, text }) });
      // quit, or out of time, while it was on its way
      if (!here() || get().phase !== "answering") return;
      if (r.status !== "suggest" && r.valid) {
        // it counts, even if the timer reached 0 meanwhile
        set({ closing: false });
        showAnswer(prompt.index, r);
        return;
      }
      // the timer reached 0 meanwhile: the time's up submit decides now
      if (get().closing) return;
      if (r.status === "suggest") {
        set({ suggestion: { text: typed, options: r.options, at: Date.now() }, invalidMsg: null, rejected: null });
      } else if (r.reason === "time_up") {
        showTimeUp(prompt.index, true);
      } else {
        const again = r.reason === "no_match" && get().noMatches > 0;
        set((s) => ({
          shake: s.shake + 1,
          invalidMsg: again ? NO_MATCH_AGAIN : (INVALID_TEXT[r.reason ?? ""] ?? "Not accepted."),
          rejected: typed,
          tried: s.tried.some((t) => t.toLowerCase() === typed.toLowerCase()) ? s.tried : [...s.tried, typed],
          noMatches: s.noMatches + (r.reason === "no_match" ? 1 : 0),
          suggestion: null,
        }));
      }
    } catch (e) {
      if (replaced(e, run)) {
        set({ phase: "error", error: "dive_replaced" });
        return;
      }
      if (!here() || get().closing) return;
      // it was accepted earlier and only the reply was lost: show it, rather than refuse it until 0
      if (CLOSED.includes((e as Error).message) && ((await showSaved(prompt.index)) || !here() || get().closing)) return;
      set((s) => ({ shake: s.shake + 1, rejected: null, invalidMsg: (e as Error).message === "rate_limited" ? "Slow down a little." : "Network hiccup, try again." }));
    } finally {
      set({ submitting: false });
      // the timer reached 0 while this was on its way and it didn't count: now the box's text goes
      if (here() && get().phase === "answering" && get().closing) void closePrompt();
      else if (here() && get().phase === "answering" && get().serverNow() >= prompt.deadline) get().timeUp(text);
    }
  },

  dismissSuggestion: (edit) => set(edit ? { suggestion: null, invalidMsg: EDIT_TEXT } : { suggestion: null }),

  timeUp: (text = "") => {
    const { phase, prompt, submitting, closing } = get();
    if (phase !== "answering" || !prompt || closing) return;
    // locked from here; typing after 0 never reaches the server
    set({ closing: true, closingText: text, suggestion: null, invalidMsg: null });
    // an answer sent in time may still count: its reply goes first (see submit)
    if (!submitting) void closePrompt();
  },

  advance: async () => {
    const { run, prompt, feedback, advancing } = get();
    if (!run || !prompt || advancing) return;
    set({ advancing: true });
    try {
      const next = prompt.index + 1;
      if (next < run.promptCount) {
        // the server only moves past a timed-out prompt once its grace period is over too
        const wait = feedback?.timeout && !feedback.closed ? prompt.deadline + GRACE_MS + 300 - get().serverNow() : 0;
        if (wait > 0) await new Promise((done) => setTimeout(done, wait));
        if (get().run?.runId === run.runId) await get().loadPrompt(next);
        return;
      }
      // the run is already finished; this only shows it
      await complete(run);
      if (get().run?.runId !== run.runId) return;
      markLastCard(run, false);
      ending = null;
      set({ phase: "done" });
    } catch (e) {
      replaced(e, run);
      set({ phase: "error", error: (e as Error).message });
    } finally {
      set({ advancing: false });
    }
  },
  };
});
