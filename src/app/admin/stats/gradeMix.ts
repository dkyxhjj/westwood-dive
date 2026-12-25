import { TIERS } from "@/lib/scoring";
import { REPORT_CARD } from "@/lib/tierThemes";
import { share } from "./shared";

/** The tier mix as Stats sends it: each tier by name, then "Miss" and "Timed out". */
type TierCount = { name: string; count: number };

export type GradeSlice = { key: string; label: string; color: string; count: number; percent: number; tip: string };

const num = (n: number) => n.toLocaleString("en-US");

/**
 * The admin's "What they came up with" card in report-card grades, whatever the player theme:
 * A+ to D from REPORT_CARD's tiers, then one F (its missed look) for misses and time-outs together,
 * since a player gets an F for both. Counts are added before the percent is worked out.
 */
export function gradeMix(tiers: TierCount[]): { all: number; slices: GradeSlice[] } {
  const count = (name: string) => tiers.find((t) => t.name === name)?.count ?? 0;
  const all = tiers.reduce((t, x) => t + x.count, 0);
  const of = (n: number) => `${num(n)} of ${num(all)} (${share(n, all)}%)`;
  const graded = TIERS.map((t) => {
    const { label, color } = REPORT_CARD.tiers[t.name];
    const n = count(t.name);
    return { key: t.name, label, color, count: n, percent: share(n, all), tip: `${label}: ${of(n)}` };
  });
  const wrong = count("Miss");
  const late = count("Timed out");
  const f = wrong + late;
  const { label, color } = REPORT_CARD.missed;
  return {
    all,
    slices: [...graded, { key: "F", label, color, count: f, percent: share(f, all), tip: `${label}: ${of(f)}, ${num(wrong)} wrong or skipped, ${num(late)} timed out` }],
  };
}
