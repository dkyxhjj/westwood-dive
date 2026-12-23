"use client";

import { CLASSIC } from "@/lib/tierThemes";
import { num, shortPct, type Summary } from "./shared";

const TIMED_OUT = "#8b95a5";

const look = (name: string) => {
  if (name === "Miss") return { label: "Missed", color: CLASSIC.missed.color };
  if (name === "Timed out") return { label: name, color: TIMED_OUT };
  return { label: name, color: CLASSIC.tiers[name as keyof typeof CLASSIC.tiers]?.color ?? TIMED_OUT };
};

/** One bar split by tier, then Missed and Timed out; the legend always gives the numbers, as some colours look alike. */
export function TierMix({ data }: { data: Summary }) {
  const all = data.tiers.reduce((t, x) => t + x.count, 0);
  const shown = data.tiers.filter((x) => x.count > 0);
  return (
    <section className="paper st-card">
      <h2 className="st-h">What they came up with</h2>
      {all === 0 ? (
        <p className="st-caption">No answers yet.</p>
      ) : (
        <div className="st-mix" role="list" aria-label="Answers by tier">
          {shown.map((x, i) => {
            const { label, color } = look(x.name);
            const tip = `${label}: ${num(x.count)} of ${num(all)} (${x.percent}%)`;
            return <span key={x.name} role="listitem" tabIndex={0} className="st-tip" data-tip={tip} data-align={i === 0 ? "start" : i === shown.length - 1 ? "end" : undefined} aria-label={tip} style={{ flexGrow: x.count, background: color }} />;
          })}
        </div>
      )}
      <ul className="st-legend">
        {data.tiers.map((x) => {
          const { label, color } = look(x.name);
          return (
            <li key={x.name}>
              <span className="st-key" style={{ background: color }} />
              {label} <strong>{shortPct(x.percent)}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
