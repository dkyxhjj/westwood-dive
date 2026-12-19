/** Words stripped for every prompt (on top of each prompt's own fillers). */
export const GLOBAL_FILLERS = ["the", "ucla", "uclas"];

/**
 * Lowercase, Unicode NFKD with accents removed, apostrophes dropped,
 * "&" read as "and", then split into alphanumeric tokens.
 */
export function tokens(input: string): string[] {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/['’‘`]/g, "")
    .replace(/&/g, " and ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Full normalized key: tokens joined with no spaces ("De Neve" -> "deneve"). */
export function normalize(input: string): string {
  return tokens(input).join("");
}

/** Normalized key with filler words removed ("Royce Hall" -> "royce"). */
export function stripFillers(input: string, fillers: Iterable<string>): string {
  const set = new Set<string>();
  for (const f of fillers) for (const t of tokens(f)) set.add(t);
  return tokens(input)
    .filter((t) => !set.has(t))
    .join("");
}
