"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RevealPanel } from "./RevealPanel";

const two = (n: number) => String(n).padStart(2, "0");

/** Home screen on a day with nothing published: a countdown to midnight Pacific. */
export function NoDive({ msToReset, lastDive, yesterday }: { msToReset: number; lastDive: string | null; yesterday: string }) {
  const [end] = useState(() => Date.now() + msToReset);
  const [left, setLeft] = useState(msToReset);
  useEffect(() => {
    const t = setInterval(() => {
      const ms = end - Date.now();
      // a new day may have a dive: reload once it starts
      if (ms <= 0) window.location.reload();
      else setLeft(ms);
    }, 1000);
    return () => clearInterval(t);
  }, [end]);
  const s = Math.max(0, Math.ceil(left / 1000));

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col items-center gap-5 pt-6 text-center">
        <h1 className="text-2xl font-medium leading-tight text-heading">No dive today yet. Check back soon.</h1>
        <p className="text-muted">Midnight Pacific in</p>
        <p className="font-display text-4xl font-medium tabular-nums" role="timer">
          {two(Math.floor(s / 3600))}:{two(Math.floor(s / 60) % 60)}:{two(s % 60)}
        </p>
        {lastDive && (
          <Link href={`/results/${lastDive}`} className="text-link underline underline-offset-4">
            See the last dive&apos;s results
          </Link>
        )}
      </section>
      <RevealPanel date={yesterday} />
    </div>
  );
}
