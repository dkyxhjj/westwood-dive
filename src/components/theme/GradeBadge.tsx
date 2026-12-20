import type { TierStyle } from "@/lib/tierThemes";

/** A grade marked on a test paper: a tilted rounded square in pen, gone round twice. */
export function GradeBadge({ style, size = 32, label = style.label }: { style: TierStyle; size?: number; label?: string }) {
  const ink = style.ink ?? "#0f1f3a";
  return (
    <svg role="img" aria-label={label === "—" ? "No grade" : `Grade ${label}`} width={size} height={size} viewBox="0 0 48 48" className="shrink-0">
      <g transform="rotate(-7 24 24)">
        <rect x="5" y="5" width="38" height="38" rx="11" fill={`color-mix(in srgb, ${style.color} 35%, white)`} stroke={ink} strokeWidth="3" />
        <path d="M9 14Q10 8 17 7.500L34 8Q41 9 41 17" fill="none" stroke={ink} strokeWidth="1.300" strokeLinecap="round" opacity="0.7" />
        <text x="24" y="33" textAnchor="middle" fontSize={label.length > 1 ? 22 : 26} fontWeight="700" fill={ink} style={{ fontFamily: "var(--font-display)" }}>
          {label}
        </text>
      </g>
      {style.sparkle && <path d="M40 1l2.200 5.300L48 8.500l-5.800 2.200L40 16l-2.200-5.300L32 8.500l5.800-2.200Z" fill="#ffd100" stroke="#0f1f3a" strokeWidth="1.200" strokeLinejoin="round" />}
    </svg>
  );
}
