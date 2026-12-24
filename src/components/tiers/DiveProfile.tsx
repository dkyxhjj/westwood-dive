"use client";

/**
 * "You dove 210 ft": the whole run on the Report Card results. The sea from the surface to the
 * floor (the most the run can score), a line stepping down once per question, a dot in each
 * grade's colour and the bear at the final depth. Worked out from the saved summary's slots, so
 * older saved results get it too. The line draws once, right after the game ends; coming back to
 * the page later, it is already drawn.
 */
import { useEffect, useState, type CSSProperties } from "react";
import { depthsAfter } from "@/lib/dive";
import { styleOf } from "@/lib/tierThemes";
import type { TierName } from "@/lib/types";
import { useGame } from "@/store/game";
import { useTierTheme } from "../theme/TierThemeProvider";
import { BEAR, SEA_SVG_STOPS } from "./DiveScene";
import "./sea.css";

const N = "#0f1f3a";
const W = 360;
const H = 140;
/** Runs drawn already on this page, so going back and forth doesn't draw one again. */
const drawn = new Set<string>();

export function DiveProfile({ slots, max, runId }: { slots: { tier: TierName | null; points: number }[]; max: number; runId?: string }) {
  const theme = useTierTheme();
  // right after the game: the run just finished and this page is showing it
  const fresh = useGame((s) => !!runId && s.phase === "done" && s.summary?.runId === runId);
  const [draw] = useState(() => fresh && !drawn.has(runId!));
  useEffect(() => {
    if (runId && fresh) drawn.add(runId);
  }, [fresh, runId]);

  const depths = depthsAfter(slots.map((s) => s.points));
  const total = depths.at(-1) ?? 0;
  const step = slots.length > 1 ? (W - 96) / (slots.length - 1) : 0;
  const x = (i: number) => 52 + i * step;
  const y = (ft: number) => 26 + (max > 0 ? Math.min(ft, max) / max : 0) * (H - 46);
  const line = `M26 22${depths.map((ft, i) => `L${x(i)} ${y(ft)}`).join("")}`;
  const bearY = Math.min(H - 60, Math.max(2, y(total) - 30));

  return (
    <div className={`sea-profile mt-3 ${draw ? "sea-draw" : ""}`}>
      <h3>You dove {total} ft</h3>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Depth after each question: ${depths.join(", ")} feet`}>
        <defs>
          <linearGradient id="sea-profile" x1="0" y1="0" x2="0" y2="1" dangerouslySetInnerHTML={{ __html: SEA_SVG_STOPS }} />
        </defs>
        <rect width={W} height="26" fill="#cdeaff" />
        <rect y="26" width={W} height={H - 26} fill="url(#sea-profile)" />
        <path d={`M0 ${H - 14}q90-14 180-4t180-4V${H}H0z`} fill="#4a3d6b" />
        <path d="M0 20h26v5H0z" fill="#fff8e7" stroke={N} strokeWidth="1.5" />
        <path className="sea-line" pathLength={1} d={line} fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
        {depths.map((ft, i) => (
          <circle key={i} className="sea-dot" style={{ "--sea-i": i } as CSSProperties} cx={x(i)} cy={y(ft)} r="7" fill={styleOf(theme, slots[i].tier).color} stroke={N} strokeWidth="2" />
        ))}
        <text x="6" y={H - 3} fontSize="11" fontWeight="800" fill="#fff">
          {max} ft
        </text>
        <g className="sea-end">
          <svg x={W - 42} y={bearY} width="40" height="58" viewBox="0 0 200 290" overflow="visible" dangerouslySetInnerHTML={{ __html: BEAR }} />
        </g>
      </svg>
    </div>
  );
}
