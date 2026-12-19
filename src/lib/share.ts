import { TIMEOUT_EMOJI, tierByName } from "./scoring";
import type { TierName } from "./types";

export const GAME_NAME = "Bruin Dive";

export function shareText(puzzle: number, total: number, max: number, tiers: (TierName | null)[], url: string): string {
  const squares = tiers.map((t) => (t ? tierByName(t).emoji : TIMEOUT_EMOJI)).join("");
  return `${GAME_NAME} #${puzzle} · ${total}/${max}\n${squares}\n${url}`;
}
