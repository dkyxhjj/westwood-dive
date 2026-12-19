"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TIERS, TIMEOUT_EMOJI, tierByName } from "@/lib/scoring";
import type { FinishSummary, Streak } from "@/store/game";
import { FullDiveBadge } from "./FullDiveBadge";
import { RankLine, useRank } from "./RankLine";

export interface PublicStats {
  total: number | null;
  /** Finished runs on the current dive. */
  dive: number | null;
}

export interface MyStats {
  dives: number;
  average: number | null;
}

const format = (n: number) => n.toLocaleString("en-US");

/** "1 Epic · 2 Rare · 1 missed", rarest first. */
export function tierLine(slots: FinishSummary["slots"]): string {
  const parts = TIERS.map((t) => [slots.filter((s) => s.tier && tierByName(s.tier).name === t.name).length, t.name] as const);
  parts.push([slots.filter((s) => !s.tier).length, "missed" as never]);
  return parts
    .filter(([n]) => n > 0)
    .map(([n, name]) => `${n} ${name}`)
    .join(" · ");
}

function Tile({ label, value, under }: { label: string; value: string; under?: string }) {
  return (
    <div className="paper flex min-w-0 flex-1 flex-col items-center justify-center px-1 py-2 text-center">
      <p className="text-xs text-muted">{label}</p>
      <p className="font-display text-xl font-medium tabular-nums">{value}</p>
      {under && <p className="text-xs text-muted">{under}</p>}
    </div>
  );
}

/** The screen once the current dive is finished. All it shows comes in as props. */
export function DoneView({
  played,
  streak,
  mine,
  runs,
  betterThan = null,
  copy,
  onShare,
  onPractice,
}: {
  played: FinishSummary;
  streak: Streak | null;
  mine: MyStats | null;
  runs: PublicStats | null;
  betterThan?: number | null;
  copy: "idle" | "copied" | "failed";
  onShare: () => void;
  onPractice: () => void;
}) {
  const [shown, setShown] = useState<number | null>(null);
  return (
    <div className="-mt-4 -mb-6 flex flex-col items-center gap-3 text-center">
      <p className="label text-muted">Dive #{played.puzzleNumber} · Done</p>

      <section className="paper flex w-full flex-col items-center gap-2 px-3 py-4">
        <p className="font-display font-medium tabular-nums">
          <span className="text-[3.5rem] leading-none">{played.totalScore}</span> <span className="text-xl text-muted">/ {played.maxScore}</span>
        </p>
        <div className="flex justify-center gap-1 pb-4">
          {played.slots.map((s, i) => {
            const name = s.tier ? tierByName(s.tier).name : "Missed";
            return (
              <button key={i} type="button" aria-label={`Prompt ${i + 1}: ${name}`} onClick={() => setShown(shown === i ? null : i)} className="group relative w-9 text-2xl">
                {s.tier ? tierByName(s.tier).emoji : TIMEOUT_EMOJI}
                <span className={`pointer-events-none absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap text-xs font-semibold ${shown === i ? "visible" : "invisible group-hover:visible group-focus-visible:visible"}`}>{name}</span>
              </button>
            );
          })}
        </div>
        <p className="text-sm">{tierLine(played.slots)}</p>
        <FullDiveBadge slots={played.slots} />
        <RankLine betterThan={betterThan} />
        {mine?.average != null && <p className="text-sm text-muted">Average on this dive: {format(mine.average)}</p>}
      </section>

      <div className="flex w-full items-stretch gap-2">
        <Tile label="Streak" value={`🔥 ${streak?.current ?? 0}`} under={`best ${streak?.best ?? 0}`} />
        <Tile label="Your dives" value={mine ? format(mine.dives) : "…"} />
        {runs?.total != null && <Tile label="Dives played" value={format(runs.total)} under={`+${format(runs.dive ?? 0)} this dive`} />}
      </div>

      <p className="text-sm text-muted">Next dive coming soon</p>

      <button onClick={onShare} className="chunk w-full bg-gold px-6 py-3 text-lg font-medium text-navy">
        {copy === "copied" ? "Copied" : "Share result"}
      </button>
      {copy === "failed" && <p className="text-sm">Couldn&apos;t copy. Open See answers and copy the text there.</p>}
      <Link href={`/results/${played.puzzleNumber}`} className="chunk w-full bg-cream px-6 py-2.5 font-semibold text-navy">
        See answers
      </Link>
      <button onClick={onPractice} className="text-sm text-link underline underline-offset-4">
        Practice run (doesn&apos;t count)
      </button>
      <Link href="/how-to-play" className="text-xs text-link underline underline-offset-4">
        How to play
      </Link>
    </div>
  );
}

const getJson = <T,>(url: string) =>
  fetch(url)
    .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
    .catch(() => null);

export function DoneHome({ played, streak, onPractice }: { played: FinishSummary; streak: Streak | null; onPractice: () => void }) {
  const [mine, setMine] = useState<MyStats | null>(null);
  const [runs, setRuns] = useState<PublicStats | null>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  const betterThan = useRank(played.runId, played.token);

  useEffect(() => {
    void getJson<MyStats>("/api/stats/me").then(setMine);
    void getJson<PublicStats>("/api/stats/public").then(setRuns);
  }, []);

  async function share() {
    try {
      await navigator.clipboard.writeText(played.share);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return <DoneView played={played} streak={streak} mine={mine} runs={runs} betterThan={betterThan} copy={copy} onShare={share} onPractice={onPractice} />;
}
