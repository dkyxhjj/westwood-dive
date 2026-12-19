import { describe, expect, it } from "vitest";
import { emailParts, socialLink } from "@/lib/contact";

describe("contact settings", () => {
  it("splits an address, and ignores what isn't one", () => {
    expect(emailParts(" hi@example.com ")).toEqual({ user: "hi", domain: "example.com" });
    for (const raw of [undefined, "", "hi", "@example.com", "a@b@c"]) expect(emailParts(raw)).toBeNull();
  });

  it("takes a handle or a link to the right site", () => {
    expect(socialLink("Instagram", "@bruin.dive")).toBe("https://www.instagram.com/bruin.dive");
    expect(socialLink("LinkedIn", "linkedin.com/in/someone")).toBe("https://linkedin.com/in/someone");
    for (const raw of ["", "javascript:alert(1)", "http://instagram.com/x", "https://instagram.com.example.org/x", "two words"]) {
      expect(socialLink("Instagram", raw), raw).toBeNull();
    }
  });
});
