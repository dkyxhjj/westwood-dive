/** Consecutive dives played, by number. However far apart they were doesn't matter. */
export interface Streak {
  last: number | null;
  current: number;
  best: number;
}

export function nextStreak(s: Streak, dive: number): Streak {
  if (s.last !== null && s.last >= dive) return s;
  const current = s.last === dive - 1 ? s.current + 1 : 1;
  return { last: dive, current, best: Math.max(s.best, current) };
}

/** What the streak is worth now: nothing once a whole dive has gone by unplayed. */
export const liveStreak = (s: Streak, currentDive: number) => (s.last !== null && s.last >= currentDive - 1 ? s.current : 0);
