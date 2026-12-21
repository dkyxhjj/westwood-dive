/**
 * A soft accent colour for a prompt's category, by the words in its slug (admins make up new
 * slugs, so this goes by keyword): athletics blue, food orange, LA and places red, campus green,
 * anything else gold. Checked in that order, so "westwood-restaurant" is food.
 */
export const CATEGORY_COLORS = {
  athletics: "#2774AE",
  food: "#E8833A",
  places: "#D64545",
  campus: "#4CAF6A",
  other: "#FFD100",
} as const;

const GROUPS: [keyof typeof CATEGORY_COLORS, RegExp][] = [
  ["athletics", /^(athletics?|sports?|teams?|roster|coach(es)?|players?|stadium|olympians?)$/],
  ["food", /^(food|foods|dining|restaurants?|boba|coffee|toppings?|cuisine|snacks?|drinks?|eats?|dessert|cafes?)$/],
  ["places", /^(la|socal|cit(y|ies)|westwood|streets?|countr(y|ies)|places?|neighborhoods?|beach(es)?|landmarks?|states?)$/],
  ["campus", /^(campus|ucla|buildings?|majors?|schools?|courses?|ge|fraternit(y|ies)|sororit(y|ies)|clubs?|dorms?|housing|student|transportation|libraries?|professors?)$/],
];

export function categoryColor(category: string): string {
  const words = category.toLowerCase().split(/[-_\s]+/).filter(Boolean);
  for (const [group, re] of GROUPS) if (words.some((w) => re.test(w))) return CATEGORY_COLORS[group];
  return CATEGORY_COLORS.other;
}
