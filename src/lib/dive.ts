/**
 * The bear's dive under the Report Card: its depth in feet is always the run's score. Nothing here
 * is stored; every depth is worked out from the points a run already has. Pure, so it is tested
 * on its own and shared by the answer card and the results.
 */
import { OVERALL_FLOORS, OVERALL_OUT_OF } from "./reportCard";
import type { TierName } from "./types";

/** Seconds the bear takes to sink by each grade's points (the feet are the points in `TIERS`). Tune here. */
export const SINK_SECONDS: Record<TierName, number> = {
  Common: 0.6, // D
  Uncommon: 0.9, // C
  Rare: 1.2, // B
  Epic: 1.5, // A
  Legendary: 1.8, // A+
};
/** The jump off the board (first dive) or the tip over (already under), before the sink. */
export const JUMP_SECONDS = 0.42;
/** A miss at the surface: the belly flop, until it lands flat on the water. */
export const FLOP_SECONDS = 0.55;
/** A miss under water: the shake. */
export const SHAKE_SECONDS = 0.3;

/**
 * How this answer's dive goes. `jump`: off the board; `tip`: already under, tips over and sinks;
 * `flop`: a miss at 0 ft, a belly flop; `stay`: a miss under water, shakes where it is.
 */
export type DiveKind = "jump" | "tip" | "flop" | "stay";

export function diveKind(from: number, points: number): DiveKind {
  if (points > 0) return from > 0 ? "tip" : "jump";
  return from > 0 ? "stay" : "flop";
}

/** The run's depth before prompt `index`: the points of every prompt before it. */
export function depthBefore(results: { points?: number }[], index: number): number {
  return results.slice(0, index).reduce((sum, r) => sum + (r.points ?? 0), 0);
}

/** The depth after each prompt, in order; the last one is the run's total. */
export function depthsAfter(points: number[]): number[] {
  let at = 0;
  return points.map((p) => (at += p));
}

/** When the bear lands, in ms from the card appearing: the badge and points show then. */
export function landMs(kind: DiveKind, tier?: TierName | null): number {
  if (kind === "flop") return FLOP_SECONDS * 1000;
  if (kind === "stay") return SHAKE_SECONDS * 1000;
  return (JUMP_SECONDS + (tier ? SINK_SECONDS[tier] : 0)) * 1000 - 120;
}

/**
 * The water's colour from the surface to the floor, as [feet out of 700, colour]. The colours
 * change at the overall grade ranges (`OVERALL_FLOORS`), so where the bear ends fits its final
 * grade; below A+ the water keeps darkening to the floor.
 */
const GRADE_WATER: Record<string, string> = {
  F: "#8fd3f7",
  Common: "#4fb0e8",
  Uncommon: "#2b8fc4",
  Rare: "#176a94",
  Epic: "#134a7c",
  Legendary: "#10305f",
};
export const SEA_STOPS: [number, string][] = [
  ...[...OVERALL_FLOORS].reverse().map((g): [number, string] => [g.from, GRADE_WATER[g.tier ?? "F"]]),
  [550, "#0c1d45"],
  [OVERALL_OUT_OF, "#120d33"],
];
