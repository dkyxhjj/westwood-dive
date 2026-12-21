"use client";

import { useEffect, useRef, useState } from "react";
import { useMsLeft } from "./CountdownRing";
import { GradeBadge } from "./theme/GradeBadge";
import { Mascot } from "./theme/Mascot";
import { useTierTheme } from "./theme/TierThemeProvider";
import { TIERS } from "@/lib/scoring";
import { styleOf } from "@/lib/tierThemes";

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

/** The teacher's key in the card's corner: each grade's badge over its points, Common to Legendary. */
export function GradingKey() {
  const theme = useTierTheme();
  const tiers = [...TIERS].reverse();
  return (
    <div className="pq-key" role="img" aria-label={`Grading key: ${tiers.map((t) => `${styleOf(theme, t.name).label} ${t.points}`).join(", ")}`}>
      {tiers.map((t, i) => (
        <span key={t.name} className="flex flex-col items-center gap-0.5">
          <GradeBadge style={styleOf(theme, t.name)} size={16} tilt={i % 2 ? 3 : -3} name="" />
          <span className="font-display text-[10px] font-semibold leading-none tabular-nums text-navy">{t.points}</span>
        </span>
      ))}
    </div>
  );
}

/** Three wobbly pale-blue writing lines under the prompt, filling their (positioned) parent. */
export function WritingLines() {
  return (
    <svg aria-hidden className="pq-lines" viewBox="0 0 300 48" preserveAspectRatio="none">
      <g fill="none" stroke="#8fb8e6" strokeWidth="1.5" strokeLinecap="round">
        <path d="M1 9 C 60 7, 110 11, 160 9 S 250 7, 299 10" vectorEffect="non-scaling-stroke" />
        <path d="M1 25 C 70 27, 120 23, 175 25 S 255 27, 299 24" vectorEffect="non-scaling-stroke" />
        <path d="M1 41 C 55 39, 115 43, 165 40 S 240 42, 299 41" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

/** A short red margin doodle down the card's left side. */
export function MarginDoodle() {
  return (
    <svg aria-hidden className="pq-margin" viewBox="0 0 6 100" preserveAspectRatio="none">
      <path d="M3 2 C 1.5 20, 4.5 38, 3 55 S 1.8 82, 3.4 98" fill="none" stroke="#d64545" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A wobbly hand-drawn line, for the blank in the answer box. */
export function BlankDoodle() {
  return (
    <svg aria-hidden className="pointer-events-none absolute bottom-3 left-5 right-16 h-2" viewBox="0 0 200 8" preserveAspectRatio="none">
      <path d="M1 4.5 C 30 2.5, 55 6, 85 4 S 140 2.5, 170 5 S 192 4, 199 3.5" fill="none" stroke="#0b1b33" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A pencil, for the submit button. */
export function PencilIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f1f3a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z" />
      <path d="M14 6.6l3.4 3.4M4 20l4.6-1.2" />
    </svg>
  );
}

/** What this prompt has turned down, each struck through in red; a hint until there is one. */
export function TriedChips({ tried }: { tried: string[] }) {
  if (!tried.length) return <p className="pq-hint">Think rarer for a better grade ✎</p>;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="font-hand text-lg leading-none text-[#fff8e7]">Tried:</span>
      <ul className="contents" aria-label="Tried">
        {tried.map((t) => (
          <li key={t} className="pq-tried">
            <span className="sr-only">Turned down: </span>
            {t}
            <svg aria-hidden className="pq-strike" viewBox="0 0 100 10" preserveAspectRatio="none">
              <path d="M2 6.5 C 25 4, 45 7, 70 4.5 S 92 5, 98 3.5" fill="none" stroke="#d64545" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The mascot's pencil, held up beside it. */
function MascotPencil() {
  return (
    <svg aria-hidden className="pq-pencil" viewBox="0 0 40 14">
      <path d="M2 7l7-4.5h24l5 4.5-5 4.5H9z" fill="#ffd100" stroke="#0b1b33" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 2.5v9" stroke="#0b1b33" strokeWidth="1.5" />
      <path d="M2 7l4-2.5v5z" fill="#0b1b33" />
      <path d="M33 2.5l5 4.5-5 4.5z" fill="#ff8a9a" stroke="#0b1b33" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

type Mood = "neutral" | "happy" | "nervous";

/**
 * The one mascot on the play screen, peeking up at the bottom right with a pencil. Happy after a
 * right answer, sweating under 5 seconds, otherwise neutral. Uses /mascot/great.png and rough.png
 * for those faces once they exist, and draws sparkles or a sweat drop over it either way.
 */
export function PlayMascot({ deadline, serverNow, correct }: { deadline: number | null; serverNow: () => number; correct: boolean }) {
  return deadline !== null && !correct ? <Clocked deadline={deadline} serverNow={serverNow} /> : <Face mood={correct ? "happy" : "neutral"} />;
}

function Clocked({ deadline, serverNow }: { deadline: number; serverNow: () => number }) {
  const left = useMsLeft(deadline, serverNow);
  return <Face mood={left > 0 && left <= 5000 ? "nervous" : "neutral"} />;
}

function Face({ mood }: { mood: Mood }) {
  return (
    <span aria-hidden className="pq-mascot" data-mood={mood}>
      <Mascot key={mood} size={56} mood={mood === "happy" ? "great" : mood === "nervous" ? "rough" : undefined} />
      <MascotPencil />
      {mood === "nervous" && (
        <svg className="pq-sweat" viewBox="0 0 12 16">
          <path d="M6 1C4 5 1.5 8 1.5 10.5a4.5 4.5 0 0 0 9 0C10.5 8 8 5 6 1z" fill="#8fd0ff" stroke="#0b1b33" strokeWidth="1.4" />
        </svg>
      )}
      {mood === "happy" && (
        <svg className="pq-sparkles" viewBox="0 0 40 24">
          <path d="M8 2l1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4z" fill="#ffd100" stroke="#0b1b33" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M32 10l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#ffd100" stroke="#0b1b33" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

/** A faint coffee ring on the page behind the card. */
export function CoffeeRing() {
  return (
    <svg aria-hidden className="pq-stain" viewBox="0 0 120 120">
      <path d="M60 10c28 0 50 21 50 49s-23 51-51 51S10 88 10 60 32 10 60 10z" fill="none" stroke="#3b2416" strokeWidth="6" strokeLinecap="round" strokeDasharray="210 14 60 8 30" />
      <path d="M62 18c22 1 41 19 40 43" fill="none" stroke="#3b2416" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="104" cy="100" r="4" fill="#3b2416" />
    </svg>
  );
}
