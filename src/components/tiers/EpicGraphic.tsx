import { answerClass, Points, type TierProps } from "./shared";

const RED = "#c8252c";
const DARK = "#7d1217";

function Rosette({ width, animate }: { width: number; animate?: boolean }) {
  return (
    <svg width={width} height={width * 1.25} viewBox="0 0 80 100" aria-hidden className="overflow-visible">
      <path className={animate ? "tg-tail" : undefined} d="M28 48 L14 96 L26 89 L34 98 L42 52 Z" fill={RED} stroke={DARK} strokeWidth="2" strokeLinejoin="round" />
      <path className={animate ? "tg-tail" : undefined} d="M52 48 L66 96 L54 89 L46 98 L38 52 Z" fill={RED} stroke={DARK} strokeWidth="2" strokeLinejoin="round" />
      {Array.from({ length: 14 }, (_, i) => (
        <ellipse key={i} cx="40" cy="12" rx="9" ry="12" fill={RED} stroke={DARK} strokeWidth="1.5" transform={`rotate(${(i * 360) / 14} 40 36)`} />
      ))}
      <circle cx="40" cy="36" r="19" fill="#ffd100" stroke={DARK} strokeWidth="2" />
      <path d="M40 25 L43 33 L52 33 L45 38 L48 47 L40 42 L32 47 L35 38 L28 33 L37 33 Z" fill={DARK} />
    </svg>
  );
}

export function EpicGraphic({ answer, points }: TierProps) {
  return (
    <div className="tg tg-epic !justify-start !pt-2">
      <div className="tg-rosette">
        <Rosette width={72} animate />
      </div>
      <p className="tg-serif tg-epic-name">Epic</p>
      <p className={`${answerClass(answer)} font-semibold`}>{answer}</p>
      <Points to={points} delay={0.6} duration={0.6} />
      <span className="tg-foil" aria-hidden />
    </div>
  );
}

export function EpicMark() {
  return (
    <span role="img" aria-label="Epic" className="inline-flex">
      <Rosette width={26} />
    </span>
  );
}
