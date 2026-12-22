/** `npm run check:prompts`: every approved prompt against the configured store. Writes nothing. */
import { neon } from "@neondatabase/serverless";
import { checkPrompt, describeFix, describeIssue } from "./promptCheck";
import { byPosition } from "./schedule";
import { getStore, resetStore } from "./store";
import { PgStore } from "./store/postgres";

const SHOWN = 10;

/** Returns the exit code. */
export async function main({ all = false } = {}): Promise<number> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const sql = neon(url);
    // read-only: no table set-up or one-time updates from a check
    resetStore(new PgStore((text, params = []) => sql.query(text, params) as Promise<Record<string, unknown>[]>, { readOnly: true }));
  }
  console.log(`Checking ${url ? "the database" : "the local store"}\n`);
  const prompts = (await getStore().listPrompts()).filter((p) => p.status === "approved" && !p.archivedAt).sort(byPosition);
  let failed = 0;
  for (const p of prompts) {
    const r = checkPrompt(p, prompts);
    failed += r.failed;
    console.log(`${r.failed ? "FAIL" : "ok  "} ${p.text} (${p.id}): ${r.passed} passed, ${r.failed} failed, ${r.warnings.length} warnings`);
    for (const i of all ? r.problems : r.problems.slice(0, SHOWN)) console.log(`       ${describeIssue(i)}${i.fix ? `  → ${describeFix(i.fix)}` : ""}`);
    if (!all && r.problems.length > SHOWN) console.log(`       …and ${r.problems.length - SHOWN} more (--all shows them)`);
    if (all) for (const i of r.warnings) console.log(`       warning: ${describeIssue(i)}`);
  }
  console.log(`\n${prompts.length} prompts, ${failed} failures`);
  return failed || prompts.length === 0 ? 1 : 0;
}
