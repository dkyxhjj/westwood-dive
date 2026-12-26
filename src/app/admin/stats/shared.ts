"use client";

import { useCallback, useEffect, useState } from "react";
import { call, last, load } from "../shared";
import type { diveSummary } from "@/lib/stats";

export type Summary = Awaited<ReturnType<typeof diveSummary>>;
export type OnMsg = (m: string) => void;

export const api = "/api/admin/stats";
export const num = (n: number | null) => (n === null ? "–" : n.toLocaleString("en-US"));
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
/** A whole percent, or one decimal under 1% so a few runs don't read as none. */
export const shortPct = (p: number) => (p > 0 && p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`);
export const share = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 1000) / 10 : 0);

/** Where a hover tip sits: from the left edge for the first item, the right edge for the last. */
export const tipAlign = (i: number, n: number) => (n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : undefined);

/**
 * Loads `url` again whenever it changes; `reload` fetches it once more. With `keep`, the last
 * answer stays while the next loads and `loading` says so; without it, nothing is shown meanwhile,
 * so another dive's or prompt's numbers never pass for this one's. With `keep`, an address loaded
 * before also shows its last answer at once, while the newest loads.
 */
export function useData<T>(url: string, onMsg: OnMsg, keep = false) {
  const [state, setState] = useState<{ url: string; data: T } | null>(null);
  const reload = useCallback(
    () =>
      (keep ? load<T>(url) : call<T>(url))
        .then((data) => setState({ url, data }))
        .catch((e: Error) => onMsg(e.message)),
    [url, onMsg, keep],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  const before = keep && state?.url !== url ? last<T>(url) : undefined;
  if (before !== undefined) return [before, reload, false] as const;
  const fresh = state?.url === url;
  return [state && (fresh || keep) ? state.data : null, reload, state !== null && !fresh] as const;
}
