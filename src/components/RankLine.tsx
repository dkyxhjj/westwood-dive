"use client";

import { useEffect, useState } from "react";

/** The share of the dive's other players a counted run beat. Null while unknown or not shown. */
export function useRank(runId: string, token?: string): number | null {
  const [rank, setRank] = useState<{ runId: string; betterThan: number | null } | null>(null);
  useEffect(() => {
    if (!token) return;
    fetch(`/api/run/${runId}/rank`, { headers: { "x-run-token": token } })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => setRank(r && { runId, betterThan: r.betterThan }))
      .catch(() => {});
  }, [runId, token]);
  return rank?.runId === runId ? rank.betterThan : null;
}

export function RankLine({ betterThan }: { betterThan: number | null }) {
  if (betterThan === null) return null;
  return <p className="text-sm font-semibold">Better than {betterThan}% of players on this dive</p>;
}
