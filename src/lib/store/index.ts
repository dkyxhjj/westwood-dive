import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { LocalStore } from "./local";
import { PgStore } from "./postgres";
import type { Store } from "./types";

const g = globalThis as unknown as { __wdStore?: Store };

function createStore(): Store {
  // a database, when there is one, wins over every other setting
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const sql = neon(url);
    return new PgStore((text, params = []) => sql.query(text, params) as Promise<Record<string, unknown>[]>);
  }
  // a Vercel function has no disk to keep a file on
  const memory = process.env.WD_STORE === "memory" || !!process.env.VERCEL;
  return new LocalStore(memory ? null : (process.env.WD_DATA_FILE ?? path.join(process.cwd(), "data", "db.json")));
}

/**
 * A store kept from before a hot reload can lack methods added since. Judged by the methods, not
 * the class, because a build may load more than one copy of the same class.
 */
const outdated = (store: Store) => ![LocalStore, PgStore].some((C) => Object.getOwnPropertyNames(C.prototype).every((name) => name in store));

/** One store per server process (survives dev hot reloads). */
export function getStore(): Store {
  if (!g.__wdStore || outdated(g.__wdStore)) g.__wdStore = createStore();
  return g.__wdStore;
}

/** Tests only: start from a clean store, or a given one. */
export function resetStore(store?: Store): void {
  g.__wdStore = store;
}

export type { Store };
