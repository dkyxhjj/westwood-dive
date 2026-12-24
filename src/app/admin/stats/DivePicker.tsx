"use client";

const Chevron = ({ flip }: { flip?: boolean }) => (
  <svg aria-hidden viewBox="0 0 20 20" width="20" height="20" style={flip ? { transform: "scaleX(-1)" } : undefined}>
    <path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Older | the dive (a real select) | newer. `dives` is newest first; `note` adds to a dive's name in the list. */
export function DivePicker({ dives, shown, onPick, note }: { dives: number[]; shown: number | null; onPick: (dive: number) => void; note?: (dive: number) => string }) {
  const at = shown === null ? -1 : dives.indexOf(shown);
  return (
    <div className="st-picker">
      <button type="button" className="chunk st-round" aria-label="Older dive" disabled={at < 0 || at >= dives.length - 1} onClick={() => onPick(dives[at + 1])}>
        <Chevron />
      </button>
      <span className="chunk st-pill">
        <select aria-label="Dive" value={shown ?? ""} onChange={(e) => onPick(Number(e.target.value))}>
          {dives.map((n, i) => (
            <option key={n} value={n}>
              Dive #{n}
              {i === 0 ? " (current)" : ""}
              {note?.(n)}
            </option>
          ))}
        </select>
        <svg aria-hidden viewBox="0 0 12 8" width="12" height="8">
          <path d="M1 1.5 6 6.5l5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <button type="button" className="chunk st-round" aria-label="Newer dive" disabled={at <= 0} onClick={() => onPick(dives[at - 1])}>
        <Chevron flip />
      </button>
    </div>
  );
}
