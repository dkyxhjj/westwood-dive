"use client";

import { pacificTime } from "@/lib/time";
import { num, plural, share, type Summary } from "./shared";

/** Ratings: the average, how many gave each of 5 down to 1, and the comments as speech bubbles. */
export function Thoughts({ data }: { data: Summary }) {
  const r = data.ratings;
  const max = Math.max(1, ...r.spread);
  return (
    <section className="paper st-card">
      <h2 className="st-h">What they thought</h2>
      {r.count === 0 ? (
        <p className="st-caption">No ratings yet.</p>
      ) : (
        <>
          <div className="st-rating">
            <div>
              <p className="st-avg">{num(r.average)}</p>
              <p className="st-caption">of 5, from {num(r.count)}</p>
            </div>
            <ol className="st-rbars" aria-label="Ratings">
              {r.spread
                .map((count, i) => ({ count, stars: i + 1 }))
                .reverse()
                .map(({ count, stars }) => {
                  const tip = `${stars} of 5: ${plural(count, "rating")} (${share(count, r.count)}%)`;
                  return (
                    <li key={stars} tabIndex={0} className="st-tip" data-tip={tip} aria-label={tip}>
                      <span aria-hidden>{stars}</span>
                      <span className="st-rbar" aria-hidden>
                        <span style={{ width: `${(count / max) * 100}%` }} />
                      </span>
                      <span aria-hidden className="text-right tabular-nums">
                        {num(count)}
                      </span>
                    </li>
                  );
                })}
            </ol>
          </div>
          {r.comments.length > 0 && (
            <ul className="st-comments" aria-label="Comments" tabIndex={0}>
              {r.comments.map((c, i) => (
                <li key={c.player} data-side={i % 2 ? "right" : "left"}>
                  <p className="break-words">{c.comment}</p>
                  <p className="st-meta">
                    {c.rating} of 5 · <span className="font-mono">{c.player}</span> · {pacificTime(c.at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
