"use client";

import { useEffect, useState } from "react";
import { setSound, SOUND_KEY, soundOn, unlock } from "@/lib/sound";

/** On or off, as saved on this device; both buttons follow the event `setSound` sends. */
function useSoundOn(): boolean {
  // on until the page knows (also what the server renders)
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => setOn(soundOn());
    read();
    window.addEventListener(SOUND_KEY, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(SOUND_KEY, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return on;
}

function Speaker({ on, size }: { on: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      {on ? (
        <>
          <path d="M15.5 9.2a4 4 0 0 1 0 5.6" />
          <path d="M18 6.8a7.5 7.5 0 0 1 0 10.4" />
        </>
      ) : (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      )}
    </svg>
  );
}

/**
 * The speaker. `header`: beside the "?", the same size, and it unlocks sound on any tap or key on
 * the page (a run resumed after a reload has no Start press). `small`: beside Quit while the phone
 * keyboard is up, with a 44px tap area. Pressing either never takes focus, so the keyboard stays.
 */
export function SoundButton({ small = false }: { small?: boolean }) {
  const on = useSoundOn();

  useEffect(() => {
    if (small) return;
    // every press, not just the first: a phone can suspend sound again (a call, another app)
    const wake = () => unlock();
    document.addEventListener("pointerup", wake);
    document.addEventListener("keydown", wake);
    return () => {
      document.removeEventListener("pointerup", wake);
      document.removeEventListener("keydown", wake);
    };
  }, [small]);

  return (
    <button
      type="button"
      aria-label="Sound"
      aria-pressed={on}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => setSound(!on)}
      className={
        small
          ? "sound-small relative h-6 w-6 items-center justify-center text-link before:absolute before:-inset-2.5 before:content-['']"
          : "chunk flex h-11 w-11 items-center justify-center bg-cream text-navy"
      }
    >
      <Speaker on={on} size={small ? 18 : 20} />
    </button>
  );
}
