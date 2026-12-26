"use client";

import Link from "next/link";
import { DiveTab, Icon, Wave, WAVE_PATH } from "./pool";
import { useEffect, useState } from "react";
import type { FinishSummary, Streak } from "@/store/game";
import { FullDiveBadge } from "./FullDiveBadge";
import { RankLine, useRank } from "./RankLine";
import { RateDive } from "./RateDive";
import { Countdown } from "./Countdown";
import { cardColor, InviteCard, InviteRow } from "./referral/InviteCard";
import { refreshReferral, useReferral } from "./referral/useReferral";
import type { MyReferral } from "@/lib/referrals";
import { FriendResult, shareOf, useDetails, YourAnswers } from "./ResultsSummary";
import { tierLine } from "./ScoreSquares";
import { RESULTS } from "./theme/parts";
import { ReportRows } from "./theme/ReportRows";
import { Roast, ShareRun, useRoast } from "./theme/Roast";
import { aStreak, Tomorrow } from "./Tomorrow";
import { countShareTap } from "@/lib/shareTap";
import { useTierTheme } from "./theme/TierThemeProvider";
import { isReportCard } from "@/lib/tierThemes";
import { googleReminderLink, REMINDER } from "@/lib/reminder";

const clock = (h: number, m: number) => `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;

/**
 * "Remind me": a nightly event in the player's own calendar. iPhone and desktop get the .ics file;
 * Android gets Google Calendar. The Google link is also a small second choice, because in-app
 * browsers (Instagram and the like) often won't open .ics files.
 */
function RemindMe() {
  const [android, setAndroid] = useState(false);
  const [google, setGoogle] = useState<string | null>(null);
  useEffect(() => {
    setAndroid(/Android/i.test(navigator.userAgent));
    setGoogle(googleReminderLink(Date.now(), window.location.origin));
  }, []);
  const primary = android && google ? google : "/api/reminder";
  return (
    <div className="remind-me flex flex-col items-center gap-1">
      <a href={primary} {...(android ? { target: "_blank", rel: "noopener" } : {})} className="chunk bg-cream px-5 py-2 font-semibold text-navy">
        Remind me
      </a>
      <p className="text-xs text-muted">
        {clock(REMINDER.hour, REMINDER.minute)} Pacific, every night for {REMINDER.nights} nights
        {!android && google && (
          <>
            {" · "}
            <a href={google} target="_blank" rel="noopener" className="whitespace-nowrap text-link underline underline-offset-2">
              Google Calendar
            </a>
          </>
        )}
      </p>
    </div>
  );
}

/** Under Share result: when the next dive is up, what it does for the streak, and the reminder. */
function ComeBack({ dive, streak, nextAt, reminders }: { dive: number; streak: number; nextAt?: number | null; reminders: boolean }) {
  return (
    <div className="come-back flex flex-col items-center gap-2">
      <p className="text-sm text-muted" aria-live="off">
        {nextAt ? <Countdown at={nextAt} /> : "Next dive coming soon"}
      </p>
      {streak > 0 && (
        <p className="streak-next text-sm font-semibold text-heading">
          Play Dive #{dive + 1} to make it {aStreak(streak + 1)}
        </p>
      )}
      {reminders && <RemindMe />}
    </div>
  );
}

export interface PublicStats {
  total: number | null;
  /** Finished runs on the current dive. */
  dive: number | null;
}

export interface MyStats {
  dives: number;
  average: number | null;
}

export { tierLine };

const format = (n: number) => n.toLocaleString("en-US");

const flame = (
  <Icon className="text-[#ff8a5b]">
    <path fill="currentColor" d="M13 2c0 4 6 6 6 12a7 7 0 0 1-14 0c0-2.500 1-4.500 2.500-6 0 2 1 3 2 3.500C9 8 10 4 13 2Z" />
  </Icon>
);
const goggles = (
  <Icon>
    <rect x="2" y="7.500" width="9" height="9" rx="4" />
    <rect x="13" y="7.500" width="9" height="9" rx="4" />
    <path d="M11 11h2M2 11 1 9M22 11l1-2" />
  </Icon>
);
const wave = <Icon>{WAVE_PATH}</Icon>;

function Tile({ icon, label, value, under, className = "" }: { icon: React.ReactNode; label: string; value: string; under?: string; className?: string }) {
  return (
    <div className={`paper stat-tile flex min-w-0 flex-1 flex-col items-center justify-center px-1 py-2 text-center ${className}`}>
      {icon}
      <p className="text-xs text-muted">{label}</p>
      <p className="font-display text-xl font-medium tabular-nums">{value}</p>
      {under && <p className="text-xs text-muted">{under}</p>}
    </div>
  );
}

/** Your score and the dive's average on one track, from 0 to the most there is. */
function AverageBar({ score, average, max }: { score: number; average: number; max: number }) {
  const at = (n: number) => Math.min(100, Math.max(0, (n / max) * 100));
  const marker = "absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-navy";
  // each label has its own line, so close scores don't collide; shifted to stay inside the card
  const label = (n: number, text: string) => (
    <p className="relative whitespace-nowrap text-left text-sm tabular-nums" style={{ left: `${at(n)}%`, width: "max-content", transform: `translateX(-${at(n)}%)` }}>
      {text}
    </p>
  );
  return (
    <div className="w-full px-2">
      <div className="relative my-2 h-1.5 rounded-full bg-navy/25" aria-hidden>
        <span className={`${marker} bg-white`} style={{ left: `${at(average)}%` }} />
        <span className={`${marker} bg-navy`} style={{ left: `${at(score)}%` }} />
      </div>
      {label(score, `You ${format(score)}`)}
      <div className="text-muted">{label(average, `Avg ${format(average)}`)}</div>
    </div>
  );
}

/** Classic's answers, opened in place. A report card has them in its rows. */
function SeeAnswers({ played }: { played: FinishSummary }) {
  const [open, setOpen] = useState(false);
  const details = useDetails(played.runId, open ? played.token : undefined);
  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="chunk w-full bg-cream px-6 py-2.5 font-semibold text-navy">
        {open ? "Hide answers" : "See answers"}
      </button>
      {open && <YourAnswers summary={played} details={details} />}
    </>
  );
}

/** The screen once the current dive is finished. All it shows comes in as props. */
export function DoneView({
  played,
  streak,
  mine,
  runs,
  betterThan = null,
  referral = null,
  onColor = () => {},
  nextAt,
  reminders = false,
  roasts = false,
  copy,
  onShare,
  onPractice,
}: {
  played: FinishSummary;
  /** The admin's "Remind me" switch. */
  reminders?: boolean;
  /** The admin's "Roasts" switch. */
  roasts?: boolean;
  streak: Streak | null;
  mine: MyStats | null;
  runs: PublicStats | null;
  betterThan?: number | null;
  nextAt?: number | null;
  copy: "idle" | "copied" | "failed";
  onShare: () => void;
  onPractice: () => void;
  /** Loaded after the page shows; null hides the invite card. */
  referral?: MyReferral | null;
  onColor?: (id: string) => void;
}) {
  const theme = useTierTheme();
  const results = RESULTS[theme.results];
  const { Head, Tally, Corner } = results;
  const rc = isReportCard(theme);
  // the bear's roast: a counted run, Report Card, and the admin's switch on; its bear replaces the corner one
  const roasting = rc && roasts && played.counted && played.slots.length > 0;
  const roast = useRoast(played, roasting);
  const text = shareOf(theme, played, referral?.link);
  const stats = (
    <>
      <div className="flex w-full items-stretch gap-2">
        <Tile className="streak-tile" icon={flame} label="Streak" value={format(streak?.current ?? 0)} under={`best ${streak?.best ?? 0}`} />
        <Tile icon={goggles} label="Your dives" value={mine ? format(mine.dives) : "…"} />
        {runs?.total != null && <Tile icon={wave} label="Dives played" value={format(runs.total)} under={`${format(runs.dive ?? 0)} on this dive`} />}
      </div>
    </>
  );
  const share = (
    <>
      <button onClick={onShare} className="chunk w-full bg-gold px-6 py-3 text-lg font-medium text-navy">
        {copy === "copied" ? "Copied" : "Share result"}
      </button>
      {copy === "failed" && <p className="select-all whitespace-pre-line break-words text-sm">{text}</p>}
      <ComeBack dive={played.puzzleNumber} streak={streak?.current ?? 0} nextAt={nextAt} reminders={reminders} />
      {referral && <InviteCard me={referral} onColor={onColor} />}
    </>
  );
  return (
    <div className={`pool -mt-4 -mb-6 flex flex-col items-center gap-3 text-center ${rc ? "rc-page" : ""}`}>
      <div className={`relative w-full ${Corner ? "mt-8" : "mt-3"}`}>
        <DiveTab dive={played.puzzleNumber} />
        {Corner && !roasting && <Corner total={played.totalScore} max={played.maxScore} />}
        <section className={`paper pool-card relative w-full overflow-hidden ${results.bare ? results.card : "px-3 pb-8 pt-5"}`} style={cardColor(referral, rc)}>
          {results.wave && <Wave />}
          <div className="relative flex flex-col items-center gap-2">
            <Head slots={played.slots} total={played.totalScore} max={played.maxScore} average={mine?.average ?? null} runId={played.runId} rows={rc ? <ReportRows played={played} /> : undefined} />
            <Tally slots={played.slots} />
            <FriendResult summary={played} />
            {roasting && <Roast key={`roast-${played.runId}`} played={played} pick={roast.pick} />}
            {!results.bare && (
              <>
                <FullDiveBadge slots={played.slots} />
                <RankLine betterThan={betterThan} />
                {mine?.average != null && <AverageBar score={played.totalScore} average={mine.average} max={played.maxScore} />}
              </>
            )}
          </div>
        </section>
      </div>

      {rc ? (
        // one Share right under the card, then the rating until it's given, tomorrow, the invite and the small links
        <>
          <ShareRun key={`share-${played.runId}`} {...roast} text={text} copy={copy} onScore={onShare} onRoast={() => countShareTap("roast", played.puzzleNumber)} />
          {played.token && <RateDive key={`rate-${played.runId}`} runId={played.runId} token={played.token} />}
          <Tomorrow dive={played.puzzleNumber} streak={streak} nextAt={nextAt} reminders={reminders} />
          {referral && <InviteRow me={referral} onColor={onColor} />}
          <nav aria-label="More" className="rc-more">
            <button type="button" onClick={onPractice}>
              Practice run
            </button>
            <Link href="/how-to-play">How to play</Link>
          </nav>
        </>
      ) : (
        <>
          {stats}
          {share}
          <SeeAnswers played={played} />
          <nav aria-label="More" className="mt-3 grid w-full grid-cols-2 gap-3">
            <button onClick={onPractice} className="ghost-btn">
              Practice run
              <span className="ghost-btn-sub">doesn&apos;t count</span>
            </button>
            <Link href="/how-to-play" className="ghost-btn">
              How to play
            </Link>
          </nav>
        </>
      )}
    </div>
  );
}

const getJson = <T,>(url: string) =>
  fetch(url)
    .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
    .catch(() => null);

export function DoneHome({ played, streak, nextAt, reminders = false, roasts = false, onPractice }: { played: FinishSummary; streak: Streak | null; nextAt?: number | null; reminders?: boolean; roasts?: boolean; onPractice: () => void }) {
  const [mine, setMine] = useState<MyStats | null>(null);
  const [runs, setRuns] = useState<PublicStats | null>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  const theme = useTierTheme();
  const { betterThan } = useRank(played.runId, played.token);
  // a run just finished may have brought a code or a friend: ask fresh
  useState(refreshReferral);
  const { me: referral, setColor } = useReferral();

  useEffect(() => {
    void getJson<MyStats>("/api/stats/me").then(setMine);
    void getJson<PublicStats>("/api/stats/public").then(setRuns);
  }, []);

  /** The phone's share sheet where there is one, else the clipboard, as ShareButton does. */
  async function share() {
    const text = shareOf(theme, played, referral?.link);
    // counted on the server without waiting, so it can never hold up the share sheet
    countShareTap("result", played.puzzleNumber);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopy("copied");
    } catch (e) {
      // closing the share sheet is a cancel, not a failure
      if ((e as Error).name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(text);
        setCopy("copied");
      } catch {
        setCopy("failed");
      }
    }
  }

  return <DoneView nextAt={nextAt} reminders={reminders} roasts={roasts} played={played} streak={streak} mine={mine} runs={runs} betterThan={betterThan} referral={referral} onColor={setColor} copy={copy} onShare={share} onPractice={onPractice} />;
}
