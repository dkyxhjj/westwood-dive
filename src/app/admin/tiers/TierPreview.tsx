"use client";

import Link from "next/link";
import { useState } from "react";
import { announce } from "@/components/tiers/announce";
import { NotAccepted } from "@/components/tiers/NotAccepted";
import { TierGraphic, TierMark } from "@/components/tiers/TierGraphic";
import { useTierTheme } from "@/components/theme/TierThemeProvider";
import { TIERS } from "@/lib/scoring";
import { withLabel } from "@/lib/tierThemes";

const CASES = [...[...TIERS].reverse().map((t) => t.name), "Not accepted", "Timed out"] as const;

/** Plays each feedback graphic at the size it has in the game. Reload a case with its button. */
export function TierPreview() {
  const theme = useTierTheme();
  const [answer, setAnswer] = useState("Northwestern");
  const [playing, setPlaying] = useState<{ name: string; run: number }>({ name: "Common", run: 0 });
  const tier = TIERS.find((t) => t.name === playing.name);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-medium text-heading">Tier graphics</h1>
        <Link href="/admin" className="text-sm text-link underline underline-offset-4">
          Back to admin
        </Link>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Answer text
        <input value={answer} maxLength={80} onChange={(e) => setAnswer(e.target.value)} className="field px-3 py-2" />
      </label>
      <div className="flex flex-wrap gap-2">
        {CASES.map((name) => (
          <button key={name} className={`chunk px-3 py-1 text-sm ${playing.name === name ? "bg-gold" : "bg-cream"}`} onClick={() => setPlaying((p) => ({ name, run: p.run + 1 }))}>
            {withLabel(theme, name)}
          </button>
        ))}
      </div>

      {playing.name === "Not accepted" ? (
        <NotAccepted key={playing.run} />
      ) : (
        <div className="relative h-72">
          <TierGraphic key={playing.run} timeout={!tier} tier={tier?.name} answer={answer} points={tier?.points} />
        </div>
      )}
      <p className="text-sm text-muted">Screen reader hears: {playing.name === "Not accepted" ? "Not on the list. Try another." : announce({ timeout: !tier, tier: tier?.name, points: tier?.points }, theme)}</p>

      <ul className="paper flex flex-wrap items-center justify-around gap-4 p-4" aria-label="Results screen versions">
        {[...TIERS].reverse().map((t) => (
          <li key={t.name}>
            <TierMark tier={t.name} />
          </li>
        ))}
        <li>
          <TierMark tier={null} />
        </li>
      </ul>
    </div>
  );
}
