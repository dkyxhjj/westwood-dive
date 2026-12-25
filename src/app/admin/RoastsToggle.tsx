"use client";

import { useEffect, useState } from "react";
import { call } from "./shared";
import { saveSwitch } from "./saveSwitch";

/** The roast on the finished page. Off by default. Share taps are counted either way, so before and after can be compared. */
export function RoastsToggle({ onMsg }: { onMsg: (m: string) => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call<{ enabled: boolean }>("/api/admin/roasts")
      .then((r) => setEnabled(r.enabled))
      .catch((e: Error) => onMsg(e.message));
  }, [onMsg]);

  async function choose(next: boolean) {
    setBusy(true);
    await saveSwitch(enabled, next, setEnabled, () => call("/api/admin/roasts", { method: "PUT", body: JSON.stringify({ enabled: next }) }), onMsg);
    setBusy(false);
  }

  if (enabled === null) return null;
  return (
    <fieldset aria-describedby="setting-roasts" className="st-pcard dv-setting">
      <legend className="sr-only">Roasts</legend>
      <span className="min-w-0">
        <span aria-hidden className="st-ptext block">
          Roasts
        </span>
        <span id="setting-roasts" className="st-caption block">
          The bear says one mean line about a counted run&apos;s worst answer on the report card, with a button that shares it as a picture. Report Card theme only.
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
