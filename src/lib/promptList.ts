/** What the Prompts tab lists: every prompt without its answers, which are loaded when one is opened. */
import { minAnswersFor } from "./approval";
import { compileMatcher } from "./matcher";
import { activeAnswers, type Prompt, type TierName } from "./types";

/** How many answers have each tier; "none" still need one. */
export type TierCounts = Partial<Record<TierName | "none", number>>;

export interface PromptRow extends Pick<Prompt, "id" | "text" | "category" | "asOf" | "status" | "completeSet" | "lastUsedOn" | "archivedAt"> {
  answerCount: number;
  tiers: TierCounts;
  minAnswers: number;
  /** Dives it has been in. */
  timesUsed: number;
  warnings: string[];
}

export function promptRow(p: Prompt, timesUsed: number): PromptRow {
  const { id, text, category, asOf, status, completeSet, lastUsedOn, archivedAt } = p;
  const answers = activeAnswers(p);
  const tiers: TierCounts = {};
  for (const a of answers) {
    const tier = a.tier ?? a.rankTier ?? "none";
    tiers[tier] = (tiers[tier] ?? 0) + 1;
  }
  return { id, text, category, asOf, status, completeSet, lastUsedOn, archivedAt, answerCount: answers.length, tiers, minAnswers: minAnswersFor(p), timesUsed, warnings: compileMatcher(p).warnings };
}

/** One entry per answer, as the save message wants them. */
export const tierList = (tiers: TierCounts): (TierName | undefined)[] =>
  (Object.entries(tiers) as [TierName | "none", number][]).flatMap(([tier, n]) => Array<TierName | undefined>(n).fill(tier === "none" ? undefined : tier));

/** The Prompts tab's lists. A played prompt moves to "used" by itself. */
export type Shelf = "new" | "used" | "archive";

export function shelfOf(p: Pick<PromptRow, "archivedAt" | "status" | "timesUsed">): Shelf {
  if (p.archivedAt || p.status === "retired") return "archive";
  return p.timesUsed > 0 ? "used" : "new";
}
