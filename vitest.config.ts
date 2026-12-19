import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      // Tests run against a fixed prompt set, so changing the live content doesn't break them.
      "@/content/prompts": path.resolve(__dirname, "tests/fixtures/prompts.ts"),
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: { environment: "node", hookTimeout: 60_000, testTimeout: 30_000, include: ["tests/**/*.test.ts"], env: { WD_STORE: "memory", DATABASE_URL: "", POSTGRES_URL: "" } },
});
