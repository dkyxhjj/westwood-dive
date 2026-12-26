/** What the Report Card results screen works out from a run: nothing here changes scoring. */
import type { TierName } from "./types";

/** The overall grade's score ranges, as points out of OVERALL_OUT_OF. Highest first. */
export const OVERALL_OUT_OF = 700;
export const OVERALL_FLOORS: { tier: TierName | null; from: number }[] = [
  { tier: "Legendary", from: 500 }, // A+ 500+
  { tier: "Epic", from: 425 }, // A 425–499
  { tier: "Rare", from: 350 }, // B 350–424
  { tier: "Uncommon", from: 200 }, // C 200–349
  { tier: "Common", from: 50 }, // D 50–199
  { tier: null, from: 0 }, // F 0–49
];

/**
 * The grade for the whole run, from the fixed ranges above. A dive with a different most-possible
 * score is scaled to 700 first. Null is an F.
 */
export function overallTier(total: number, max = OVERALL_OUT_OF): TierName | null {
  if (max <= 0) return null;
  const score = max === OVERALL_OUT_OF ? total : (total / max) * OVERALL_OUT_OF;
  return OVERALL_FLOORS.find((g) => score >= g.from)?.tier ?? null;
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
