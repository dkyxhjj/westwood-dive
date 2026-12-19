"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";
import { SCENES, TierDot } from "./DepthScene";
import { TimedOutGraphic, TimedOutMark } from "./TimedOutGraphic";
import "./tiers.css";

/** The answer, tier and points over that tier's scene. */
function DiveCard({ tier, answer, points }: { tier: TierName; answer: string; points: number }) {
  const { name, color } = tierByName(tier);
  const { water, dark, draw: Draw } = SCENES[name];
  return (
    <div className={`tg ${dark ? "tg-dark" : ""}`} style={{ background: `linear-gradient(to bottom, ${water[0]}, ${water[1]})` }}>
      <svg className="tg-scene" viewBox="0 0 320 240" preserveAspectRatio="xMidYMax slice" aria-hidden>
        <Draw />
      </svg>
      <div className="relative flex w-full flex-col items-center gap-1">
        <p className={`tg-answer ${answer.length > 28 ? "tg-answer-long" : ""}`}>{answer}</p>
        <p className="rounded-full border-2 border-[#0f1f3a] px-3 text-sm font-bold text-[#0f1f3a]" style={{ background: color }}>
          {name}
        </p>
        {/* counts up from zero; hidden from screen readers, which get announce() instead */}
        <p aria-hidden className="tg-points" style={{ "--tg-to": points } as CSSProperties} />
      </div>
    </div>
  );
}

/**
 * The end-of-prompt graphic, filling its parent. A tap anywhere jumps to the final frame;
 * it never changes when the next prompt starts.
 */
export function TierGraphic({ timeout, tier, answer = "", points = 0 }: { timeout?: boolean; tier?: TierName; answer?: string; points?: number }) {
  const [skip, setSkip] = useState(false);
  const name = timeout || !tier ? null : tierByName(tier).name;

  useEffect(() => {
    const tap = () => setSkip(true);
    // a tap to skip must not close the phone keyboard
    const keepFocus = (e: MouseEvent) => {
      if (!(e.target as Element).closest("a, button, input, select, textarea")) e.preventDefault();
    };
    document.addEventListener("pointerdown", tap);
    document.addEventListener("mousedown", keepFocus);
    return () => {
      document.removeEventListener("pointerdown", tap);
      document.removeEventListener("mousedown", keepFocus);
    };
  }, []);

  useEffect(() => {
    // not every browser can vibrate (iPhone Safari can't)
    if (name === "Legendary" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(60);
  }, [name]);

  return <div className={`tg-motion h-full w-full ${skip ? "tg-skip" : ""}`}>{name ? <DiveCard tier={name} answer={answer} points={points} /> : <TimedOutGraphic />}</div>;
}

/** Small version for the results list. */
export function TierMark({ tier, size }: { tier: TierName | null | undefined; size?: number }) {
  return tier ? <TierDot tier={tierByName(tier).name} size={size} /> : <TimedOutMark size={size} />;
}
