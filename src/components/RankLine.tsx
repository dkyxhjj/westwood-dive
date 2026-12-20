"use client";

import { useEffect, useState } from "react";

export interface Rank {
  /** The share of the dive's other players a counted run beat. */
  betterThan: number | null;
  /** The dive's average counted score. */
  average: number | null;
}

const UNKNOWN: Rank = { betterThan: null, average: null };

/** Both null while unknown or not shown. */
export function useRank(runId: string, token?: string): Rank {
  const [rank, setRank] = useState<{ runId: string } & Rank | null>(null);
  useEffect(() => {
    if (!token) return;
    fetch(`/api/run/${runId}/rank`, { headers: { "x-run-token": token } })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => setRank({ runId, betterThan: r?.betterThan ?? null, average: r?.average ?? null }))
      .catch(() => {});
  }, [runId, token]);
  return rank?.runId === runId ? rank : UNKNOWN;
}

export function RankLine({ betterThan }: { betterThan: number | null }) {
  if (betterThan === null) return null;
  return <p className="text-sm font-semibold">Better than {betterThan}% of players on this dive</p>;
}
