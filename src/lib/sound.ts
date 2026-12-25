/**
 * Every sound in the game, made in the browser with Web Audio: no files, no package. Browser only.
 * Nothing plays until `unlock` runs inside a tap or key press, or while the player has sound off.
 */
import { JUMP_SECONDS, SINK_SECONDS, type DiveKind } from "./dive";
import type { TierName } from "./types";

export const SOUND_KEY = "wd_sound";
const VOLUME = 1.3;

let ctx: BaseAudioContext | null = null;
let out: AudioNode | null = null;
let noise: AudioBuffer | null = null;
let live: { stop: () => void }[] = [];

/** On unless the player turned it off. */
export function soundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSound(on: boolean) {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {}
  if (on) unlock();
  else hush();
  window.dispatchEvent(new Event(SOUND_KEY)); // both speaker buttons follow
}

/** Points every sound at a context. Exported for tests, which pass an OfflineAudioContext. */
export function attach(c: BaseAudioContext) {
  ctx = c;
  const master = c.createGain();
  master.gain.value = VOLUME;
  const limit = c.createDynamicsCompressor();
  limit.threshold.value = -14;
  limit.ratio.value = 8;
  master.connect(limit).connect(c.destination);
  out = master;
  noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

/** Call inside a tap or key press: phones refuse to start sound anywhere else. */
export function unlock() {
  if (typeof window === "undefined" || !soundOn()) return;
  try {
    if (!ctx) {
      // plays along with the player's music instead of pausing it, and the iPhone silent switch mutes it
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "ambient";
      attach(new AudioContext());
    }
    if (ctx!.state !== "running") void (ctx as AudioContext).resume().catch(() => {});
  } catch {
    // no sound here: the game plays on without it
  }
}

/** Stops whatever is playing (a skipped dive, Next, sound off). */
export function hush() {
  for (const n of live) {
    try {
      n.stop();
    } catch {}
  }
  live = [];
}

const ready = () => !!ctx && !!out && (ctx.state === "running" || !(typeof AudioContext !== "undefined" && ctx instanceof AudioContext));

function envelope(at: number, len: number, vol: number, attack: number): GainNode {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  return g;
}

function keep(n: AudioScheduledSourceNode, at: number, len: number) {
  n.start(at);
  n.stop(at + len + 0.02);
  live.push(n);
  n.onended = () => (live = live.filter((x) => x !== n));
}

/** A note sliding from `from` to `to` Hz, `wait` seconds from now. */
function tone(from: number, to: number, wait: number, len: number, vol: number, type: OscillatorType = "sine", attack = 0.008) {
  const at = ctx!.currentTime + wait;
  const o = ctx!.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + len);
  o.connect(envelope(at, len, vol, attack)).connect(out!);
  keep(o, at, len);
}

/** Filtered noise: water, paper, air. */
function hiss(from: number, to: number, wait: number, len: number, vol: number, kind: BiquadFilterType = "lowpass", attack = 0.01) {
  const at = ctx!.currentTime + wait;
  const s = ctx!.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const f = ctx!.createBiquadFilter();
  f.type = kind;
  f.Q.value = kind === "bandpass" ? 1.2 : 0.7;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + len);
  s.connect(f).connect(envelope(at, len, vol, attack)).connect(out!);
  keep(s, at, len);
}

const bubble = (wait: number, hz: number, vol = 0.16) => tone(hz, hz * 1.9, wait, 0.09, vol);
const splash = (wait: number, size = 1) => {
  hiss(5200, 500, wait, 0.55 * size, 0.5 * size);
  tone(190, 60, wait, 0.2, 0.4 * size);
  for (let i = 0; i < 4; i++) bubble(wait + 0.14 + i * 0.07, 420 + ((i * 173) % 300), 0.1);
};

/** What the landing plays: the rarer the grade, the more there is of it. Hz. */
const LANDING: Record<TierName, number[]> = {
  Common: [196],
  Uncommon: [262, 330],
  Rare: [294, 370, 440],
  Epic: [330, 415, 494, 659],
  Legendary: [392, 494, 587, 784, 988, 1175],
};

function landing(tier: TierName, wait: number) {
  tone(110, 45, wait, 0.18, 0.5); // the stamp
  const notes = LANDING[tier];
  const gap = tier === "Legendary" ? 0.075 : 0.09;
  notes.forEach((hz, i) => {
    const last = i === notes.length - 1;
    tone(hz, hz, wait + 0.05 + i * gap, last ? 0.7 : 0.28, 0.3, "triangle");
    if (last && notes.length > 3) tone(hz * 2, hz * 2, wait + 0.05 + i * gap, 0.9, 0.1);
  });
  if (tier === "Common") tone(185, 139, wait + 0.24, 0.32, 0.22, "triangle"); // unimpressed
  if (tier === "Legendary") for (let i = 0; i < 8; i++) tone(1568 + i * 196, 1568 + i * 196, wait + 0.55 + i * 0.05, 0.25, 0.06);
}

function make(fn: () => void) {
  if (!soundOn() || !ready()) return;
  try {
    fn();
  } catch {
    // a sound must never stop the game
  }
}

export const sound = {
  /** The whole dive, timed with the card: board, splash, sink, landing. Deeper dives sound lower. */
  dive: (kind: DiveKind, tier: TierName | null | undefined, from: number, max: number) =>
    make(() => {
      if (kind === "flop") {
        tone(180, 420, 0.02, 0.2, 0.22, "triangle");
        hiss(2600, 300, 0.42, 0.35, 0.7);
        tone(140, 55, 0.42, 0.22, 0.6);
        return;
      }
      if (kind === "stay") {
        tone(150, 118, 0.02, 0.16, 0.35, "triangle");
        tone(118, 84, 0.2, 0.3, 0.35, "triangle");
        return;
      }
      if (!tier) return;
      const sink = SINK_SECONDS[tier];
      if (kind === "jump") {
        // the board springs, then the water
        tone(150, 330, 0, 0.12, 0.3, "triangle");
        tone(330, 190, 0.1, 0.16, 0.14, "triangle");
        splash(JUMP_SECONDS - 0.06);
      } else hiss(300, 900, 0.05, JUMP_SECONDS, 0.3, "bandpass", 0.2);
      const deep = 1 - 0.55 * Math.min(1, max > 0 ? from / max : 0);
      tone(300 * deep, 120 * deep, JUMP_SECONDS, sink, 0.2, "sine", 0.1);
      hiss(700 * deep, 220 * deep, JUMP_SECONDS, sink, 0.3, "lowpass", 0.12);
      for (let t = 0.1; t < sink; t += 0.17) bubble(JUMP_SECONDS + t, (620 - 180 * (t / sink)) * deep, 0.09);
      landing(tier, JUMP_SECONDS + sink - 0.12);
    }),
  /** Just the landing, for a dive cut short by a tap. */
  land: (tier: TierName | null | undefined) => make(() => tier && landing(tier, 0)),
  /** Not on the list. */
  wrong: () =>
    make(() => {
      tone(330, 150, 0, 0.16, 0.32, "triangle");
      bubble(0.12, 240, 0.2);
      bubble(0.2, 190, 0.2);
    }),
  /** "Did you mean": a question. */
  ask: () =>
    make(() => {
      tone(392, 392, 0, 0.11, 0.24, "triangle");
      tone(523, 554, 0.11, 0.2, 0.24, "triangle");
    }),
  /** One heartbeat, for each of the last five seconds; higher as it runs out. */
  tick: (secsLeft: number) =>
    make(() => {
      const hz = 92 + (5 - secsLeft) * 9;
      tone(hz, hz * 0.6, 0, 0.12, 0.55);
      tone(hz * 0.9, hz * 0.5, 0.16, 0.12, 0.35);
    }),
  /** Next: a sheet of paper sliding off. */
  paper: () => make(() => hiss(1400, 4200, 0, 0.2, 0.22, "bandpass", 0.06)),
  start: () => make(() => [262, 330, 392].forEach((hz, i) => tone(hz, hz, i * 0.08, 0.22, 0.24, "triangle"))),
  /** The report card: stamp, then a chord for the overall grade (null is an F). */
  finish: (tier: TierName | null) => make(() => (tier ? landing(tier, 0.1) : [196, 185, 165].forEach((hz, i) => tone(hz, hz * 0.97, i * 0.2, 0.34, 0.28, "triangle")))),
  /** The bear mumbling a line: one low syllable for every few letters. `mood` lifts or drops it. */
  bear: (line: string, mood: "up" | "flat" | "down" = "flat") =>
    make(() => {
      const n = Math.min(9, Math.max(2, Math.round(line.replace(/[^a-z]/gi, "").length / 3.5)));
      const base = mood === "up" ? 150 : mood === "down" ? 100 : 122;
      for (let i = 0; i < n; i++) {
        const seed = (line.charCodeAt((i * 3) % line.length) % 7) - 3;
        const hz = base * (1 + seed * 0.05) * (mood === "up" ? 1 + i * 0.03 : 1 - i * 0.02);
        const at = ctx!.currentTime + i * 0.095;
        const o = ctx!.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(hz * 1.12, at);
        o.frequency.exponentialRampToValueAtTime(hz * 0.9, at + 0.085);
        const f = ctx!.createBiquadFilter();
        f.type = "bandpass";
        f.Q.value = 2.2;
        f.frequency.setValueAtTime(380 + (seed + 3) * 70, at);
        f.frequency.exponentialRampToValueAtTime(620 + (seed + 3) * 60, at + 0.085);
        o.connect(f).connect(envelope(at, 0.09, 0.9, 0.012)).connect(out!);
        keep(o, at, 0.09);
      }
    }),
};
