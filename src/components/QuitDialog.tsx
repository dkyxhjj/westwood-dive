"use client";

import { useEffect, useRef } from "react";

/** Asks before quitting. The prompt's clock keeps running behind it. */
export function QuitDialog({ counted, onStay, onQuit }: { counted: boolean; onStay: () => void; onQuit: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onClose={onStay} aria-label="Quit this dive?" className="paper m-auto w-[min(22rem,calc(100vw-2rem))] p-5 text-center text-navy backdrop:bg-black/50">
      <h2 className="text-base font-semibold">Quit this dive?</h2>
      <p className="mt-2 text-sm">{counted ? "Your streak won't count this dive. Another try on it is practice." : "This practice run won't be saved."}</p>
      {/* the clock isn't paused while this is open: the server's deadline still stands */}
      <p className="mt-1 text-sm font-semibold">The timer keeps running.</p>
      <div className="mt-4 flex justify-center gap-3">
        <button type="button" autoFocus onClick={onStay} className="chunk bg-gold px-4 py-2 font-medium text-navy">
          Keep diving
        </button>
        <button type="button" onClick={onQuit} className="chunk bg-cream px-4 py-2 font-semibold">
          Quit
        </button>
      </div>
    </dialog>
  );
}
