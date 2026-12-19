import "./tiers.css";

function Hourglass({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 3h14M5 21h14M7 3v3c0 3 5 4 5 6s-5 3-5 6v3M17 3v3c0 3-5 4-5 6s5 3 5 6v3" />
    </svg>
  );
}

/** What a missed prompt says, in place of a plain fail. */
export const ENCOURAGEMENT = "Rare answers are still out there";

export function TimedOutGraphic() {
  return (
    <div className="tg !gap-2" style={{ animation: "tg-fade 0.4s ease-out both" }}>
      <Hourglass size={72} />
      <p className="px-4 text-center text-2xl font-medium">{ENCOURAGEMENT}</p>
      <p aria-hidden>Out of time · 0 points</p>
    </div>
  );
}

export function TimedOutMark() {
  return (
    <span role="img" aria-label="Out of time" className="inline-flex">
      <Hourglass size={24} />
    </span>
  );
}
