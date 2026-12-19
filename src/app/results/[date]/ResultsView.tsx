"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ResultsSummary } from "@/components/ResultsSummary";
import { RevealPanel } from "@/components/RevealPanel";
import { resultKey, type FinishSummary } from "@/store/game";

export function ResultsView({ date }: { date: string }) {
  const [summary, setSummary] = useState<FinishSummary | null | undefined>(undefined);
  const [isPast, setIsPast] = useState(false);
  /** The version of this date's dive that's up now; null until known. */
  const [version, setVersion] = useState<number | null>(null);
  useEffect(() => {
    const raw = localStorage.getItem(resultKey(date));
    setSummary(raw ? JSON.parse(raw) : null);
    fetch("/api/daily/today")
      .then((r) => r.json())
      .then(async (t: { date: string; version: number }) => {
        setIsPast(date < t.date);
        if (date === t.date) setVersion(t.version);
        else if (date < t.date) {
          const reveal = await fetch(`/api/daily/${date}/reveal`).then((r) => (r.ok ? r.json() : null));
          if (reveal) setVersion(reveal.version);
        }
      });
  }, [date]);
  if (summary === undefined) return null;
  // results show the newest version only
  const stale = !!summary && version !== null && (summary.version ?? 1) !== version;
  return (
    <div className="flex flex-col gap-8">
      {summary && !stale ? (
        <ResultsSummary summary={summary} />
      ) : (
        <div className="py-10 text-center">
          <p className="text-lg">{stale ? "This dive was replaced, so your earlier result isn't shown." : `No result saved on this device for ${date}.`}</p>
          <Link href="/" className="mt-4 inline-block underline underline-offset-4 text-link">
            Go to today&apos;s dive
          </Link>
        </div>
      )}
      {isPast && <RevealPanel date={date} title="Final reveal" />}
    </div>
  );
}
