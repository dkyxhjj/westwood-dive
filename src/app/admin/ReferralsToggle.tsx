"use client";

import { useEffect, useState } from "react";
import { call } from "./shared";
import { saveSwitch } from "./saveSwitch";

/** The referral program's off switch: off hides every referral screen from players and stops counting. */
export function ReferralsToggle({ onMsg }: { onMsg: (m: string) => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call<{ enabled: boolean }>("/api/admin/referrals")
      .then((r) => setEnabled(r.enabled))
      .catch((e: Error) => onMsg(e.message));
  }, [onMsg]);

  async function choose(next: boolean) {
    setBusy(true);
    await saveSwitch(enabled, next, setEnabled, () => call("/api/admin/referrals", { method: "PUT", body: JSON.stringify({ enabled: next }) }), onMsg);
    setBusy(false);
  }

  if (enabled === null) return null;
  return (
    <fieldset aria-describedby="setting-referrals" className="paper flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
      <legend className="sr-only">Referrals</legend>
      <span className="min-w-0 flex-1 basis-48">
        <span aria-hidden className="block font-semibold">
          Referrals
        </span>
        <span id="setting-referrals" className="block text-xs text-muted">
          Shows the invite card and friend rewards, and counts friends who join. Off stops both.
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
