/**
 * "Beat my score" links: `beat=DIVE-SCORE` on the shared link. The score can be edited by anyone,
 * so it is only ever text on the friend's screen: never sent to the server, saved there, or used
 * in stats, ranks or referrals.
 */

export const BEAT_PARAM = "beat";
/** Sent on window once a link's score is saved, so a results page already showing reads it again. */
export const BEAT_EVENT = "wd:beat";
export const beatKey = (dive: number) => `wd_beat_${dive}`;

/** The shared link with `beat=dive-score` added; any other part (such as `r=CODE`) is kept. */
export function beatLink(link: string, dive: number, score: number): string | null {
  try {
    const url = new URL(link);
    url.searchParams.set(BEAT_PARAM, `${dive}-${score}`);
    return url.toString();
  } catch {
    return null; // not a full address: share it without
  }
}

/** A friend's score from a link, only for the current dive and a whole number from 0 to its maximum. */
export function parseBeat(value: string | null, currentDive: number | null, maxScore: number | null): { dive: number; score: number } | null {
  const m = /^(\d{1,6})-(\d{1,6})$/.exec(value ?? "");
  if (!m || currentDive === null || maxScore === null) return null;
  const dive = Number(m[1]);
  const score = Number(m[2]);
  if (dive !== currentDive || score > maxScore) return null;
  return { dive, score };
}

/** The line under the player's own total once they have finished their counted run. */
export function beatLine(mine: number, friend: number): string {
  if (mine > friend) return `You beat your friend by ${mine - friend}`;
  if (mine < friend) return `Your friend is ahead by ${friend - mine}`;
  return "Tied with your friend";
}

/** The saved friend's score for this dive, if it is still a valid one. */
export function savedBeat(dive: number, maxScore: number): number | null {
  try {
    const raw = localStorage.getItem(beatKey(dive));
    const parsed = parseBeat(raw === null ? null : `${dive}-${raw}`, dive, maxScore);
    return parsed?.score ?? null;
  } catch {
    return null;
  }
}
