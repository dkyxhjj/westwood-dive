"use client";

import { BADGES } from "./theme/parts";
import { useTierTheme } from "./theme/TierThemeProvider";
import { tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";

export function TierChip({ tier, size = "sm" }: { tier: TierName | null | undefined; size?: "sm" | "lg" }) {
  const { badge } = useTierTheme();
  if (!tier) {
    return <span className="inline-flex items-center rounded-full bg-tint/10 px-2.5 py-0.5 text-xs font-semibold text-muted">Time&apos;s up</span>;
  }
  const { Chip } = BADGES[badge];
  return <Chip tier={tierByName(tier).name} size={size} />;
}
