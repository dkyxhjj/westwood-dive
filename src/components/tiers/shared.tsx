import type { CSSProperties } from "react";
import "./tiers.css";

export interface TierProps {
  answer: string;
  points: number;
}

export const answerClass = (answer: string) => (answer.length > 28 ? "tg-answer tg-answer-long" : "tg-answer");

/** The "+N" line; counts up from zero. Hidden from screen readers, which get announce() instead. */
export function Points({ to, delay = 0, duration = 0.5 }: { to: number; delay?: number; duration?: number }) {
  return <p aria-hidden className="tg-points" style={{ "--tg-to": to, "--tg-delay": `${delay}s`, "--tg-dur": `${duration}s` } as CSSProperties} />;
}

/** The catalog card that Common and Uncommon share. */
export function LibraryCard({ answer, points, stamp, ink, children }: TierProps & { stamp: string; ink: string; children?: React.ReactNode }) {
  return (
    <div className="tg tg-library">
      <p className={`${answerClass(answer)} tg-type`}>{answer}</p>
      {children}
      <span className="tg-stamp my-2" style={{ color: ink }}>
        {stamp}
      </span>
      <Points to={points} delay={0.25} duration={0.35} />
    </div>
  );
}

/** Small results-row version of a stamp. */
export function StampMark({ label, ink }: { label: string; ink: string }) {
  return (
    <span role="img" aria-label={label} className="inline-block -rotate-6 rounded border-[3px] border-double px-1 text-[0.625rem] font-extrabold uppercase leading-4 tracking-wider" style={{ color: ink, borderColor: ink }}>
      {label}
    </span>
  );
}
