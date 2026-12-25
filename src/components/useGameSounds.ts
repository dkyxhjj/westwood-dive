"use client";

import { useEffect, useRef } from "react";
import { depthBefore, diveKind } from "@/lib/dive";
import { hush, sound } from "@/lib/sound";
import type { GameState } from "@/store/game";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The play screen's sounds, from the game's state. Each only follows what the game already did:
 * nothing here changes a timer, a score or Next, and a sound that fails is simply not heard.
 * Returns what the card calls when the bear lands (`early`: a tap cut the dive short).
 */
export function useGameSounds(g: GameState, rc: boolean): (early: boolean) => void {
  const fb = g.feedback;
  const p = g.prompt;
  const run = g.run;
  const key = run && p ? `${run.runId}:${p.index}` : null;
  /** The card that has had its sound, so a second effect run (React in development) plays nothing. */
  const played = useRef<string | null>(null);
  /** The card whose whole dive is playing, until it lands. */
  const diving = useRef<string | null>(null);
  const tier = fb && !fb.timeout ? (fb.tier ?? null) : null;

  // a graded card: the dive under the Report Card, only its landing in Classic or with reduced motion
  useEffect(() => {
    if (g.phase !== "feedback" || !fb || !p || !run || !key || played.current === key) return;
    played.current = key;
    if (fb.restored) return;
    if (!rc || reducedMotion()) return void sound.land(tier);
    const from = depthBefore(g.results, p.index);
    sound.dive(diveKind(from, tier ? (fb.points ?? 0) : 0), tier, from, run.maxScore);
    diving.current = key;
  }, [g.phase, fb, p, run, key, rc, tier, g.results]);

  // a turned-down guess (not an empty box or a lost connection, which set no `rejected`)
  const shake = useRef(g.shake);
  useEffect(() => {
    if (g.shake === shake.current) return;
    shake.current = g.shake;
    if (g.rejected && g.phase === "answering") sound.wrong();
  }, [g.shake, g.rejected, g.phase]);

  // "Did you mean" opens
  const asked = g.suggestion?.at;
  useEffect(() => {
    if (asked !== undefined) sound.ask();
  }, [asked]);

  // a heartbeat at 5, 4, 3, 2 and 1 seconds left, until the prompt closes
  const deadline = g.phase === "answering" && !g.closing ? p?.deadline : undefined;
  useEffect(() => {
    if (deadline === undefined) return;
    const timers = [5, 4, 3, 2, 1].flatMap((n) => {
      const ms = deadline - n * 1000 - g.serverNow();
      return ms < 0 ? [] : [setTimeout(() => sound.tick(n), ms)];
    });
    return () => timers.forEach(clearTimeout);
  }, [deadline, g.serverNow]);

  return (early) => {
    const cut = early && diving.current === key;
    diving.current = null;
    if (!cut) return;
    // the rest of the dive would play over the landing
    hush();
    sound.land(tier);
  };
}
