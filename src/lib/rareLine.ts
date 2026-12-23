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

/**
 * Longest answer name the line uses; past it the line says "this", so the pill stays within two
 * lines on a 320px screen. Measured in the pill at 320px with every wording and a 3-digit count:
 * ordinary names fit to about 48 characters, all capitals to 34, a string of W and M to 27.
 */
export const RARE_NAME_MAX = 28;

/** The count includes the player's own answer, so the line counts the others. */
export function rareText(n: RareNote, answer?: string): string {
  const name = answer && answer.length <= RARE_NAME_MAX ? answer : "this";
  if (n.first) return `You're the first to say ${name}!`;
  const others = n.count - 1;
  return others === 1 ? `Only 1 other person said ${name}` : `Only ${others} others said ${name}`;
}
