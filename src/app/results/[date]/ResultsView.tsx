"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ResultsSummary } from "@/components/ResultsSummary";
import { RevealPanel } from "@/components/RevealPanel";
import { resultKey, type FinishSummary } from "@/store/game";

/** The result saved on this device for a dive number. Older links carry the dive's id instead. */
function findResult(ref: string): FinishSummary | null {
  const read = (key: string) => JSON.parse(localStorage.getItem(key) ?? "null") as FinishSummary | null;
  if (!/^\d+$/.test(ref)) return read(resultKey(ref));
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    const found = key.startsWith(resultKey("")) ? read(key) : null;
    if (found?.puzzleNumber === Number(ref)) return found;
  }
  return null;
}

export function ResultsView({ dive }: { dive: string }) {
  const [summary, setSummary] = useState<FinishSummary | null | undefined>(undefined);
  const [closed, setClosed] = useState<number | null>(null);
  /** The version of this dive that counts; null until known. */
  const [version, setVersion] = useState<number | null>(null);
  useEffect(() => {
    const found = findResult(dive);
    setSummary(found);
    const number = found?.puzzleNumber ?? Number(dive);
    fetch("/api/daily/today")
      .then((r) => r.json())
      .then(async (t: { puzzleNumber: number | null; version: number }) => {
        if (number === t.puzzleNumber) setVersion(t.version);
        else if (t.puzzleNumber !== null && number < t.puzzleNumber) {
          setClosed(number);
          const reveal = await fetch(`/api/daily/${number}/reveal`).then((r) => (r.ok ? r.json() : null));
          if (reveal) setVersion(reveal.version);
        }
      });
  }, [dive]);
  if (summary === undefined) return null;
  // results show the newest version only
  const stale = !!summary && version !== null && (summary.version ?? 1) !== version;
  return (
    <div className="pool flex flex-col gap-8">
      {summary && !stale ? (
        <ResultsSummary summary={summary} revealOpen={closed !== null} />
      ) : (
        <div className="py-10 text-center">
          <p className="text-lg">{stale ? "This dive was replaced, so your earlier result isn't shown." : "No result saved on this device for this dive."}</p>
          <Link href="/" className="mt-4 inline-block underline underline-offset-4 text-link">
            Go to the current dive
          </Link>
        </div>
      )}
      {closed !== null && (
        <div id="reveal">
          <RevealPanel dive={closed} title="Final reveal" />
        </div>
      )}
    </div>
  );
}
