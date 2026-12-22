import { neon } from "@neondatabase/serverless";
import { MIGRATIONS } from "./store/migrations";
import { PgStore } from "./store/postgres";

/**
 * `npm run db:migrate -- up` applies every migration (a server start does too);
 * `npm run db:migrate -- down <id>` undoes one. Records are never changed either way.
 */
export async function main(args: string[]): Promise<number> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    console.error("Set DATABASE_URL (or POSTGRES_URL) first.");
    return 1;
  }
  const sql = neon(url);
  const store = new PgStore((text, params = []) => sql.query(text, params) as Promise<Record<string, unknown>[]>);
  const [direction, id] = args;
  if (direction === "up") {
    await store.listPrompts(); // the first query sets the schema up, migrations included
    console.log(`Applied: ${MIGRATIONS.map((m) => m.id).join(", ")}`);
    return 0;
  }
  if (direction === "down" && id) {
    await store.migrateDown(id);
    console.log(`Undone: ${id}`);
    return 0;
  }
  console.error(`Usage: npm run db:migrate -- up | down <id>\nMigrations: ${MIGRATIONS.map((m) => m.id).join(", ")}`);
  return 1;
}
