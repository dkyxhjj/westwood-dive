/**
 * The tier theme presets: what players see for each tier. Internal tier names and points
 * (scoring.ts) are the same in all of them, so stored runs and answer lists never change.
 *
 * To add one: add it here. `badge` and `results` pick components from
 * src/components/theme/parts.tsx; a new look needs a new entry there.
 */
import { tierByName, TIERS } from "./scoring";
import { GAME_NAME, isFullDive } from "./share";
import type { TierName } from "./types";

export interface TierStyle {
  label: string;
  /** Fill for chips, pills and borders. Navy text must read on it. */
  color: string;
  /** For letters and pen strokes on a pale ground; only the grade badge uses it. */
  ink?: string;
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

export const REPORT_CARD: TierTheme = {
  id: "report-card",
  name: "Report Card",
  tiers: {
    Legendary: { label: "A+", color: "#ffc21a", ink: "#8a6100", emoji: "🌟", sparkle: true },
    Epic: { label: "A", color: "#3fc15f", ink: "#1a7a33", emoji: "🟩" },
    Rare: { label: "B", color: "#a6e07a", ink: "#3f7a14", emoji: "🟩" },
    Uncommon: { label: "C", color: "#ffe45c", ink: "#7a6600", emoji: "🟨" },
    Common: { label: "D", color: "#ffab4a", ink: "#b35600", emoji: "🟧" },
  },
  /** No correct answer: a failing grade. Classic keeps its grey "Missed". */
  missed: { label: "F", color: "#ff5a4d", ink: "#b3150c", emoji: "🟥" },
  noun: "Grade",
  badge: "grade",
  results: "reportCard",
  // one line a prompt, like the card on screen; no prompts or answers, so it spoils nothing
  share: (theme, { puzzle, total, max, tiers, url }) =>
    [`📝 ${GAME_NAME} #${puzzle} · Report card`, ...tiers.map((t, i) => `${i + 1}. ${styleOf(theme, t).emoji} ${styleOf(theme, t).label}`), `Total: ${total}/${max}${fullDive(tiers)}`, url].join("\n"),
};

export const TIER_THEMES: TierTheme[] = [REPORT_CARD, CLASSIC];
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
