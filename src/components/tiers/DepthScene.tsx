import type { CSSProperties } from "react";
import type { TierName } from "@/lib/types";

/*
 * One scene per tier, deeper as it gets rarer. Drawn in a 320 x 240 box anchored to the bottom;
 * the top is left open for the words. As in tiers.css: the plain drawing is the last frame.
 */

const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

function Common() {
  return (
    <>
      <circle cx="270" cy="42" r="20" fill="#f7d046" />
      <path d="M0 170q40-14 80 0t80 0 80 0 80 0V240H0Z" fill="#8fcbf7" />
      <path d="M0 196q40-12 80 0t80 0 80 0 80 0V240H0Z" fill="#6db7f0" />
      {[34, 62, 92].map((r, i) => (
        <ellipse key={r} className="tg-ring" style={delay(i * 0.12)} cx="160" cy="192" rx={r} ry={r / 4} fill="none" stroke="#fff" strokeWidth="3" opacity={0.9 - i * 0.25} />
      ))}
    </>
  );
}

function Uncommon() {
  return (
    <>
      {[40, 130, 225].map((x, i) => (
        <path key={x} className="tg-ray" style={delay(i * 0.15)} d={`M${x} -80h34l48 320h-70Z`} fill="#fff" opacity="0.35" />
      ))}
      <path d="M0 214q50-16 100 0t110 0 110 0V240H0Z" fill="#e9d9a6" />
      {[[34, 190, 8], [52, 156, 5], [274, 182, 10], [292, 140, 6], [258, 212, 5]].map(([x, y, r], i) => (
        <circle key={i} className="tg-bubble" style={delay(i * 0.1)} cx={x} cy={y} r={r} fill="#fff" fillOpacity="0.45" stroke="#1d6f8a" strokeWidth="1.500" />
      ))}
    </>
  );
}

function Fish({ x, y, s, color }: { x: number; y: number; s: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-18 0L-30-9v18Z" fill={color} />
      <ellipse rx="20" ry="10" fill={color} />
      <circle cx="11" cy="-2" r="2.500" fill="#06202e" />
    </g>
  );
}

function Rare() {
  return (
    <>
      <path d="M0 226q60-20 120-4t200-6V240H0Z" fill="#093b4d" />
      <path d="M22 240q-12-30 4-52t-2-40M40 240q10-24-2-42M296 240q14-34-2-58" fill="none" stroke="#2f9c7a" strokeWidth="6" strokeLinecap="round" />
      <g className="tg-school">
        <Fish x={118} y={190} s={0.9} color="#ffb765" />
        <Fish x={176} y={175} s={0.7} color="#ffd08a" />
        <Fish x={196} y={209} s={1} color="#ffa94d" />
        <Fish x={248} y={190} s={0.8} color="#ffc57d" />
        <Fish x={74} y={213} s={0.6} color="#ffd08a" />
      </g>
    </>
  );
}

function Epic() {
  return (
    <>
      <circle cx="40" cy="120" r="1.500" fill="#9fc4ff" opacity="0.7" />
      <circle cx="292" cy="90" r="2" fill="#9fc4ff" opacity="0.6" />
      <circle cx="260" cy="200" r="1.500" fill="#9fc4ff" opacity="0.7" />
      <g className="tg-jelly">
        <circle className="tg-glow" cx="160" cy="188" r="52" fill="#ff6b6b" opacity="0.25" />
        <path d="M122 190c0-52 76-52 76 0q-9 9-19 0t-19 0-19 0-19 0Z" fill="#ff6b6b" />
        <path d="M134 176c2-18 14-28 28-28" fill="none" stroke="#ffc2c2" strokeWidth="4" strokeLinecap="round" />
        <path d="M136 195q-10 16 2 30t-2 18M152 195q10 18-2 34M170 195q-10 18 2 34M186 195q10 16-2 30t2 18" fill="none" stroke="#ff8f8f" strokeWidth="4" strokeLinecap="round" />
      </g>
    </>
  );
}

const SPARKS = [[96, 170], [120, 130], [150, 110], [186, 126], [214, 156], [232, 196], [82, 204], [172, 146]];

function Legendary() {
  return (
    <>
      <path d="M0 214q50-18 110-6t210-6V240H0Z" fill="#3a2f55" />
      <ellipse cx="42" cy="220" rx="26" ry="9" fill="#241b3d" />
      <ellipse cx="282" cy="216" rx="30" ry="10" fill="#241b3d" />
      {/* the oyster: the lid swings open from its right-hand hinge */}
      <path className="tg-lid" d="M104 200c-6-44 30-64 66-60 34 4 52 30 46 60Z" fill="#8a6fbf" stroke="#d9c8ff" strokeWidth="3" />
      <circle className="tg-glow tg-pearl" cx="160" cy="194" r="34" fill="#fff6c9" opacity="0.3" />
      <path d="M100 200q60 46 120 0-60 14-120 0Z" fill="#b49adf" stroke="#d9c8ff" strokeWidth="3" />
      <circle className="tg-pearl" cx="160" cy="196" r="15" fill="#fdfbff" />
      <circle className="tg-pearl" cx="155" cy="191" r="4" fill="#fff" />
      {SPARKS.map(([x, y], i) => (
        <path key={i} className="tg-spark" style={delay(0.35 + i * 0.07)} transform={`translate(${x} ${y})`} d="M0-7L2-2 7 0 2 2 0 7-2 2-7 0-2-2Z" fill="#f7d046" />
      ))}
    </>
  );
}

export const SCENES: Record<TierName, { water: [string, string]; dark: boolean; draw: () => React.ReactNode }> = {
  Common: { water: ["#eaf7ff", "#bfe4ff"], dark: false, draw: Common },
  Uncommon: { water: ["#d5f4f1", "#8fd6d6"], dark: false, draw: Uncommon },
  Rare: { water: ["#14617a", "#0c4a60"], dark: true, draw: Rare },
  Epic: { water: ["#132a55", "#081636"], dark: true, draw: Epic },
  Legendary: { water: ["#160f30", "#070514"], dark: true, draw: Legendary },
};

/** Small version for the results list: the tier's water with a sign of what lives there. */
const MARKS: Record<TierName, React.ReactNode> = {
  Common: <path d="M7 19q4-4 8 0t10 0M9 24q4-3 7 0t7 0" fill="none" stroke="#1f5f99" strokeWidth="2" strokeLinecap="round" />,
  Uncommon: (
    <g fill="none" stroke="#14586e" strokeWidth="2">
      <circle cx="12" cy="21" r="4" />
      <circle cx="21" cy="15" r="3" />
      <circle cx="17" cy="8" r="2" />
    </g>
  ),
  Rare: <Fish x={18} y={16} s={0.55} color="#ffa94d" />,
  Epic: <path d="M8 17c0-12 16-12 16 0Zm3 0v8m5-8v9m5-9v8" fill="#ff6b6b" stroke="#ff6b6b" strokeWidth="2" strokeLinecap="round" />,
  Legendary: (
    <>
      <path d="M6 20q10 12 20 0Z" fill="#b48cff" />
      <circle cx="16" cy="16" r="5" fill="#fdfbff" />
    </>
  ),
};

export function TierDot({ tier, size = 32 }: { tier: TierName; size?: number }) {
  return (
    <svg role="img" aria-label={tier} width={size} height={size} viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="15" fill={SCENES[tier].water[1]} stroke="#0f1f3a" strokeWidth="2" />
      {MARKS[tier]}
    </svg>
  );
}
