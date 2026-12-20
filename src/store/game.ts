"use client";

import { create } from "zustand";
import type { TierName } from "@/lib/types";
import { nextStreak, type Streak } from "@/lib/streak";

export { liveStreak, nextStreak, type Streak } from "@/lib/streak";

export type Phase = "idle" | "loading" | "preview" | "answering" | "feedback" | "done" | "error";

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
  previewEndsAt: number; // server ms
  deadline: number; // server ms
}

export interface Feedback {
  valid: boolean;
  answer?: string;
  tier?: TierName;
  points?: number;
  timeout?: boolean;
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
    rarestFound: { answer: string; percent: number }[];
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
  | { status?: undefined; valid: boolean; reason?: string; answer?: string; tier?: TierName; points?: number; done: boolean };

const GRACE_MS = 1_500;
const FEEDBACK_MS = 2_000;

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
  submitting: boolean;
  suggestion: Suggestion | null;
  serverNow: () => number;
  start: () => Promise<void>;
  resume: (date: string, version: number) => Promise<boolean>;
  loadPrompt: (i: number) => Promise<void>;
  beginAnswering: () => void;
  submit: (text: string) => Promise<void>;
  dismissSuggestion: () => void;
  timeUp: () => void;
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

const INVALID_TEXT: Record<string, string> = {
  no_match: "Not on the list. Try another.",
  already_used: "You already used that one this run.",
  too_short: "Too short.",
  too_early: "Hold on, the timer hasn't started.",
};

export const useGame = create<GameState>((set, get) => ({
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
  submitting: false,
  suggestion: null,

  serverNow: () => Date.now() + get().clockOffset,

  reset: () => set({ phase: "idle", run: null, prompt: null, feedback: null, results: [], summary: null, error: null, invalidMsg: null, suggestion: null }),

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
      if (st.finished || st.nextIndex === -1) {
        await get().advance();
      } else {
        await get().loadPrompt(st.nextIndex);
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
    set({ phase: "loading", invalidMsg: null, rejected: null, feedback: null, suggestion: null });
    try {
      const t0 = Date.now();
      const p = await api<PromptInfo & { serverNow: number; status: string; result: (Feedback & { status: string }) | null }>(`/api/run/${run.runId}/prompt/${i}`, run);
      const t1 = Date.now();
      if (get().run?.runId !== run.runId) return; // quit while loading
      const clockOffset = p.serverNow - (t0 + t1) / 2;
      set({ clockOffset, prompt: { index: p.index, text: p.text, category: p.category, previewEndsAt: p.previewEndsAt, deadline: p.deadline } });
      if (p.status === "answered" || p.status === "timeout") {
        // resumed onto a prompt that is already done (or that ran out while away)
        const r = p.result;
        set((s) => ({ results: [...s.results, { valid: p.status === "answered", answer: r?.answer ?? undefined, tier: r?.tier ?? undefined, points: r?.points ?? 0, timeout: p.status === "timeout" }] }));
        await get().advance();
        return;
      }
      const now = Date.now() + clockOffset;
      set({ phase: now < p.previewEndsAt ? "preview" : "answering" });
    } catch (e) {
      if (get().run?.runId !== run.runId) return;
      replaced(e, run);
      set({ phase: "error", error: (e as Error).message });
    }
  },

  beginAnswering: () => {
    if (get().phase === "preview") set({ phase: "answering" });
  },

  submit: async (text) => {
    const { run, prompt, phase, submitting } = get();
    const typed = text.trim();
    if (!run || !prompt || phase !== "answering" || submitting || !typed) return;
    set({ submitting: true });
    const here = () => get().run?.runId === run.runId && get().prompt?.index === prompt.index;
    try {
      const r = await api<AnswerReply>(`/api/run/${run.runId}/answer`, run, { method: "POST", body: JSON.stringify({ index: prompt.index, text }) });
      // quit, or out of time, while it was on its way
      if (!here() || get().phase !== "answering") return;
      if (r.status === "suggest") {
        set({ suggestion: { text: typed, options: r.options }, invalidMsg: null, rejected: null });
      } else if (r.valid) {
        const fb: Feedback = { valid: true, answer: r.answer, tier: r.tier, points: r.points };
        set((s) => ({ phase: "feedback", feedback: fb, results: [...s.results, fb], invalidMsg: null, rejected: null, suggestion: null }));
        setTimeout(() => get().run?.runId === run.runId && get().advance(), FEEDBACK_MS);
      } else if (r.reason === "time_up") {
        get().timeUp();
      } else {
        set((s) => ({ shake: s.shake + 1, invalidMsg: INVALID_TEXT[r.reason ?? ""] ?? "Not accepted.", rejected: r.reason === "too_early" ? null : typed, suggestion: null }));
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
    }
  },

  dismissSuggestion: () => set({ suggestion: null }),

  timeUp: () => {
    const { phase, prompt, run } = get();
    if (phase !== "answering" || !prompt) return;
    const fb: Feedback = { valid: false, timeout: true, points: 0 };
    set((s) => ({ phase: "feedback", feedback: fb, results: [...s.results, fb], invalidMsg: null, rejected: null, suggestion: null }));
    // The server only releases the next prompt once this one's deadline + grace has passed.
    const wait = Math.max(FEEDBACK_MS, prompt.deadline + GRACE_MS + 300 - get().serverNow());
    setTimeout(() => get().run?.runId === run?.runId && get().advance(), wait);
  },

  advance: async () => {
    const { run, prompt } = get();
    if (!run) return;
    const next = (prompt?.index ?? -1) + 1;
    if (prompt && next < run.promptCount) {
      await get().loadPrompt(next);
      return;
    }
    set({ phase: "loading" });
    try {
      const summary: FinishSummary = { ...(await api<FinishSummary>(`/api/run/${run.runId}/finish`, run, { method: "POST" })), token: run.token };
      if (summary.counted || !localStorage.getItem(resultKey(summary.date))) localStorage.setItem(resultKey(summary.date), JSON.stringify(summary));
      // only a finished counted run: a practice run after quitting doesn't earn the dive back
      if (summary.counted) bumpStreak(summary.puzzleNumber);
      set({ summary, phase: "done" });
    } catch (e) {
      if ((e as Error).message === "run_not_complete" && !prompt) {
        // resumed with no prompt loaded: fetch state again
        const st = await api<{ nextIndex: number }>(`/api/run/${run.runId}`, run);
        if (st.nextIndex >= 0) return get().loadPrompt(st.nextIndex);
      }
      replaced(e, run);
      set({ phase: "error", error: (e as Error).message });
    }
  },
}));
