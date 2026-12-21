"use client";

import { useEffect, useState } from "react";
import { ANSWER_MS } from "@/lib/time";

/** Milliseconds until `end` on the server's clock, updated every frame. */
export function useMsLeft(end: number, serverNow: () => number): number {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setNow(serverNow());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [serverNow]);
  return Math.max(0, end - now);
}

/** Navy, amber from 10 seconds, coral from 5. */
export const ringColor = (secs: number) => (secs <= 5 ? "#ff8a5b" : secs <= 10 ? "#c27803" : "#0f1f3a");

/** The Report Card's accent red, for the last 10 seconds. */
const RC_RED = "#d64545";

/**
 * Animated ring driven by the server deadline (through the measured clock offset). `school` is the
 * Report Card's: a cream face with a thick navy rim and a navy ring that empties, turning red with
 * one small shake under 10 seconds.
 */
export function CountdownRing({ end, serverNow, school = false }: { end: number; serverNow: () => number; school?: boolean }) {
  const left = useMsLeft(end, serverNow);
  const frac = Math.min(1, left / ANSWER_MS);
  const r = 27;
  const c = 2 * Math.PI * r;
  const secs = Math.ceil(left / 1000);
  if (school) {
    const late = secs < 10;
    const color = late ? RC_RED : "#0b1b33";
    return (
      <div className={`relative h-22 w-22 shrink-0 ${late ? "rc-timer-shake" : ""}`} role="timer" aria-label={`${secs} seconds left`}>
        <svg viewBox="0 0 64 64" className="h-22 w-22 -rotate-90 overflow-visible">
          <circle cx="33.5" cy="33.5" r="30" fill="#0b1b33" />
          <circle cx="32" cy="32" r="30" fill="#fff8e7" stroke="#0b1b33" strokeWidth="3" />
          <circle cx="32" cy="32" r={r - 3} fill="none" stroke="rgb(11 27 51 / 0.12)" strokeWidth="5" />
          <circle cx="32" cy="32" r={r - 3} fill="none" stroke={color} strokeWidth="5" strokeDasharray={2 * Math.PI * (r - 3)} strokeDashoffset={2 * Math.PI * (r - 3) * (1 - frac)} />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center leading-none" style={{ color }}>
          <span className="font-display text-[1.75rem] font-semibold tabular-nums">{secs}</span>
        </div>
      </div>
    );
  }
  const color = ringColor(secs);
  return (
    <div className={`relative h-22 w-22 shrink-0 ${secs <= 5 ? "ring-pulse" : ""}`} role="timer" aria-label={`${secs} seconds left`}>
      <svg viewBox="0 0 64 64" className="h-22 w-22 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="#fff" fillOpacity="0.7" stroke="rgb(15 31 58 / 0.15)" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none text-navy">
        <span className="font-display text-[1.75rem] font-medium tabular-nums">{secs}</span>
      </div>
    </div>
  );
}
