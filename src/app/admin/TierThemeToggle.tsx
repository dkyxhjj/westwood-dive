"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { call } from "./shared";

interface Setting {
  theme: string;
  themes: { id: string; name: string }[];
}

/** Which tier theme every player sees. */
export function TierThemeToggle({ onMsg }: { onMsg: (m: string) => void }) {
  const router = useRouter();
  const [setting, setSetting] = useState<Setting | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call<Setting>("/api/admin/theme")
      .then(setSetting)
      .catch((e: Error) => onMsg(e.message));
  }, [onMsg]);

  async function choose(theme: string) {
    setBusy(true);
    try {
      await call("/api/admin/theme", { method: "PUT", body: JSON.stringify({ theme }) });
      setSetting((s) => s && { ...s, theme });
      // the labels beside the tiers here come with the page
      router.refresh();
    } catch (e) {
      onMsg((e as Error).message);
    }
    setBusy(false);
  }

  if (!setting) return null;
  return (
    <fieldset className="paper flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
      <legend className="sr-only">Tier theme</legend>
      <span aria-hidden className="font-semibold">
        Tier theme
      </span>
      <span className="flex gap-2">
        {setting.themes.map((t) => (
          <button key={t.id} type="button" disabled={busy} aria-pressed={setting.theme === t.id} onClick={() => setting.theme !== t.id && choose(t.id)} className={`chunk px-3 py-1 text-navy ${setting.theme === t.id ? "bg-gold" : "bg-cream"}`}>
            {t.name}
          </button>
        ))}
      </span>
    </fieldset>
  );
}
