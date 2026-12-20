"use client";

import { useState } from "react";
import { useTierTheme } from "./theme/TierThemeProvider";
import { GradeBadge } from "./theme/GradeBadge";
import "./theme/reportCard.css";
import { tiltOf } from "@/lib/reportCard";
import { isReportCard, styleOf } from "@/lib/tierThemes";
import type { FinishSummary } from "@/store/game";
import { ReportMissed } from "./ReportMissed";
import { ENCOURAGEMENT } from "./tiers/TimedOutGraphic";
import { TierMark } from "./tiers/TierGraphic";

export interface SlotDetail {
  promptId: string;
  typed: string | null;
  /** Null until the dive's reveal is open. */
  percent: number | null;
}

/** A grey ripple: something was typed and none of it matched. */
function MissMark() {
  return (
    <svg width="44" height="44" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="15" fill="#d5dbe4" stroke="#0f1f3a" strokeWidth="2" />
      <ellipse cx="16" cy="18" rx="11" ry="4" fill="none" stroke="#5d6778" strokeWidth="1.500" />
      <ellipse cx="16" cy="18" rx="5" ry="1.800" fill="none" stroke="#5d6778" strokeWidth="1.500" />
    </svg>
  );
}

/** One prompt of a finished run. Tapping it shows one more line. */
export function ResultCard({
  index,
  slot,
  detail,
  report,
  children,
}: {
  index: number;
  slot: FinishSummary["slots"][number];
  detail?: SlotDetail;
  /** What a miss needs to open the report form. */
  report?: { runId: string; date: string; token?: string };
  /** Shown at the bottom of the card. */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const theme = useTierTheme();
  const tier = slot.tier ? styleOf(theme, slot.tier) : null;
  const typed = detail?.typed ?? slot.typed ?? null;
  const missed = !tier;
  // a report card grades a miss too (F, red); Classic keeps its neutral colours
  const missColor = theme.badge === "grade" ? theme.missed.color : null;
  // a report card shows a miss as "No answer", so what was typed moves into the line that opens
  const missLine = typed && isReportCard(theme) ? `You typed “${typed}”, which isn't on the list. ${ENCOURAGEMENT}` : ENCOURAGEMENT;
  const line = !tier ? missLine : detail?.percent != null ? `${detail.percent}% of players picked this` : `${theme.noun}: ${tier.label} (${slot.points} points)`;
  const extras = (
    <>
      {open && <p className="border-t-2 border-navy/15 px-3 py-2 text-sm font-semibold">{line}</p>}
      {missed && report && (
        <div className={isReportCard(theme) ? "px-4 pb-2" : "px-3 pb-3"}>
          <ReportMissed {...report} link promptId={detail?.promptId} promptText={slot.prompt} />
        </div>
      )}
      {children}
    </>
  );

  if (isReportCard(theme)) {
    const grade = tier ?? theme.missed;
    return (
      <li className="paper rc-panel relative overflow-hidden">
        {slot.tier === "Legendary" && (
          <span className="rc-ribbon" aria-hidden>
            <span>{grade.label}</span>
          </span>
        )}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-start gap-4 p-4 text-left">
          <span className="min-w-0 flex-1 break-words">
            <span className="flex items-start gap-2">
              <span className="rc-num font-grade">
                <span className="sr-only">Prompt </span>
                {index + 1}
              </span>
              <span className="pt-0.5 text-sm leading-5 text-muted">{slot.prompt}</span>
            </span>
            <span className={`mt-2 block font-grade text-[1.5rem] font-extrabold leading-tight tracking-tight ${tier ? "" : "text-muted"}`}>{tier ? slot.answer : "No answer"}</span>
          </span>
          <span className="flex w-14 shrink-0 flex-col items-center gap-2 pt-1">
            <GradeBadge style={grade} size={44} tilt={tiltOf(index)} seed={index} />
            <span className="rounded-full border-2 border-navy px-2 font-grade text-xs font-extrabold leading-4 tabular-nums" style={{ background: grade.color, color: grade.letter }}>
              +{slot.points}
            </span>
          </span>
        </button>
        {extras}
      </li>
    );
  }
  return (
    <li className="paper result-card overflow-hidden !border-l-4" style={{ borderLeftColor: tier?.color ?? missColor ?? "#6b7486" }}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-start gap-3 px-3 py-3 text-left">
        <span className="min-w-0 flex-1 break-words">
          <span className="block text-xs font-bold text-muted">
            <span className="sr-only">Prompt </span>
            {index + 1}
          </span>
          <span className="block text-sm leading-snug text-muted">{slot.prompt}</span>
          <span className="mt-1 block font-display text-[1.375rem] font-medium leading-tight text-heading">
            {tier ? (
              slot.answer
            ) : typed ? (
              <>
                <span className="sr-only">Not accepted: </span>
                <span className="line-through">{typed}</span>
              </>
            ) : (
              "No answer"
            )}
          </span>
        </span>
        <span className="flex w-20 shrink-0 flex-col items-center gap-1 text-center">
          <span aria-hidden className="flex">
            {!missed ? <TierMark tier={slot.tier} size={44} /> : typed && !missColor ? <MissMark /> : <TierMark tier={null} size={44} />}
          </span>
          <span className="text-xs font-bold uppercase leading-tight tracking-wide">{tier ? (theme.badge === "grade" ? `${theme.noun} ${tier.label}` : tier.label) : missColor ? `${theme.noun} ${theme.missed.label}` : typed ? "No match" : "Out of air"}</span>
          <span className="rounded-full border-2 border-navy px-2.5 text-sm font-bold tabular-nums text-navy" style={{ background: tier?.color ?? missColor ?? "#d5dbe4", color: (tier ?? (missColor ? theme.missed : null))?.letter }}>
            +{slot.points}
          </span>
        </span>
      </button>
      {extras}
    </li>
  );
}
