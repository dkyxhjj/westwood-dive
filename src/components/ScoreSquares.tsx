"use client";

import { useState } from "react";
import { useTierTheme } from "./theme/TierThemeProvider";
import { TIERS, tierByName } from "@/lib/scoring";
import { CLASSIC, styleOf, type TierTheme } from "@/lib/tierThemes";
import type { TierName } from "@/lib/types";
import type { FinishSummary } from "@/store/game";

/** "1 Epic · 2 Rare · 1 missed", rarest first, each with the tier it counts. */
function tally(slots: FinishSummary["slots"], theme: TierTheme) {
  const parts = TIERS.map((t) => ({ tier: t.name as TierName | null, n: slots.filter((s) => s.tier && tierByName(s.tier).name === t.name).length, word: theme.tiers[t.name].label }));
  parts.push({ tier: null, n: slots.filter((s) => !s.tier).length, word: "missed" });
  return parts.filter((p) => p.n > 0).map((p) => ({ tier: p.tier, text: `${p.n} ${p.word}` }));
}

export const tierLine = (slots: FinishSummary["slots"], theme: TierTheme = CLASSIC) =>
  tally(slots, theme)
    .map((p) => p.text)
    .join(" · ");

/** One square per prompt, filled with its tier's colour. */
function Square({ color }: { color: string }) {
  return (
    <span className="result-square relative mx-auto block h-8 w-8" style={{ background: color }}>
      <span className="absolute left-[3px] top-[3px] h-1.5 w-2.5 rounded-full bg-white/80" />
    </span>
  );
}

/** The counts of tierLine as pills, each in its tier's colour. */
export function TierPills({ slots }: { slots: FinishSummary["slots"] }) {
  const theme = useTierTheme();
  return (
    <ul className="flex flex-wrap justify-center gap-1.5">
      {tally(slots, theme).map(({ tier, text }) => {
        const { color } = styleOf(theme, tier);
        return (
          <li key={text} className="rounded-full border-2 px-2.5 text-sm font-semibold text-navy" style={{ borderColor: color, background: `color-mix(in srgb, ${color} 22%, white)` }}>
            {text}
          </li>
        );
      })}
    </ul>
  );
}

/** The seven squares; hover, focus or tap shows a square's tier name. */
export function SquareRow({ slots }: { slots: FinishSummary["slots"] }) {
  const theme = useTierTheme();
  const [shown, setShown] = useState<number | null>(null);
  return (
    <div className="flex justify-center gap-1 pb-4">
      {slots.map((s, i) => {
        const { color, label: name } = styleOf(theme, s.tier);
        return (
          <button key={i} type="button" aria-label={`Prompt ${i + 1}: ${name}`} onClick={() => setShown(shown === i ? null : i)} className="group relative w-9">
            <Square color={color} />
            <span className={`pointer-events-none absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap text-xs font-semibold ${shown === i ? "visible" : "invisible group-hover:visible group-focus-visible:visible"}`}>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
