import { SEED_PROMPTS } from "@/content/prompts";
import { stampRankTiers } from "../scoring";
import type { Daily, FinalCounts, Prompt, Report, ReportStatus, Run, Submission, UnmatchedInput } from "../types";
import { upgrade } from "./local";
import type { Store } from "./types";

/** One parameterised statement. Neon in production, PGlite in tests. */
export type Query = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

/*
 * Each record is kept whole in `data`, so a new field on a type needs no migration; the other
 * columns are only what queries look things up by. `date` in runs' played flags, counts and
 * finals is an edition key (see editionKey), so dates are text.
 */
export const SCHEMA = [
  `create table if not exists wd_prompts (id text primary key, data jsonb not null)`,
  `create table if not exists wd_dailies (date text primary key, data jsonb not null)`,
  `create table if not exists wd_runs (id text primary key, date text not null, data jsonb not null)`,
  `create table if not exists wd_played (date text not null, player_id text not null, primary key (date, player_id))`,
  `create table if not exists wd_counts (date text not null, prompt_id text not null, answer_id text not null, count int not null, primary key (date, prompt_id, answer_id))`,
  `create table if not exists wd_submissions (id text primary key, run_id text not null, date text not null, data jsonb not null)`,
  `create table if not exists wd_finals (date text not null, prompt_id text not null, data jsonb not null, primary key (date, prompt_id))`,
  `create table if not exists wd_unmatched (id text primary key, date text not null, prompt_id text not null, normalized text not null, example text not null, count int not null, resolved boolean not null default false)`,
  `create table if not exists wd_reports (id text primary key, run_id text not null, prompt_id text not null, data jsonb not null, unique (run_id, prompt_id))`,
  `create table if not exists wd_ratelimit (key text not null, window_start bigint not null, count int not null, primary key (key, window_start))`,
  `create table if not exists wd_tallied (run_id text primary key)`,
  `create table if not exists wd_run_totals (key text primary key, count bigint not null)`,
  `create index if not exists wd_runs_date on wd_runs (date)`,
  `create index if not exists wd_runs_player on wd_runs ((data->>'playerId'))`,
];

/** One statement, so the run is marked and both counters move together or not at all. */
const TALLY = `with fresh as (insert into wd_tallied (run_id) values ($1) on conflict do nothing returning run_id)
  insert into wd_run_totals (key, count) select k, 1 from fresh, unnest(array['all', $2::text]) as k
  on conflict (key) do update set count = wd_run_totals.count + 1`;

export class PgStore implements Store {
  private ready: Promise<void> | null = null;

  constructor(private query: Query) {}

  /** Creates the tables, and seeds prompts into an empty one, once per server instance. */
  private init() {
    this.ready ??= this.setUp().catch((e) => {
      this.ready = null; // try again on the next request
      throw e;
    });
    return this.ready;
  }

  private async setUp() {
    for (const statement of SCHEMA) {
      // two instances starting together can both try to create a table; the second try sees it
      await this.query(statement).catch(() => this.query(statement));
    }
    const [{ n }] = await this.query(`select count(*)::int as n from wd_prompts`);
    if (n === 0) {
      for (const p of SEED_PROMPTS) {
        await this.query(`insert into wd_prompts (id, data) values ($1, $2::jsonb) on conflict (id) do nothing`, [p.id, JSON.stringify(stampRankTiers(structuredClone(p)))]);
      }
    }
    // a database from before the counter: count what already finished
    const [{ empty }] = await this.query(`select not exists (select 1 from wd_run_totals) as empty`);
    if (empty) {
      for (const r of await this.query(`select id, date from wd_runs where data->>'finishedAt' is not null`)) {
        await this.query(TALLY, [r.id, r.date]);
      }
    }
  }

  private async run(text: string, params: unknown[] = []) {
    await this.init();
    return this.query(text, params);
  }

  private async records<T>(text: string, params: unknown[] = []): Promise<T[]> {
    return (await this.run(text, params)).map((row) => row.data as T);
  }

  async listPrompts() {
    return (await this.records<Prompt>(`select data from wd_prompts order by id`)).map(upgrade);
  }
  async getPrompt(id: string) {
    const [p] = await this.records<Prompt>(`select data from wd_prompts where id = $1`, [id]);
    return p && upgrade(p);
  }
  async savePrompt(p: Prompt) {
    await this.run(`insert into wd_prompts (id, data) values ($1, $2::jsonb) on conflict (id) do update set data = excluded.data`, [p.id, JSON.stringify(stampRankTiers(p))]);
  }

  async getDaily(date: string) {
    return (await this.records<Daily>(`select data from wd_dailies where date = $1`, [date]))[0];
  }
  async saveDaily(d: Daily) {
    await this.run(`insert into wd_dailies (date, data) values ($1, $2::jsonb) on conflict (date) do update set data = excluded.data`, [d.date, JSON.stringify(d)]);
  }
  async listDailies() {
    return this.records<Daily>(`select data from wd_dailies order by date`);
  }
  async deleteDaily(date: string) {
    await this.run(`delete from wd_dailies where date = $1`, [date]);
  }

  async countFinishedRun(runId: string, date: string) {
    await this.run(TALLY, [runId, date]);
  }
  async getRunTotals(keys: string[]) {
    const totals = Object.fromEntries(keys.map((k) => [k, 0]));
    // one placeholder per key: the same SQL works through Neon and PGlite
    const marks = keys.map((_, i) => `$${i + 1}`).join(", ");
    for (const row of await this.run(`select key, count from wd_run_totals where key in (${marks})`, keys)) totals[row.key as string] = Number(row.count);
    return totals;
  }

  async getRun(id: string) {
    return (await this.records<Run>(`select data from wd_runs where id = $1`, [id]))[0];
  }
  async saveRun(r: Run) {
    await this.run(`insert into wd_runs (id, date, data) values ($1, $2, $3::jsonb) on conflict (id) do update set data = excluded.data`, [r.id, r.date, JSON.stringify(r)]);
  }
  async listRuns(date: string) {
    return this.records<Run>(`select data from wd_runs where date = $1`, [date]);
  }
  async listRunDates() {
    return (await this.run(`select distinct date from wd_runs`)).map((r) => r.date as string);
  }
  async countPlayerRuns(playerId: string) {
    const [row] = await this.run(`select count(*)::int as n from wd_runs where data->>'playerId' = $1 and data->>'counted' = 'true' and data->>'finishedAt' is not null`, [playerId]);
    return Number(row.n);
  }
  async scoreStats(date: string, version: number) {
    const [row] = await this.run(
      `select count(*)::int as n, coalesce(sum((data->>'totalScore')::int), 0)::int as total from wd_runs
       where date = $1 and coalesce((data->>'version')::int, 1) = $2 and data->>'counted' = 'true' and data->>'finishedAt' is not null`,
      [date, version],
    );
    return { count: Number(row.n), total: Number(row.total) };
  }
  async claimCountedRun(date: string, playerId: string) {
    const rows = await this.run(`insert into wd_played (date, player_id) values ($1, $2) on conflict do nothing returning player_id`, [date, playerId]);
    return rows.length === 1;
  }

  async incrementCount(date: string, promptId: string, answerId: string) {
    const [row] = await this.run(
      `insert into wd_counts (date, prompt_id, answer_id, count) values ($1, $2, $3, 1)
       on conflict (date, prompt_id, answer_id) do update set count = wd_counts.count + 1 returning count`,
      [date, promptId, answerId],
    );
    const { total } = await this.getCounts(date, promptId);
    return { count: Number(row.count), total };
  }
  async getCounts(date: string, promptId: string) {
    const counts: Record<string, number> = {};
    let total = 0;
    for (const row of await this.run(`select answer_id, count from wd_counts where date = $1 and prompt_id = $2`, [date, promptId])) {
      counts[row.answer_id as string] = Number(row.count);
      total += Number(row.count);
    }
    return { counts, total };
  }

  async answerScored(promptId: string, answerId: string) {
    const [row] = await this.run(
      `select exists (select 1 from wd_submissions where data->>'promptId' = $1 and data->>'answerId' = $2 and (data->>'points')::int > 0) as scored`,
      [promptId, answerId],
    );
    return !!row.scored;
  }
  async addSubmission(s: Submission) {
    await this.run(`insert into wd_submissions (id, run_id, date, data) values ($1, $2, $3, $4::jsonb) on conflict (id) do nothing`, [s.id, s.runId, s.date, JSON.stringify(s)]);
  }
  async saveFinal(f: FinalCounts) {
    await this.run(`insert into wd_finals (date, prompt_id, data) values ($1, $2, $3::jsonb) on conflict (date, prompt_id) do update set data = excluded.data`, [f.date, f.promptId, JSON.stringify(f)]);
  }
  async getFinal(date: string, promptId: string) {
    return (await this.records<FinalCounts>(`select data from wd_finals where date = $1 and prompt_id = $2`, [date, promptId]))[0];
  }

  async logUnmatched(date: string, promptId: string, normalized: string, example: string) {
    await this.run(
      `insert into wd_unmatched (id, date, prompt_id, normalized, example, count) values ($1, $2, $3, $4, $5, 1)
       on conflict (id) do update set count = wd_unmatched.count + 1`,
      [`${date}:${promptId}:${normalized}`, date, promptId, normalized, example],
    );
  }
  async listUnmatched() {
    const rows = await this.run(`select id, date, prompt_id, normalized, example, count, resolved from wd_unmatched`);
    return rows.map(({ prompt_id, ...r }) => ({ ...r, promptId: prompt_id, count: Number(r.count) }) as unknown as UnmatchedInput);
  }
  async resolveUnmatched(id: string) {
    await this.run(`update wd_unmatched set resolved = true where id = $1`, [id]);
  }

  async addReport(r: Report) {
    const rows = await this.run(`insert into wd_reports (id, run_id, prompt_id, data) values ($1, $2, $3, $4::jsonb) on conflict do nothing returning id`, [r.id, r.runId, r.promptId, JSON.stringify(r)]);
    return rows.length === 1;
  }
  async listReports() {
    return this.records<Report>(`select data from wd_reports`);
  }
  async setReportStatus(ids: string[], status: ReportStatus) {
    for (const id of ids) await this.run(`update wd_reports set data = jsonb_set(data, '{status}', to_jsonb($2::text)) where id = $1`, [id, status]);
  }

  /** Fixed windows, counted in the database so every instance sees the same total. */
  async rateLimit(key: string, limit: number, windowMs: number) {
    const start = Math.floor(Date.now() / windowMs) * windowMs;
    await this.run(`delete from wd_ratelimit where key = $1 and window_start < $2`, [key, start]);
    const [row] = await this.run(
      `insert into wd_ratelimit (key, window_start, count) values ($1, $2, 1)
       on conflict (key, window_start) do update set count = wd_ratelimit.count + 1 returning count`,
      [key, start],
    );
    return Number(row.count) <= limit;
  }
}
