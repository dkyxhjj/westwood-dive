"use client";

import { useEffect, useState } from "react";
import { call } from "./shared";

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
    try {
      await call("/api/admin/referrals", { method: "PUT", body: JSON.stringify({ enabled: next }) });
      setEnabled(next);
    } catch (e) {
      onMsg((e as Error).message);
    }
    setBusy(false);
  }

  if (enabled === null) return null;
  return (
    <fieldset className="paper flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
      <legend className="sr-only">Referrals</legend>
      <span aria-hidden className="font-semibold">
        Referrals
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
