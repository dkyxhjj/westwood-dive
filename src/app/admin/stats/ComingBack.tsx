"use client";

import { num, plural, tipAlign, type Summary } from "./shared";

/** The title: how many of the dive before came back to this one (current dive), or of this one to the next. */
function titleOf(data: Summary) {
  const at = data.history.findIndex((h) => h.dive === data.dive);
  const me = data.history[at];
  if (!me) return "Players per dive";
  if (data.dive === data.dives[0]) {
    const before = data.history[at - 1];
    if (!before || me.back === null || before.players === 0) return "Players per dive";
    return `${num(me.back)} of Dive #${before.dive}'s ${plural(before.players, "player")} came back`;
  }
  const next = data.history[at + 1];
  if (!next || next.back === null || me.players === 0) return "Players per dive";
  return `${num(next.back)} of ${me.players === 1 ? "this 1" : `these ${num(me.players)}`} came back for Dive #${next.dive}`;
}

export function ComingBack({ data, onPick }: { data: Summary; onPick: (dive: number) => void }) {
  const max = Math.max(1, ...data.history.map((h) => h.players));
  return (
    <section className="paper st-card">
      <h2 className="st-h">{titleOf(data)}</h2>
      <ol className="st-back" aria-label="Players per dive">
        {data.history.map((h, i) => {
          const selected = h.dive === data.dive;
          const back = h.back ?? 0;
          const tip = `Dive #${h.dive}: ${plural(h.players, "player")}${h.back === null ? "" : `, ${num(h.back)} also played Dive #${h.dive - 1}`}`;
          return (
            <li key={h.dive}>
              <button
                type="button"
                className="st-back-col st-tip"
                data-tip={tip}
                data-align={tipAlign(i, data.history.length)}
                aria-label={`${tip}. ${selected ? "Shown" : "Show this dive"}.`}
                aria-pressed={selected}
                onClick={() => onPick(h.dive)}
              >
                <span className="st-back-bar" style={{ height: `${(h.players / max) * 100}%` }} data-selected={selected ? "" : undefined}>
                  <span className="st-back-count">{num(h.players)}</span>
                  {back > 0 && <span className="st-back-navy" style={{ height: `${(back / Math.max(1, h.players)) * 100}%` }} />}
                </span>
                <span className="st-back-label" data-selected={selected ? "" : undefined}>
                  #{h.dive}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <ul className="st-legend">
        <li>
          <span className="st-key" style={{ background: "var(--wd-ink)" }} />
          Played the dive before
        </li>
        <li>
          <span className="st-key" style={{ background: "#9cc7ec" }} />
          Didn&rsquo;t
        </li>
      </ul>
      <p className="st-caption">Goes by browser, so someone who switches browser or clears cookies looks new.</p>
    </section>
  );
}
