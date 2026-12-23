"use client";

import { useEffect, useState } from "react";
import { call } from "./shared";
import { saveSwitch } from "./saveSwitch";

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
    await saveSwitch(enabled, next, setEnabled, () => call("/api/admin/reminders", { method: "PUT", body: JSON.stringify({ enabled: next }) }), onMsg);
    setBusy(false);
  }

  if (enabled === null) return null;
  return (
    <fieldset aria-describedby="setting-reminders" className="paper flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
      <legend className="sr-only">Remind me</legend>
      <span className="min-w-0 flex-1 basis-48">
        <span aria-hidden className="block font-semibold">
          Remind me
        </span>
        <span id="setting-reminders" className="block text-xs text-muted">
          Shows a button that adds a nightly 9 PM PT reminder to a player&apos;s calendar. Only use it if you publish every night.
        </span>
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
