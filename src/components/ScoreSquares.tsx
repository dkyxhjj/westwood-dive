"use client";

import { useState } from "react";
import { TIERS, tierByName } from "@/lib/scoring";
import type { FinishSummary } from "@/store/game";

/** "1 Epic · 2 Rare · 1 missed", rarest first. */
export function tierLine(slots: FinishSummary["slots"]): string {
  const parts = TIERS.map((t) => [slots.filter((s) => s.tier && tierByName(s.tier).name === t.name).length, t.name] as const);
  parts.push([slots.filter((s) => !s.tier).length, "missed" as never]);
  return parts
    .filter(([n]) => n > 0)
    .map(([n, name]) => `${n} ${name}`)
    .join(" · ");
}

/** One square per prompt, filled with its tier's colour. */
function Square({ color }: { color: string }) {
  return (
    <span className="result-square relative mx-auto block h-8 w-8" style={{ background: color }}>
      <span className="absolute left-[3px] top-[3px] h-1.5 w-2.5 rounded-full bg-white/80" />
    </span>
  );
}

const MISSED_COLOR = "#2b303b";

/** The counts of tierLine as pills, each in its tier's colour. */
export function TierPills({ slots }: { slots: FinishSummary["slots"] }) {
  return (
    <ul className="flex flex-wrap justify-center gap-1.5">
      {tierLine(slots)
        .split(" · ")
        .map((part) => {
          const color = TIERS.find((t) => part.endsWith(t.name))?.color ?? MISSED_COLOR;
          return (
            <li key={part} className="rounded-full border-2 px-2.5 text-sm font-semibold text-navy" style={{ borderColor: color, background: `color-mix(in srgb, ${color} 22%, white)` }}>
              {part}
            </li>
          );
        })}
    </ul>
  );
}

/** The seven squares; hover, focus or tap shows a square's tier name. */
export function SquareRow({ slots }: { slots: FinishSummary["slots"] }) {
  const [shown, setShown] = useState<number | null>(null);
  return (
    <div className="flex justify-center gap-1 pb-4">
      {slots.map((s, i) => {
        const tier = s.tier ? tierByName(s.tier) : null;
        const name = tier?.name ?? "Missed";
        return (
          <button key={i} type="button" aria-label={`Prompt ${i + 1}: ${name}`} onClick={() => setShown(shown === i ? null : i)} className="group relative w-9">
            <Square color={tier?.color ?? MISSED_COLOR} />
            <span className={`pointer-events-none absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap text-xs font-semibold ${shown === i ? "visible" : "invisible group-hover:visible group-focus-visible:visible"}`}>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
