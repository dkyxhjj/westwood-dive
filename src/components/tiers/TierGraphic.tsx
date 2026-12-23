"use client";

import { useEffect, useState } from "react";
import { tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";
import { BADGES } from "../theme/parts";
import { useTierTheme } from "../theme/TierThemeProvider";
import "./tiers.css";

/**
 * The end-of-prompt graphic, filling its parent. A tap anywhere jumps to the final frame;
 * it never moves the run on. `prompt` is shown small along the top, so it can be read again.
 */
export function TierGraphic({ timeout, tier, answer = "", points = 0, prompt, note }: { timeout?: boolean; tier?: TierName; answer?: string; points?: number; prompt?: string; note?: string | string[] }) {
  const [skip, setSkip] = useState(false);
  const name = timeout || !tier ? null : tierByName(tier).name;
  const { Reveal, Out } = BADGES[useTierTheme().badge];
  const notes = note === undefined ? [] : [note].flat().filter(Boolean);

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

  return (
    <div className={`tg-motion relative h-full w-full ${skip ? "tg-skip" : ""} ${prompt ? "tg-with-prompt" : ""} ${notes.length ? "tg-with-note" : ""} ${notes.length > 1 ? "tg-with-notes" : ""}`}>
      {name ? <Reveal tier={name} answer={answer} points={points} /> : <Out />}
      {prompt && <p className="tg-prompt">{prompt}</p>}
      {notes.length > 0 && (
        <div className="tg-notes">
          {notes.map((n) => (
            <p key={n} className="tg-note">
              {n}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Small version for the results list. */
export function TierMark({ tier, size }: { tier: TierName | null | undefined; size?: number }) {
  const { Mark, MissMark } = BADGES[useTierTheme().badge];
  return tier ? <Mark tier={tierByName(tier).name} size={size} /> : <MissMark size={size} />;
}
