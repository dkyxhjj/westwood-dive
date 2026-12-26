import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/** Optional photo credit, read when the app is built or the dev server starts. */
function campusCredit(): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), "public", "campus-credit.txt"), "utf8").trim();
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  // Answer banks live in server-only modules; nothing extra needed here.
  env: { CAMPUS_CREDIT: campusCredit() },
  // the old results pages: a saved link goes to the game, which shows the current dive's results
  redirects: async () => [{ source: "/results/:path*", destination: "/", permanent: false }],
};

export default nextConfig;
