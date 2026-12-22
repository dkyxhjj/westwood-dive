// Runs src/lib/migrateCli.ts, using Vite (already here for the tests) to load the TypeScript.
import { existsSync } from "node:fs";
import path from "node:path";
import { createServer } from "vite";

// the same settings the app reads; variables already set win
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

const server = await createServer({
  configFile: false,
  resolve: { alias: { "@": path.resolve("src") } },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  logLevel: "error",
});
try {
  const { main } = await server.ssrLoadModule("/src/lib/migrateCli.ts");
  process.exitCode = await main(process.argv.slice(2));
} finally {
  await server.close();
}
