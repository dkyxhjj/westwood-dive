import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";
import { RETIER } from "@/content/retier";
import { PgStore, type Query } from "@/lib/store/postgres";
import type { Prompt } from "@/lib/types";
import content from "@/content/prompts.json";

const prompts = content as unknown as Prompt[];
const tiers = (p: Prompt) => Object.fromEntries(p.answers.map((a) => [a.canonical, a.tier]));

describe("the one-time re-tier", () => {
  it("lists every change with the tier the content file now has", () => {
    for (const [id, rows] of Object.entries(RETIER.prompts)) {
      const now = tiers(prompts.find((p) => p.id === id)!);
      for (const [name, from, to] of rows) expect([name, now[name], from === to]).toEqual([name, to, false]);
    }
  });

  it("updates a database once, keeping tiers changed by hand", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = new PGlite();
    const query: Query = async (text, params = []) => (await db.query(text, params)).rows as Record<string, unknown>[];
    const big = prompts.find((p) => p.id === "big-ten")!;
    const before = new Map(RETIER.prompts[big.id].map(([name, from]) => [name, from]));
    // as it was seeded, with Ohio State since set by hand
    const old: Prompt = { ...big, answers: big.answers.map((a) => ({ ...a, tier: a.canonical === "Ohio State" ? "Epic" : (before.get(a.canonical) ?? a.tier) })) };

    await new PgStore(query).listPrompts(); // creates the tables
    await query(`delete from wd_tallied where run_id = $1`, [RETIER.id]);
    await query(`insert into wd_prompts (id, data) values ($1, $2::jsonb) on conflict (id) do update set data = excluded.data`, [big.id, JSON.stringify(old)]);

    const store = new PgStore(query);
    expect(tiers((await store.getPrompt(big.id))!)).toEqual({ ...tiers(big), "Ohio State": "Epic" });

    await store.savePrompt(old);
    expect(tiers((await new PgStore(query).getPrompt(big.id))!)).toEqual(tiers(old));
    warn.mockRestore();
  });
});
