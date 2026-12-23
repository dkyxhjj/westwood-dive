"use client";

import { useState } from "react";
import { Mascot } from "@/components/theme/Mascot";
import { PromptPicks } from "./PromptPicks";
import { num, share, type OnMsg, type Summary } from "./shared";

/** Toughest and Easiest wait for this many finished runs. */
export const PILL_MIN_FINISHED = 5;

const TOP = [0xb4, 0xdd, 0xf8];
const BOTTOM = [0x0f, 0x27, 0x4a];
const INK = "#0f1f3a";
const CREAM = "#fff8e7";

const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const luminance = (c: number[]) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Band i of n: light blue at the top to near navy at the bottom, with whichever text reads better on it. */
function bandColor(i: number, n: number) {
  const t = n > 1 ? i / (n - 1) : 0;
  const c = TOP.map((v, k) => v + (BOTTOM[k] - v) * t);
  const l = luminance(c);
  return { fill: hex(c), text: contrast(l, luminance([0x0f, 0x1f, 0x3a])) >= contrast(l, luminance([0xff, 0xf8, 0xe7])) ? INK : CREAM };
}

const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** The one index holding the largest (or smallest) value, or -1 on a tie or when nothing qualifies. */
function only(values: (number | null)[], pick: (a: number, b: number) => boolean) {
  let best = -1;
  let tied = false;
  values.forEach((v, i) => {
    if (v === null) return;
    if (best < 0 || pick(v, values[best]!)) [best, tied] = [i, false];
    else if (v === values[best]) tied = true;
  });
  return tied ? -1 : best;
}

/** The small pills: where most runs stopped, and (with enough finished runs) the toughest and easiest prompt. */
function pillsOf(data: Summary) {
  const pills = data.prompts.map(() => [] as { text: string; kind: "left" | "tough" | "easy" }[]);
  const left = only(data.leftAt.map((n) => (n > 0 ? n : null)), (a, b) => a > b);
  if (left >= 0) pills[left].push({ text: `${num(data.leftAt[left])} left here`, kind: "left" });
  if (data.finished >= PILL_MIN_FINISHED) {
    const rates = data.prompts.map((p) => (p.players > 0 ? p.acceptedPercent : null));
    const tough = only(rates, (a, b) => a < b);
    const easy = only(rates, (a, b) => a > b);
    if (tough >= 0 && tough !== easy) pills[tough].push({ text: "Toughest", kind: "tough" });
    if (easy >= 0 && tough !== easy) pills[easy].push({ text: "Easiest", kind: "easy" });
  }
  return pills;
}

export function Descent({ data, onMsg }: { data: Summary; onMsg: OnMsg }) {
  const [open, setOpen] = useState<string | null>(null);
  const counted = data.tiles.counted;
  const current = data.dive === data.dives[0];
  const first = data.dropOff[0] ?? 0;
  const n = data.prompts.length;
  const pills = pillsOf(data);
  const width = (count: number) => (first > 0 ? Math.min(1, count / first) : 0);
  const reachedLine =
    counted === 0
      ? "Nobody has dived yet"
      : `${counted === 1 ? "Bruin" : "Bruins"} dove in, and ${num(data.finished)} ${current ? `${data.finished === 1 ? "has" : "have"} reached the bottom so far` : "reached the bottom"}`;

  return (
    <section className="paper st-descent" aria-label="The descent" style={{ "--st-step": `${Math.round(900 / Math.max(1, n))}ms` } as React.CSSProperties}>
      <div className="st-sky">
        <div className="min-w-0">
          <p className="st-huge">{num(counted)}</p>
          <p className="st-sky-line">{reachedLine}</p>
        </div>
        <span className="st-sky-mascot">
          <Mascot size={88} />
        </span>
        <svg className="st-wave" aria-hidden viewBox="0 0 400 24" preserveAspectRatio="none">
          <path d="M0 12 C 25 2, 50 2, 75 12 S 125 22, 150 12 S 200 2, 225 12 S 275 22, 300 12 S 350 2, 375 12 S 400 18, 400 14 L 400 24 L 0 24 Z" />
        </svg>
      </div>
      <ol className="st-water">
        {data.prompts.map((p, i) => {
          const reached = data.dropOff[i] ?? 0;
          const next = i + 1 < n ? (data.dropOff[i + 1] ?? 0) : data.finished;
          const top = width(reached);
          const bottom = width(next);
          const narrow = Math.min(top, bottom);
          const { fill, text } = bandColor(i, n);
          const inside = narrow >= 0.55;
          const isOpen = open === p.promptId;
          const tip = [
            `${num(reached)} of ${num(first)} counted runs reached prompt ${i + 1} (${share(reached, first)}%)`,
            p.players > 0 ? `${p.acceptedPercent}% accepted` : null,
            `${num(data.leftAt[i] ?? 0)} quit or left here`,
            i + 1 === n ? `${num(data.finished)} finished` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={p.promptId} className="st-row" style={{ "--i": i } as React.CSSProperties}>
              <button
                type="button"
                className="st-row-btn st-tip"
                data-tip={tip}
                data-align="start"
                aria-expanded={isOpen}
                aria-controls={isOpen ? `st-open-${i}` : undefined}
                aria-label={`Prompt ${i + 1}: ${p.text}. ${tip}. Top answer: ${p.topAnswer ? `${p.topAnswer.name}, ${p.topAnswer.count}` : "none"}.`}
                onClick={() => setOpen(isOpen ? null : p.promptId)}
              >
                <span className="st-band" aria-hidden>
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                    <polygon points={`0,0 ${top * 100},0 ${bottom * 100},100 0,100`} fill={fill} />
                  </svg>
                  <span className="st-band-num" style={inside ? { color: text, width: `${narrow * 100}%` } : { color: INK, left: `calc(${narrow * 100}% + 4px)` }}>
                    {num(reached)}
                  </span>
                </span>
                <span className="st-pcard">
                  {pills[i].length > 0 && (
                    <span className="st-pills">
                      {pills[i].map((x) => (
                        <span key={x.kind} className={`st-pilltag st-pill-${x.kind}`}>
                          {x.text}
                        </span>
                      ))}
                    </span>
                  )}
                  <span className="st-ptext">{p.text}</span>
                  <span className="st-meter" aria-hidden>
                    <span style={{ width: `${p.acceptedPercent}%` }} />
                  </span>
                  <span className="st-pfoot">
                    {p.players > 0 ? (
                      <>
                        <span className="whitespace-nowrap">
                          <strong>{Math.round(p.acceptedPercent)}%</strong> right
                        </span>
                        <span className="st-top">{p.topAnswer ? `Top: ${p.topAnswer.name}, ${num(p.topAnswer.count)}` : "No answers yet"}</span>
                      </>
                    ) : (
                      <span>Nobody got here yet</span>
                    )}
                  </span>
                </span>
              </button>
              {isOpen && (
                <div id={`st-open-${i}`} className="st-open">
                  <PromptPicks dive={data.dive} promptId={p.promptId} averagePoints={p.averagePoints} misses={p.misses} onMsg={onMsg} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="st-seabed">
        {counted > 0 ? (
          <p>
            <strong className="st-seabed-num">{Math.round((data.finished / counted) * 100)}%</strong> finished all {WORDS[n] ?? num(n)}
          </p>
        ) : (
          <p className="font-display text-base">Nobody has reached the bottom yet</p>
        )}
        {data.quitsAfterMiss !== null && <p className="text-sm">{data.quitsAfterMiss}% of quits came right after a miss</p>}
      </div>
    </section>
  );
}
