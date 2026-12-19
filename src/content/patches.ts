import { aliasKind } from "../lib/importAnswers";
import { compileMatcher } from "../lib/matcher";
import { normalize } from "../lib/normalize";
import { activeAnswers, type Prompt } from "../lib/types";

/**
 * A one-time addition to a prompt that is already in a database (the seed file only reaches empty
 * stores). It only adds, and is applied once, so later admin edits are never overwritten.
 */
export interface PromptPatch {
  /** Marks it as done in the database. */
  id: string;
  promptId: string;
  fillers: string[];
  /** By the answer's canonical name. */
  aliases: Record<string, string[]>;
}

export const MAJORS: PromptPatch = {
  id: "*majors-matching-1",
  promptId: "nameauclamajor",
  fillers: ["major", "degree", "bs", "ba", "b.s.", "b.a."],
  aliases: {
    "Computer Science": ["Computer Sci"],
    "Political Science": ["Political Sci", "PS"],
    "Business Economics": ["Bus Econ"],
    Communication: ["Communication Studies"],
    Sociology: ["Socio"],
    Neuroscience: ["Neuro Sci"],
    "Film and Television": ["Film TV", "TFT", "Film Television and Digital Media"],
    "Mechanical Engineering": ["ME", "Mech Eng", "Mechanical"],
    "Electrical Engineering": ["ECE", "Electrical", "Electrical and Computer Engineering"],
    "Statistics and Data Science": ["Stat", "Stats and Data Science"],
    "Human Biology and Society": ["Human Biology"],
    "Microbiology, Immunology and Molecular Genetics": ["Microbio"],
    Bioengineering: ["BME", "Biomedical Engineering"],
    "Computer Science and Engineering": ["CS&E"],
    "Computer Engineering": ["Comp Eng"],
    "Aerospace Engineering": ["Aerospace"],
    "Public Health": ["Pub Health"],
    "Environmental Science": ["Env Sci", "Environmental Studies"],
    "International Development Studies": ["Intl Dev"],
    Astrophysics: ["Astronomy"],
    "Gender Studies": ["Women's Studies"],
    "Asian American Studies": ["AAS"],
    "Architectural Studies": ["Arch"],
    "Financial Actuarial Mathematics": ["Actuarial"],
  },
};

/** The patched prompt, and the aliases left out, each with why. */
export function applyPatch(prompt: Prompt, patch: PromptPatch): { prompt: Prompt; refused: string[] } {
  let p: Prompt = { ...prompt, fillers: [...new Set([...prompt.fillers, ...patch.fillers])] };
  const refused: string[] = [];
  for (const [canonical, aliases] of Object.entries(patch.aliases)) {
    const answer = activeAnswers(p).find((a) => a.canonical === canonical);
    for (const text of aliases) {
      if (!answer) {
        refused.push(`${text}: no answer called ${canonical}`);
        continue;
      }
      const m = compileMatcher(p);
      const owner = m.exact.get(normalize(text));
      if (owner && owner !== answer.id) {
        refused.push(`${text}: already ${m.canonicalById.get(owner)}`);
        continue;
      }
      p = {
        ...p,
        answers: p.answers.map((a) => (a.id !== answer.id || a.aliases.some((x) => x.text === text) ? a : { ...a, aliases: [...a.aliases, { text, kind: aliasKind(text) }] })),
      };
    }
  }
  return { prompt: p, refused };
}
