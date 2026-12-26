"use client";

import { BEAT_EVENT, BEAT_PARAM, beatKey, parseBeat, savedBeat } from "@/lib/beat";
import { rareText } from "@/lib/rareLine";
import { countedAs } from "@/lib/countedAs";
import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { enterTakes, inThisTab, liveStreak, onLastCard, readStreak, resultKey, useGame, type Feedback, type FinishSummary, type Streak, type Suggestion } from "@/store/game";
import { categoryLabel } from "@/lib/categoryLabel";
import { categoryColor } from "@/lib/categoryColor";
import { BetaBanner } from "./BetaBanner";
import { CountdownRing } from "./CountdownRing";
import { AnswerSheet, DepthGauge } from "./DepthGauge";
import { DoneHome, type PublicStats } from "./DoneHome";
import { NoDive } from "./NoDive";
import { CoffeeRing, GradingKey, MarginDoodle, PencilIcon, PlayMascot, ScorePill, TriedChips, WritingLines } from "./PlayBits";
import { QuitDialog } from "./QuitDialog";
import { Wave } from "./pool";
import { ResultsSummary } from "./ResultsSummary";
import { RevealPanel } from "./RevealPanel";
import { TitleScreen } from "./TitleScreen";
import { useTierTheme } from "./theme/TierThemeProvider";
import { isReportCard, styleOf } from "@/lib/tierThemes";
import { announce } from "./tiers/announce";
import { NotAccepted } from "./tiers/NotAccepted";
import { TierGraphic } from "./tiers/TierGraphic";
import { depthBefore } from "@/lib/dive";
import { overallTier } from "@/lib/reportCard";
import { hush, sound, unlock } from "@/lib/sound";
import { SoundButton } from "./SoundButton";
import { useGameSounds } from "./useGameSounds";

interface Today {
  /** The current dive's id; null before the first publish. */
  date: string | null;
  published: boolean;
  version: number;
  puzzleNumber: number | null;
  /** The most a run of the current dive can score. */
  maxScore?: number | null;
  /** The admin's "Remind me" switch. */
  reminders?: boolean;
  /** The admin's "Roasts" switch. */
  roasts?: boolean;
  previous: number | null;
  /** When the next dive is scheduled for, ms UTC. */
  nextAt: number | null;
}

const ERRORS: Record<string, string> = {
  rate_limited: "Too many tries. Wait a minute and try again.",
  resume_failed: "Couldn't load your run. Check your connection. Your answers are saved.",
  no_dive: "No dive yet. Check back soon.",
  dive_replaced: "This dive was replaced. Start the new one.",
  run_not_found: "That run expired. Start a new one.",
};

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The lines along the bottom of a graded card: what the typed text counted as, then how rare it was. */
function cardNote(fb: Feedback): string[] | undefined {
  const lines = [fb.typed && fb.answer ? countedAs(fb.typed, fb.answer) : null, fb.rare ? rareText(fb.rare, fb.answer) : null].filter((l): l is string => !!l);
  return lines.length ? lines : undefined;
}

/** The one input, kept mounted for the whole run so a press on Next can bring the phone keyboard back. */
function AnswerInput({ inputRef, value, onChange, open, locked, hidden, school, onFocusChange }: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (v: string) => void;
  open: boolean;
  /** An answer, or at time's up the box's text, is on its way: it can't change, and the keyboard stays up. */
  locked: boolean;
  /** Behind a result card. */
  hidden: boolean;
  /** The Report Card's cream field. */
  school: boolean;
  /** Whether the box has focus, so a phone can fit the screen above its keyboard. */
  onFocusChange: (focused: boolean) => void;
}) {
  return (
    <div className="relative">
      <input
        ref={inputRef}
        autoFocus
        value={value}
        onChange={(e) => !locked && onChange(e.target.value)}
        readOnly={locked}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
        // a held-down Enter must not run on into the suggestion, then submit it
        onKeyDown={(e) => e.key === "Enter" && e.repeat && e.preventDefault()}
        tabIndex={hidden ? -1 : undefined}
        placeholder={school ? "Your answer" : "Type your answer"}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        maxLength={80}
        aria-label="Your answer"
        className={`field w-full py-4 pl-5 pr-16 text-lg font-semibold placeholder:text-muted ${school ? "rc-field" : "!rounded-full"}`}
      />
      {/* pressing it must not take focus from the input, or the phone keyboard closes */}
      <button
        type="submit"
        aria-label="Submit answer"
        disabled={!open || locked}
        tabIndex={hidden ? -1 : undefined}
        onMouseDown={(e) => e.preventDefault()}
        className={`absolute right-2 flex h-11 w-11 items-center justify-center rounded-full border-2 border-navy bg-gold disabled:opacity-40 ${school ? "bottom-[7px]" : "top-1/2 -translate-y-1/2"}`}
      >
        {school ? (
          <PencilIcon />
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f1f3a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 12h15M13 5l7 7-7 7" />
          </svg>
        )}
      </button>
    </div>
  );
}

/** The offer for something the server wasn't sure of. Tapping a name submits it. */
function DidYouMean({ suggestion, onPick, onEdit }: { suggestion: Suggestion; onPick: (answer: string) => void; onEdit: () => void }) {
  const { options } = suggestion;
  const one = options.length === 1;
  // a press must not take focus from the input, or the phone keyboard closes
  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div className="dym paper flex flex-col items-center gap-2 px-3 py-3 text-center" role="group" aria-label="Did you mean">
      <p className="font-semibold" role="status">
        {one ? `Did you mean ${options[0].answer}?` : "Did you mean one of these?"}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {options.map((o, i) => (
          <button key={o.id} type="button" onMouseDown={keep} onClick={() => onPick(o.answer)} className={`chunk min-h-11 px-4 py-2 text-sm ${i === 0 ? "bg-gold" : "bg-cream"} text-navy`}>
            {one ? "Yes" : o.answer}
          </button>
        ))}
        <button type="button" onMouseDown={keep} onClick={onEdit} className="chunk min-h-11 bg-cream px-4 py-2 text-sm text-navy">
          No, edit
        </button>
      </div>
    </div>
  );
}

/** The finished screen as the home page shows it. */
const INVITED_KEY = "wd:invited";

/**
 * /?r=CODE: tells the server (which decides whether it counts), takes the code out of the address
 * and says whether to show the invited line. Any failure just means no line.
 */
function useInvite(): boolean {
  const [invited, setInvited] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("r");
    if (code === null) {
      setInvited(sessionStorage.getItem(INVITED_KEY) === "1");
      return;
    }
    url.searchParams.delete("r");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    fetch("/api/referral/open", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) })
      .then((r) => (r.ok ? (r.json() as Promise<{ invited?: boolean }>) : null))
      .then((r) => {
        if (!r?.invited) return;
        sessionStorage.setItem(INVITED_KEY, "1");
        setInvited(true);
      })
      .catch(() => {});
  }, []);
  return invited;
}

/**
 * /?beat=DIVE-SCORE from a friend's share: kept in localStorage by dive number when it is for the
 * current dive and a valid score, and taken out of the address. Only text on this device.
 */
function useBeat(today: Today | null): number | null {
  const [raw] = useState(() => (typeof window === "undefined" ? null : new URL(window.location.href).searchParams.get(BEAT_PARAM)));
  const [score, setScore] = useState<number | null>(null);
  useEffect(() => {
    if (raw === null) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(BEAT_PARAM);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [raw]);
  useEffect(() => {
    if (!today?.puzzleNumber || !today.maxScore) return;
    const beat = parseBeat(raw, today.puzzleNumber, today.maxScore);
    try {
      if (beat) {
        localStorage.setItem(beatKey(beat.dive), String(beat.score));
        window.dispatchEvent(new Event(BEAT_EVENT));
      }
    } catch {}
    setScore(savedBeat(today.puzzleNumber, today.maxScore));
  }, [raw, today]);
  return score;
}

function InvitedLine() {
  return <p className="text-center text-sm font-semibold text-[#fff8e7]">A friend invited you to Bruin Dive.</p>;
}

function DoneScreen(props: React.ComponentProps<typeof DoneHome>) {
  return (
    <div className="flex flex-col gap-3">
      <BetaBanner />
      <DoneHome {...props} />
    </div>
  );
}

/**
 * On a phone while the answer box has focus: the part of the page the keyboard leaves visible (its
 * top and height in px), so the play screen can fill exactly that. Null otherwise.
 */
function useTypingViewport(typing: boolean) {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!typing || !v || !window.matchMedia("(pointer: coarse)").matches) {
      setArea(null);
      return;
    }
    const update = () => setArea({ top: v.offsetTop, height: v.height });
    update();
    v.addEventListener("resize", update);
    v.addEventListener("scroll", update);
    return () => {
      v.removeEventListener("resize", update);
      v.removeEventListener("scroll", update);
    };
  }, [typing]);
  return area;
}

/** A copy of the graded card as it was when Next sent its request, sliding off (`.card-leave`). */
interface Leaving {
  id: number;
  html: string;
  top: number;
  left: number;
  width: number;
  height: number;
  /** "See results": the play screen is gone, so the copy goes over the page instead. */
  toDone: boolean;
}

/** How long a leaving card may stay if its animation never reports its end. */
const LEAVE_FALLBACK_MS = 450;

/**
 * The leaving card. Only a picture: no focus, no clicks, nothing announced, and its parts show their
 * last frame (see `.card-leave`), so the stamp, count-up and vibration don't happen again.
 */
function LeavingCard({ leaving, onDone, style }: { leaving: Leaving; onDone: () => void; style: React.CSSProperties }) {
  return (
    <div
      aria-hidden
      inert
      className="card-leave"
      style={style}
      onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}
      dangerouslySetInnerHTML={{ __html: leaving.html }}
    />
  );
}

export function GameShell() {
  const g = useGame();
  const theme = useTierTheme();
  const [today, setToday] = useState<Today | null>(null);
  /** /api/daily/today failed; bumping `tries` asks again. */
  const [todayFailed, setTodayFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [streak, setStreak] = useState<Streak | null>(null);
  const [runs, setRuns] = useState<PublicStats | null>(null);
  const [played, setPlayed] = useState<FinishSummary | null>(null);
  const [text, setText] = useState("");
  const [quitting, setQuitting] = useState(false);
  const [typing, setTyping] = useState(false);
  const typingArea = useTypingViewport(typing && g.phase !== "feedback");
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  /** The card (`runId:index`) that has landed: until then the Report Card holds back its score. */
  const [landedAt, setLandedAt] = useState<string | null>(null);
  // /?start=1 (How to play's button) starts a run once the page knows there's nothing to resume
  const [wantStart] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("start"));

  /** Only once: coming back from an error must not start another run. */
  const startNow = useRef(wantStart);

  const invited = useInvite();
  const friend = useBeat(today);
  const landSound = useGameSounds(g, isReportCard(theme));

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
      const res = await fetch("/api/daily/today");
      if (!res.ok) throw new Error(`http_${res.status}`);
      const t = (await res.json()) as Today;
      if (cancelled) return;
      setTodayFailed(false);
      setToday(t);
      setStreak(readStreak());
      if (wantStart) window.history.replaceState(null, "", "/");
      if (!t.date) return;
      const saved = localStorage.getItem(resultKey(t.date));
      // a result from a version that was replaced doesn't count as having played this dive
      const result = saved ? (JSON.parse(saved) as FinishSummary) : null;
      const current = !!result && (result.version ?? 1) === t.version;
      if (current) setPlayed(result);
      // a run left on its last result card opens there again, and so does a practice run on a reload
      const resumed = !current || onLastCard(t.date) || inThisTab(t.date) ? await useGame.getState().resume(t.date, t.version) : false;
      // after a finished counted run this is a practice run, as the finished page's button starts
      if (cancelled) return;
      const start = startNow.current && !resumed && t.published && ["idle", "done"].includes(useGame.getState().phase);
      startNow.current = false;
      if (start) await useGame.getState().start();
    })().catch(() => {
      if (cancelled) return;
      setToday(null);
      setTodayFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [wantStart, tries]);

  // answering -> time's up at the server deadline
  useEffect(() => {
    if (g.phase !== "answering" || !g.prompt) return;
    const ms = g.prompt.deadline - g.serverNow();
    // what the box shows right now, including a word the phone keyboard is still composing
    const t = setTimeout(() => useGame.getState().timeUp(inputRef.current?.value ?? ""), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [g.phase, g.prompt, g.serverNow]);

  // the input has focus while a prompt is open, the Next button once its result is up
  useEffect(() => {
    if (g.phase === "answering" && g.run) inputRef.current?.focus();
    if (g.phase === "feedback") nextRef.current?.focus();
  }, [g.phase, g.prompt?.index, g.run]);

  // a turned-down answer with time left: the box opens again, and focus stays so a phone keeps its keyboard
  useEffect(() => {
    if (g.phase === "answering" && !g.submitting && !g.closing) inputRef.current?.focus();
  }, [g.submitting, g.closing, g.phase]);

  // a new run starts with an empty box; Next empties it itself, so what's typed while the next
  // prompt loads stays
  useEffect(() => setText(""), [g.run]);

  // The moment a result card's request goes out (Next, or after a timeout's wait), copy the card
  // as it is, before this render blanks it. Subscribed to the store so it runs in the same tick.
  useEffect(
    () =>
      useGame.subscribe((s, prev) => {
        if (prev.phase !== "feedback" || (s.phase !== "loading" && s.phase !== "done")) return;
        const el = cardRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const copy: Leaving = { id: Date.now(), html: el.outerHTML, top: r.top, left: r.left, width: r.width, height: r.height, toDone: s.phase === "done" };
        // in the same frame as the blank sheet, even when sent from a timer rather than the press
        flushSync(() => setLeaving(copy));
      }),
    [],
  );

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), LEAVE_FALLBACK_MS);
    return () => clearTimeout(t);
  }, [leaving]);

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
    if (g.phase !== "answering" || g.closing) return;
    // while a suggestion is up, Enter takes a lone one once it has been up a moment; with several it does nothing
    if (g.suggestion) {
      const name = enterTakes(g.suggestion);
      if (name) pick(name);
    } else void g.submit(text);
  }

  /** Submits an offered name, as typed by the player; the box shows it meanwhile. */
  function pick(answer: string) {
    flushSync(() => setText(answer));
    g.dismissSuggestion();
    inputRef.current?.focus();
    void g.submit(answer);
  }

  function editSuggestion() {
    g.dismissSuggestion(true);
    inputRef.current?.focus();
  }

  /** A changed input is a new answer, so an offer made for the old one goes. */
  function type(value: string) {
    if (g.closing || g.submitting) return;
    setText(value);
    if (g.suggestion) g.dismissSuggestion();
  }

  /** Start, Play again and practice: inside the press, so a phone lets the sound start. */
  function startDive() {
    unlock();
    sound.start();
    void g.start();
  }

  function next() {
    hush();
    if (g.run && g.prompt?.index === g.run.promptCount - 1) {
      const total = g.results.reduce((s, r) => s + (r.points ?? 0), 0);
      sound.finish(overallTier(total, g.run.maxScore));
    } else sound.paper();
    setText("");
    void g.advance();
    // inside the press itself, or a phone won't raise its keyboard
    inputRef.current?.focus();
  }

  /** Leaves an error: loads the page's data again, which goes back to an unfinished run if there is one. */
  function retry() {
    // Start stays off until that's known, or it would begin a practice run over the counted one
    setToday(null);
    setTodayFailed(false);
    setTries((n) => n + 1);
    g.reset();
  }

  const inRun = g.run && ["loading", "answering", "feedback"].includes(g.phase);
  const rc = isReportCard(theme);

  if (g.phase === "error") {
    return (
      <div className="flex flex-col items-center gap-5 py-16 text-center">
        <p className="text-lg">{ERRORS[g.error ?? ""] ?? "Something went wrong."}</p>
        {/* a reload picks up the new version */}
        <button onClick={() => (g.error === "dive_replaced" ? window.location.reload() : retry())} className="chunk bg-gold px-5 py-2.5 font-medium text-navy">
          {g.error === "dive_replaced" ? "Go to the new dive" : g.error === "resume_failed" ? "Try again" : "Back"}
        </button>
      </div>
    );
  }


  // a streak is over once a whole dive has gone by
  const shown = streak && { ...streak, current: today?.puzzleNumber ? liveStreak(streak, today.puzzleNumber) : streak.current };

  if (g.phase === "done" && g.summary) {
    return (
      <>
        <div className="results-enter">
          {/* a counted run lands on the finished screen; a practice run shows what it scored */}
          {g.summary.counted ? (
            <DoneScreen nextAt={today?.nextAt} reminders={!!today?.reminders} roasts={!!today?.roasts} played={g.summary} streak={shown} onPractice={startDive} />
          ) : (
            <ResultsSummary summary={g.summary} onReplay={startDive} onBack={played?.counted ? g.reset : undefined} nextAt={today?.nextAt} />
          )}
        </div>
        {leaving?.toDone &&
          createPortal(
            // the card's own look comes from rules under these
            <div className={`pool ${rc ? "rc-play" : ""}`}>
              <LeavingCard
                key={leaving.id}
                leaving={leaving}
                onDone={() => setLeaving(null)}
                style={{ position: "fixed", top: leaving.top, left: leaving.left, width: leaving.width, height: leaving.height }}
              />
            </div>,
            document.body,
          )}
      </>
    );
  }

  if (inRun && g.run) {
    const p = g.prompt;
    const fb = g.feedback;
    // between Next and the new prompt: a blank sheet, never the old prompt
    const blank = g.phase === "loading";
    const answering = g.phase === "answering";
    // the counter and diver move on to the next prompt as soon as Next is pressed
    const moving = g.advancing && (g.phase === "feedback" || blank);
    const at = p ? (moving && p.index + 1 < g.run.promptCount ? p.index + 1 : p.index) : 0;
    const questionOf = `Question ${at + 1} of ${g.run.promptCount}`;
    const score = g.results.reduce((s, r) => s + (r.points ?? 0), 0);
    const accent = p ? categoryColor(p.category) : undefined;
    // The bear's depth is the run's score: before this answer, and after it.
    const depth = p ? depthBefore(g.results, p.index) : 0;
    const after = depth + (fb?.points ?? 0);
    // Under the Report Card the score pill and the answer sheet wait for the bear to land, so the
    // grade isn't given away early; Next, a tap or reduced motion lands it at once.
    const holding = rc && g.phase === "feedback" && !!fb && !!p && !fb.restored && !g.advancing && landedAt !== `${g.run.runId}:${p.index}` && !reducedMotion();
    const shownScore = holding ? depth : score;
    const sheet = g.results.map((r) => styleOf(theme, r.timeout || !r.tier ? null : r.tier).color);
    return (
      <div className={`pool play relative -mt-3 flex flex-col gap-4 ${rc ? "rc-play" : ""} ${typingArea ? "typing" : ""}`} style={typingArea ? { top: typingArea.top, height: typingArea.height } : undefined}>
        {rc && <CoffeeRing />}
        <div className="relative flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 text-sm font-semibold tabular-nums text-muted">
            <span className="flex items-center gap-2">
              {rc ? (
                // the dive; the card itself says which question
                <span className="pq-dive">
                  {g.run.counted ? (
                    <>
                      Dive <b>#{g.run.puzzleNumber}</b>
                    </>
                  ) : (
                    "Practice dive"
                  )}
                </span>
              ) : (
                <>
                  <span>
                    Prompt {at + 1} of {g.run.promptCount}
                  </span>
                  {!g.run.counted && <span className="rounded-full border-2 border-navy bg-cream px-2 text-xs font-bold leading-5 text-navy">Practice</span>}
                </>
              )}
            </span>
            {rc ? (
              <ScorePill score={shownScore} />
            ) : (
              <span>
                <span className="label mr-1">Score</span>
                {score} pts
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {rc ? (
              <AnswerSheet count={g.run.promptCount} colors={holding && p ? sheet.slice(0, p.index) : sheet} current={at} />
            ) : (
              <DepthGauge count={g.run.promptCount} done={g.results.length} current={at} />
            )}
            {/* after the last prompt the run is over: nothing left to quit */}
            {/* the header's speaker is under the keyboard's play screen; this one shows only then */}
            <SoundButton small />
            {!(g.phase === "feedback" && p?.index === g.run.promptCount - 1) && (
              // a 44px tap area around the small link
              <button type="button" onClick={() => setQuitting(true)} className="relative text-sm text-link underline underline-offset-4 before:absolute before:-inset-x-2 before:-inset-y-3 before:content-['']">
                Quit
              </button>
            )}
          </div>
        </div>
        {quitting && (
          <QuitDialog
            counted={g.run.counted}
            onStay={() => {
              setQuitting(false);
              setTimeout(() => (g.phase === "feedback" ? nextRef : inputRef).current?.focus(), 0);
            }}
            onQuit={() => {
              setQuitting(false);
              void g.quit();
            }}
          />
        )}

        {/*
          One height for the prompt, the blank sheet and the result card that covers it (with the
          keyboard up, `.play.typing` lets it shrink to its prompt). The leaving copy sits on top.
        */}
        <div className="card-stack relative">
          <div ref={cardRef} key={p?.index} className={`play-card paper relative min-h-72 ${rc ? "rc-sheet" : "pool-card"}`}>
            {!rc && (
              <div className="absolute inset-0 overflow-hidden rounded-[14px]">
                <Wave />
              </div>
            )}
            {rc && (
              <>
                {/* the category's colour along the top edge, inside the outline */}
                {p && !blank && <span aria-hidden className="q-enter absolute inset-x-0 top-0 h-1.5 rounded-t-[14px]" style={{ background: accent }} />}
                <MarginDoodle />
              </>
            )}
            {p && (
              // On the blank sheet the last prompt is kept, unseen and unread, only to hold the
              // sheet's size; the new one mounts fresh and settles in.
              <div key={blank ? "blank" : "prompt"} className={blank ? "invisible" : "q-enter"} aria-hidden={blank || undefined}>
                {rc ? (
                  // a quiz sheet: the dive number and category top-left, the timer floated top-right (a long
                  // category stops with an ellipsis before it, the prompt wraps around it), the key bottom-right
                  <div className="relative flow-root px-4 pb-3 pt-4 sm:px-5">
                    {/* the timer's room is kept when it's gone, so the prompt wraps the same */}
                    <div className="float-right ml-3">{answering ? <CountdownRing end={p.deadline} serverNow={g.serverNow} school accent={accent} /> : <div className="h-13 w-13 sm:h-16 sm:w-16" />}</div>
                    {/* room for the question number, which is drawn over it (below) */}
                    <p aria-hidden className="pq-title invisible">{questionOf}</p>
                    <p className="mt-1 flex items-center gap-1.5 overflow-hidden text-[12px] font-bold uppercase leading-4 tracking-[0.06em] text-muted">
                      <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: accent }} />
                      <span className="truncate">{categoryLabel(p.category)}</span>
                    </p>
                    <h2 className="play-prompt mt-2 font-medium leading-snug text-heading">{p.text}</h2>
                    <div className="play-sub relative mt-1 flex min-h-12 items-end justify-end">
                      <WritingLines />
                      {answering && <GradingKey />}
                    </div>
                  </div>
                ) : (
                  <div className="relative p-5 pb-9">
                    <div className="mb-3 flex h-22 items-start justify-between gap-4">
                      <span className="rounded-full bg-tint/10 px-3 py-0.5 text-sm font-bold">{categoryLabel(p.category)}</span>
                      {answering && <CountdownRing end={p.deadline} serverNow={g.serverNow} />}
                    </div>
                    <h2 className="play-prompt font-medium leading-snug text-heading">{p.text}</h2>
                    <p className={`play-sub mt-2 text-sm text-muted ${answering ? "" : "invisible"}`}>Rarer correct answers score more.</p>
                  </div>
                )}
              </div>
            )}
            {rc && p && (
              // The question number, outside the prompt that waits for the server: on Next the
              // blank sheet shows the new number at once, and it stays put when the prompt arrives.
              // Kept clear of the timer's room on the right.
              <p className="pq-title pq-number absolute left-4 top-4 sm:left-5">{questionOf}</p>
            )}
            {g.phase === "feedback" && fb && (
              <div className="absolute -inset-0.5 z-10">
                <TierGraphic
                  key={p?.index}
                  timeout={fb.timeout}
                  tier={fb.tier}
                  answer={fb.answer}
                  points={fb.points}
                  prompt={p?.text}
                  note={cardNote(fb)}
                  depth={depth}
                  max={g.run.maxScore}
                  landed={!!fb.restored}
                  onLand={(early) => {
                    landSound(early);
                    if (p && g.run) setLandedAt(`${g.run.runId}:${p.index}`);
                  }}
                />
              </div>
            )}
          </div>
          {leaving && !leaving.toDone && (
            <LeavingCard key={leaving.id} leaving={leaving} onDone={() => setLeaving(null)} style={{ position: "absolute", top: 0, left: 0, width: leaving.width, height: leaving.height }} />
          )}
        </div>
        <p className="sr-only" role="status">
          {/* at once, with the depth the bear is going to */}
          {g.phase === "feedback" && fb ? [rc ? `${announce(fb, theme)}, ${after} feet deep.` : announce(fb, theme), ...(cardNote(fb) ?? [])].join(" ") : ""}
        </p>

        {g.phase === "feedback" && (
          <div className="flex flex-col gap-2">
            {/* Report Card shows no rank */}
            {g.run.counted && p?.index === g.run.promptCount - 1 && <p className="text-center text-sm font-semibold">{rc ? "Your dive is in." : "Your dive is in. See how you rank."}</p>}
            <button
              ref={nextRef}
              autoFocus
              type="button"
              onClick={next}
              // a held-down Enter from the answer must not skip its result
              onKeyDown={(e) => e.repeat && e.preventDefault()}
              disabled={g.advancing}
              className="chunk w-full bg-gold px-6 py-4 text-xl font-medium text-navy disabled:opacity-60"
            >
              {/* after a timeout the server needs a moment before it moves on */}
              {g.advancing ? "One sec…" : p && p.index === g.run.promptCount - 1 ? "See results" : "Next"}
            </button>
          </div>
        )}

        <div className={g.phase === "feedback" ? "sr-only" : "play-bottom flex flex-col gap-2"}>
          <form onSubmit={onSubmit} ref={formRef} className="play-form">
            <AnswerInput inputRef={inputRef} value={text} onChange={type} open={g.phase === "answering"} locked={g.closing || g.submitting} hidden={g.phase === "feedback"} school={rc} onFocusChange={setTyping} />
          </form>
          {g.phase !== "feedback" && (
            <>
              {rc ? (
                g.suggestion && <p className="play-help text-center text-xs text-[#fff8e7]/70">Tap the one you meant.</p>
              ) : (
                g.suggestion && <p className="text-center text-sm text-muted">Tap the one you meant.</p>
              )}
              <div className={`play-msgs flex flex-col gap-1 ${rc ? "" : "min-h-18"}`}>
                {g.phase === "answering" && g.suggestion && <DidYouMean suggestion={g.suggestion} onPick={pick} onEdit={editSuggestion} />}
                <p className="text-center text-sm font-bold text-error" aria-live="polite">
                  {g.invalidMsg}
                </p>
                {g.phase === "answering" && g.rejected && (
                  <div className="play-nope">
                    <NotAccepted key={g.shake} />
                  </div>
                )}
                {/* with the keyboard up the foot row is hidden, so the guesses show here */}
                {rc && g.phase === "answering" && g.tried.length > 0 && (
                  <div className="play-tried-kb">
                    <TriedChips tried={g.tried} />
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {rc && (
          <div className="play-foot flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 pt-1">{g.phase === "answering" && <TriedChips tried={g.tried} />}</div>
            {/* the answer card has its own bear: this one keeps its room, unseen */}
            <span className={`contents ${g.phase === "feedback" ? "invisible" : ""}`}>
              <PlayMascot deadline={g.phase === "answering" && p ? p.deadline : null} serverNow={g.serverNow} correct={g.phase === "feedback" && !!fb?.valid && !fb.timeout} />
            </span>
          </div>
        )}
      </div>
    );
  }

  if (today && !today.published)
    return (
      <>
        <BetaBanner />
        <NoDive nextAt={today.nextAt} />
      </>
    );

  if (played) return <DoneScreen nextAt={today?.nextAt} reminders={!!today?.reminders} roasts={!!today?.roasts} played={played} streak={shown} onPractice={startDive} />;

  if (todayFailed && !today)
    return (
      <div className="pool -mt-4 flex flex-col gap-6">
        <BetaBanner />
        <div className="flex flex-col items-center gap-5 py-16 text-center" role="alert">
          <p className="text-lg">Couldn&apos;t load the dive. Check your connection.</p>
          <button type="button" onClick={() => setTries((n) => n + 1)} className="chunk bg-gold px-5 py-2.5 font-medium text-navy">
            Try again
          </button>
        </div>
      </div>
    );

  // Home
  return (
    <div className="pool -mt-4 flex flex-col gap-6">
      <BetaBanner />
      {invited && <InvitedLine />}
      <TitleScreen
        dive={today?.puzzleNumber ?? null}
        nextAt={today?.nextAt}
        streak={shown?.current ?? 0}
        played={runs?.total ?? null}
        loading={g.phase === "loading"}
        disabled={!today || g.phase === "loading"}
        friend={friend}
        onStart={startDive}
      />
      {today?.previous != null && <RevealPanel dive={today.previous} />}
    </div>
  );
}
