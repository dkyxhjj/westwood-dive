import Link from "next/link";
import { tierByName, TIMEOUT_EMOJI } from "@/lib/scoring";
import type { FinishSummary } from "@/store/game";
import { FullDiveBadge } from "./FullDiveBadge";
import { RankLine, useRank } from "./RankLine";
import { ReportMissed } from "./ReportMissed";
import { ShareButton } from "./ShareButton";
import { TierMark } from "./tiers/TierGraphic";

export function ResultsSummary({ summary, onReplay }: { summary: FinishSummary; onReplay?: () => void }) {
  const betterThan = useRank(summary.runId, summary.token);
  const squares = summary.slots.map((s) => (s.tier ? tierByName(s.tier).emoji : TIMEOUT_EMOJI)).join("");
  const rarest = summary.slots
    .flatMap((s) => s.rarestFound.map((r) => ({ ...r, prompt: s.prompt })))
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 3);
  return (
    <div className="flex flex-col gap-6">
      <div className="text-center">
        <p className="label text-muted">Dive #{summary.puzzleNumber}</p>
        <p className="label mt-2 text-muted">Score</p>
        <p className="font-display text-6xl font-medium tabular-nums">
          {summary.totalScore}
          <span className="text-base text-muted">/{summary.maxScore}</span>
        </p>
        <p className="mt-2 text-2xl tracking-[0.2em]">{squares}</p>
        <div className="mt-2 flex flex-col items-center gap-2">
          <FullDiveBadge slots={summary.slots} />
          <RankLine betterThan={betterThan} />
        </div>
        {!summary.counted && <p className="mt-2 text-xs text-muted">Practice run: it didn&apos;t change this dive&apos;s counts.</p>}
      </div>

      <ShareButton text={summary.share} />

      <ol className="rule flex flex-col gap-2">
        <li className="label text-muted">Results</li>
        {summary.slots.map((s, i) => (
          <li key={i} className="paper flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-xs text-muted">{s.prompt}</p>
              <p className="truncate font-semibold">{s.answer ?? "No answer"}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="flex min-w-20 justify-center">
                <TierMark tier={s.tier} />
              </span>
              <span className="w-9 text-right font-medium tabular-nums">+{s.points}</span>
            </div>
          </li>
        ))}
      </ol>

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

      <ReportMissed key={summary.runId} runId={summary.runId} date={summary.date} token={summary.token} />

      <div className="rule flex flex-wrap items-center justify-center gap-5 text-sm text-link">
        <Link href={`/results/${summary.puzzleNumber}`} className="underline underline-offset-4">
          Results page
        </Link>
        {onReplay && (
          <button onClick={onReplay} className="chunk bg-cream px-4 py-1.5 font-semibold text-fg">
            Practice run (doesn&apos;t count)
          </button>
        )}
      </div>
      <p className="text-center text-sm text-muted">Next dive coming soon. This dive&apos;s full reveal opens when it&apos;s out.</p>
    </div>
  );
}
