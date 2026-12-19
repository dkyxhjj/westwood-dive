import { TIMEOUT_EMOJI, tierByName } from "./scoring";
import type { TierName } from "./types";

export const GAME_NAME = "Bruin Dive";

/** Every prompt got an accepted answer. A badge only: it's worth no points. */
export const isFullDive = (tiers: (TierName | null)[]) => tiers.length > 0 && tiers.every(Boolean);

export function shareText(puzzle: number, total: number, max: number, tiers: (TierName | null)[], url: string): string {
  const squares = tiers.map((t) => (t ? tierByName(t).emoji : TIMEOUT_EMOJI)).join("");
  const badge = isFullDive(tiers) ? " · 🏅 Full dive" : "";
  return `${GAME_NAME} #${puzzle} · ${total}/${max}${badge}\n${squares}\n${url}`;
}
