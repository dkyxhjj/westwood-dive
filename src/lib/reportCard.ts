/** What the Report Card results screen works out from a run: nothing here changes scoring. */
import { TIERS } from "./scoring";
import type { TierName } from "./types";

/**
 * The grade for the whole run: the tier whose points are closest to the run's average a prompt,
 * as a share of the most a prompt can score (midpoints between A+ 100, A 85, B 60, C 30, D 10).
 * Null is an F: under 5% means nothing or next to nothing was found.
 */
export function overallTier(total: number, max: number): TierName | null {
  if (max <= 0) return null;
  const pct = (total / max) * 100;
  const top = TIERS[0].points;
  const steps = TIERS.map((t, i) => ({ name: t.name, floor: i + 1 < TIERS.length ? ((t.points + TIERS[i + 1].points) / 2 / top) * 100 : (t.points / 2 / top) * 100 }));
  return steps.find((s) => pct >= s.floor)?.name ?? null;
}

export type MascotMood = "great" | "ok" | "rough";

/** A or A+ is great, B or C is ok, D or F is rough. The picture is /mascot/<mood>.png. */
export function mascotMood(tier: TierName | null): MascotMood {
  if (tier === "Legendary" || tier === "Epic") return "great";
  if (tier === "Rare" || tier === "Uncommon") return "ok";
  return "rough";
}

/** Tilt in degrees for row i: a small lean, alternating left and right. */
export const tiltOf = (i: number) => (i % 2 ? 3 : -3);
