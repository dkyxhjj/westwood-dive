"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DiveTab, Wave } from "@/components/pool";
import { TierDot } from "@/components/tiers/DepthScene";
import { categoryLabel } from "@/lib/categoryLabel";
import { tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";

interface Best {
  /** Closed dive numbers, newest first. */
  dives: number[];
  dive: null | {
    number: number;
    prompts: { text: string; category: string; live: boolean; answers: { answer: string; tier: TierName; points: number; players: number }[] }[];
    scores: number[];
  };
}

/** The rarest answers found and the top scores, for dives that have closed. */
export function BestView() {
  const [data, setData] = useState<Best | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stale = false;
    setFailed(false);
    fetch(pick === null ? "/api/best" : `/api/best?dive=${pick}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Best) => !stale && setData(d))
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, [pick]);

  const dive = data?.dive;
  return (
    <div className="pool -mt-4 flex flex-col gap-6">
      <div className="relative mt-3 text-center">
        {dive && <DiveTab dive={dive.number} />}
        <section className="paper pool-card relative overflow-hidden px-3 pb-9 pt-6">
          <Wave />
          <div className="relative flex flex-col items-center gap-3">
            <h1 className="text-3xl font-medium text-heading">Best answers</h1>
            {data && data.dives.length > 0 && (
              <label className="flex items-center gap-2 text-sm font-semibold">
                Dive
                <select value={pick ?? data.dives[0]} onChange={(e) => setPick(Number(e.target.value))} className="field px-3 py-1.5">
                  {data.dives.map((n) => (
                    <option key={n} value={n}>
                      #{n}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </section>
      </div>

      {failed && <p className="paper p-4 text-center text-sm">Couldn&apos;t load this. Try again in a minute.</p>}
      {!failed && !data && <p className="text-center text-sm text-muted">Loading…</p>}
      {data && !dive && <p className="paper p-4 text-center text-sm">No dive has closed yet. A dive&apos;s answers show here once the next one is published.</p>}

      {!failed && dive && (
        <>
          <ol className="flex flex-col gap-3">
            {dive.prompts.map((p, i) => (
              <li key={i} className="paper result-card px-3 py-3">
                <p className="text-xs font-bold text-muted">{categoryLabel(p.category)}</p>
                <h2 className="text-base font-medium leading-snug text-heading">{p.text}</h2>
                {p.answers.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">{p.live ? "Also in the live dive, so its answers stay hidden for now." : "Nobody got this one."}</p>
                ) : (
                  <ul className="mt-2 flex flex-col divide-y divide-tint/20">
                    {p.answers.map((a) => (
                      <li key={a.answer} className="flex items-center gap-2 py-1.5">
                        <span aria-hidden className="flex shrink-0">
                          <TierDot tier={a.tier} size={28} />
                        </span>
                        <span className="min-w-0 flex-1 break-words">
                          <span className="block text-sm font-semibold">{a.answer}</span>
                          <span className="block text-xs text-muted">
                            {a.tier} · {a.players} {a.players === 1 ? "player" : "players"}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full border-2 border-navy px-2.5 text-sm font-bold tabular-nums text-navy" style={{ background: tierByName(a.tier).color }}>
                          +{a.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>

          <section className="paper result-card px-3 py-3">
            <h2 className="label mb-2 text-muted">Top scores</h2>
            {dive.scores.length === 0 ? (
              <p className="text-sm text-muted">Nobody finished that dive.</p>
            ) : (
              <ol className="flex flex-col divide-y divide-tint/20">
                {dive.scores.map((score, i) => (
                  <li key={i} className="flex items-center gap-3 py-1.5 text-sm">
                    <span className="w-6 shrink-0 text-muted tabular-nums">{i + 1}</span>
                    <span className="flex-1">Player</span>
                    <span className="font-bold tabular-nums">{score}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      <Link href="/" className="chunk bg-gold px-6 py-3 text-center text-lg font-medium text-navy">
        Back to the dive
      </Link>
    </div>
  );
}
