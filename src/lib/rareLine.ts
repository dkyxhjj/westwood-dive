/**
 * The line on a graded card that says how rare the answer was on this dive. Built from the live
 * count `Store.incrementCount` returns for the accepted answer, so it costs no query; it never
 * changes points. Pure, so the client can word it.
 */

/** No line until a prompt has this many accepted answers on the dive, this one included. */
export const RARE_MIN_ANSWERS = 20;
/** "Only N of T…" is shown at this share of accepted answers or less. */
export const RARE_SHARE = 0.05;

export type RareNote = { first: true } | { first: false; count: number; total: number };

/** `count`: this answer's accepted count on the dive, this one included; `total`: all accepted answers. */
export function rareNote(count: number, total: number): RareNote | null {
  if (total < RARE_MIN_ANSWERS) return null;
  if (count === 1) return { first: true };
  if (count / total <= RARE_SHARE) return { first: false, count, total };
  return null; // a common answer gets no discouraging number
}

export const rareText = (n: RareNote) => (n.first ? "You're the first to say this!" : `Only ${n.count} of ${n.total} right answers here were this one`);
