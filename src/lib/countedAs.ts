/** Longest typed text shown whole on the graded card; past it, it's cut with "…" so the line stays short. */
export const COUNTED_TYPED_MAX = 24;

/**
 * The graded card's line when what was in the box at time's up counted as another name:
 * “santa monca” counted as Santa Monica State Beach.
 */
export function countedAs(typed: string, answer: string): string {
  const t = typed.trim();
  const shown = t.length > COUNTED_TYPED_MAX ? `${t.slice(0, COUNTED_TYPED_MAX - 1).trimEnd()}…` : t;
  return `“${shown}” counted as ${answer}`;
}
