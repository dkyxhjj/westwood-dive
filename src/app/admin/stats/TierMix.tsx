"use client";

import { gradeMix } from "./gradeMix";
import { shortPct, type Summary } from "./shared";

/** One bar split by grade, A+ to F, always in Report Card grades; the legend always gives the numbers, as some colours look alike. */
export function TierMix({ data }: { data: Summary }) {
  const { all, slices } = gradeMix(data.tiers);
  const shown = slices.filter((x) => x.count > 0);
  return (
    <section className="paper st-card">
      <h2 className="st-h">What they came up with</h2>
      {all === 0 ? (
        <p className="st-caption">No answers yet.</p>
      ) : (
        <div className="st-mix" role="list" aria-label="Answers by grade">
          {shown.map((x, i) => (
            <span key={x.key} role="listitem" tabIndex={0} className="st-tip" data-tip={x.tip} data-align={i === 0 ? "start" : i === shown.length - 1 ? "end" : undefined} aria-label={x.tip} style={{ flexGrow: x.count, background: x.color }} />
          ))}
        </div>
      )}
      <ul className="st-legend">
        {slices.map((x) => (
          <li key={x.key}>
            <span className="st-key" style={{ background: x.color }} />
            {x.label} <strong>{shortPct(x.percent)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
