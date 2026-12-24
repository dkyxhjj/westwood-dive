import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/** Ad blockers hide elements by class name (`.ad-group`, `.ad-note`): the Reports list once vanished that way. */
it("no class name starts with ad-, ads- or advert-", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx|css)$/.test(f));
  const bad = files.filter((f) => /(?<![\w-])(ads?|advert)-[a-z]/i.test(readFileSync(join("src", f), "utf8")));
  expect(bad).toEqual([]);
});
