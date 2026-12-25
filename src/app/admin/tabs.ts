export type Tab = "review" | "reports" | "stats" | "players" | "schedule" | "prompts" | "import" | "settings";

/** The admin tab bar in reading order (and keyboard order): two rows of four, on every screen. */
export const TAB_ROWS: Tab[][] = [
  ["review", "reports", "stats", "players"],
  ["schedule", "prompts", "import", "settings"],
];

/** What opens first, and again after a refresh. */
export const FIRST_TAB: Tab = "review";
