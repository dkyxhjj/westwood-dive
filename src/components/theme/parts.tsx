"use client";

/** The components a preset picks by name (see tierThemes.ts). */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { GradeBadge } from "./GradeBadge";
import "./reportCard.css";
import { Icon } from "../pool";
import type { Rank } from "../RankLine";
import { useTierTheme } from "./TierThemeProvider";
import { SquareRow, TierPills } from "../ScoreSquares";
import { SCENES, TierDot } from "../tiers/DepthScene";
import { TimedOutGraphic, TimedOutMark } from "../tiers/TimedOutGraphic";
import { categoryIcon, mascotMood, overallTier, tiltOf, type MascotMood } from "@/lib/reportCard";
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
  /** Where the run stands against the dive's other players. */
  Rank: (p: { total: number; max: number; rank: Rank }) => React.ReactNode;
  /** Something sitting on the card's top edge, opposite the dive tab. */
  Corner?: (p: { total: number; max: number }) => React.ReactNode;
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
  Rank: ({ rank: { betterThan } }) =>
    betterThan === null ? null : (
      <p className="flex items-center gap-1.5 rounded-full border-2 border-navy bg-white/70 px-3 py-0.5 text-sm font-semibold">
        <Icon size={16}>
          <path d="M4 20V12M12 20V4M20 20v-5" />
        </Icon>
        Better than {betterThan}% of players
      </p>
    ),
};

const vars = (v: Record<string, string | number>) => v as CSSProperties;
const SPARKS = [0, 60, 120, 180, 240, 300];

/** Until a real picture is in /public/mascot/<mood>.png, a face stands in. */
const FACES: Record<MascotMood, string> = { great: "🤩", ok: "🙂", rough: "😬" };

/** Shows the picture only once it has loaded, so a missing file leaves the face, not a broken image. */
function Mascot({ total, max }: { total: number; max: number }) {
  const mood = mascotMood(overallTier(total, max));
  const img = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  useEffect(() => {
    // it may have loaded before React was listening
    const el = img.current;
    if (el?.complete && el.naturalWidth > 0) setLoaded(mood);
  }, [mood]);
  return (
    <div className="absolute -top-10 right-4 z-10" data-mood={mood}>
      <div className="rc-mascot">
        {loaded !== mood && <span aria-hidden>{FACES[mood]}</span>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} src={`/mascot/${mood}.png`} alt="" onLoad={() => setLoaded(mood)} style={loaded === mood ? undefined : { display: "none" }} />
      </div>
    </div>
  );
}

const CONFETTI_COLORS = ["#ffc21a", "#14b3a0", "#3dbb4f", "#ff8a1f", "#ef3b2d", "#ffffff"];

/** A light burst of paper, once. Hidden under reduced motion. */
function Confetti() {
  return (
    <div className="rc-confetti" aria-hidden>
      {Array.from({ length: 26 }, (_, i) => (
        <i
          key={i}
          style={vars({
            left: `${(i * 37 + 5) % 100}%`,
            background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDelay: `${(i % 7) * 0.07}s`,
            animationDuration: `${1.5 + (i % 5) * 0.18}s`,
            "--dx": `${((i * 53) % 70) - 35}px`,
            "--r": `${(i % 2 ? 1 : -1) * (200 + i * 23)}deg`,
          })}
        />
      ))}
    </div>
  );
}

const reportCard: Results = {
  Head: function ReportCard({ slots, total, max }) {
    const theme = useTierTheme();
    const overall = styleOf(theme, overallTier(total, max));
    return (
      <div className="w-full text-left" style={vars({ "--n": slots.length })}>
        <div className="flex items-center justify-center gap-3 border-b-[3px] border-navy pb-2">
          <h2 className="text-2xl font-medium">Report card</h2>
          <span className="rc-overall">
            <GradeBadge style={overall} size={64} tilt={8} name={`Overall grade ${overall.label}`} />
          </span>
        </div>
        <ol className="mt-1.5 overflow-hidden rounded-xl">
          {slots.map((s, i) => {
            const style = styleOf(theme, s.tier);
            return (
              <li key={i} className="rc-row flex items-center gap-2 px-2 py-1.5">
                <span className="w-4 shrink-0 text-xs font-bold text-muted">{i + 1}</span>
                <span aria-hidden className="shrink-0 text-lg leading-none">
                  {categoryIcon(s.category)}
                </span>
                <span className="min-w-0 flex-1 break-words text-sm leading-snug">{s.prompt}</span>
                <span className="rc-pop" style={vars({ "--i": i })}>
                  <GradeBadge style={style} size={38} tilt={tiltOf(i)} />
                  {style.sparkle && (
                    <span className="rc-burst" aria-hidden>
                      {SPARKS.map((a) => (
                        <i key={a} style={vars({ "--a": `${a}deg` })} />
                      ))}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="mt-1.5 flex items-center justify-between border-t-[3px] border-navy pt-2">
          <span className="font-display text-lg font-medium">Total score</span>
          <p className="font-display tabular-nums">
            <span className="rc-total text-[3.5rem] leading-none">{total}</span> <span className="text-xl font-medium text-muted">/ {max}</span>
          </p>
        </div>
      </div>
    );
  },
  Tally: () => null,
  /** A chunky bar: how far you got, with the dive's average marked. Confetti for beating it. */
  Rank: function ReportRank({ total, max, rank: { betterThan, average } }) {
    const pct = (v: number) => (max > 0 ? Math.min(100, Math.max(0, (v / max) * 100)) : 0);
    // labels stay inside the card; the bar itself shows the true spot
    const at = (p: number) => `${Math.min(90, Math.max(10, p))}%`;
    const you = pct(total);
    const avg = average === null ? null : pct(average);
    return (
      <div className="w-full px-2 pb-1 pt-8">
        {average !== null && total > average && <Confetti />}
        <div className="rc-bar" role="img" aria-label={`You: ${total} of ${max}${average === null ? "" : `. Average: ${average}`}`}>
          <div className="rc-fill" style={{ width: `${you}%` }} data-empty={you === 0 ? "" : undefined} />
          {avg !== null && <span className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-navy" style={{ left: `${avg}%` }} />}
          <span className="rc-marker bottom-full mb-1" style={{ left: at(you) }}>
            <span className="rc-tag bg-gold text-navy">You</span>
          </span>
          {avg !== null && (
            <span className="rc-marker top-full mt-1.5" style={{ left: at(avg) }}>
              <span className="rc-tag bg-white text-navy">Avg {average}</span>
            </span>
          )}
        </div>
        {avg !== null && <div className="h-7" />}
        {betterThan !== null && <p className="mt-2 text-center text-sm font-semibold">Better than {betterThan}% of players</p>}
      </div>
    );
  },
  Corner: Mascot,
};

export const RESULTS: Record<TierTheme["results"], Results> = { squares, reportCard };
