"use client";

import { useEffect, useState } from "react";

/** Animated ring driven by the server deadline (through the measured clock offset). */
export function CountdownRing({ start, end, serverNow, label }: { start: number; end: number; serverNow: () => number; label?: string }) {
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
  const total = Math.max(1, end - start);
  const left = Math.max(0, end - now);
  const frac = left / total;
  const r = 26;
  const c = 2 * Math.PI * r;
  const secs = Math.ceil(left / 1000);
  // blue on a cream disc, turning red for the last few seconds
  const color = frac > 0.15 ? "var(--color-blue)" : "#c0341d";
  return (
    <div className="relative h-18 w-18 shrink-0" role="timer" aria-label={`${secs} seconds left`}>
      <svg viewBox="0 0 64 64" className="h-18 w-18 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgb(11 27 51 / 0.12)" strokeWidth="4" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none text-navy">
        <span className="font-display text-base font-medium tabular-nums">{secs}</span>
        {label && <span className="text-sm">{label}</span>}
      </div>
    </div>
  );
}
