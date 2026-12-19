import { tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";

export function TierChip({ tier, size = "sm" }: { tier: TierName | null | undefined; size?: "sm" | "lg" }) {
  if (!tier) {
    return <span className="inline-flex items-center rounded-full bg-tint/10 px-2.5 py-0.5 text-xs font-semibold text-muted">Time&apos;s up</span>;
  }
  const t = tierByName(tier);
  const cls = size === "lg" ? "px-4 py-1.5 text-lg" : "px-2.5 py-0.5 text-xs";
  return (
    <span className={`inline-flex items-center rounded-full font-medium tracking-wide text-navy ${cls}`} style={{ background: t.color }}>
      {tier}
    </span>
  );
}
