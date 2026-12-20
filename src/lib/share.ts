import type { TierName } from "./types";

export const GAME_NAME = "Bruin Dive";

/** Every prompt got an accepted answer. A badge only: it's worth no points. */
export const isFullDive = (tiers: (TierName | null)[]) => tiers.length > 0 && tiers.every(Boolean);
