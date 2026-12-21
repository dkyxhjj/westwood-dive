"use client";

import { useEffect, useRef, useState } from "react";
import { GradeBadge } from "./theme/GradeBadge";
import { useTierTheme } from "./theme/TierThemeProvider";
import { styleOf } from "@/lib/tierThemes";
import type { TierName } from "@/lib/types";

/** The run's score as a small cream pill; points just added pop up beside it in gold. */
export function ScorePill({ score }: { score: number }) {
  const last = useRef(score);
  const [pop, setPop] = useState<{ n: number; at: number } | null>(null);
  useEffect(() => {
    const added = score - last.current;
    last.current = score;
    if (added > 0) setPop({ n: added, at: Date.now() });
  }, [score]);
  return (
    <span className="relative inline-flex">
      <span className="rounded-full border-2 border-navy bg-[#fff8e7] px-2.5 font-display text-sm font-semibold leading-6 tabular-nums text-navy">
        <span className="sr-only">Score: </span>
        {score} pts
      </span>
      {pop && (
        <span key={pop.at} aria-hidden className="rc-score-pop" onAnimationEnd={() => setPop(null)}>
          +{pop.n}
        </span>
      )}
    </span>
  );
}

const LADDER: TierName[] = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];

/** Rarer is better, said with the grades: D C B A A+ in their colours. */
export function GradeLadder() {
  const theme = useTierTheme();
  return (
    <span className="flex items-center gap-1" role="img" aria-label="Rarer answers get better grades: D, C, B, A, A+">
      {LADDER.map((t, i) => (
        <GradeBadge key={t} style={styleOf(theme, t)} size={14} tilt={i % 2 ? 3 : -3} name="" />
      ))}
    </span>
  );
}
