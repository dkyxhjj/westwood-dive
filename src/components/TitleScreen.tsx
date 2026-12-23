"use client";

import Link from "next/link";
import { ANSWER_MS, nextDiveTime } from "@/lib/time";
import { GradeBadge } from "./theme/GradeBadge";
import { Mascot } from "./theme/Mascot";
import { useTierTheme } from "./theme/TierThemeProvider";
import { TIERS } from "@/lib/scoring";
import { isReportCard } from "@/lib/tierThemes";
import { DiveTab, Icon, Wave, WAVE_PATH } from "./pool";

const STEPS = [
  {
    text: "Read the prompt",
    icon: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="3" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </>
    ),
  },
  {
    text: `Answer in ${ANSWER_MS / 1000} seconds`,
    icon: (
      <>
        <circle cx="12" cy="13" r="8" />
        <path d="M12 9v4l3 2M9 2h6" />
      </>
    ),
  },
  {
    text: "Rarer = more points",
    icon: (
      <>
        <circle cx="12" cy="14" r="6" />
        <path d="M12 2v3M4.500 5.500l2 2M19.500 5.500l-2 2" />
      </>
    ),
  },
];

/** Common to Legendary, on water that gets darker to the right. */
function TierLadder() {
  const theme = useTierTheme();
  return (
    <ul className="flex w-full gap-1 rounded-2xl border-2 border-navy p-1.5" style={{ background: "linear-gradient(to right, #cfe8ff, #7fb2e5, #1f4a80)" }} aria-label="Points by rarity">
      {[...TIERS].reverse().map((t) => {
        const style = theme.tiers[t.name];
        return (
          <li key={t.name} className="flex min-w-0 flex-1 flex-col items-center rounded-xl border-2 py-1 leading-tight text-navy" style={{ borderColor: style.color, background: `color-mix(in srgb, ${style.color} 25%, white)` }}>
            {theme.badge === "grade" ? <GradeBadge style={style} size={30} /> : <span className="text-[0.625rem] font-bold">{style.label}</span>}
            <span className="font-display text-base font-medium tabular-nums">{t.points}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** The page before a dive. All it shows comes in as props. */
export function TitleScreen({
  dive,
  nextAt,
  streak,
  played,
  loading,
  disabled,
  friend = null,
  onStart,
}: {
  /** Null while the current dive is still being fetched. */
  dive: number | null;
  nextAt?: number | null;
  /** The live streak, 0 without one. */
  streak: number;
  /** Dives played by everyone; null when hidden. */
  played: number | null;
  loading?: boolean;
  disabled?: boolean;
  /** A friend's score on this dive, from their "beat my score" link. */
  friend?: number | null;
  onStart: () => void;
}) {
  const rc = isReportCard(useTierTheme());
  return (
    <div className="title-home flex flex-col items-center gap-3 text-center">
      <div className={`relative w-full ${rc ? "mt-8" : "mt-3"}`}>
        <DiveTab dive={dive ?? "…"} />
        {rc && (
          <div className="absolute -top-8 right-4 z-10">
            <Mascot size={64} />
          </div>
        )}
        {/* under Report Card the mascot hangs 32px into the card, so the headline starts below it */}
        <section className={`paper pool-card relative w-full overflow-hidden px-3 pb-9 ${rc ? "pt-10" : "pt-6"}`}>
          <Wave />
          <div className="relative flex flex-col items-center gap-3">
            <h1 className="text-[2rem] font-medium leading-tight text-heading">Rarest right answer wins.</h1>
            <p className="max-w-xs text-muted">Name something that fits each prompt in {ANSWER_MS / 1000} seconds. The rarer the answer, the more it&apos;s worth.</p>
            <ol className="flex w-full gap-2" aria-label="How it works">
              {STEPS.map((s) => (
                <li key={s.text} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl border-2 border-navy bg-white/70 px-1 py-2 text-[0.8125rem] font-semibold leading-tight">
                  <Icon>{s.icon}</Icon>
                  {s.text}
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>
      <TierLadder />
      {friend !== null && <p className="friend-target text-base font-bold text-heading">A friend scored {friend} on this dive. Can you beat it?</p>}
      <button onClick={onStart} disabled={disabled} className="chunk w-full bg-gold px-6 py-4 text-xl font-medium text-navy disabled:opacity-50">
        {loading ? "Diving…" : "Start the dive"}
      </button>
      {nextAt ? <p className="text-sm text-muted">Next dive: {nextDiveTime(nextAt)}</p> : null}
      <div className="flex flex-wrap justify-center gap-2 text-[0.8125rem] font-bold text-[#0f1f3a]">
        <p className="rounded-full border-2 border-[#0f1f3a] bg-[#ff8a5b] px-3 py-1">🔥 {streak > 0 ? `${streak}-dive streak` : "Finish to keep your streak"}</p>
        {played != null && (
          <p className="flex items-center gap-1 rounded-full border-2 border-[#0f1f3a] bg-[#e8f4ff] px-3 py-1">
            <Icon size={16}>{WAVE_PATH}</Icon>
            {played.toLocaleString("en-US")} {played === 1 ? "dive" : "dives"} played
          </p>
        )}
      </div>
      <Link href="/how-to-play" className="text-sm text-link underline underline-offset-4">
        How to play
      </Link>
    </div>
  );
}
