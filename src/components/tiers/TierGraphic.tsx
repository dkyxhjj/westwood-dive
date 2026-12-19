"use client";

import { useEffect, useState } from "react";
import { tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";
import { CommonGraphic, CommonMark } from "./CommonGraphic";
import { EpicGraphic, EpicMark } from "./EpicGraphic";
import { LegendaryGraphic, LegendaryMark } from "./LegendaryGraphic";
import { RareGraphic, RareMark } from "./RareGraphic";
import { TimedOutGraphic, TimedOutMark } from "./TimedOutGraphic";
import { UncommonGraphic, UncommonMark } from "./UncommonGraphic";

const GRAPHICS = { Common: CommonGraphic, Uncommon: UncommonGraphic, Rare: RareGraphic, Epic: EpicGraphic, Legendary: LegendaryGraphic };
const MARKS = { Common: CommonMark, Uncommon: UncommonMark, Rare: RareMark, Epic: EpicMark, Legendary: LegendaryMark };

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

  const Graphic = name ? GRAPHICS[name] : null;
  return <div className={`tg-motion h-full w-full ${skip ? "tg-skip" : ""}`}>{Graphic ? <Graphic answer={answer} points={points} /> : <TimedOutGraphic />}</div>;
}

/** Small version for the results list. */
export function TierMark({ tier }: { tier: TierName | null | undefined }) {
  if (!tier) return <TimedOutMark />;
  const Mark = MARKS[tierByName(tier).name as keyof typeof MARKS];
  return <Mark />;
}
