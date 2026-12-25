"use client";

import { useEffect, useRef, useState } from "react";
import { diveKind, landMs } from "@/lib/dive";
import { OVERALL_OUT_OF } from "@/lib/reportCard";
import { tierByName } from "@/lib/scoring";
import type { TierName } from "@/lib/types";
import { BADGES } from "../theme/parts";
import { useTierTheme } from "../theme/TierThemeProvider";
import { diveVars } from "./DiveScene";
import "./tiers.css";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The end-of-prompt graphic, filling its parent. A tap anywhere jumps to the final frame;
 * it never moves the run on. `prompt` is shown small along the top, so it can be read again.
 *
 * Under the Report Card it is the bear's dive: `depth` is the run's score before this answer
 * (0 where there is no run, as in the admin's preview) and `max` the most the run can score, its
 * sea floor. `landed` shows it already landed (a card brought back by a reload). `onLand` is
 * called once, when the bear lands: at once if it is shown landed, tapped, or motion is reduced,
 * and at once for Classic, which has no dive. Its `early` is true only when a tap cut the dive short.
 */
export function TierGraphic({
  timeout,
  tier,
  answer = "",
  points = 0,
  prompt,
  note,
  depth = 0,
  max = OVERALL_OUT_OF,
  landed = false,
  onLand,
}: {
  timeout?: boolean;
  tier?: TierName;
  answer?: string;
  points?: number;
  prompt?: string;
  note?: string | string[];
  depth?: number;
  max?: number;
  landed?: boolean;
  onLand?: (early: boolean) => void;
}) {
  const [skip, setSkip] = useState(landed);
  const name = timeout || !tier ? null : tierByName(tier).name;
  const { Reveal, Out, dives } = BADGES[useTierTheme().badge];
  const notes = note === undefined ? [] : [note].flat().filter(Boolean);
  const kind = diveKind(depth, name ? points : 0);

  // the landing happens once, however it comes
  const [down, setDown] = useState(false);
  const done = useRef(false);
  const onLandRef = useRef(onLand);
  onLandRef.current = onLand;
  const land = useRef((early: boolean) => {
    if (done.current) return;
    done.current = true;
    setDown(true);
    onLandRef.current?.(early);
  });

  useEffect(() => {
    const tap = () => {
      setSkip(true);
      land.current(true);
    };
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
    if (!dives || landed || reducedMotion()) return land.current(false);
    const t = setTimeout(() => land.current(false), landMs(kind, name));
    return () => clearTimeout(t);
  }, [dives, landed, kind, name]);

  // not every browser can vibrate (iPhone Safari can't). Classic buzzes at once; the dive at its landing.
  useEffect(() => {
    if (!dives && name === "Legendary" && !reducedMotion()) navigator.vibrate?.(60);
  }, [dives, name]);
  useEffect(() => {
    if (dives && down && !landed && name === "Legendary" && !reducedMotion()) navigator.vibrate?.(60);
  }, [dives, down, landed, name]);

  return (
    <div
      className={`tg-motion relative h-full w-full ${dives ? "tg-dive" : ""} ${skip ? "tg-skip" : ""} ${prompt ? "tg-with-prompt" : ""} ${notes.length ? "tg-with-note" : ""} ${notes.length > 1 ? "tg-with-notes" : ""}`}
      style={dives ? diveVars(kind, name) : undefined}
    >
      {name ? <Reveal tier={name} answer={answer} points={points} from={depth} max={max} /> : <Out from={depth} max={max} />}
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
