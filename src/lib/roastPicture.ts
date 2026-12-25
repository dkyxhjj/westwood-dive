/**
 * What the "Share the roast" picture shows, worked out apart from the canvas so it can be
 * tested. It never holds the answer or what was typed: `{x}` is a BAR, drawn as a solid navy bar
 * of one fixed width whatever the answer's length. No prompts either.
 */
import { overallTier } from "./reportCard";
import { roastParts, type RoastPick } from "./roast";
import type { TierName } from "./types";

export const PICTURE_W = 1080;
export const PICTURE_H = 1350;
/** Stands for `{x}` inside a word, so punctuation stays stuck to the bar ("▇▇▇."). */
export const BAR = "\uE000";
/** The bar's width and height, in ems of the line's font size. */
export const BAR_EM = 3.6;
export const BAR_HEIGHT_EM = 0.72;
/** The bubble's text, largest first: the first size that fits in MAX_LINES lines is used. */
export const BUBBLE_SIZES = [88, 78, 70, 62, 56, 50];
export const BUBBLE_MAX_LINES = 3;
export const BUBBLE_LINE_HEIGHT = 1.14;
export const SITE = "bruindive.com";

export interface RoastPictureSpec {
  title: string;
  subtitle: string;
  overall: TierName | null;
  /** Every prompt's grade, in order. */
  grades: (TierName | null)[];
  /** The bubble's words; `{x}` is BAR. */
  words: string[];
  footer: string;
}

export function roastPictureSpec({ dive, total, max, tiers, pick }: { dive: number; total: number; max: number; tiers: (TierName | null)[]; pick: RoastPick }): RoastPictureSpec {
  const line = roastParts(pick.id)
    .map((p) => (p === null ? BAR : p))
    .join("");
  return {
    title: `Bruin Dive #${dive}`,
    subtitle: `Report card: ${total}/${max}`,
    overall: overallTier(total, max),
    grades: tiers,
    words: line.split(/\s+/).filter(Boolean),
    footer: SITE,
  };
}

/** Every piece of text the picture draws, for checking that no answer is in it. */
export const pictureTexts = (spec: RoastPictureSpec) => [spec.title, spec.subtitle, spec.footer, ...spec.words];

/**
 * The bubble's lines: the largest size whose words wrap into BUBBLE_MAX_LINES lines within
 * `width`; `measure` gives a word's width at a size (BAR included). A word wider than the line
 * on its own also steps the size down. Past the smallest size, it uses that and lets lines run.
 */
export function wrapBubble(words: string[], width: number, measure: (word: string, size: number) => number): { size: number; lines: string[][] } {
  for (const size of BUBBLE_SIZES) {
    const space = measure(" ", size);
    const lines: string[][] = [];
    let line: string[] = [];
    let used = 0;
    let fits = true;
    for (const w of words) {
      const ww = measure(w, size);
      if (ww > width) fits = false;
      if (line.length && used + space + ww > width) {
        lines.push(line);
        line = [w];
        used = ww;
      } else {
        used += (line.length ? space : 0) + ww;
        line.push(w);
      }
    }
    if (line.length) lines.push(line);
    if (fits && lines.length <= BUBBLE_MAX_LINES) return { size, lines };
    if (size === BUBBLE_SIZES.at(-1)) return { size, lines };
  }
  return { size: BUBBLE_SIZES.at(-1)!, lines: [words] };
}
