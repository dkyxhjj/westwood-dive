export type Tab = "review" | "reports" | "stats" | "prompts" | "schedule" | "import" | "settings";

/** The admin tab bar in reading order (and keyboard order): four tabs, then three, on every screen. */
export const TAB_ROWS: Tab[][] = [
  ["review", "reports", "stats", "schedule"],
  ["prompts", "import", "settings"],
];

/** What opens first, and again after a refresh. */
export const FIRST_TAB: Tab = "review";
