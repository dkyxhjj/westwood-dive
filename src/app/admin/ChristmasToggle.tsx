"use client";

import { useEffect, useState } from "react";
import { call } from "./shared";
import { saveSwitch } from "./saveSwitch";

/** Snow, string lights and Santa hats over whichever theme is on. Off by default. */
export function ChristmasToggle({ onMsg }: { onMsg: (m: string) => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call<{ enabled: boolean }>("/api/admin/christmas")
      .then((r) => setEnabled(r.enabled))
      .catch((e: Error) => onMsg(e.message));
  }, [onMsg]);

  async function choose(next: boolean) {
    setBusy(true);
    await saveSwitch(enabled, next, setEnabled, () => call("/api/admin/christmas", { method: "PUT", body: JSON.stringify({ enabled: next }) }), onMsg);
    setBusy(false);
  }

  if (enabled === null) return null;
  return (
    <fieldset aria-describedby="setting-christmas" className="st-pcard dv-setting">
      <legend className="sr-only">Christmas look</legend>
      <span className="min-w-0">
        <span aria-hidden className="st-ptext block">
          Christmas look
        </span>
        <span id="setting-christmas" className="st-caption block">
          Snow, string lights and a Santa hat on the bear, over the current theme. Players see a change on their next page load. Grades and scores stay the same.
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
