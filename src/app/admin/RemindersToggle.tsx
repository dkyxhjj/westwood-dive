"use client";

import { useEffect, useState } from "react";
import { call } from "./shared";

/** "Remind me" on the finished page. Off by default: the reminder says a dive goes up every night at 9 PM, so only turn it on while that is true. */
export function RemindersToggle({ onMsg }: { onMsg: (m: string) => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call<{ enabled: boolean }>("/api/admin/reminders")
      .then((r) => setEnabled(r.enabled))
      .catch((e: Error) => onMsg(e.message));
  }, [onMsg]);

  async function choose(next: boolean) {
    setBusy(true);
    try {
      await call("/api/admin/reminders", { method: "PUT", body: JSON.stringify({ enabled: next }) });
      setEnabled(next);
    } catch (e) {
      onMsg((e as Error).message);
    }
    setBusy(false);
  }

  if (enabled === null) return null;
  return (
    <fieldset className="paper flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
      <legend className="sr-only">Remind me</legend>
      <span aria-hidden className="font-semibold">
        Remind me (9 PM nightly)
      </span>
      <span className="flex gap-2">
        {[true, false].map((on) => (
          <button key={String(on)} type="button" disabled={busy} aria-pressed={enabled === on} onClick={() => enabled !== on && choose(on)} className={`chunk px-3 py-1 text-navy ${enabled === on ? "bg-gold" : "bg-cream"}`}>
            {on ? "On" : "Off"}
          </button>
        ))}
      </span>
    </fieldset>
  );
}
