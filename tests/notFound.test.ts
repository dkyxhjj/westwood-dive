import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import NotFound from "@/app/not-found";

it("the 404 page says so and links home", () => {
  const html = renderToStaticMarkup(createElement(NotFound));
  expect(html).toContain("You dove too deep");
  expect(html).toMatch(/<a[^>]*href="\/"[^>]*>Back to home<\/a>/);
});
