"use client";

/** The components a preset picks by name (see tierThemes.ts). */
import type { CSSProperties } from "react";
import { GradeBadge } from "./GradeBadge";
import { useTierTheme } from "./TierThemeProvider";
import { SquareRow, TierPills } from "../ScoreSquares";
import { SCENES, TierDot } from "../tiers/DepthScene";
import { TimedOutGraphic, TimedOutMark } from "../tiers/TimedOutGraphic";
import { styleOf, type TierTheme } from "@/lib/tierThemes";
import type { TierName } from "@/lib/types";
import type { FinishSummary } from "@/store/game";

interface Badge {
  /** The small icon on result cards. */
  Mark: (p: { tier: TierName; size?: number }) => React.ReactNode;
  /** The tier named beside an answer. */
  Chip: (p: { tier: TierName; size: "sm" | "lg" }) => React.ReactNode;
  /** The end-of-prompt card with the answer and its points. */
  Reveal: (p: { tier: TierName; answer: string; points: number }) => React.ReactNode;
  /** The small icon for a prompt with no accepted answer. */
  MissMark: (p: { size?: number }) => React.ReactNode;
  /** The end-of-prompt card when time ran out. */
  Out: () => React.ReactNode;
}

/** Counts up from zero; hidden from screen readers, which get announce() instead. */
const Points = ({ points }: { points: number }) => <p aria-hidden className="tg-points" style={{ "--tg-to": points } as CSSProperties} />;
const answerClass = (answer: string) => `tg-answer ${answer.length > 28 ? "tg-answer-long" : ""}`;

const gem: Badge = {
  Mark: TierDot,
  MissMark: TimedOutMark,
  Out: TimedOutGraphic,
  Chip: function GemChip({ tier, size }) {
    const style = styleOf(useTierTheme(), tier);
    const cls = size === "lg" ? "px-4 py-1.5 text-lg" : "px-2.5 py-0.5 text-xs";
    return (
      <span className={`inline-flex items-center rounded-full font-medium tracking-wide text-navy ${cls}`} style={{ background: style.color }}>
        {style.label}
      </span>
    );
  },
  /** The answer, tier and points over that tier's scene. */
  Reveal: function DiveCard({ tier, answer, points }) {
    const { label, color } = styleOf(useTierTheme(), tier);
    const { water, dark, draw: Draw } = SCENES[tier];
    return (
      <div className={`tg ${dark ? "tg-dark" : ""}`} style={{ background: `linear-gradient(to bottom, ${water[0]}, ${water[1]})` }}>
        <svg className="tg-scene" viewBox="0 0 320 240" preserveAspectRatio="xMidYMax slice" aria-hidden>
          <Draw />
        </svg>
        <div className="relative flex w-full flex-col items-center gap-1">
          <p className={answerClass(answer)}>{answer}</p>
          <p className="rounded-full border-2 border-[#0f1f3a] px-3 text-sm font-bold text-[#0f1f3a]" style={{ background: color }}>
            {label}
          </p>
          <Points points={points} />
        </div>
      </div>
    );
  },
};

const grade: Badge = {
  MissMark: function MissGrade({ size = 32 }) {
    return <GradeBadge style={useTierTheme().missed} size={size} />;
  },
  /** The same test paper, with a failing grade. */
  Out: function FailedPaper() {
    return (
      <div className="tg tg-paper justify-center">
        <p className="tg-answer">Time's up</p>
        <span className="tg-stamp">
          <GradeBadge style={useTierTheme().missed} size={112} />
        </span>
        <p aria-hidden>0 points</p>
      </div>
    );
  },
  Mark: function GradeMark({ tier, size = 32 }) {
    return <GradeBadge style={styleOf(useTierTheme(), tier)} size={size} />;
  },
  Chip: function GradeChip({ tier, size }) {
    return <GradeBadge style={styleOf(useTierTheme(), tier)} size={size === "lg" ? 44 : 26} />;
  },
  /** A test paper with the grade stamped on it. */
  Reveal: function TestPaper({ tier, answer, points }) {
    return (
      <div className="tg tg-paper justify-center">
        <p className={answerClass(answer)}>{answer}</p>
        <span className="tg-stamp">
          <GradeBadge style={styleOf(useTierTheme(), tier)} size={112} />
        </span>
        <Points points={points} />
      </div>
    );
  },
};

export const BADGES: Record<TierTheme["badge"], Badge> = { gem, grade };

interface Results {
  /** The top of the finished screen: the score, prompt by prompt. */
  Head: (p: { slots: FinishSummary["slots"]; total: number; max: number }) => React.ReactNode;
  /** How many of each tier, further down. */
  Tally: (p: { slots: FinishSummary["slots"] }) => React.ReactNode;
}

const Score = ({ total, max }: { total: number; max: number }) => (
  <p className="font-display font-medium tabular-nums">
    <span className="text-[3.5rem] leading-none">{total}</span> <span className="text-xl text-muted">/ {max}</span>
  </p>
);

const squares: Results = {
  Head: ({ slots, total, max }) => (
    <>
      <Score total={total} max={max} />
      <SquareRow slots={slots} />
    </>
  ),
  Tally: TierPills,
};

const reportCard: Results = {
  Head: function ReportCard({ slots, total, max }) {
    const theme = useTierTheme();
    return (
      <div className="w-full text-left">
        <h2 className="border-b-2 border-navy pb-1 text-center text-2xl font-medium">Report card</h2>
        <ol>
          {slots.map((s, i) => (
            <li key={i} className="flex items-center gap-2 border-b border-navy/20 py-1">
              <span className="w-4 shrink-0 text-xs font-bold text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 break-words text-sm leading-snug">{s.prompt}</span>
              <GradeBadge style={styleOf(theme, s.tier)} size={34} />
            </li>
          ))}
        </ol>
        <div className="flex items-center justify-between border-t-2 border-navy pt-1">
          <span className="font-display text-lg font-medium">Total score</span>
          <Score total={total} max={max} />
        </div>
      </div>
    );
  },
  Tally: () => null,
};

export const RESULTS: Record<TierTheme["results"], Results> = { squares, reportCard };
