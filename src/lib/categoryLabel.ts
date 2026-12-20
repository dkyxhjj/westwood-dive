const WORDS: Record<string, string> = { ucla: "UCLA", ge: "GE", socal: "SoCal", westwood: "Westwood", la: "LA" };

/** A prompt's category slug as words: "home-country" reads "Home country". */
export function categoryLabel(category: string): string {
  const text = category
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => WORDS[w.toLowerCase()] ?? w.toLowerCase())
    .join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
