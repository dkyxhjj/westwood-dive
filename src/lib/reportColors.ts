/**
 * Report card colours: the results page's report card background, unlocked by friends joining
 * through the player's link (see referrals.ts). Add one here; nothing else needs to change. Only
 * the card's background changes: badges, text and layout stay as they are, and every colour must
 * keep the card's text at 4.5:1 contrast or more (reportColors.test.ts checks).
 */
export interface ReportColor {
  id: string;
  name: string;
  color: string;
  /** Friends who must have joined. */
  friends: number;
}

export const REPORT_COLORS: ReportColor[] = [
  { id: "cream", name: "Cream", color: "#fff8e7", friends: 0 },
  { id: "blue", name: "Blue", color: "#E3F0FB", friends: 1 },
  { id: "mint", name: "Mint", color: "#E3F5E8", friends: 3 },
  { id: "peach", name: "Peach", color: "#FDE9DC", friends: 5 },
  { id: "gold", name: "Gold", color: "#FFF1BF", friends: 10 },
];

export const DEFAULT_COLOR = REPORT_COLORS[0];

export const colorById = (id: string | null | undefined): ReportColor | undefined => REPORT_COLORS.find((c) => c.id === id);

export const isUnlocked = (c: ReportColor, friends: number) => friends >= c.friends;

/** The most recently unlocked colour for this many friends. */
export const newestColor = (friends: number): ReportColor => [...REPORT_COLORS].reverse().find((c) => isUnlocked(c, friends)) ?? DEFAULT_COLOR;

/** Tally marks for the invite card: groups of five (four lines and a slash), or null past 10, where it's just the number. */
export function tallyGroups(n: number): number[] | null {
  if (n > 10) return null;
  const groups: number[] = [];
  for (let left = Math.max(0, Math.floor(n)); left > 0; left -= 5) groups.push(Math.min(5, left));
  return groups;
}
