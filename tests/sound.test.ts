import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TIERS } from "@/lib/scoring";
import { attach, hush, setSound, sound, SOUND_KEY, soundOn } from "@/lib/sound";

/** Just enough of an AudioContext to count what would play. */
function fakeContext() {
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  const node = () => {
    const n: Record<string, unknown> = { connect: (next: unknown) => next };
    return n;
  };
  const sources: { started: boolean; stopped: number }[] = [];
  const source = () => {
    const s = { ...node(), started: false, stopped: 0, frequency: param(), type: "", buffer: null, loop: false, onended: null, start: () => (s.started = true), stop: () => void s.stopped++ };
    sources.push(s);
    return s;
  };
  const ctx = {
    state: "running",
    currentTime: 0,
    sampleRate: 100,
    destination: node(),
    createGain: () => ({ ...node(), gain: param() }),
    createDynamicsCompressor: () => ({ ...node(), threshold: param(), ratio: param() }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(100) }),
    createOscillator: source,
    createBufferSource: source,
    createBiquadFilter: () => ({ ...node(), type: "", Q: param(), frequency: param() }),
  };
  return { ctx: ctx as unknown as BaseAudioContext, sources };
}

describe("sound", () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
    vi.stubGlobal("window", { dispatchEvent: vi.fn() });
  });
  afterEach(() => {
    hush();
    vi.unstubAllGlobals();
  });

  it("is on by default", () => expect(soundOn()).toBe(true));

  it("plays nothing while off, and remembers it", () => {
    const { ctx, sources } = fakeContext();
    attach(ctx);
    setSound(false);
    expect(saved.get(SOUND_KEY)).toBe("off");
    expect(soundOn()).toBe(false);
    sound.start();
    sound.dive("jump", "Legendary", 0, 700);
    sound.wrong();
    sound.tick(3);
    expect(sources).toEqual([]);
    expect(window.dispatchEvent).toHaveBeenCalled();
  });

  it("plays every sound without throwing, and hush stops them all", () => {
    const { ctx, sources } = fakeContext();
    attach(ctx);
    for (const t of TIERS) {
      sound.dive("jump", t.name, 0, 700);
      sound.dive("tip", t.name, 300, 700);
      sound.land(t.name);
      sound.finish(t.name);
    }
    sound.dive("flop", null, 0, 700);
    sound.dive("stay", null, 200, 700);
    sound.finish(null);
    sound.wrong();
    sound.ask();
    sound.paper();
    sound.start();
    [5, 4, 3, 2, 1].forEach(sound.tick);
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.every((s) => s.started)).toBe(true);
    hush();
    // each was given its own stop time, then hush stopped it
    expect(sources.every((s) => s.stopped === 2)).toBe(true);
  });

  it("a landing for a miss plays nothing", () => {
    const { ctx, sources } = fakeContext();
    attach(ctx);
    sound.land(null);
    expect(sources).toEqual([]);
  });
});
