import type { Answer, Prompt } from "@/lib/types";
import { normalize } from "@/lib/normalize";

/**
 * STARTER CONTENT — written from general knowledge on 2026-12-18, NOT pulled from the official lists.
 * Every prompt here needs a review against its named source before launch (see content/SOURCES.md).
 * Prior weights are rough guesses at how often students would say each answer; replace them with
 * seed-survey counts. Weight 1 is the default for the long tail.
 */

function ans(id: string, canonical: string, aliases: string[] = [], prior = 1): Answer {
  return {
    id,
    canonical,
    prior,
    // Short names and ALL-CAPS codes (YRL, COM SCI, STATS) are exact-match only, never fuzzy.
    aliases: aliases.map((text) => ({
      text,
      kind: normalize(text).length <= 4 || (/[A-Z]/.test(text) && text === text.toUpperCase()) ? "abbr" : "alias",
    })),
  };
}

const AS_OF = "2026-12-18";
const REVIEW = "Starter list written from memory, needs review against the source before launch.";

export const SEED_PROMPTS: Prompt[] = [
  {
    id: "big-ten",
    text: "A Big Ten school other than UCLA",
    category: "Athletics",
    sourceNote: `${REVIEW} Source of truth: Big Ten membership list (18 members from 2024, so 17 valid answers). Mascot names are accepted as aliases. "UW" is left out because it could mean Washington or Wisconsin.`,
    sourceUrl: "https://bigten.org",
    asOf: AS_OF,
    status: "approved",
    fillers: ["the", "university", "of", "college"],
    answers: [
      ans("usc", "USC", ["University of Southern California", "Southern California", "SC", "Trojans", "Southern Cal"], 40),
      ans("michigan", "Michigan", ["University of Michigan", "UMich", "Wolverines", "Mich"], 25),
      ans("ohio-state", "Ohio State", ["The Ohio State University", "OSU", "Buckeyes", "tOSU"], 25),
      ans("oregon", "Oregon", ["University of Oregon", "UO", "Ducks"], 18),
      ans("washington", "Washington", ["University of Washington", "UDub", "U Dub", "Huskies"], 15),
      ans("penn-state", "Penn State", ["Pennsylvania State University", "PSU", "Nittany Lions"], 12),
      ans("wisconsin", "Wisconsin", ["University of Wisconsin", "UW Madison", "UW-Madison", "Badgers"], 8),
      ans("michigan-state", "Michigan State", ["MSU", "Spartans", "Michigan St", "Mich State"], 7),
      ans("northwestern", "Northwestern", ["NU", "Wildcats"], 7),
      ans("illinois", "Illinois", ["University of Illinois", "UIUC", "Illini", "Fighting Illini", "Illinois Urbana-Champaign"], 6),
      ans("purdue", "Purdue", ["Boilermakers"], 6),
      ans("indiana", "Indiana", ["Indiana University", "IU", "Hoosiers"], 6),
      ans("iowa", "Iowa", ["University of Iowa", "Hawkeyes"], 4),
      ans("minnesota", "Minnesota", ["University of Minnesota", "UMN", "Gophers", "Golden Gophers"], 4),
      ans("nebraska", "Nebraska", ["University of Nebraska", "Cornhuskers", "Huskers", "UNL"], 4),
      ans("maryland", "Maryland", ["University of Maryland", "UMD", "Terrapins", "Terps"], 3),
      ans("rutgers", "Rutgers", ["Rutgers University", "Scarlet Knights", "RU"], 3),
    ],
  },
];
