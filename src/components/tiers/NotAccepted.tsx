import "./tiers.css";

/** A flat grey ripple under the input. The reason is read out from the message next to it. */
export function NotAccepted() {
  return (
    <div className="tg-motion flex justify-center" aria-hidden>
      <p className="tg-miss relative flex h-8 w-full max-w-64 items-center justify-center overflow-hidden rounded-full bg-[#d5dbe4] text-sm font-bold text-[#2b303b]">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 256 32" preserveAspectRatio="none">
          {[40, 70, 104].map((r, i) => (
            <ellipse key={r} className="tg-ring" style={{ animationDelay: `${i * 0.08}s` }} cx="128" cy="16" rx={r} ry={r / 8} fill="none" stroke="#8b96a8" strokeWidth="1.500" />
          ))}
        </svg>
        <span className="relative rounded-full bg-[#d5dbe4] px-2">No match</span>
      </p>
    </div>
  );
}
