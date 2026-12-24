import { Mascot } from "@/components/theme/Mascot";

/*
 * What every admin tab is drawn with: a card that is a dive, from the sky (what the tab is about,
 * big) through the water (its list, on pale cards) to the sand. Styles are the `st-` and `ad-`
 * rules in admin.css.
 */

const TOP = [0xb4, 0xdd, 0xf8];
const BOTTOM = [0x0f, 0x27, 0x4a];
export const INK = "#0f1f3a";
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
export function bandColor(i: number, n: number) {
  const t = n > 1 ? i / (n - 1) : 0;
  const c = TOP.map((v, k) => v + (BOTTOM[k] - v) * t);
  const l = luminance(c);
  return { fill: hex(c), text: contrast(l, luminance([0x0f, 0x1f, 0x3a])) >= contrast(l, luminance([0xff, 0xf8, 0xe7])) ? INK : CREAM };
}

/** The top of the card. `big` is a number, or a word or two (drawn smaller so it fits beside the mascot). */
export function Sky({ big, children }: { big: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="st-sky">
      <div className="min-w-0">
        <p className={typeof big === "string" && /[a-z]/i.test(big) ? "st-huge ad-words" : "st-huge"}>{big}</p>
        <div className="st-sky-line">{children}</div>
      </div>
      <span className="st-sky-mascot">
        <Mascot size={88} />
      </span>
      <svg className="st-wave" aria-hidden viewBox="0 0 400 24" preserveAspectRatio="none">
        <path d="M0 12 C 25 2, 50 2, 75 12 S 125 22, 150 12 S 200 2, 225 12 S 275 22, 300 12 S 350 2, 375 12 S 400 18, 400 14 L 400 24 L 0 24 Z" />
      </svg>
    </div>
  );
}

/** The whole card for a tab without its own drawing of the water: sky, water, sand. */
export function DiveCard({ label, big, line, sand, children }: { label: string; big: React.ReactNode; line: React.ReactNode; sand?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="paper st-descent" aria-label={label}>
      <Sky big={big}>{line}</Sky>
      <div className="st-water ad-water">{children}</div>
      {sand && <div className="st-seabed ad-sand">{sand}</div>}
    </section>
  );
}

/** One prompt of a dive: its number on the band for its depth, and whatever belongs beside it. */
export function DepthRow({ i, n, children, ...rest }: { i: number; n: number; children: React.ReactNode } & React.LiHTMLAttributes<HTMLLIElement>) {
  const { fill, text } = bandColor(i, n);
  return (
    <li {...rest} className={`ad-depth ${rest.className ?? ""}`}>
      <span className="ad-depth-num" aria-hidden style={{ background: fill, color: text }}>
        {i + 1}
      </span>
      <div className="st-pcard">{children}</div>
    </li>
  );
}

/** A row of pills where one is on: the views of a list, or a filter. */
export function Views<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string, number][]; onPick: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="ad-views">
      {options.map(([v, name, count]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onPick(v)} className={`chunk ${value === v ? "bg-gold text-navy" : "bg-cream"}`}>
          {name} ({count})
        </button>
      ))}
    </div>
  );
}
