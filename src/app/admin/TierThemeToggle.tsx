"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { call } from "./shared";
import { saveSwitch } from "./saveSwitch";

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
    if (!setting) return;
    setBusy(true);
    const put = (id: string) => setSetting((s) => s && { ...s, theme: id });
    // the labels beside the tiers here come with the page
    if (await saveSwitch(setting.theme, theme, put, () => call("/api/admin/theme", { method: "PUT", body: JSON.stringify({ theme }) }), onMsg)) router.refresh();
    setBusy(false);
  }

  if (!setting) return null;
  return (
    <fieldset aria-describedby="setting-theme" className="paper flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
      <legend className="sr-only">Tier theme</legend>
      <span className="min-w-0 flex-1 basis-48">
        <span aria-hidden className="block font-semibold">
          Tier theme
        </span>
        <span id="setting-theme" className="block text-xs text-muted">
          How grades look to players.
        </span>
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
