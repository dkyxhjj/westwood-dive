/** Pieces the pool-style cards share. */

/** The water along the bottom edge of a card. The card needs `relative overflow-hidden`. */
export function Wave() {
  return (
    <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-8 w-full" viewBox="0 0 400 32" preserveAspectRatio="none" aria-hidden>
      <path fill="#9cccf5" fillOpacity="0.5" d="M0 14Q50 0 100 14T200 14T300 14T400 14V32H0Z" />
    </svg>
  );
}

/** The yellow tab on a card's top-left edge. */
export function DiveTab({ dive }: { dive: number | string }) {
  return <p className="label absolute -top-3 left-4 z-10 rounded-md border-2 border-navy bg-gold px-2.5 text-navy">Dive #{dive}</p>;
}

/** Small line drawings. Decoration only: the text beside each says what it is. */
export function Icon({ children, className = "", size = 22 }: { children: React.ReactNode; className?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden>
      {children}
    </svg>
  );
}

export const WAVE_PATH = <path d="M2 9q2.500-3 5 0t5 0 5 0 5 0M2 16q2.500-3 5 0t5 0 5 0 5 0" />;
