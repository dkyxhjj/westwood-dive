import { useId } from "react";
import { answerClass, Points, type TierProps } from "./shared";

/** An irregular blob of wax. */
const WAX = "M40 4c8 0 12 5 19 7s12 7 12 15 6 11 4 19-10 9-13 16-9 14-18 13-12 3-20 0-9-11-15-16S3 47 6 39s2-15 9-20S32 4 40 4Z";

function Seal({ size, glint }: { size: number; glint?: boolean }) {
  const clip = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden>
      <path d={WAX} fill="#e8741f" stroke="#8a3d06" strokeWidth="2" />
      <circle cx="40" cy="40" r="24" fill="#d96512" stroke="#8a3d06" strokeWidth="2" />
      {/* original monogram, pressed in: a light edge under a dark face */}
      <text x="40.8" y="48.8" textAnchor="middle" fontSize="23" fontWeight="700" fontFamily="Georgia, serif" fill="#ffb069">BD</text>
      <text x="40" y="48" textAnchor="middle" fontSize="23" fontWeight="700" fontFamily="Georgia, serif" fill="#6b2d02">BD</text>
      {glint && (
        <>
          <clipPath id={clip}>
            <path d={WAX} />
          </clipPath>
          <g clipPath={`url(#${clip})`}>
            <rect className="tg-glint" x="10" y="-10" width="9" height="100" fill="#fff" transform="skewX(-18)" />
          </g>
        </>
      )}
    </svg>
  );
}

export function RareGraphic({ answer, points }: TierProps) {
  return (
    <div className="tg tg-parchment !py-2">
      <p className={`${answerClass(answer)} font-semibold`}>{answer}</p>
      <div className="tg-seal">
        <Seal size={80} glint />
      </div>
      <p className="tg-serif tg-late text-2xl" style={{ color: "#8a3d06" }}>Rare</p>
      <Points to={points} delay={0.5} />
    </div>
  );
}

export function RareMark() {
  return (
    <span role="img" aria-label="Rare" className="inline-flex">
      <Seal size={32} />
    </span>
  );
}
