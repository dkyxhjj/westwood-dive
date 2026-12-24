"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AllAnswers } from "./AllAnswers";
import type { FinishSummary } from "@/store/game";
import { FullDiveBadge } from "./FullDiveBadge";
import { DiveTab, Icon, Wave } from "./pool";
import { RateDive } from "./RateDive";
import { useRank } from "./RankLine";
import { ReportMissed } from "./ReportMissed";
import { ResultCard, type SlotDetail } from "./ResultCard";
import { RESULTS } from "./theme/parts";
import { useTierTheme } from "./theme/TierThemeProvider";
import { isReportCard, shareFor, styleOf } from "@/lib/tierThemes";
import { ShareButton } from "./ShareButton";
import { BEAT_EVENT, beatLine, beatLink, savedBeat } from "@/lib/beat";
import { useReferral } from "./referral/useReferral";
import { cardColor, FriendsInvited } from "./referral/InviteCard";
import { Countdown } from "./Countdown";

/**
 * The share text, made now rather than taken from the saved result, so it follows the preset.
 * The address is the player's referral link if they have one, else the saved text's last line.
 */
export function shareOf(theme: Parameters<typeof shareFor>[0], s: FinishSummary, link?: string | null): string {
  const url = link || (s.share.split("\n").at(-1) ?? "");
  // a counted run gives the friend a score to beat: "Beat my 430:" over the link, and beat=dive-score on it
  const beat = s.counted ? beatLink(url, s.puzzleNumber, s.totalScore) : null;
  return shareFor(theme, { puzzle: s.puzzleNumber, total: s.totalScore, max: s.maxScore, tiers: s.slots.map((x) => x.tier), url: beat ? `Beat my ${s.totalScore}:\n${beat}` : url });
}

/** Under a finished counted run's total: how it went against the friend whose link was opened. */
export function FriendResult({ summary }: { summary: FinishSummary }) {
  const [friend, setFriend] = useState<number | null>(null);
  useEffect(() => {
    const read = () => setFriend(summary.counted ? savedBeat(summary.puzzleNumber, summary.maxScore) : null);
    read();
    // a link opened on this page load is saved after this page first shows
    window.addEventListener(BEAT_EVENT, read);
    return () => window.removeEventListener(BEAT_EVENT, read);
  }, [summary]);
  if (friend === null) return null;
  return <p className="friend-result text-sm font-bold text-heading">{beatLine(summary.totalScore, friend)}</p>;
}

/** Typed misses and, once the reveal is open, pick shares. The page works without them. */
export function useDetails(runId: string, token?: string): SlotDetail[] {
  const [details, setDetails] = useState<{ runId: string; slots: SlotDetail[] } | null>(null);
  useEffect(() => {
    if (!token) return;
    fetch(`/api/run/${runId}/details`, { headers: { "x-run-token": token } })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => r && setDetails({ runId, slots: r.slots }))
      .catch(() => {});
  }, [runId, token]);
  return details?.runId === runId ? details.slots : [];
}

/** Each prompt's card, with the run's answer and its list. */
export function YourAnswers({ summary, details }: { summary: FinishSummary; details: SlotDetail[] }) {
  const rc = isReportCard(useTierTheme());
  const report = { runId: summary.runId, date: summary.date, token: summary.token };
  return (
    <section className="flex w-full flex-col gap-3 text-left">
      <h2 className={rc ? "font-grade text-2xl font-extrabold tracking-tight text-[#fff8e7]" : "text-2xl font-medium text-heading"}>Your answers</h2>
      <ol className={`flex flex-col ${rc ? "gap-4" : "gap-3"}`}>
        {summary.slots.map((s, i) => (
          <ResultCard key={i} index={i} slot={s} detail={details[i]} report={report}>
            <AllAnswers dive={summary.puzzleNumber} index={i} version={summary.version ?? 1} />
          </ResultCard>
        ))}
      </ol>
    </section>
  );
}

export function ResultsSummary({ summary, onReplay, revealOpen, nextAt }: { summary: FinishSummary; onReplay?: () => void; revealOpen?: boolean; nextAt?: number | null }) {
  const theme = useTierTheme();
  const rc = isReportCard(theme);
  const results = RESULTS[theme.results];
  const { Head, Tally, Corner } = results;
  const rank = useRank(summary.runId, summary.token);
  const { me: referral } = useReferral();
  const details = useDetails(summary.runId, summary.token);
  const rarest = summary.slots
    .flatMap((s) => s.rarestFound.map((r) => ({ ...r, prompt: s.prompt })))
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 3);
  const report = { runId: summary.runId, date: summary.date, token: summary.token };
  return (
    // rc-page: cream surfaces like the finished page, nothing left light blue
    <div className={`pool -mt-4 flex flex-col gap-6 ${rc ? "rc-page" : ""}`}>
      <div className={`relative text-center ${Corner ? "mt-8" : "mt-3"}`}>
        <DiveTab dive={summary.puzzleNumber} />
        {Corner && <Corner total={summary.totalScore} max={summary.maxScore} />}
        <section className={`paper pool-card relative overflow-hidden ${results.card}`} style={cardColor(referral, rc)}>
          {results.wave && <Wave />}
          <div className="relative flex flex-col items-center gap-3">
            <Head slots={summary.slots} total={summary.totalScore} max={summary.maxScore} average={rank.average} runId={summary.runId} />
            {rc && <FriendsInvited me={referral} />}
            <div className="flex w-full flex-wrap items-center justify-center gap-2 empty:hidden">
              {!results.bare && (
                <>
                  <FullDiveBadge slots={summary.slots} />
                  {rank.betterThan !== null && (
                    <p className="flex items-center gap-1.5 rounded-full border-2 border-navy bg-white/70 px-3 py-0.5 text-sm font-semibold">
                      <Icon size={16}>
                        <path d="M4 20V12M12 20V4M20 20v-5" />
                      </Icon>
                      Better than {rank.betterThan}% of players
                    </p>
                  )}
                </>
              )}
            </div>
            <Tally slots={summary.slots} />
            <FriendResult summary={summary} />
            {!summary.counted && <p className="text-sm text-muted">Practice run: it didn&apos;t change this dive&apos;s counts.</p>}
          </div>
        </section>
      </div>

      {!revealOpen && summary.token && <RateDive key={`rate-${summary.runId}`} runId={summary.runId} token={summary.token} />}

      <div className="flex flex-col items-center gap-2">
        <div className="w-full">
          <ShareButton text={shareOf(theme, summary, referral?.link)} />
        </div>
        {revealOpen && (
          <a href="#reveal" className="text-sm text-link underline underline-offset-4">
            See the answers
          </a>
        )}
      </div>

      <YourAnswers summary={summary} details={details} />

      {rarest.length > 0 && (
        <section className="paper rc-panel flex flex-col gap-3 p-4 text-left">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.06em] text-muted">Rarest answers so far</h2>
          <ul className="flex flex-col gap-3">
            {rarest.map((r, i) => {
              const style = r.tier ? styleOf(theme, r.tier) : null;
              return (
                <li key={i} className="flex flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-fg">{r.answer}</span>
                    <span
                      className="rounded-full border-2 border-navy px-2 text-xs font-bold leading-5 tabular-nums"
                      style={style ? { background: style.color, color: style.letter ?? "var(--color-navy)" } : undefined}
                    >
                      {r.percent}%
                    </span>
                  </span>
                  <span className="text-sm text-muted">{r.prompt}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-3">
        {onReplay && (
          <button onClick={onReplay} className="chunk w-full bg-gold px-6 py-3.5 text-lg font-medium text-navy">
            Practice again
          </button>
        )}
        <Link href={`/results/${summary.puzzleNumber}`} className="chunk w-full bg-cream px-6 py-2.5 text-center font-semibold text-navy">
          Results page
        </Link>
        <ReportMissed key={`report-${summary.runId}`} {...report} ghost />
      </div>

      {!revealOpen && (
        <div className="flex flex-col items-center gap-1.5 text-center">
          <p className="rounded-full border-2 border-navy bg-[#fff8e7] px-3 py-0.5 font-display text-sm font-medium text-navy" aria-live="off">
            {nextAt ? <Countdown at={nextAt} /> : "Next dive coming soon"}
          </p>
          <p className="text-sm text-[#fff8e7]/70">This dive&apos;s full reveal opens when it&apos;s out.</p>
        </div>
      )}
    </div>
  );
}
