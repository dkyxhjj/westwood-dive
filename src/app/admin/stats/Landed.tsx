"use client";

import { Mascot } from "@/components/theme/Mascot";
import { OVERALL_FLOORS, OVERALL_OUT_OF, overallTier } from "@/lib/reportCard";
import { num, plural, share, tipAlign, type Summary } from "./shared";

const RED = "#D64545";
const ORANGE = "#E8833A";
const YELLOW = "#F2C94C";
const GREEN = "#4CAF6A";
const BLUE = "#2774AE";
// the Report Card's own A+ pink, so it stands apart from C's yellow
const PINK = "#FF5FAE";

/** The overall grade's ranges, F first, as the summary counts them; the colours are the Report Card's. */
export const SPREAD_GRADES: { grade: string; color: string; ink?: string }[] = [
  { grade: "F", color: RED },
  { grade: "D", color: ORANGE },
  { grade: "C", color: YELLOW },
  { grade: "B", color: GREEN },
  { grade: "A", color: BLUE, ink: "#fff8e7" },
  { grade: "A+", color: PINK },
];

/** Most bubbles a column may hold before one bubble stands for more runs. */
export const MAX_BUBBLES = 60;
const UNITS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

export function Landed({ data }: { data: Summary }) {
  const floors = [...OVERALL_FLOORS].reverse();
  const most = data.maxScore;
  // a dive with a different most-possible score is graded scaled to 700, so its floors scale back
  const floorOf = (i: number) => Math.ceil((floors[i].from * most) / OVERALL_OUT_OF);
  const biggest = Math.max(0, ...data.spread);
  const unit = UNITS.find((u) => biggest / u <= MAX_BUBBLES) ?? Math.ceil(biggest / MAX_BUBBLES);
  const median = data.tiles.median;
  const medianAt = median === null ? -1 : floors.findIndex((g) => g.tier === overallTier(median, most));
  const total = data.finished;

  const caption =
    total === 0
      ? "Nobody has finished this dive yet."
      : `${unit === 1 ? "Each bubble is one finished dive." : `Each bubble is ${num(unit)} finished dives, rounded up.`} The bear sits on the median${median === null ? "" : `, ${num(median)}`}.`;

  return (
    <section className="paper st-card">
      <h2 className="st-h">Where they landed</h2>
      <p className="st-caption">{caption}</p>
      <ol className="st-landed">
        {data.spread.map((count, i) => {
          const g = SPREAD_GRADES[Math.min(i, SPREAD_GRADES.length - 1)];
          const from = floorOf(i);
          const to = i + 1 < floors.length ? floorOf(i + 1) - 1 : most;
          const tip = `${g.grade}, ${num(from)} to ${num(to)}: ${plural(count, "finished run")} (${share(count, total)}%)`;
          return (
            <li key={g.grade} className="st-col st-tip" tabIndex={0} data-tip={tip} data-align={tipAlign(i, data.spread.length)} aria-label={`${tip}${i === medianAt ? ". The median is here" : ""}`}>
              <span className="st-col-plot" aria-hidden>
                {i === medianAt && (
                  <span className="st-col-mascot">
                    <Mascot size={30} />
                  </span>
                )}
                <span className="st-col-count">{num(count)}</span>
                <span className="st-bubbles">
                  {Array.from({ length: Math.ceil(count / unit) }, (_, k) => (
                    <span key={k} style={{ background: g.color }} />
                  ))}
                </span>
              </span>
              <span className="st-col-foot" aria-hidden>
                <span className="st-grade" style={{ background: g.color, color: g.ink ?? "var(--wd-ink)" }}>
                  {g.grade}
                </span>
                <span className="st-floor">{num(from)}+</span>
              </span>
            </li>
          );
        })}
      </ol>
      <dl className="st-nums">
        <div>
          <dt>average</dt>
          <dd className="st-num">{num(data.tiles.average)}</dd>
        </div>
        <div>
          <dt>median</dt>
          <dd className="st-num">{num(median)}</dd>
        </div>
        <div>
          <dt>best of {num(most)}</dt>
          <dd className="st-num">{num(data.tiles.highest)}</dd>
        </div>
      </dl>
    </section>
  );
}
