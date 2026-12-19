import { answerClass, Points, type TierProps } from "./shared";

const PURPLE = "#5b2a86";
const GOLD = "#c9971a";
const LEAVES = 7;

/** One side of a laurel: leaves along an arc from the bottom up. */
function Branch({ side, animate }: { side: 1 | -1; animate?: boolean }) {
  return (
    <>
      {Array.from({ length: LEAVES }, (_, i) => {
        const a = (20 + i * 22) * (Math.PI / 180); // 0 is straight down
        const x = 50 + side * 38 * Math.sin(a);
        const y = 50 + 38 * Math.cos(a);
        return (
          <g key={i} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${side * -(20 + i * 22) + side * 35})`}>
            <ellipse className={animate ? "tg-leaf" : undefined} rx="9" ry="4" fill={GOLD} stroke="#7d5a00" strokeWidth="1" style={animate ? { animationDelay: `${0.8 + i * 0.09}s` } : undefined} />
          </g>
        );
      })}
    </>
  );
}

function Corner({ className }: { className: string }) {
  return (
    <svg className={`tg-corner ${className}`} width="34" height="34" viewBox="0 0 34 34" aria-hidden>
      <path d="M2 2 H22 C 14 4, 14 12, 18 14 C 12 12, 10 16, 14 18 C 12 14, 4 14, 2 22 Z" fill={PURPLE} stroke={GOLD} strokeWidth="1.5" />
      <circle cx="8" cy="8" r="3" fill="#ffd100" />
    </svg>
  );
}

export function LegendaryGraphic({ answer, points }: TierProps) {
  const [first = "", ...rest] = Array.from(answer);
  return (
    <>
      <div className="tg-dim" aria-hidden />
      <div className="tg tg-manuscript !gap-1">
        <svg className="tg-border" viewBox="0 0 320 240" preserveAspectRatio="none" aria-hidden>
          <rect className="tg-draw" pathLength={1} x="6" y="6" width="308" height="228" rx="10" fill="none" stroke={PURPLE} strokeWidth="5" />
          <rect className="tg-draw" pathLength={1} x="13" y="13" width="294" height="214" rx="6" fill="none" stroke={GOLD} strokeWidth="2.5" />
        </svg>
        <Corner className="left-2 top-2" />
        <Corner className="right-2 top-2 rotate-90" />
        <Corner className="bottom-2 right-2 rotate-180" />
        <Corner className="bottom-2 left-2 -rotate-90" />

        <p className="flex max-w-full items-center justify-center gap-1 px-5">
          <span className="sr-only">{answer}</span>
          <span aria-hidden className="tg-capital">{first.toUpperCase()}</span>
          <span aria-hidden className={`${answerClass(answer)} min-w-0 text-left font-semibold`}>{rest.join("")}</span>
        </p>

        <div className="relative flex h-24 w-full max-w-64 items-center justify-center">
          <svg className="absolute inset-y-0 left-1/2 h-full -translate-x-1/2" width="240" viewBox="-72 0 244 100" preserveAspectRatio="none" aria-hidden>
            <g transform="translate(-58 0)">
              <Branch side={-1} animate />
            </g>
            <g transform="translate(58 0)">
              <Branch side={1} animate />
            </g>
          </svg>
          <p className="tg-serif tg-late relative text-xl" style={{ color: PURPLE }}>Legendary</p>
        </div>
        <Points to={points} delay={0.8} duration={0.8} />

        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} aria-hidden className="tg-fleck" style={{ left: `${9 + ((i * 37) % 84)}%`, top: `${20 + ((i * 53) % 62)}%`, animationDelay: `${0.5 + (i % 5) * 0.05}s` }} />
        ))}
      </div>
    </>
  );
}

export function LegendaryMark() {
  return (
    <svg role="img" aria-label="Legendary" width="34" height="30" viewBox="0 0 100 100">
      <Branch side={-1} />
      <Branch side={1} />
      <path d="M50 30 L55 44 L70 44 L58 53 L63 68 L50 59 L37 68 L42 53 L30 44 L45 44 Z" fill={PURPLE} />
    </svg>
  );
}
