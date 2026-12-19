"use client";

import { useEffect, useState } from "react";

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

/** Animated ring driven by the server deadline (through the measured clock offset). */
export function CountdownRing({ start, end, serverNow, preview }: { start: number; end: number; serverNow: () => number; preview?: boolean }) {
  const left = useMsLeft(end, serverNow);
  const frac = Math.min(1, left / Math.max(1, end - start));
  const r = 27;
  const c = 2 * Math.PI * r;
  const secs = Math.ceil(left / 1000);
  const color = preview ? "#0f1f3a" : ringColor(secs);
  return (
    <div className={`relative h-22 w-22 shrink-0 ${!preview && secs <= 5 ? "ring-pulse" : ""}`} role="timer" aria-label={preview ? `Starts in ${secs}` : `${secs} seconds left`}>
      <svg viewBox="0 0 64 64" className="h-22 w-22 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="#fff" fillOpacity="0.7" stroke="rgb(15 31 58 / 0.15)" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none text-navy">
        {preview && <span className="text-[0.6875rem] font-bold">Starts in</span>}
        <span className="font-display text-[1.75rem] font-medium tabular-nums">{secs}</span>
      </div>
    </div>
  );
}
