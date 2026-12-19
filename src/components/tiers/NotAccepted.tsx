import "./tiers.css";

/** The rejected answer on a slip of paper, struck through in pencil with an ink blot. */
export function NotAccepted({ text }: { text: string }) {
  return (
    <div className="tg-motion flex justify-center" aria-hidden>
      <p className="paper flex max-w-full items-center gap-2 !rounded-lg px-4 py-1">
        <span className="tg-strike relative min-w-0 truncate">
          {text}
          <svg className="absolute inset-x-[-4px] top-1/2 h-3 w-[calc(100%+8px)] -translate-y-1/2" viewBox="0 0 100 12" preserveAspectRatio="none">
            <path className="tg-draw" pathLength={1} d="M1 7 C 25 4, 55 10, 99 5" fill="none" stroke="#4a4f5c" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </span>
        <svg className="tg-blot shrink-0" width="26" height="26" viewBox="0 0 40 40">
          <path d="M20 8c5-1 6 4 10 5s4 6 2 9 3 8-2 10-7-2-11 0-9 2-9-3-6-6-3-10 0-8 5-8 4-2 8-3Z" fill="#14306b" />
          <circle cx="35" cy="9" r="2.5" fill="#14306b" />
          <circle cx="6" cy="33" r="1.8" fill="#14306b" />
          <circle cx="33" cy="34" r="1.4" fill="#14306b" />
        </svg>
      </p>
    </div>
  );
}
