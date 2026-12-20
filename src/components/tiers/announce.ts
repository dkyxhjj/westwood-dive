import { CLASSIC, styleOf, type TierTheme } from "@/lib/tierThemes";
import type { TierName } from "@/lib/types";

/** What a screen reader says when a prompt ends. */
export function announce(r: { timeout?: boolean; tier?: TierName; points?: number }, theme: TierTheme = CLASSIC): string {
  return r.timeout ? "Out of time, 0 points. Rare answers are still out there" : `${r.tier && styleOf(theme, r.tier).label}, plus ${r.points} points`;
}
