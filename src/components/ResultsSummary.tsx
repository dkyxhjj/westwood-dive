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
import { isReportCard, shareFor } from "@/lib/tierThemes";
import { ShareButton } from "./ShareButton";

/**
 * The share text, made now rather than taken from the saved result, so it follows the preset.
 * The address is the saved text's last line.
 */
export const shareOf = (theme: Parameters<typeof shareFor>[0], s: FinishSummary) =>
  shareFor(theme, { puzzle: s.puzzleNumber, total: s.totalScore, max: s.maxScore, tiers: s.slots.map((x) => x.tier), url: s.share.split("\n").at(-1) ?? "" });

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

export function ResultsSummary({ summary, onReplay, revealOpen }: { summary: FinishSummary; onReplay?: () => void; revealOpen?: boolean }) {
  const theme = useTierTheme();
  const results = RESULTS[theme.results];
  const { Head, Tally, Corner } = results;
  const rank = useRank(summary.runId, summary.token);
  const details = useDetails(summary.runId, summary.token);
  const rarest = summary.slots
    .flatMap((s) => s.rarestFound.map((r) => ({ ...r, prompt: s.prompt })))
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 3);
  const report = { runId: summary.runId, date: summary.date, token: summary.token };
  return (
    <div className="pool -mt-4 flex flex-col gap-6">
      <div className={`relative text-center ${Corner ? "mt-8" : "mt-3"}`}>
        <DiveTab dive={summary.puzzleNumber} />
        {Corner && <Corner total={summary.totalScore} max={summary.maxScore} />}
        <section className={`paper pool-card relative overflow-hidden ${results.card}`}>
          {results.wave && <Wave />}
          <div className="relative flex flex-col items-center gap-3">
            <Head slots={summary.slots} total={summary.totalScore} max={summary.maxScore} average={rank.average} />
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
            {!summary.counted && <p className="text-sm text-muted">Practice run: it didn&apos;t change this dive&apos;s counts.</p>}
          </div>
        </section>
      </div>

      {!revealOpen && summary.token && <RateDive key={`rate-${summary.runId}`} runId={summary.runId} token={summary.token} />}

      <div className="flex flex-col items-center gap-2">
        <div className="w-full">
          <ShareButton text={shareOf(theme, summary)} />
        </div>
        {revealOpen && (
          <a href="#reveal" className="text-sm text-link underline underline-offset-4">
            See today&apos;s answers
          </a>
        )}
      </div>

      <YourAnswers summary={summary} details={details} />

      {rarest.length > 0 && (
        <section className="paper p-5">
          <h2 className="label mb-2 text-muted">Rarest answers found so far on this dive</h2>
          {rarest.map((r, i) => (
            <p key={i} className="text-sm">
              <span className="font-semibold">{r.answer}</span> <span className="text-muted">· {r.percent}% · {r.prompt}</span>
            </p>
          ))}
        </section>
      )}

      <ReportMissed key={`report-${summary.runId}`} {...report} />

      <div className="flex flex-wrap items-center justify-center gap-5 text-sm text-link">
        <Link href={`/results/${summary.puzzleNumber}`} className="underline underline-offset-4">
          Results page
        </Link>
        {onReplay && (
          <button onClick={onReplay} className="chunk bg-cream px-4 py-1.5 font-semibold text-fg">
            Practice run (doesn&apos;t count)
          </button>
        )}
      </div>
      {!revealOpen && <p className="text-center text-sm text-muted">Next dive coming soon. This dive&apos;s full reveal opens when it&apos;s out.</p>}
    </div>
  );
}
