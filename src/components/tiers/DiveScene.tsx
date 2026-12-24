"use client";

/**
 * The Report Card's answer card: the bear dives from the run's depth before this answer to the
 * depth after it (feet = points), and a slip on the right shows the answer, grade and depth. Only
 * the slice of sea the dive passes through is drawn (`world`), never the whole 3,940px sea.
 * Drawn from the dive-animation demo: its SVG, sizes and timings (`src/lib/dive.ts`).
 */
import type { CSSProperties } from "react";
import { diveKind, JUMP_SECONDS, landMs, SEA_STOPS, SINK_SECONDS, type DiveKind } from "@/lib/dive";
import { OVERALL_OUT_OF } from "@/lib/reportCard";
import type { TierName } from "@/lib/types";
import type { TierStyle } from "@/lib/tierThemes";
import { GradeBadge } from "../theme/GradeBadge";
import "./sea.css";

const N = "#0f1f3a";

/** Full-body diver: arms up reads as a dive upside down and a cheer the right way up. viewBox 0 0 200 290. */
const st = `stroke="${N}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
export const BEAR = `<g fill="#c67b30" ${st}><path d="M62 150C34 120 22 84 24 48a15 15 0 0 1 30-2c0 30 14 56 38 76z"/><path d="M138 150c28-30 40-66 38-102a15 15 0 0 0-30-2c0 30-14 56-38 76z"/>
<path d="M72 214l-6 40h26l6-36zM128 214l6 40h-26l-6-36z"/><path d="M58 160q42-26 84 0 8 40-6 66-36 14-72 0-14-26-6-66z"/></g>
<ellipse cx="100" cy="184" rx="25" ry="24" fill="#f6d7a2"/>
<path d="M60 204q40 14 80 0l-2 30-30 2-8-14-8 14-30-2z" fill="#2774ae" ${st}/>
<g fill="#ffc21a" ${st}><path d="M64 250h30l2 12-10 24q-22 4-42-4z"/><path d="M136 250h-30l-2 12 10 24q22 4 42-4z"/></g>
<g transform="translate(40 40) scale(.136)" stroke-width="30"><g fill="#c67b30" stroke="${N}"><circle cx="235" cy="300" r="103"/><circle cx="640" cy="300" r="103"/></g><g fill="#96581f"><circle cx="235" cy="303" r="56"/><circle cx="640" cy="303" r="56"/></g>
<ellipse cx="440" cy="560" rx="326" ry="291" fill="#c67b30" stroke="${N}"/><ellipse cx="440" cy="715" rx="156" ry="112" fill="#f6d7a2"/><rect x="385" y="632" width="110" height="66" rx="30" fill="${N}"/><path d="M376 735q64 70 128 0" fill="none" stroke="${N}" stroke-width="22" stroke-linecap="round"/>
<rect x="130" y="372" width="620" height="216" rx="92" fill="#ffd100" stroke="${N}"/><rect x="185" y="414" width="510" height="134" rx="60" fill="#97d8f6"/><g fill="${N}"><ellipse cx="335" cy="482" rx="42" ry="50"/><ellipse cx="545" cy="482" rx="42" ry="50"/></g><g fill="#fff"><circle cx="351" cy="464" r="17"/><circle cx="561" cy="464" r="17"/></g>
<path d="M700 800h30q75 0 75-75V240" fill="none" stroke="${N}" stroke-width="104" stroke-linejoin="round"/><path d="M700 800h30q75 0 75-75V240" fill="none" stroke="#ffd100" stroke-width="54"/><path d="M778 430h54M778 520h54" stroke="#2774ae" stroke-width="30"/></g>`;

const fish = (x: number, y: number, s: number, c: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-17 0L-32-11v22z" fill="${c}" stroke="${N}" stroke-width="2.500" stroke-linejoin="round"/><ellipse rx="20" ry="11" fill="${c}" stroke="${N}" stroke-width="2.500"/><circle cx="11" cy="-2" r="2.500" fill="${N}"/></g>`;
const jelly = (x: number, y: number, s: number, c: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><circle r="46" fill="${c}" opacity=".22"/><path d="M-14 4q-8 16 2 28t-2 18M0 4q8 16 0 28t0 18M14 4q8 14-2 28t2 18" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/><path d="M-28 4c0-42 56-42 56 0q-7 7-14 0t-14 0-14 0-14 0z" fill="${c}" stroke="${N}" stroke-width="2.500"/></g>`;
const dots = (y0: number, y1: number, n: number, c: string) =>
  Array.from({ length: n }, (_, i) => `<circle cx="${(i * 137) % 448}" cy="${y0 + ((i * 71) % (y1 - y0))}" r="${1.5 + (i % 3)}" fill="${c}" opacity="${0.3 + (i % 4) * 0.15}"/>`).join("");
const wreck = (x: number, y: number) =>
  `<g transform="translate(${x} ${y})" fill="#2a2350" stroke="${N}" stroke-width="3"><path d="M-90 0l-14-50h150l40-22-16 72z"/><path d="M-30-50v-80M20-54v-54" stroke-width="7"/></g>`;
const kelp = (x: number, y: number, h: number) =>
  `<path d="M${x} ${y}q-22-${h / 4} 0-${h / 2}t0-${h / 2}M${x + 16} ${y}q18-${h / 5} 0-${h / 2.5}t0-${h / 3}" fill="none" stroke="#2f9c7a" stroke-width="9" stroke-linecap="round"/>`;
const angler = (x: number, y: number) =>
  `<g transform="translate(${x} ${y})"><circle cx="-44" cy="-34" r="26" fill="#fff3b0" opacity=".25"/><path d="M-14-22q-14-28-30-12" fill="none" stroke="${N}" stroke-width="3"/><circle cx="-44" cy="-34" r="7" fill="#ffe066" stroke="${N}" stroke-width="2"/><path d="M34 0l26-18v36z" fill="#6c5b9e" stroke="${N}" stroke-width="3"/><ellipse rx="40" ry="27" fill="#7d6bb3" stroke="${N}" stroke-width="3"/><path d="M-36 8l8-6 6 8 7-8 7 8 7-7 2 8q-16 16-37-3z" fill="#fff" stroke="${N}" stroke-width="2"/><circle cx="-14" cy="-9" r="5" fill="#fff" stroke="${N}" stroke-width="2"/></g>`;
const whale = (x: number, y: number) =>
  `<g transform="translate(${x} ${y})" fill="#1d5c86" stroke="${N}" stroke-width="3"><path d="M70 0l40-30-6 30 6 30z"/><path d="M-90 4q10-50 90-46 60 4 80 40-20 40-90 40-70 2-80-34z"/><circle cx="-62" cy="-4" r="4" fill="#fff"/></g>`;

/** The sea in the demo's units: 190px of sky, then 5px a foot down to 700 ft (3,940px in all). */
const K = 5;
const SKY = 190;
const FULL = 3940;
const FLOOR_Y = 3757;
const Y = (u: number) => SKY + u * K;
/** Where the world's top sits so a depth (in sea units) is at the bear (160px down the card). */
const top = (u: number) => (u ? Y(u) - 160 : 0);
/** How much world is drawn under the bear's depth, so a taller card is still all water. */
const BELOW = 460;

/** [depth in sea units, drawing]: what lives where. Most games end between 100 and 400 ft, so that part is busiest. */
const LIFE: [number, (y: number) => string][] = [
  [12, (y) => dots(y - 30, y + 180, 12, "#fff")], [18, (y) => fish(395, y, 0.8, "#ffd100")], [32, (y) => fish(40, y, 0.7, "#ff8a5b")],
  [45, (y) => fish(330, y, 0.9, "#ffd100") + fish(376, y + 24, 0.65, "#ffd100")], [62, (y) => fish(70, y, 0.7, "#ffd100") + dots(y - 40, y + 150, 10, "#fff")],
  [78, (y) => fish(400, y, 1.1, "#ffa94d")], [95, (y) => fish(330, y, 0.7, "#ffc57d") + fish(50, y + 30, 0.9, "#ffa94d")],
  [125, (y) => kelp(425, y, 170) + fish(60, y, 0.8, "#ff8a5b")], [140, (y) => kelp(18, y + 40, 150) + fish(360, y, 0.9, "#ffd08a")],
  [165, (y) => fish(400, y, 0.8, "#ffa94d") + fish(350, y + 26, 0.6, "#ffa94d") + fish(60, y + 40, 0.7, "#ffc57d")],
  [190, (y) => kelp(430, y + 40, 190) + dots(y - 60, y + 160, 12, "#cfeaff")], [210, (y) => fish(50, y, 1, "#ffa94d") + fish(330, y + 30, 0.7, "#ffd08a")],
  [245, (y) => whale(330, y)], [275, (y) => fish(60, y, 0.8, "#ffc57d") + fish(400, y + 10, 0.8, "#ff8a5b")],
  [300, (y) => dots(y - 60, y + 280, 20, "#9fc4ff") + jelly(400, y, 0.7, "#ff8f8f")], [325, (y) => jelly(50, y, 0.9, "#ff6b6b")], [345, (y) => jelly(395, y, 1, "#ff8f8f")],
  [375, (y) => jelly(60, y, 0.6, "#c79bff") + jelly(340, y + 40, 0.5, "#ff8f8f")], [400, (y) => dots(y - 60, y + 500, 34, "#9fc4ff")], [420, (y) => angler(390, y)],
  [455, (y) => jelly(50, y, 0.8, "#c79bff")], [490, (y) => angler(360, y)], [520, (y) => dots(y - 60, y + 800, 40, "#9fc4ff") + jelly(60, y, 0.6, "#c79bff")],
  [560, (y) => jelly(400, y, 1, "#8f9bff")], [600, (y) => angler(380, y) + jelly(50, y + 60, 0.6, "#8f9bff")], [645, (y) => jelly(380, y, 0.7, "#c79bff")],
];

/** The sea floor at 700 ft: sand, the shipwreck and the treasure chest. */
const floor = (y: number) => `<path d="M0 ${y}q80-26 170-8t278-10V${FULL}H0z" fill="#4a3d6b"/>${wreck(330, y - 4)}<path d="M0 ${y + 30}q120-20 240 0t208-6V${FULL}H0z" fill="#3a2f55"/><circle cx="150" cy="${y}" r="60" fill="#fff3b0" opacity=".25"/>
<g transform="translate(0 ${y - 1262})"><g stroke="${N}" stroke-width="3" stroke-linejoin="round"><path d="M118 1262q-4-34 32-36 36 2 32 36z" fill="#8a4b1c"/><path d="M114 1262h72v26h-72z" fill="#a85f27"/><path d="M122 1262q8-14 16-4 8-14 18-2 10-10 20 6z" fill="#ffd100"/><rect x="143" y="1262" width="14" height="13" rx="3" fill="#ffd100"/></g><path d="M196 1236l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM106 1226l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffd100"/></g>`;

/** Sun, cloud, the diving board and the water's surface, with light coming down. */
const SKY_ART = `<circle cx="390" cy="50" r="24" fill="#f7d046" stroke="${N}" stroke-width="2"/><path d="M250 74q4-20 24-16 10-18 28-6 22-4 22 22z" fill="#fff"/>
<path d="M0 146h92a6 6 0 0 1 0 12H0z" fill="#fff8e7" stroke="${N}" stroke-width="2.500"/><path d="M14 158h16v70H14z" fill="#2774ae" stroke="${N}" stroke-width="2.500"/>
<path d="M0 190q28-13 56 0t56 0 56 0 56 0 56 0 56 0 56 0 56 0V214H0z" fill="#8fd3f7"/><path d="M0 190q28-13 56 0t56 0 56 0 56 0 56 0 56 0 56 0 56 0" fill="none" stroke="#fff" stroke-width="4"/>
<linearGradient id="sea-ray" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><g fill="url(#sea-ray)"><path d="M150 200h50l110 640h-90zM280 200h30l130 560h-70zM40 200h30l20 500H40z"/></g>`;

const SPLASH = `<g fill="#fff" stroke="#2774ae" stroke-width="2"><path d="M56 56Q44 30 28 22q22 0 36 34zM64 56Q76 30 92 22 70 22 56 56zM56 56q-4-30 4-50 8 20 4 50z"/><circle cx="14" cy="30" r="5"/><circle cx="106" cy="30" r="5"/></g>`;

/** The whole sea's colours, top to bottom, for a CSS gradient over `FULL` px. */
const SEA_GRADIENT = `linear-gradient(#cdeaff 0 ${SKY}px,${SEA_STOPS.map(([u, c]) => `${c} ${Y(u)}px`).join(",")})`;
/** The same as SVG gradient stops, 0 to 1 from the surface to the floor (for the results). */
export const SEA_SVG_STOPS = SEA_STOPS.map(([u, c]) => `<stop offset="${u / OVERALL_OUT_OF}" stop-color="${c}"/>`).join("");

/** Feet of this run (its floor is `max`) as sea units, where the floor is at 700. */
const units = (ft: number, max: number) => (max > 0 ? (Math.min(ft, max) / max) * OVERALL_OUT_OF : 0);

/** The slice of sea a dive from `from` to `to` feet passes through. */
export function seaSlice(from: number, to: number, max: number) {
  const a = top(units(from, max));
  const b = top(units(to, max));
  const h = b - a + BELOW;
  const inside = (y: number) => y > a - 260 && y < a + h + 200;
  const art = `${a < 900 ? SKY_ART : ""}${LIFE.filter(([u]) => inside(Y(u))).map(([u, draw]) => draw(Y(u))).join("")}${inside(FLOOR_Y - 2) ? floor(FLOOR_Y) : ""}`;
  // a mark every 10 ft of this run, where the slice shows it
  const marks: { ft: number; y: number }[] = [];
  for (let ft = 10; ft <= max; ft += 10) {
    const y = Y(units(ft, max));
    if (inside(y)) marks.push({ ft, y: y - a });
  }
  return { a, h, shift: a - b, art, marks };
}

/** The timings of one answer's dive, as the CSS variables the card and its notes read. */
export function diveVars(kind: DiveKind, tier: TierName | null | undefined): CSSProperties {
  const sink = kind === "jump" || kind === "tip" ? (tier ? SINK_SECONDS[tier] : 0) : 0;
  return { "--sea-jump": `${JUMP_SECONDS}s`, "--sea-dive": `${sink}s`, "--sea-land": `${landMs(kind, tier) / 1000}s` } as CSSProperties;
}

/** The bubbles behind a sinking bear: [x offset px, size px, delay s]. */
const TRAIL: [number, number, number][] = [
  [-10, 9, 0],
  [12, 7, 0.2],
  [2, 12, 0.4],
];

/**
 * The answer card's water and bear, from `from` to `from + points` feet of a run whose floor is
 * `max` ft, with the slip on the right. `grade` is the badge's look (a miss is the missed grade).
 */
export function DiveCard({ tier, grade, answer, points, from, max }: { tier: TierName | null; grade: TierStyle; answer: string; points: number; from: number; max: number }) {
  const to = from + points;
  const kind = diveKind(from, points);
  const { a, h, shift, art, marks } = seaSlice(from, to, max);
  const reps = Math.max(1, Math.ceil((tier ? SINK_SECONDS[tier] : 0) / 0.6));
  const vars = { "--sea-from": from, "--sea-ft": to, "--sea-d": `${shift}px` } as CSSProperties;
  return (
    <div className={`sea-card sea-${kind}`} style={vars} data-depth={to}>
      <div className="sea-world" style={{ height: h, background: `${SEA_GRADIENT} 0 ${-a}px/100% ${FULL}px no-repeat #120d33` }}>
        <svg viewBox={`0 ${a} 448 ${h}`} aria-hidden dangerouslySetInnerHTML={{ __html: art }} />
        <div className="sea-ruler" aria-hidden>
          {marks.map((m) => (
            <i key={m.ft} style={{ top: m.y }}>
              {m.ft}
            </i>
          ))}
        </div>
      </div>
      {(kind === "jump" || kind === "tip") && (
        <div className="sea-trail" aria-hidden>
          {TRAIL.map(([x, s, w]) => (
            <i key={x} style={{ "--sea-x": `${x}px`, "--sea-s": `${s}px`, "--sea-w": `${w}s`, "--sea-reps": reps } as CSSProperties} />
          ))}
        </div>
      )}
      {from === 0 && <svg className="sea-splash" viewBox="0 0 120 60" aria-hidden dangerouslySetInnerHTML={{ __html: SPLASH }} />}
      <div className="sea-bear" aria-hidden>
        <svg viewBox="0 0 200 290" dangerouslySetInnerHTML={{ __html: BEAR }} />
      </div>
      <div className="sea-slip">
        <p className={`sea-ans ${answer.length > 24 ? "sea-ans-long" : ""}`}>{answer}</p>
        <div className="sea-row">
          <span className="sea-stamp">
            <GradeBadge style={grade} size={68} />
          </span>
          {/* the depth and points are in the screen reader's line instead (announce) */}
          <span aria-hidden className="sea-nums">
            <span className="sea-ft" />
            <span className="sea-pts">+{points} pts</span>
          </span>
        </div>
      </div>
    </div>
  );
}
