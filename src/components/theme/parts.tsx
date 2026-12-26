"use client";

/** The components a preset picks by name (see tierThemes.ts). */
import type { CSSProperties } from "react";
import { GradeBadge } from "./GradeBadge";
import { Mascot } from "./Mascot";
import "./reportCard.css";
import { useTierTheme } from "./TierThemeProvider";
import { SquareRow, TierPills } from "../ScoreSquares";
import { SCENES, TierDot } from "../tiers/DepthScene";
import { DiveCard } from "../tiers/DiveScene";
import { DiveProfile } from "../tiers/DiveProfile";
import { TimedOutGraphic, TimedOutMark } from "../tiers/TimedOutGraphic";
import { mascotMood, overallTier, tiltOf } from "@/lib/reportCard";
import { styleOf, type TierTheme } from "@/lib/tierThemes";
import type { TierName } from "@/lib/types";
import type { FinishSummary } from "@/store/game";

interface Badge {
  /** The small icon on result cards. */
  Mark: (p: { tier: TierName; size?: number }) => React.ReactNode;
  /** The tier named beside an answer. */
  Chip: (p: { tier: TierName; size: "sm" | "lg" }) => React.ReactNode;
  /**
   * The end-of-prompt card with the answer and its points. `from` is the run's score before this
   * answer and `max` the most it can score (the dive's depth and its sea floor, in feet).
   */
  Reveal: (p: { tier: TierName; answer: string; points: number; from: number; max: number }) => React.ReactNode;
  /** The small icon for a prompt with no accepted answer. */
  MissMark: (p: { size?: number }) => React.ReactNode;
  /** The end-of-prompt card when time ran out. */
  Out: (p: { from: number; max: number }) => React.ReactNode;
  /** The card is the bear's dive: it lands, and the score waits for that (DiveScene.tsx). */
  dives: boolean;
}

/** Counts up from zero; hidden from screen readers, which get announce() instead. */
const Points = ({ points }: { points: number }) => <p aria-hidden className="tg-points" style={{ "--tg-to": points } as CSSProperties} />;
const answerClass = (answer: string) => `tg-answer ${answer.length > 28 ? "tg-answer-long" : ""}`;

const gem: Badge = {
  dives: false,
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
  dives: true,
  MissMark: function MissGrade({ size = 32 }) {
    return <GradeBadge style={useTierTheme().missed} size={size} />;
  },
  /** The bear stays at its depth (or belly flops at the surface), with a failing grade. */
  Out: function Missed({ from, max }) {
    return <DiveCard tier={null} grade={useTierTheme().missed} answer="Time's up" points={0} from={from} max={max} />;
  },
  Mark: function GradeMark({ tier, size = 32 }) {
    return <GradeBadge style={styleOf(useTierTheme(), tier)} size={size} />;
  },
  Chip: function GradeChip({ tier, size }) {
    return <GradeBadge style={styleOf(useTierTheme(), tier)} size={size === "lg" ? 44 : 26} />;
  },
  /** The bear dives one foot per point, with the answer and its grade on a slip beside it. */
  Reveal: function Dive({ tier, answer, points, from, max }) {
    return <DiveCard tier={tier} grade={styleOf(useTierTheme(), tier)} answer={answer} points={points} from={from} max={max} />;
  },
};

export const BADGES: Record<TierTheme["badge"], Badge> = { gem, grade };

interface Results {
  /** The top of the finished screen: the score, prompt by prompt. `rows` replaces a report card's plain rows. */
  Head: (p: { slots: FinishSummary["slots"]; total: number; max: number; average: number | null; runId?: string; rows?: React.ReactNode }) => React.ReactNode;
  /** How many of each tier, further down. */
  Tally: (p: { slots: FinishSummary["slots"] }) => React.ReactNode;
  /** Something sitting on the card's top edge, opposite the dive tab. */
  Corner?: (p: { total: number; max: number }) => React.ReactNode;
  /** The card's own classes (padding included), and whether the wave runs along its foot. */
  card: string;
  wave: boolean;
  /** Nothing under the score: no full-dive pill, rank line or average bar. */
  bare: boolean;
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
  card: "px-3 pb-9 pt-5",
  wave: true,
  bare: false,
};

const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** The mascot on the card's top edge, in the overall grade's mood. */
function CardMascot({ total, max }: { total: number; max: number }) {
  const mood = mascotMood(overallTier(total, max));
  return (
    <div className="absolute -top-8 right-4 z-10" data-mood={mood}>
      <Mascot key={mood} mood={mood} size={64} />
    </div>
  );
}

const reportCard: Results = {
  Head: function ReportCard({ slots, total, max, average, runId, rows }) {
    const theme = useTierTheme();
    const overall = styleOf(theme, overallTier(total, max));
    return (
      <div className="w-full text-left">
        {/* room on the right for the mascot */}
        <div className="flex items-center gap-2 pr-20">
          <h2 className="font-grade text-[2rem] font-extrabold leading-none tracking-tight">Report card</h2>
          <span className="rc-stamp" style={vars({ "--i": slots.length })}>
            <GradeBadge style={overall} size={48} tilt={4} seed={slots.length + 2} name={`Overall grade ${overall.label}`} />
          </span>
        </div>
        {rows ?? (
        <ol className="mt-4">
          {slots.map((s, i) => (
            <li key={i} className="rc-row flex min-h-10 items-center gap-2 py-1">
              <span className="rc-num font-grade">{i + 1}</span>
              <span className="min-w-0 flex-1 break-words text-sm leading-5">{s.prompt}</span>
              <span className="rc-stamp" style={vars({ "--i": i })}>
                <GradeBadge style={styleOf(theme, s.tier)} size={32} tilt={tiltOf(i)} seed={i} />
              </span>
            </li>
          ))}
        </ol>
        )}
        {/* the whole dive, between the grades and the total */}
        <DiveProfile slots={slots} max={max} runId={runId} />
        <div className="mt-2 border-t-[3px] border-navy pt-2">
          <p className="font-grade leading-none tabular-nums">
            <span className="sr-only">Total score: </span>
            <span className="text-[3.5rem] font-extrabold tracking-tight">{total}</span>
            <span className="ml-1 text-lg font-bold text-muted">/{max}</span>
          </p>
          {average !== null && <p className="mt-1 text-sm">Avg this dive: {average}</p>}
        </div>
      </div>
    );
  },
  Tally: () => null,
  Corner: CardMascot,
  card: "rc-card px-4 pb-4 pt-6",
  wave: false,
  bare: true,
};

export const RESULTS: Record<TierTheme["results"], Results> = { squares, reportCard };
