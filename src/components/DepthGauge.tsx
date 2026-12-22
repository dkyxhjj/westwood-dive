/** The marker on the current prompt. */
function Diver() {
  return (
    <svg className="absolute left-1/2 top-1/2 h-5 w-7 -translate-x-1/2 -translate-y-1/2" viewBox="0 0 28 20">
      <path d="M3 6l5 4-5 4z" fill="#0f1f3a" />
      <rect x="7" y="6.500" width="13" height="7" rx="3.500" fill="#f7d046" stroke="#0f1f3a" strokeWidth="1.500" />
      <circle cx="21" cy="10" r="4.500" fill="#fff" stroke="#0f1f3a" strokeWidth="1.500" />
      <circle cx="27" cy="3" r="1.200" fill="#0f1f3a" />
    </svg>
  );
}

/**
 * One diver over a row of `count` boxes 4px apart, gliding to box `current` (`.diver-glide`). Each
 * step is one box plus its gap, so it moves with translate alone; the gap is left off the right.
 */
function DiverTrack({ count, current }: { count: number; current: number }) {
  return (
    <span aria-hidden className="diver-glide pointer-events-none absolute inset-y-0 left-0 flex pr-1" style={{ width: `calc((100% + 4px) / ${count})`, translate: `${current * 100}% 0` }} data-diver>
      <span className="relative flex-1">
        <Diver />
      </span>
    </span>
  );
}

/**
 * The Report Card's: an answer sheet of boxes, each finished one filled with the colour of the grade
 * it earned (`colors`), the current one outlined in gold.
 */
export function AnswerSheet({ count, colors, current }: { count: number; colors: string[]; current: number }) {
  return (
    <div className="relative flex flex-1 gap-1" role="img" aria-label={`Question ${current + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="relative h-2.5 flex-1 rounded-[3px] border-2 border-navy"
          style={{ background: colors[i] ?? "#fff8e7", ...(i === current ? { outline: "2.5px solid var(--color-gold)", outlineOffset: "1px" } : {}) }}
        />
      ))}
      <DiverTrack count={count} current={current} />
    </div>
  );
}

/** Progress through the 7 prompts: segments fill as you go, with a diver on the current one. */
export function DepthGauge({ count, done, current }: { count: number; done: number; current: number }) {
  return (
    <div className="flex flex-1 rounded-full border-2 border-navy bg-cream px-2 py-1" role="img" aria-label={`Prompt ${current + 1} of ${count}`}>
      <div className="relative flex flex-1 gap-1">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className="relative h-2 flex-1 rounded-full" style={{ background: i < done ? "var(--color-navy)" : "#a9c8ea" }} />
        ))}
        <DiverTrack count={count} current={current} />
      </div>
    </div>
  );
}
