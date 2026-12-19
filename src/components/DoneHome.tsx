"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TIERS, tierByName } from "@/lib/scoring";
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

/** Small line drawings above the stat labels. Decoration only: the label says what each is. */
function Icon({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  );
}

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
const wave = (
  <Icon>
    <path d="M2 9q2.500-3 5 0t5 0 5 0 5 0M2 16q2.500-3 5 0t5 0 5 0 5 0" />
  </Icon>
);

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

/** One square per prompt, filled with its tier's colour. */
function Square({ color }: { color: string }) {
  return (
    <span className="result-square relative mx-auto block h-8 w-8" style={{ background: color }}>
      <span className="absolute left-[3px] top-[3px] h-1.5 w-2.5 rounded-full bg-white/80" />
    </span>
  );
}

const MISSED_COLOR = "#2b303b";

/** The counts of tierLine as pills, each in its tier's colour. */
function TierPills({ slots }: { slots: FinishSummary["slots"] }) {
  return (
    <ul className="flex flex-wrap justify-center gap-1.5">
      {tierLine(slots)
        .split(" · ")
        .map((part) => {
          const color = TIERS.find((t) => part.endsWith(t.name))?.color ?? MISSED_COLOR;
          return (
            <li key={part} className="rounded-full border-2 px-2.5 text-sm font-semibold text-navy" style={{ borderColor: color, background: `color-mix(in srgb, ${color} 22%, white)` }}>
              {part}
            </li>
          );
        })}
    </ul>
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
    <div className="done-home -mt-4 -mb-6 flex flex-col items-center gap-3 text-center">
      <div className="relative mt-3 w-full">
        <p className="label absolute -top-3 left-4 z-10 rounded-md border-2 border-navy bg-gold px-2.5 text-navy">Dive #{played.puzzleNumber}</p>
        <section className="paper score-card relative w-full overflow-hidden px-3 pb-8 pt-5">
          <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-8 w-full" viewBox="0 0 400 32" preserveAspectRatio="none" aria-hidden>
            <path fill="#9cccf5" fillOpacity="0.5" d="M0 14Q50 0 100 14T200 14T300 14T400 14V32H0Z" />
          </svg>
          <div className="relative flex flex-col items-center gap-2">
            <p className="font-display font-medium tabular-nums">
              <span className="text-[3.5rem] leading-none">{played.totalScore}</span> <span className="text-xl text-muted">/ {played.maxScore}</span>
            </p>
            <div className="flex justify-center gap-1 pb-4">
              {played.slots.map((s, i) => {
                const tier = s.tier ? tierByName(s.tier) : null;
                const name = tier?.name ?? "Missed";
                return (
                  <button key={i} type="button" aria-label={`Prompt ${i + 1}: ${name}`} onClick={() => setShown(shown === i ? null : i)} className="group relative w-9">
                    <Square color={tier?.color ?? MISSED_COLOR} />
                    <span className={`pointer-events-none absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap text-xs font-semibold ${shown === i ? "visible" : "invisible group-hover:visible group-focus-visible:visible"}`}>{name}</span>
                  </button>
                );
              })}
            </div>
            <TierPills slots={played.slots} />
            <FullDiveBadge slots={played.slots} />
            <RankLine betterThan={betterThan} />
            {mine?.average != null && <AverageBar score={played.totalScore} average={mine.average} max={played.maxScore} />}
          </div>
        </section>
      </div>

      <div className="flex w-full items-stretch gap-2">
        <Tile className="streak-tile" icon={flame} label="Streak" value={format(streak?.current ?? 0)} under={`best ${streak?.best ?? 0}`} />
        <Tile icon={goggles} label="Your dives" value={mine ? format(mine.dives) : "…"} />
        {runs?.total != null && <Tile icon={wave} label="Dives played" value={format(runs.total)} under={`+${format(runs.dive ?? 0)} this dive`} />}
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
