import { afterEach, expect, it } from "vitest";
import { getStore, resetStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";

afterEach(() => resetStore());

it("replaces a store left over from older code, and keeps a current one", () => {
  const current = new LocalStore(null);
  resetStore(current);
  expect(getStore()).toBe(current);
  // what a hot reload leaves behind: an instance without a method added since
  resetStore({ listPrompts: async () => [] } as never);
  expect(getStore()).toBeInstanceOf(LocalStore);
});
