"use client";

import { useEffect, useState } from "react";
import { tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";
import { BADGES } from "../theme/parts";
import { useTierTheme } from "../theme/TierThemeProvider";
import { TimedOutGraphic, TimedOutMark } from "./TimedOutGraphic";
import "./tiers.css";

/**
 * The end-of-prompt graphic, filling its parent. A tap anywhere jumps to the final frame;
 * it never moves the run on.
 */
export function TierGraphic({ timeout, tier, answer = "", points = 0 }: { timeout?: boolean; tier?: TierName; answer?: string; points?: number }) {
  const [skip, setSkip] = useState(false);
  const name = timeout || !tier ? null : tierByName(tier).name;
  const { Reveal } = BADGES[useTierTheme().badge];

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

  return <div className={`tg-motion h-full w-full ${skip ? "tg-skip" : ""}`}>{name ? <Reveal tier={name} answer={answer} points={points} /> : <TimedOutGraphic />}</div>;
}

/** Small version for the results list. */
export function TierMark({ tier, size }: { tier: TierName | null | undefined; size?: number }) {
  const { Mark } = BADGES[useTierTheme().badge];
  return tier ? <Mark tier={tierByName(tier).name} size={size} /> : <TimedOutMark size={size} />;
}
