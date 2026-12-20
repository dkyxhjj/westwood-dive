/**
 * The tier theme presets: what players see for each tier. Internal tier names and points
 * (scoring.ts) are the same in all of them, so stored runs and answer lists never change.
 *
 * To add one: add it here. `badge` and `results` pick components from
 * src/components/theme/parts.tsx; a new look needs a new entry there.
 */
import { tierByName, TIERS } from "./scoring";
import { overallTier } from "./reportCard";
import { GAME_NAME, isFullDive } from "./share";
import type { TierName } from "./types";

export interface TierStyle {
  label: string;
  /** Fill for chips, pills, borders and grade badges. */
  color: string;
  /** The letter on a grade badge; only the grade badge uses it. */
  letter?: string;
  emoji: string;
  sparkle?: boolean;
}

export interface ShareInput {
  puzzle: number;
  total: number;
  max: number;
  tiers: (TierName | null)[];
  url: string;
}

export interface TierTheme {
  id: string;
  name: string;
  tiers: Record<TierName, TierStyle>;
  /** A prompt with no accepted answer. */
  missed: TierStyle;
  /** What a result card calls the tier: "Rarity: Epic", "Grade: A". */
  noun: string;
  badge: "gem" | "grade";
  results: "squares" | "reportCard";
  share: (theme: TierTheme, input: ShareInput) => string;
}

export const styleOf = (theme: TierTheme, tier: TierName | null | undefined): TierStyle => (tier ? theme.tiers[tierByName(tier).name] : theme.missed);

const fullDive = (tiers: ShareInput["tiers"]) => (isFullDive(tiers) ? " · 🏅 Full dive" : "");

export const CLASSIC: TierTheme = {
  id: "classic",
  name: "Classic",
  tiers: {
    Legendary: { label: "Legendary", color: "#b48cff", emoji: "🟪" },
    Epic: { label: "Epic", color: "#ff6b6b", emoji: "🟥" },
    Rare: { label: "Rare", color: "#ffa94d", emoji: "🟧" },
    Uncommon: { label: "Uncommon", color: "#51cf66", emoji: "🟩" },
    Common: { label: "Common", color: "#4dabf7", emoji: "🟦" },
  },
  missed: { label: "Missed", color: "#2b303b", emoji: "⬛" },
  noun: "Rarity",
  badge: "gem",
  results: "squares",
  share: (theme, { puzzle, total, max, tiers, url }) =>
    `${GAME_NAME} #${puzzle} · ${total}/${max}${fullDive(tiers)}\n${tiers.map((t) => styleOf(theme, t).emoji).join("")}\n${url}`,
};

/** The Report Card's paper and ink, and the gold its buttons use. */
export const NAVY = "#0f1f3a";
export const CREAM = "#fff8e7";
export const GOLD = "#ffc21a";
const WHITE = "#ffffff";

export const REPORT_CARD: TierTheme = {
  id: "report-card",
  name: "Report Card",
  tiers: {
    Legendary: { label: "A+", color: "#ff5fae", letter: NAVY, emoji: "🌟", sparkle: true },
    Epic: { label: "A", color: "#2774ae", letter: WHITE, emoji: "🟦" },
    Rare: { label: "B", color: "#4caf6a", letter: WHITE, emoji: "🟩" },
    Uncommon: { label: "C", color: "#f2c94c", letter: NAVY, emoji: "🟨" },
    Common: { label: "D", color: "#e8833a", letter: WHITE, emoji: "🟧" },
  },
  /** No correct answer: a failing grade. Classic keeps its grey "Missed". */
  missed: { label: "F", color: "#d64545", letter: WHITE, emoji: "🟥" },
  noun: "Grade",
  badge: "grade",
  results: "reportCard",
  // one line a prompt, like the card on screen; no prompts or answers, so it spoils nothing
  share: (theme, { puzzle, total, max, tiers, url }) =>
    [
      `📝 ${GAME_NAME} #${puzzle} · Report card`,
      ...tiers.map((t, i) => `${i + 1}. ${styleOf(theme, t).emoji} ${styleOf(theme, t).label}`),
      `Total: ${total}/${max} · Grade ${styleOf(theme, overallTier(total, max)).label}${fullDive(tiers)}`,
      url,
    ].join("\n"),
};

export const TIER_THEMES: TierTheme[] = [REPORT_CARD, CLASSIC];

/** The cream Report Card look, which the finished page's other parts follow too. */
export const isReportCard = (theme: TierTheme) => theme.results === "reportCard";
export const DEFAULT_THEME = REPORT_CARD;

/** The preset with this id; the default for none, or one that no longer exists. */
export const themeById = (id: string | null | undefined) => TIER_THEMES.find((t) => t.id === id) ?? DEFAULT_THEME;

export const shareFor = (theme: TierTheme, input: ShareInput) => theme.share(theme, input);

/** "Epic · A" where the preset words a tier differently, for the admin. */
export function withLabel(theme: TierTheme, name: string, separator = " · "): string {
  const tier = TIERS.find((t) => t.name === name);
  const label = tier && theme.tiers[tier.name].label;
  return label && label !== name ? `${name}${separator}${label}` : name;
}
