import { describe, expect, it } from "vitest";
import { answerMatches, promptMatches } from "@/lib/adminSearch";

describe("prompt search", () => {
  const prompt = { text: "Name a UCLA residence hall", category: "hill-housing" };

  it("matches the text or the category, in any case", () => {
    for (const q of ["RESIDENCE", "ucla res", "Hill-Hous", "  hall  "]) expect(promptMatches(prompt, q)).toBe(true);
    expect(promptMatches(prompt, "dining")).toBe(false);
  });

  it("an empty search matches everything", () => {
    for (const q of ["", "   "]) expect(promptMatches(prompt, q)).toBe(true);
  });
});

describe("answer search", () => {
  const answer = { canonical: "De Neve Plaza", aliases: [{ text: "DNP", kind: "abbr" as const }] };

  it("matches the name or any alias, in any case", () => {
    for (const q of ["neve", "PLAZA", "dnp", ""]) expect(answerMatches(answer, q)).toBe(true);
    expect(answerMatches(answer, "rieber")).toBe(false);
  });
});
