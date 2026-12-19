"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { liveStreak, readStreak, resultKey, useGame, type FinishSummary, type Streak } from "@/store/game";
import { CountdownRing } from "./CountdownRing";
import { DepthGauge } from "./DepthGauge";
import { DoneHome, type PublicStats } from "./DoneHome";
import { NoDive } from "./NoDive";
import { QuitDialog } from "./QuitDialog";
import { ResultsSummary } from "./ResultsSummary";
import { RevealPanel } from "./RevealPanel";
import { announce } from "./tiers/announce";
import { NotAccepted } from "./tiers/NotAccepted";
import { TierGraphic } from "./tiers/TierGraphic";

interface Today {
  /** The current dive's id; null before the first publish. */
  date: string | null;
  published: boolean;
  version: number;
  puzzleNumber: number | null;
  previous: number | null;
}

const ERRORS: Record<string, string> = {
  rate_limited: "Too many tries from this network. Wait a minute and try again.",
  no_dive: "No dive yet. Check back soon.",
  dive_replaced: "This dive was replaced. Start the new one.",
  run_not_found: "That run expired. Start a new one.",
};

export function GameShell() {
  const g = useGame();
  const [today, setToday] = useState<Today | null>(null);
  const [streak, setStreak] = useState<Streak | null>(null);
  const [runs, setRuns] = useState<PublicStats | null>(null);
  const [played, setPlayed] = useState<FinishSummary | null>(null);
  const [text, setText] = useState("");
  const [quitting, setQuitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    fetch("/api/stats/public")
      .then((r) => (r.ok ? r.json() : null))
      .then(setRuns)
      .catch(() => {});
  }, []);

  // Home screen data + resume after refresh
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const t = (await fetch("/api/daily/today").then((r) => r.json())) as Today;
      if (cancelled) return;
      setToday(t);
      setStreak(readStreak());
      if (!t.date) return;
      const saved = localStorage.getItem(resultKey(t.date));
      // a result from a version that was replaced doesn't count as having played today
      const result = saved ? (JSON.parse(saved) as FinishSummary) : null;
      if (result && (result.version ?? 1) === t.version) setPlayed(result);
      else await useGame.getState().resume(t.date, t.version);
    })().catch(() => setToday(null));
    return () => {
      cancelled = true;
    };
  }, []);

  // preview -> answering when the server's preview window ends
  useEffect(() => {
    if (g.phase !== "preview" || !g.prompt) return;
    const ms = g.prompt.previewEndsAt - g.serverNow();
    const t = setTimeout(() => useGame.getState().beginAnswering(), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [g.phase, g.prompt, g.serverNow]);

  // answering -> time's up at the server deadline
  useEffect(() => {
    if (g.phase !== "answering" || !g.prompt) return;
    const ms = g.prompt.deadline - g.serverNow();
    const t = setTimeout(() => useGame.getState().timeUp(), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [g.phase, g.prompt, g.serverNow]);

  // keep focus (and the mobile keyboard) on the one input for the whole run
  useEffect(() => {
    if (["preview", "answering", "feedback", "loading"].includes(g.phase) && g.run) inputRef.current?.focus();
    if (g.phase === "preview") setText("");
  }, [g.phase, g.prompt?.index, g.run]);

  // restart the shake animation without remounting the input (keeps the keyboard open)
  useEffect(() => {
    const el = formRef.current;
    if (!g.shake || !el) return;
    el.classList.remove("shake");
    void el.offsetWidth;
    el.classList.add("shake");
  }, [g.shake]);

  useEffect(() => {
    if (g.phase === "done" && g.summary) {
      setStreak(readStreak());
      if (!played || g.summary.counted) setPlayed(g.summary);
    }
  }, [g.phase, g.summary, played]);

  // a run that ends behind the quit dialog takes it along
  useEffect(() => {
    if (g.phase === "done" || g.phase === "error" || g.phase === "idle") setQuitting(false);
  }, [g.phase]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (g.phase !== "answering") return;
    void g.submit(text);
  }

  const inRun = g.run && ["loading", "preview", "answering", "feedback"].includes(g.phase);

  if (g.phase === "error") {
    return (
      <div className="flex flex-col items-center gap-5 py-16 text-center">
        <p className="text-lg">{ERRORS[g.error ?? ""] ?? "Something went wrong."}</p>
        {/* a reload picks up the new version */}
        <button onClick={() => (g.error === "dive_replaced" ? window.location.reload() : g.reset())} className="chunk bg-gold px-5 py-2.5 font-medium text-navy">
          {g.error === "dive_replaced" ? "Go to the new dive" : "Back"}
        </button>
      </div>
    );
  }


  // a streak is over once a whole dive has gone by
  const shown = streak && { ...streak, current: today?.puzzleNumber ? liveStreak(streak, today.puzzleNumber) : streak.current };

  if (g.phase === "done" && g.summary) {
    // a counted run lands on the finished screen; a practice run shows what it scored
    if (g.summary.counted) return <DoneHome played={g.summary} streak={shown} onPractice={() => g.start()} />;
    return <ResultsSummary summary={g.summary} onReplay={() => g.start()} />;
  }

  if (inRun && g.run) {
    const p = g.prompt;
    const fb = g.feedback;
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 text-sm font-medium tabular-nums text-muted">
            <span>
              Prompt {(p?.index ?? 0) + 1} of {g.run.promptCount}
            </span>
            <span>
              <span className="label mr-1">Score</span>
              {g.results.reduce((s, r) => s + (r.points ?? 0), 0)} pts
            </span>
          </div>
          <div className="flex items-center justify-between">
            <DepthGauge count={g.run.promptCount} results={g.results} current={p?.index ?? 0} />
            <button type="button" onClick={() => setQuitting(true)} className="text-sm text-link underline underline-offset-4">
              Quit
            </button>
          </div>
        </div>
        {quitting && (
          <QuitDialog
            counted={g.run.counted}
            onStay={() => {
              setQuitting(false);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
            onQuit={() => {
              setQuitting(false);
              void g.quit();
            }}
          />
        )}

        <div key={p?.index} className="relative min-h-60 paper main-card p-6">
          {p && (
            <>
              <div className="mb-3 flex items-start justify-between gap-4">
                <span className="label text-muted">{p.category}</span>
                {g.phase === "preview" && <CountdownRing start={p.previewEndsAt - 3000} end={p.previewEndsAt} serverNow={g.serverNow} label="ready" />}
                {g.phase === "answering" && <CountdownRing start={p.previewEndsAt} end={p.deadline} serverNow={g.serverNow} />}
              </div>
              <h2 className="text-2xl font-medium leading-snug text-heading">{p.text}</h2>
              <p className="mt-2 text-sm text-muted">
                {g.phase === "preview" && "Think of the rarest answer you can…"}
                {g.phase === "answering" && "Rarer correct answers score more."}
              </p>
            </>
          )}
          {g.phase === "feedback" && fb && (
            <div className="absolute -inset-0.5 z-10">
              <TierGraphic key={p?.index} timeout={fb.timeout} tier={fb.tier} answer={fb.answer} points={fb.points} />
            </div>
          )}
        </div>
        <p className="sr-only" role="status">
          {g.phase === "feedback" && fb ? announce(fb) : ""}
        </p>

        <form onSubmit={onSubmit} ref={formRef}>
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            readOnly={g.phase !== "answering"}
            placeholder={g.phase === "answering" ? "Type an answer, press Enter" : g.phase === "preview" ? "Get ready…" : ""}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="send"
            maxLength={80}
            aria-label="Your answer"
            className={`field w-full px-4 py-3.5 text-lg font-semibold placeholder:text-muted ${
              g.phase === "answering" ? "" : "text-muted"
            }`}
          />
        </form>
        <div className="flex min-h-16 flex-col gap-2">
          {g.phase === "answering" && g.rejected && <NotAccepted key={g.shake} text={g.rejected} />}
          {g.phase === "feedback" && g.run.counted && p?.index === g.run.promptCount - 1 && <p className="text-center text-sm font-semibold">Finish to see how you rank today</p>}
          <p className="text-center text-sm text-error" aria-live="polite">
            {g.invalidMsg}
          </p>
        </div>
      </div>
    );
  }

  if (today && !today.published) return <NoDive />;

  if (played) return <DoneHome played={played} streak={shown} onPractice={() => g.start()} />;

  // Home
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col items-center gap-5 pt-6 text-center">
        <p className="label text-muted">{today ? `Dive #${today.puzzleNumber}` : "…"}</p>
        <h1 className="text-4xl font-medium leading-tight text-heading">
          Rarest right answer wins.
        </h1>
        <p className="max-w-xs text-muted">Name something that fits each prompt in 25 seconds. The rarer the answer, the more it&apos;s worth.</p>
        {shown && shown.current > 0 && (
          <p className="rounded-full bg-tint/10 px-3 py-1 text-sm font-semibold">
            🔥 {shown.current}-dive streak <span className="text-muted">· best {shown.best}</span>
          </p>
        )}
        <div className="flex w-full flex-col items-center gap-2">
          <button
            onClick={() => g.start()}
            disabled={!today || g.phase === "loading"}
            className="chunk w-full bg-gold px-6 py-4 text-xl font-medium text-navy disabled:opacity-50"
          >
            {g.phase === "loading" ? "Diving…" : "Start the dive"}
          </button>
          <p className="text-sm font-semibold">Finish the dive to keep your streak</p>
          {runs?.total != null && (
            <p className="text-sm text-muted">
              {runs.total.toLocaleString("en-US")} {runs.total === 1 ? "dive" : "dives"} played
            </p>
          )}
        </div>
        <Link href="/how-to-play" className="text-sm text-link underline underline-offset-4">
          How to play
        </Link>
      </section>
      {today?.previous != null && <RevealPanel dive={today.previous} />}
    </div>
  );
}
