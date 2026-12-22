/** The words in the admin's toast after a prompt is saved. It never carries the prompt's id. */
import { TIERS } from "./scoring";
import type { TierTheme } from "./tierThemes";
import type { TierName } from "./types";

export type PromptSave = "draft" | "published" | "updated" | "deleted" | "archived" | "restored";

export const TOAST_TITLES: Record<PromptSave, string> = {
  draft: "Prompt saved as draft",
  published: "Prompt published",
  updated: "Prompt updated",
  deleted: "Prompt deleted",
  archived: "Prompt archived",
  restored: "Prompt restored",
};

/** What a status change counts as: approving publishes. */
export const statusSave = (status: string): PromptSave => (status === "approved" ? "published" : status === "draft" ? "draft" : "updated");

const MAX_TEXT = 60;

export const truncate = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1).trimEnd()}…` : text);

export const answerLine = (count: number, category: string) => `${count} ${count === 1 ? "answer" : "answers"} · ${category}`;

/** "3 common · 11 uncommon · 2 need a tier": lowest tier first, empty ones left out. */
export function tierLine(tiers: (TierName | string | undefined)[], theme?: TierTheme): string {
  const parts = [...TIERS].reverse().flatMap(({ name }) => {
    const n = tiers.filter((t) => t === name).length;
    const label = theme && theme.tiers[name].label;
    return n ? [`${n} ${name.toLowerCase()}${label && label !== name ? ` (${label})` : ""}`] : [];
  });
  const none = tiers.filter((t) => !t).length;
  if (none) parts.push(`${none} ${none === 1 ? "needs" : "need"} a tier`);
  return parts.join(" · ");
}
