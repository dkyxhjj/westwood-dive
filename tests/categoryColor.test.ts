import { describe, expect, it } from "vitest";
import { CATEGORY_COLORS as C, categoryColor } from "@/lib/categoryColor";

describe("category colours", () => {
  it("sorts the categories in use by keyword", () => {
    const cases: [string, string][] = [
      ["Athletics", C.athletics],
      ["athletics-roster", C.athletics],
      ["boba-coffee", C.food],
      ["campus-dining", C.food],
      ["westwood-restaurant", C.food],
      ["rendezvous-toppings", C.food],
      ["socal-city", C.places],
      ["westwood-street", C.places],
      ["home-country", C.places],
      ["campus-building", C.campus],
      ["student-transportation", C.campus],
      ["ucla-fraternity", C.campus],
      ["ucla-ge-course", C.campus],
      ["ucla-major", C.campus],
      ["ucla-school", C.campus],
    ];
    for (const [category, color] of cases) expect(categoryColor(category), category).toBe(color);
  });

  it("gives anything else gold", () => {
    expect(categoryColor("movie-quotes")).toBe(C.other);
    expect(categoryColor("")).toBe(C.other);
  });
});
