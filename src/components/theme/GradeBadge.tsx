import type { TierStyle } from "@/lib/tierThemes";

export const STICKER_INK = "#0f1f3a";

/**
 * A grade sticker: a solid rounded square with a thick dark outline and an offset shadow, the
 * letter white (outlined so it reads on gold) or dark on a pale fill. A+ gets a sparkle.
 */
export function GradeBadge({
  style,
  size = 32,
  label = style.label,
  tilt = -7,
  name = `Grade ${label}`,
}: {
  style: TierStyle;
  size?: number;
  label?: string;
  tilt?: number;
  /** What a screen reader hears. */
  name?: string;
}) {
  const letter = style.letter ?? "#ffffff";
  const light = letter.toLowerCase() === "#ffffff";
  return (
    <svg role="img" aria-label={name} width={size} height={size} viewBox="0 0 52 52" className="shrink-0 overflow-visible">
      <g transform={`rotate(${tilt} 24 24)`}>
        <rect x="8" y="8" width="38" height="38" rx="11" fill={STICKER_INK} />
        <rect x="4.500" y="4.500" width="38" height="38" rx="11" fill={style.color} stroke={STICKER_INK} strokeWidth="3.500" />
        <path d="M10.500 17Q11 10.500 18 10.500H23" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" />
        <text
          x="23.500"
          y="33"
          textAnchor="middle"
          fontSize={label.length > 1 ? 21 : 25}
          fontWeight="700"
          fill={letter}
          stroke={light ? STICKER_INK : "none"}
          strokeWidth={light ? 3.500 : 0}
          strokeLinejoin="round"
          paintOrder="stroke"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {label}
        </text>
      </g>
      {style.sparkle && <path d="M43 -2l2.400 5.800L51 6.200l-5.600 2.400L43 14.400l-2.400-5.800L35 6.200l5.600-2.400Z" fill="#ffd100" stroke={STICKER_INK} strokeWidth="1.500" strokeLinejoin="round" />}
    </svg>
  );
}
