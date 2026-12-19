import { isFullDive } from "@/lib/share";
import type { FinishSummary } from "@/store/game";

export function FullDiveBadge({ slots }: { slots: FinishSummary["slots"] }) {
  if (!isFullDive(slots.map((s) => s.tier))) return null;
  return <p className="inline-block rounded-full border-2 border-navy bg-gold px-3 py-0.5 text-sm font-semibold text-navy">🏅 Full dive</p>;
}
