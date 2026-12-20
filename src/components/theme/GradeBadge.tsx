import { NAVY, type TierStyle } from "@/lib/tierThemes";

/** Small fixed nudges, in viewBox units, that make the outline look drawn by hand. */
const JITTER = [0.9, -0.6, 0.3, -1, 0.7, -0.2, 0.5, -0.8, 1, -0.4, 0.1, -0.9, 0.6];

/**
 * A rounded square with uneven corners and slightly bowed sides, inside 4..44. The same seed
 * always draws the same shape, so a badge doesn't change between renders.
 */
export function wobblePath(seed: number): string {
  const j = (k: number) => JITTER[Math.abs(seed * 5 + k) % JITTER.length];
  const lo = 4.5;
  const hi = 43.5;
  const r = [0, 1, 2, 3].map((k) => 10 + j(k) * 1.5);
  const bow = [4, 5, 6, 7].map((k) => j(k) * 1.2);
  const f = (n: number) => Math.round(n * 10) / 10;
  return [
    `M${f(lo + r[0])} ${f(lo + j(8) * 0.5)}`,
    `Q${f(24)} ${f(lo + bow[0])} ${f(hi - r[1])} ${f(lo)}`,
    `Q${f(hi)} ${f(lo)} ${f(hi + j(9) * 0.4)} ${f(lo + r[1])}`,
    `Q${f(hi + bow[1])} ${f(24)} ${f(hi)} ${f(hi - r[2])}`,
    `Q${f(hi)} ${f(hi)} ${f(hi - r[2])} ${f(hi + j(10) * 0.4)}`,
    `Q${f(24)} ${f(hi + bow[2])} ${f(lo + r[3])} ${f(hi)}`,
    `Q${f(lo)} ${f(hi)} ${f(lo + j(11) * 0.4)} ${f(hi - r[3])}`,
    `Q${f(lo + bow[3])} ${f(24)} ${f(lo)} ${f(lo + r[0])}`,
    `Q${f(lo)} ${f(lo)} ${f(lo + r[0])} ${f(lo + j(8) * 0.5)}Z`,
  ].join("");
}

/** A four-point star in viewBox units, for the A+ badge's top-right corner. */
export const SPARKLE = "M43 0.5l2.1 4.9 4.9 2.1-4.9 2.1L43 14.5l-2.1-4.9L36 7.5l4.9-2.1Z";

/** A grade badge drawn by hand: one flat fill, a thick navy outline and a small solid shadow; A+ sparkles. */
export function GradeBadge({
  style,
  size = 32,
  label = style.label,
  tilt = -4,
  seed = label.charCodeAt(0),
  name = `Grade ${label}`,
}: {
  style: TierStyle;
  size?: number;
  label?: string;
  tilt?: number;
  /** Picks the outline's wobble. */
  seed?: number;
  /** What a screen reader hears. */
  name?: string;
}) {
  const d = wobblePath(seed);
  return (
    <svg role="img" aria-label={name} width={size} height={size} viewBox="0 0 50 50" className="shrink-0 overflow-visible">
      <g transform={`rotate(${tilt} 24 24)`}>
        <path d={d} transform="translate(2.5 2.5)" fill={NAVY} />
        <path d={d} fill={style.color} stroke={NAVY} strokeWidth="3.5" strokeLinejoin="round" />
        <text
          x="24"
          y={label.length > 1 ? 31.5 : 33}
          textAnchor="middle"
          fontSize={label.length > 1 ? 20 : 26}
          fontWeight="800"
          fill={style.letter ?? NAVY}
          style={{ fontFamily: "var(--font-grade)" }}
        >
          {label}
        </text>
      </g>
      {style.sparkle && <path d={SPARKLE} fill="#ffd100" stroke={NAVY} strokeWidth="1.8" strokeLinejoin="round" />}
    </svg>
  );
}
