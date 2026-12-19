"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TIERS, TIMEOUT_EMOJI, tierByName } from "@/lib/scoring";
import type { FinishSummary, Streak } from "@/store/game";

export interface PublicStats {
  total: number | null;
  today: number | null;
}

export interface MyStats {
  dives: number;
  average: number | null;
  nextPublished: boolean;
  msToReset: number;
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

export function nextLine(published: boolean, ms: number): string {
  if (!published) return "Next dive coming soon";
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return `Next dive in ${hours ? `${hours}h ` : ""}${minutes % 60}m`;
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

/** The finished-for-today screen. All it shows comes in as props. */
export function DoneView({
  played,
  streak,
  mine,
  runs,
  next,
  copy,
  onShare,
  onPractice,
}: {
  played: FinishSummary;
  streak: Streak | null;
  mine: MyStats | null;
  runs: PublicStats | null;
  next: string | null;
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
        {mine?.average != null && <p className="text-sm text-muted">Today&apos;s average: {format(mine.average)}</p>}
      </section>

      <div className="flex w-full items-stretch gap-2">
        <Tile label="Streak" value={`🔥 ${streak?.current ?? 0}`} under={`best ${streak?.best ?? 0}`} />
        <Tile label="Your dives" value={mine ? format(mine.dives) : "…"} />
        {runs?.total != null && <Tile label="Dives played" value={format(runs.total)} under={`+${format(runs.today ?? 0)} today`} />}
      </div>

      <p className="text-sm text-muted">{next ?? " "}</p>

      <button onClick={onShare} className="chunk w-full bg-gold px-6 py-3 text-lg font-medium text-navy">
        {copy === "copied" ? "Copied" : "Share result"}
      </button>
      {copy === "failed" && <p className="text-sm">Couldn&apos;t copy. Open See answers and copy the text there.</p>}
      <Link href={`/results/${played.date}`} className="chunk w-full bg-cream px-6 py-2.5 font-semibold text-navy">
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
  const [next, setNext] = useState<string | null>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    void getJson<MyStats>("/api/stats/me").then(setMine);
    void getJson<PublicStats>("/api/stats/public").then(setRuns);
  }, []);

  useEffect(() => {
    if (!mine) return;
    const end = Date.now() + mine.msToReset;
    const tick = () => {
      // a new day: reload to get its dive
      if (Date.now() >= end) window.location.reload();
      else setNext(nextLine(mine.nextPublished, end - Date.now()));
    };
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, [mine]);

  async function share() {
    try {
      await navigator.clipboard.writeText(played.share);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return <DoneView played={played} streak={streak} mine={mine} runs={runs} next={next} copy={copy} onShare={share} onPractice={onPractice} />;
}
