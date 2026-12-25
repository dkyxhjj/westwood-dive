"use client";

import { num, tipAlign, type Summary } from "./shared";

const playsOf = (n: number) => `${num(n)} ${n === 1 ? "play" : "plays"}`;

/** Total plays on each of the latest dives (every run started, the same number as the big card); a click shows that dive. */
export function PlaysPerDive({ data, onPick }: { data: Summary; onPick: (dive: number) => void }) {
  const max = Math.max(1, ...data.history.map((h) => h.plays));
  return (
    <section className="paper st-card">
      <div className="st-h-row">
        <h2 className="st-h">Plays per dive</h2>
        <span className="st-h-side">{num(data.tiles.allTime)} all time</span>
      </div>
      <ol className="st-plays" aria-label="Plays per dive">
        {data.history.map((h, i) => {
          const selected = h.dive === data.dive;
          const tip = `Dive #${h.dive}: ${playsOf(h.plays)}`;
          return (
            <li key={h.dive}>
              <button
                type="button"
                className="st-plays-col st-tip"
                data-tip={tip}
                data-align={tipAlign(i, data.history.length)}
                aria-label={`${tip}. ${selected ? "Shown" : "Show this dive"}.`}
                aria-pressed={selected}
                onClick={() => onPick(h.dive)}
              >
                <span className="st-plays-bar" style={{ height: `${(h.plays / max) * 100}%` }} data-selected={selected ? "" : undefined}>
                  <span className="st-plays-count">{num(h.plays)}</span>
                </span>
                <span className="st-plays-label" data-selected={selected ? "" : undefined}>
                  #{h.dive}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
