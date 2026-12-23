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

/** A "did you mean" offer for something typed with a typo. */
export interface Suggestion {
  text: string;
  /** Closest first. */
  options: { id: string; answer: string }[];
}

type AnswerReply =
  | { status: "suggest"; options: Suggestion["options"] }
  | { status?: undefined; valid: boolean; reason?: string; answer?: string; tier?: TierName; points?: number; done: boolean; rare?: RareNote };


/** Local storage keys: the server is the source of truth, this only lets a refresh resume. */
export const runKey = (date: string) => `wd_run_${date}`; // `date` is the dive's id
export const resultKey = (date: string) => `wd_result_${date}`;
const STREAK_KEY = "wd_streak";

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

/** Drops the saved run of a replaced dive, so a reload doesn't bring it back. */
function replaced(e: unknown, run: RunInfo): boolean {
  if ((e as Error).message !== "dive_replaced") return false;
  localStorage.removeItem(runKey(run.date));
  return true;
}

interface GameState {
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
  timeUp: () => void;
  /** The button on a result card: the next prompt, or after the last, the results. */
  advance: () => Promise<void>;
  reset: () => void;
  /** The Quit button, once confirmed. */
  quit: () => Promise<void>;
}

async function api<T>(url: string, run: RunInfo | null, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(run ? { "x-run-token": run.token } : {}), ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `http_${res.status}`);
  return data as T;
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
  advancing: false,
  suggestion: null,

  serverNow: () => Date.now() + get().clockOffset,

  reset: () => {
    ending = null;
    set({ phase: "idle", run: null, prompt: null, feedback: null, results: [], summary: null, error: null, invalidMsg: null, suggestion: null, advancing: false });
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
      localStorage.removeItem(runKey(date));
      if ((e as Error).message === "dive_replaced") set({ phase: "error", error: "dive_replaced", run: null });
      else set({ phase: "idle", run: null });
      return false;
    }
  },

  loadPrompt: async (i) => {
    const { run } = get();
    if (!run) return;
    set({ phase: "loading", invalidMsg: null, rejected: null, noMatches: 0, tried: [], feedback: null, suggestion: null });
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
        const fb: Feedback = { valid: p.status === "answered", answer: r?.answer ?? undefined, tier: r?.tier ?? undefined, points: r?.points ?? 0, timeout: p.status === "timeout" };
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
    const { run, prompt, phase, submitting } = get();
    const typed = text.trim();
    if (!run || !prompt || phase !== "answering" || submitting) return;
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
      if (r.status === "suggest") {
        set({ suggestion: { text: typed, options: r.options }, invalidMsg: null, rejected: null });
      } else if (r.valid) {
        const fb: Feedback = { valid: true, answer: r.answer, tier: r.tier, points: r.points, ...(r.rare ? { rare: r.rare } : {}) };
        set((s) => ({ phase: "feedback", feedback: fb, results: [...s.results, fb], invalidMsg: null, rejected: null, suggestion: null }));
        finishIfLast(prompt.index);
      } else if (r.reason === "time_up") {
        set({ submitting: false });
        get().timeUp();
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
      if (!here()) return;
      set((s) => ({ shake: s.shake + 1, rejected: null, invalidMsg: (e as Error).message === "rate_limited" ? "Slow down a little." : "Network hiccup, try again." }));
    } finally {
      set({ submitting: false });
      // the deadline passed while this was on its way, and the answer didn't count
      if (here() && get().serverNow() >= prompt.deadline) get().timeUp();
    }
  },

  dismissSuggestion: (edit) => set(edit ? { suggestion: null, invalidMsg: EDIT_TEXT } : { suggestion: null }),

  timeUp: () => {
    const { phase, prompt, submitting } = get();
    // an answer sent in time may still count: its reply decides what the card shows
    if (phase !== "answering" || !prompt || submitting) return;
    const fb: Feedback = { valid: false, timeout: true, points: 0 };
    set((s) => ({ phase: "feedback", feedback: fb, results: [...s.results, fb], invalidMsg: null, rejected: null, suggestion: null }));
    finishIfLast(prompt.index);
  },

  advance: async () => {
    const { run, prompt, feedback, advancing } = get();
    if (!run || !prompt || advancing) return;
    set({ advancing: true });
    try {
      const next = prompt.index + 1;
      if (next < run.promptCount) {
        // the server only moves past a timed-out prompt once its grace period is over too
        const wait = feedback?.timeout ? prompt.deadline + GRACE_MS + 300 - get().serverNow() : 0;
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
