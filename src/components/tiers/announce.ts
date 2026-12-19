import type { TierName } from "@/lib/types";

/** What a screen reader says when a prompt ends. */
export function announce(r: { timeout?: boolean; tier?: TierName; points?: number }): string {
  return r.timeout ? "Out of time, 0 points. Rare answers are still out there" : `${r.tier}, plus ${r.points} points`;
}
