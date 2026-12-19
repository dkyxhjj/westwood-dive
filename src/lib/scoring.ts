import type { Prompt, TierName } from "./types";

export interface TierDef {
  name: TierName;
  points: number;
  emoji: string;
  /** CSS colour used for the tier chip. */
  color: string;
}

/** Rarest first. */
export const TIERS: TierDef[] = [
  { name: "Legendary", points: 100, emoji: "🟪", color: "#b48cff" },
  { name: "Epic", points: 85, emoji: "🟥", color: "#ff6b6b" },
  { name: "Rare", points: 60, emoji: "🟧", color: "#ffa94d" },
  { name: "Uncommon", points: 30, emoji: "🟩", color: "#51cf66" },
  { name: "Common", points: 10, emoji: "🟦", color: "#4dabf7" },
];

/** What an answer scores while it still needs a tier. */
export const DEFAULT_TIER: TierName = "Uncommon";

export const TIMEOUT_EMOJI = "⬛";

/** Runs saved before the Obvious tier was removed still name it; it reads as Common. */
export function tierByName(name: TierName): TierDef {
  return TIERS.find((t) => t.name === name) ?? TIERS[TIERS.length - 1];
}

/** Share of a prompt's answers, highest prior first, that ends each bucket (cumulative percent). */
const BUCKETS: [TierName, number][] = [
  ["Common", 15],
  ["Uncommon", 40],
  ["Rare", 70],
  ["Epic", 90],
  ["Legendary", 100],
];

/**
 * Gives each answer without a rankTier its bucket by prior rank (ties keep list order), so it
 * stays fixed from then on. A prompt whose priors are all equal is left for someone to rate.
 */
export function stampRankTiers(prompt: Prompt): Prompt {
  const { answers } = prompt;
  if (answers.every((a) => a.rankTier) || answers.every((a) => a.prior === answers[0].prior)) return prompt;
  const ranked = [...answers].sort((a, b) => b.prior - a.prior);
  const rank = new Map(ranked.map((a, i) => [a.id, i]));
  // Where each bucket ends. With enough answers to go round, every tier gets at least one.
  let previous = 0;
  const ends = BUCKETS.map(([name, percent], i): [TierName, number] => {
    let end = Math.round((answers.length * percent) / 100);
    if (answers.length >= BUCKETS.length) end = Math.min(Math.max(end, previous + 1), answers.length - (BUCKETS.length - 1 - i));
    previous = end;
    return [name, end];
  });
  return {
    ...prompt,
    answers: answers.map((a) => {
      if (a.rankTier) return a;
      const [name] = ends.find(([, end]) => rank.get(a.id)! < end)!;
      return { ...a, rankTier: name };
    }),
  };
}

export function scoreAnswer(prompt: Prompt, answerId: string) {
  const a = prompt.answers.find((x) => x.id === answerId);
  const tier = tierByName(a?.tier ?? a?.rankTier ?? DEFAULT_TIER);
  return { tier: tier.name, points: tier.points };
}
