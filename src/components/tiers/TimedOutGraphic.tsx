import "./tiers.css";

/** An air gauge with the needle on empty. */
function Gauge({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <circle cx="24" cy="24" r="21" fill="#fff" stroke="#0f1f3a" strokeWidth="3" />
      <path d="M12 33a15 15 0 0 1-2-14" fill="none" stroke="#c0341d" strokeWidth="5" />
      <path d="M13 15a15 15 0 0 1 25 9" fill="none" stroke="#8b96a8" strokeWidth="3" />
      <path className="tg-needle" d="M24 24L12 30" stroke="#0f1f3a" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="24" r="3.500" fill="#0f1f3a" />
    </svg>
  );
}

/** What a missed prompt says, in place of a plain fail. */
export const ENCOURAGEMENT = "Rare answers are still out there";

export function TimedOutGraphic() {
  return (
    <div className="tg tg-out">
      <Gauge size={96} />
      <p className="font-display text-[1.75rem] font-medium leading-tight">Out of air</p>
      <p aria-hidden>0 points</p>
      <p className="px-4 font-semibold">{ENCOURAGEMENT}</p>
    </div>
  );
}

export function TimedOutMark({ size = 32 }: { size?: number }) {
  return (
    <span role="img" aria-label="Out of time" className="inline-flex">
      <Gauge size={size} />
    </span>
  );
}
