import { LibraryCard, type TierProps } from "./shared";

const INK = "#1f6b33";

export function UncommonGraphic(p: TierProps) {
  return (
    <LibraryCard {...p} stamp="Uncommon" ink={INK}>
      {/* drawn by hand in the margin: a short underline, then a check */}
      <svg width="150" height="12" viewBox="0 0 150 12" aria-hidden>
        <path className="tg-draw" pathLength={1} d="M3 7 C 40 3, 92 11, 147 5" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" style={{ animation: "tg-draw 0.3s ease-out 0.5s both" }} />
      </svg>
      <svg className="absolute left-3 top-28" width="40" height="40" viewBox="0 0 40 40" aria-hidden>
        <path className="tg-draw" pathLength={1} d="M5 22 C 9 24, 13 29, 16 33 C 21 22, 28 12, 36 6" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" style={{ animation: "tg-draw 0.3s ease-out 0.45s both" }} />
      </svg>
    </LibraryCard>
  );
}

export function UncommonMark() {
  return (
    <svg role="img" aria-label="Uncommon" width="28" height="28" viewBox="0 0 40 40">
      <path d="M5 22 C 9 24, 13 29, 16 33 C 21 22, 28 12, 36 6" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
