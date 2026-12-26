import { SEED_PROMPTS } from "@/content/prompts";
import { IDLE_MS, type SlotOutcome } from "../runState";
import { stampRankTiers } from "../scoring";
import { GRACE_MS } from "../time";
import type { Daily, FinalCounts, Prompt, Rating, ScheduledDive, Report, ReportStatus, PromptSlot, ReviewMark, Run, Submission, TierName, UnmatchedInput } from "../types";
import { applyPatch, MAJORS, type PromptPatch } from "@/content/patches";
import { applyTiers, RETIER } from "@/content/retier";
import { upgrade } from "./local";
import { MIGRATIONS } from "./migrations";
import type { PromptOverwrite, PromptRemoval, PromptUsage, Referral, ReferralStats, RunPage, Store } from "./types";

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
  `create table if not exists wd_scheduled (id text primary key, data jsonb not null)`,
  `create table if not exists wd_ratings (id text primary key, dive int not null, data jsonb not null)`,
  `create table if not exists wd_ratehits (key text primary key, hits bigint[] not null, allowed boolean not null)`,
  `create table if not exists wd_meta (key text primary key, value bigint not null)`,
  `create table if not exists wd_settings (key text primary key, value text not null)`,
  `create table if not exists wd_tallied (run_id text primary key)`,
  `create table if not exists wd_run_totals (key text primary key, count bigint not null)`,
  `create table if not exists wd_review_marks (id text primary key, data jsonb not null)`,
  `create index if not exists wd_runs_date on wd_runs (date)`,
  `create index if not exists wd_runs_player on wd_runs ((data->>'playerId'))`,
  `create index if not exists wd_runs_newest on wd_runs (date, ((data->>'startedAt')::bigint) desc, id desc)`,
  `create index if not exists wd_submissions_run on wd_submissions (run_id)`,
  `create index if not exists wd_submissions_prompt on wd_submissions (date, (data->>'promptId'))`,
];

/**
 * How prompt $1 is used (see PromptUsage). With `lock`, the prompt row and the first queued dive
 * that has it are held until the statement ends, so a change to the queue waits for the delete. `target` also
 * carries the row's stamp (see STAMP) and whether it's archived, read from the row it locked.
 */
const promptUsage = (lock: boolean) => `target as (select id, ${STAMP} as stamp, (data->>'archivedAt') is not null as archived
    from wd_prompts where id = $1${lock ? " for update" : ""}),
  dives as (select (data->>'puzzleNumber')::int as n, (data->>'publishedAt')::bigint as at, data->'promptIds' ? $1 as has from wd_dailies),
  live as (select n as "puzzleNumber", at, false as scheduled from dives where has and n = (select max(n) from dives)),
  sched as (select (data->>'puzzleNumber')::int as "puzzleNumber", (data->>'at')::bigint as at, true as scheduled
    from wd_scheduled where data->'promptIds' ? $1 order by (data->>'puzzleNumber')::int limit 1${lock ? " for update" : ""}),
  blocker as (select * from live union all select * from sched limit 1),
  used as (select 1 from dives where has
    union all select 1 from wd_runs r where exists (select 1 from jsonb_array_elements(r.data->'slots') s where s->>'promptId' = $1)
    limit 1)`;
/** The wd_meta key of the queue's version (see Store.getQueue). */
export const QUEUE_VERSION = "queue-version";
/** A prompt's stamp: of the raw stored record, since getPrompt returns an upgraded copy. */
const STAMP = `md5(data::text)`;
const USAGE_COLUMNS = `exists (select 1 from target) as found, exists (select 1 from used) as used,
  (select count(*)::int from dives where has) as dives, (select row_to_json(blocker) from blocker) as "blockedBy"`;

const toUsage = (row: Record<string, unknown>): PromptUsage => {
  const b = row.blockedBy as { puzzleNumber: number; at: number | string; scheduled: boolean } | null;
  return { found: !!row.found, used: !!row.used, dives: Number(row.dives), blockedBy: b && { puzzleNumber: Number(b.puzzleNumber), at: Number(b.at), scheduled: !!b.scheduled } };
};

/** One dive version's runs ($1 dive, $2 version). */
const OF_VERSION = `date = $1 and coalesce((data->>'version')::int, 1) = $2`;
/** The SQL of slotOutcome's "ran out" (runState.ts); $3 is now less the grace period. */
const EXPIRED = `(s->>'status' = 'timeout' or (s->>'status' = 'open' and (s->>'deadline')::bigint < $3))`;

/**
 * Once per database: adds every run not yet counted (only finished ones used to be). One
 * statement, so the marker and the counts are saved together or not at all.
 */
const COUNT_EVERY_RUN = `with marker as (insert into wd_tallied (run_id) values ('*every-run') on conflict do nothing returning run_id),
  fresh as (insert into wd_tallied (run_id) select id from wd_runs where exists (select 1 from marker) on conflict do nothing returning run_id)
  insert into wd_run_totals (key, count) select k, count(*) from fresh join wd_runs r on r.id = fresh.run_id, unnest(array['all', r.date]) as k group by k
  on conflict (key) do update set count = wd_run_totals.count + excluded.count`;

/** One statement, so the run is marked and both counters move together or not at all. */
const TALLY = `with fresh as (insert into wd_tallied (run_id) values ($1) on conflict do nothing returning run_id)
  insert into wd_run_totals (key, count) select k, 1 from fresh, unnest(array['all', $2::text]) as k
  on conflict (key) do update set count = wd_run_totals.count + 1`;

/** Rate limit rows not touched for this long are cleared when an instance starts. */
const RATE_HITS_KEPT_MS = 2 * 86_400_000;

export class PgStore implements Store {
  private ready: Promise<void> | null = null;

  constructor(
    private query: Query,
    private options: { readOnly?: boolean } = {},
  ) {}

  /** Creates the tables, and seeds prompts into an empty one, once per server instance. */
  private init() {
    if (this.options.readOnly) return Promise.resolve();
    this.ready ??= this.setUp().catch((e) => {
      this.ready = null; // try again on the next request
      throw e;
    });
    return this.ready;
  }

  private async setUp() {
    for (const statement of [...SCHEMA, ...MIGRATIONS.filter((m) => !m.optional).flatMap((m) => m.up)]) {
      // two instances starting together can both try to create a table; the second try sees it
      await this.query(statement).catch(() => this.query(statement));
    }
    for (const m of MIGRATIONS.filter((x) => x.optional)) {
      try {
        for (const statement of m.up) await this.query(statement).catch(() => this.query(statement));
      } catch (e) {
        console.error(`[store] migration ${m.id} failed; the game goes on without it`, e);
      }
    }
    const [{ n }] = await this.query(`select count(*)::int as n from wd_prompts`);
    if (n === 0) {
      for (const p of SEED_PROMPTS) {
        await this.query(`insert into wd_prompts (id, data) values ($1, $2::jsonb) on conflict (id) do nothing`, [p.id, JSON.stringify(stampRankTiers(structuredClone(p)))]);
      }
    }
    // every prompt played leaves a row behind; the longest window is a day (TIME_UP_CLAIM_MS)
    await this.query(`delete from wd_ratehits where coalesce(hits[cardinality(hits)], 0) < $1::bigint`, [Date.now() - RATE_HITS_KEPT_MS]).catch((e) => console.error("[store] old rate limits not cleared", e));
    await this.query(COUNT_EVERY_RUN);
    await this.patchOnce(MAJORS);
    await this.retierOnce();
  }

  /** Marked only after the save: a failure part way is tried again, and applying twice adds nothing. */
  private async patchOnce(patch: PromptPatch) {
    if ((await this.query(`select 1 from wd_tallied where run_id = $1`, [patch.id])).length) return;
    const [row] = await this.query(`select data from wd_prompts where id = $1`, [patch.promptId]);
    if (row) {
      const { prompt, refused } = applyPatch(upgrade(row.data as Prompt), patch);
      if (refused.length) console.warn(`${patch.id} left out: ${refused.join("; ")}`);
      await this.query(`update wd_prompts set data = $2::jsonb where id = $1`, [patch.promptId, JSON.stringify(stampRankTiers(prompt))]);
    }
    await this.query(`insert into wd_tallied (run_id) values ($1) on conflict do nothing`, [patch.id]);
  }

  private async retierOnce() {
    if ((await this.query(`select 1 from wd_tallied where run_id = $1`, [RETIER.id])).length) return;
    let changed = 0;
    let listed = 0;
    for (const [id, rows] of Object.entries(RETIER.prompts)) {
      listed += rows.length;
      const [row] = await this.query(`select data from wd_prompts where id = $1`, [id]);
      if (!row) continue;
      const result = applyTiers(upgrade(row.data as Prompt), rows);
      changed += result.changed;
      if (result.changed) await this.query(`update wd_prompts set data = $2::jsonb where id = $1`, [id, JSON.stringify(result.prompt)]);
    }
    console.warn(`${RETIER.id}: changed ${changed} of ${listed} tiers`);
    await this.query(`insert into wd_tallied (run_id) values ($1) on conflict do nothing`, [RETIER.id]);
  }

  private async run(text: string, params: unknown[] = []) {
    await this.init();
    return this.query(text, params);
  }

  private async records<T>(text: string, params: unknown[] = []): Promise<T[]> {
    return (await this.run(text, params)).map((row) => row.data as T);
  }

  /** Prompts this instance has read, by id, with the row version each was read at. */
  private read = new Map<string, { at: string; prompt: Prompt }>();

  /**
   * All the lists together are megabytes, so only prompts saved since the last read are sent again.
   * A row's xmin and ctid change with every save, whoever makes it, and reading them is free.
   */
  async listPrompts() {
    const before = this.read;
    const known = Object.fromEntries([...before].map(([id, { at }]) => [id, at]));
    const rows = await this.run(
      `select id, at, case when at = $1::jsonb->>id then null else data end as data
       from (select id, data, xmin::text || ' ' || ctid::text as at from wd_prompts) p order by id`,
      [JSON.stringify(known)],
    );
    this.read = new Map(rows.map((r) => [r.id as string, { at: r.at as string, prompt: r.data ? upgrade(r.data as Prompt) : before.get(r.id as string)!.prompt }]));
    return [...this.read.values()].map(({ prompt }) => ({ ...prompt }));
  }
  async listPromptHeads() {
    const rows = await this.run(
      `select id, data->>'text' as text, data->>'category' as category, data->>'status' as status, data->'completeSet' as complete_set, archived_at,
         (select count(*)::int from jsonb_array_elements(data->'answers') a where coalesce(a->>'hidden', '') <> 'true') as answers
       from wd_prompts order by id`,
    );
    return rows.map((r) => ({
      id: r.id as string,
      text: r.text as string,
      category: r.category as string,
      status: r.status as Prompt["status"],
      ...(r.complete_set ? { completeSet: true } : {}),
      ...(r.archived_at == null ? {} : { archivedAt: Number(r.archived_at) }),
      answers: Number(r.answers),
    }));
  }
  async getPrompt(id: string) {
    const [p] = await this.records<Prompt>(`select data from wd_prompts where id = $1`, [id]);
    return p && upgrade(p);
  }
  async savePrompt(p: Prompt) {
    await this.run(`insert into wd_prompts (id, data) values ($1, $2::jsonb) on conflict (id) do update set data = excluded.data`, [p.id, JSON.stringify(stampRankTiers(p))]);
  }
  async setLastUsed(id: string, on: string | undefined) {
    await this.run(
      `update wd_prompts set data = case when $2::text is null then data - 'lastUsedOn' else jsonb_set(data, '{lastUsedOn}', to_jsonb($2::text)) end where id = $1`,
      [id, on ?? null],
    );
  }

  async promptUsage(id: string) {
    return toUsage((await this.run(`with ${promptUsage(false)} select ${USAGE_COLUMNS}`, [id]))[0]);
  }
  async removePrompt(id: string, now: number) {
    // one statement is one transaction: the check and the change can't be told apart from outside
    const [row] = await this.run(
      `with ${promptUsage(true)},
       gone as (delete from wd_prompts where id in (select id from target)
         and not exists (select 1 from blocker) and not exists (select 1 from used) returning id),
       archived as (update wd_prompts set data = data || jsonb_build_object('archivedAt', coalesce((data->>'archivedAt')::bigint, $2::bigint))
         where id in (select id from target) and not exists (select 1 from blocker) and exists (select 1 from used) returning id)
       select ${USAGE_COLUMNS}, exists (select 1 from gone) as deleted, exists (select 1 from archived) as archived`,
      [id, now],
    );
    const usage = toUsage(row);
    const result: PromptRemoval = row.deleted ? "deleted" : row.archived ? "archived" : !usage.found ? "not_found" : "blocked";
    return { result, usage };
  }
  async promptStamp(id: string) {
    const [row] = await this.run(`select ${STAMP} as stamp from wd_prompts where id = $1`, [id]);
    return row?.stamp as string | undefined;
  }
  async overwritePrompt(p: Prompt, stamp: string): Promise<{ result: PromptOverwrite; live?: number }> {
    // one statement is one transaction, and the row is locked: a save in between makes the stamp differ
    const [row] = await this.run(
      `with ${promptUsage(true)},
       saved as (update wd_prompts set data = $3::jsonb
         where id in (select id from target where stamp = $2::text and not archived) and not exists (select 1 from live) returning id)
       select exists (select 1 from target) as found, (select stamp from target) as stamp, coalesce((select archived from target), false) as archived,
         (select "puzzleNumber" from live) as live, exists (select 1 from saved) as saved`,
      [p.id, stamp, JSON.stringify(stampRankTiers(p))],
    );
    if (!row.found) return { result: "not_found" };
    if (row.stamp !== stamp) return { result: "stale" };
    if (row.archived) return { result: "archived" };
    if (row.live !== null && row.live !== undefined) return { result: "live", live: Number(row.live) };
    return { result: row.saved ? "saved" : "stale" };
  }
  async restorePrompt(id: string) {
    return (await this.run(`update wd_prompts set data = data - 'archivedAt' where id = $1 and archived_at is not null returning id`, [id])).length === 1;
  }
  /** Undoes one migration by id (see migrations.ts). Records are never touched. */
  async migrateDown(id: string) {
    const m = MIGRATIONS.find((x) => x.id === id);
    if (!m) throw new Error(`no migration ${id}`);
    for (const statement of m.down) await this.query(statement);
  }

  async getDaily(date: string) {
    return (await this.records<Daily>(`select data from wd_dailies where date = $1`, [date]))[0];
  }
  async saveDaily(d: Daily) {
    await this.run(`insert into wd_dailies (date, data) values ($1, $2::jsonb) on conflict (date) do update set data = excluded.data`, [d.date, JSON.stringify(d)]);
  }
  async listDailies() {
    return this.records<Daily>(`select data from wd_dailies order by (data->>'puzzleNumber')::int`);
  }

  async getQueue() {
    // one statement, so the dives and the version are read together
    const [row] = await this.run(
      `select coalesce((select value from wd_meta where key = '${QUEUE_VERSION}'), 0) as version,
        coalesce((select jsonb_agg(data order by (data->>'puzzleNumber')::int) from wd_scheduled), '[]'::jsonb) as dives`,
    );
    return { dives: row.dives as ScheduledDive[], version: Number(row.version) };
  }
  async saveQueue(version: number, live: number, dives: ScheduledDive[]) {
    // One statement is one transaction. Moving the version on takes its row's lock: a second change
    // (or a publish) made at the same moment waits, then finds the version gone and changes nothing.
    // The prompts are locked for share, so a delete of one waits too.
    const [row] = await this.run(
      `with wanted as (select distinct x as id from jsonb_array_elements($3::jsonb) e, jsonb_array_elements_text(e->'promptIds') x),
       picked as (select id from wd_prompts where id in (select id from wanted) and data->>'status' = 'approved' and archived_at is null for share),
       ok as (select (select count(*) from picked) = (select count(*) from wanted)
         and coalesce((select max((data->>'puzzleNumber')::int) from wd_dailies), 0) = $2::int as ok),
       bumped as (update wd_meta set value = value + 1 where key = '${QUEUE_VERSION}' and value = $1::bigint and (select ok from ok) returning value),
       gone as (delete from wd_scheduled where exists (select 1 from bumped) returning id),
       added as (insert into wd_scheduled (id, data) select 'q-' || gen_random_uuid(), e from jsonb_array_elements($3::jsonb) e where exists (select 1 from bumped) returning id)
       select exists (select 1 from bumped) as saved`,
      [version, live, JSON.stringify(dives)],
    );
    return !!row.saved;
  }
  async publishScheduled(now: number, first?: number) {
    // One statement is one transaction. The version row is locked first, as saveQueue does, so the
    // two never wait on each other in a circle; a second request waits, then finds the rows gone.
    // Times rise with numbers, so what is due is always the front of the queue.
    const rows = await this.records<Daily>(
      `with held as (select value from wd_meta where key = '${QUEUE_VERSION}' for update),
       due as (delete from wd_scheduled where exists (select 1 from held) and case when $2::int is null then (data->>'at')::bigint <= $1::bigint
           else (data->>'puzzleNumber')::int = $2::int and $2::int = (select min((data->>'puzzleNumber')::int) from wd_scheduled) end
         returning data),
       bumped as (update wd_meta set value = value + 1 where key = '${QUEUE_VERSION}' and exists (select 1 from due) returning value)
       insert into wd_dailies (date, data)
       select 'dive-' || (data->>'puzzleNumber'), jsonb_build_object(
         'date', 'dive-' || (data->>'puzzleNumber'), 'puzzleNumber', (data->>'puzzleNumber')::int, 'promptIds', data->'promptIds',
         'publishedAt', case when $2::int is null then (data->>'at')::bigint else $1::bigint end)
       from due
       on conflict (date) do nothing returning data`,
      [now, first ?? null],
    );
    return rows.sort((a, b) => a.puzzleNumber - b.puzzleNumber);
  }

  async countRun(runId: string, date: string) {
    await this.run(TALLY, [runId, date]);
  }
  async getRunTotals(keys: string[]) {
    const totals = Object.fromEntries(keys.map((k) => [k, 0]));
    // one placeholder per key: the same SQL works through Neon and PGlite
    const marks = keys.map((_, i) => `$${i + 1}`).join(", ");
    for (const row of await this.run(`select key, count from wd_run_totals where key in (${marks})`, keys)) totals[row.key as string] = Number(row.count);
    return totals;
  }
  async bumpTotals(keys: string[]) {
    if (!keys.length) return;
    // one statement, so every counter moves or none does
    await this.run(
      `insert into wd_run_totals (key, count) select k, 1 from unnest($1::text[]) as k
       on conflict (key) do update set count = wd_run_totals.count + 1`,
      [keys],
    );
  }

  async getRun(id: string) {
    return (await this.records<Run>(`select data from wd_runs where id = $1`, [id]))[0];
  }
  async saveRun(r: Run) {
    await this.run(`insert into wd_runs (id, date, data) values ($1, $2, $3::jsonb) on conflict (id) do update set data = excluded.data`, [r.id, r.date, JSON.stringify(r)]);
  }
  async saveRunIf(r: Run, was: PromptSlot["status"][]) {
    // a second update of the row waits for the first, then checks what that one saved
    const rows = await this.run(
      `update wd_runs set data = $2::jsonb where id = $1 and data->>'quitAt' is null and jsonb_path_query_array(data, '$.slots[*].status') = $3::jsonb returning id`,
      [r.id, JSON.stringify(r), JSON.stringify(was)],
    );
    return rows.length === 1;
  }
  async listRuns(date: string) {
    return this.records<Run>(`select data from wd_runs where date = $1`, [date]);
  }
  async touchRun(id: string, at: number) {
    await this.run(`update wd_runs set data = jsonb_set(data, '{lastSeenAt}', to_jsonb($2::bigint)) where id = $1`, [id, at]);
  }
  async scoreRank(date: string, version: number, score: number) {
    const [row] = await this.run(
      `select count(*)::int as n, (count(*) filter (where (data->>'totalScore')::int < $3))::int as lower
       from wd_runs where ${OF_VERSION} and data->>'counted' = 'true' and data->>'finishedAt' is not null`,
      [date, version, score],
    );
    return { count: Number(row.n), lower: Number(row.lower) };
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
  async countPlayers(date: string, version: number) {
    const [row] = await this.run(`select count(distinct data->>'playerId')::int as n from wd_runs where ${OF_VERSION}`, [date, version]);
    return Number(row.n);
  }
  async diveRunGroups(date: string, version: number, now: number) {
    // the SQL of isDone, isActive, reached and afterMiss (runState.ts)
    const rows = await this.run(
      `select counted, done, quit, active, score, reached, after_miss, count(*)::int as runs from (
         select counted, done, quit, active, score, reached,
           case when reached = 0 or slots->(reached - 1)->>'status' = 'answered' then false
                when slots->(reached - 1)->>'status' = 'timeout' or slots->(reached - 1)->>'rejected' is not null then true
                else reached > 1 and slots->(reached - 2)->>'status' <> 'answered' end as after_miss
         from (
           select data->'slots' as slots,
             data->>'counted' = 'true' as counted,
             (data->>'finishedAt' is not null or (data->>'quitAt' is null and not exists (
               select 1 from jsonb_array_elements(data->'slots') s where s->>'status' not in ('answered', 'timeout')))) as done,
             (data->>'quitAt' is not null and data->>'finishedAt' is null) as quit,
             coalesce((data->>'lastSeenAt')::bigint,
               greatest((data->>'startedAt')::bigint, coalesce((select max((s->>'deadline')::bigint) from jsonb_array_elements(data->'slots') s), 0))) >= $3 as active,
             (data->>'totalScore')::int as score,
             (select count(*)::int from jsonb_array_elements(data->'slots') s where s->>'status' <> 'pending') as reached
           from wd_runs where ${OF_VERSION}
         ) a
       ) b group by counted, done, quit, active, score, reached, after_miss`,
      [date, version, now - IDLE_MS],
    );
    return rows.map((r) => ({
      counted: !!r.counted,
      done: !!r.done,
      quit: !!r.quit,
      active: !!r.active,
      score: Number(r.score),
      reached: Number(r.reached),
      afterMiss: !!r.after_miss,
      runs: Number(r.runs),
    }));
  }
  async diveSlotGroups(date: string, version: number, now: number) {
    const rows = await this.run(
      `select s->>'promptId' as prompt_id,
         case when s->>'status' = 'answered' then 'answered'
              when data->>'quitAt' is not null and s->>'status' = 'open' then case when s->>'rejected' is null then 'unreached' else 'miss' end
              when ${EXPIRED} then case when s->>'rejected' is null then 'timeout' else 'miss' end
              else 'unreached' end as outcome,
         s->>'answerId' as answer_id, s->>'tier' as tier,
         count(*)::int as runs, coalesce(sum((s->>'points')::int), 0)::int as points
       from wd_runs, jsonb_array_elements(data->'slots') s
       where ${OF_VERSION} and data->>'counted' = 'true'
       group by 1, 2, 3, 4`,
      [date, version, now - GRACE_MS],
    );
    return rows.map((r) => ({
      promptId: r.prompt_id as string,
      outcome: r.outcome as SlotOutcome,
      answerId: r.answer_id as string | null,
      tier: r.tier as TierName | null,
      runs: Number(r.runs),
      points: Number(r.points),
    }));
  }
  async pageRuns(date: string, { countedOnly, tag, limit, offset }: RunPage) {
    const params: unknown[] = [date];
    let where = `date = $1`;
    if (countedOnly) where += ` and data->>'counted' = 'true'`;
    if (tag) where += ` and left(md5(data->>'playerId'), 6) like $${params.push(tag)} || '%'`;
    const [{ n }] = await this.run(`select count(*)::int as n from wd_runs where ${where}`, params);
    const runs = await this.records<Run>(
      `select data from wd_runs where ${where} order by (data->>'startedAt')::bigint desc, id desc limit $${params.length + 1} offset $${params.length + 2}`,
      [...params, limit, offset],
    );
    return { runs, total: Number(n) };
  }
  async listPlayerRuns(playerId: string) {
    return this.records<Run>(`select data from wd_runs where data->>'playerId' = $1`, [playerId]);
  }
  async runSubmissions(runIds: string[]) {
    // one JSON parameter, however many runs: the same SQL works through Neon and PGlite
    return this.records<Submission>(
      `select data from wd_submissions where run_id in (select jsonb_array_elements_text($1::jsonb)) order by (data->>'submittedAt')::bigint`,
      [JSON.stringify(runIds)],
    );
  }
  async acceptedInputs(runIds: string[]) {
    const rows = await this.run(
      `select run_id, data->>'promptId' as prompt_id, data->>'rawText' as text from wd_submissions
       where run_id in (select jsonb_array_elements_text($1::jsonb)) and data->>'answerId' is not null order by (data->>'submittedAt')::bigint`,
      [JSON.stringify(runIds)],
    );
    return rows.map((r) => ({ runId: r.run_id as string, promptId: r.prompt_id as string, rawText: r.text as string }));
  }
  async rejectedInputs(date: string, version: number, promptId: string) {
    const rows = await this.run(
      `select s.run_id, s.data->>'rawText' as text from wd_submissions s join wd_runs r on r.id = s.run_id
       where s.date = $1 and s.data->>'promptId' = $3 and s.data->>'answerId' is null
         and coalesce((r.data->>'version')::int, 1) = $2 and r.data->>'counted' = 'true'
       order by (s.data->>'submittedAt')::bigint`,
      [date, version, promptId],
    );
    return rows.map((r) => ({ runId: r.run_id as string, text: r.text as string }));
  }
  async claimCountedRun(date: string, playerId: string) {
    const rows = await this.run(`insert into wd_played (date, player_id) values ($1, $2) on conflict do nothing returning player_id`, [date, playerId]);
    return rows.length === 1;
  }
  async releaseCountedRun(date: string, playerId: string) {
    await this.run(`delete from wd_played where date = $1 and player_id = $2`, [date, playerId]);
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

  async unresolveUnmatched(id: string) {
    await this.run(`update wd_unmatched set resolved = false where id = $1`, [id]);
  }
  async listRejected() {
    const rows = await this.run(
      `select s.date, s.data->>'promptId' as prompt_id, s.run_id, r.data->>'playerId' as player_id, s.data->>'rawText' as text, (s.data->>'submittedAt')::bigint as at
       from wd_submissions s join wd_runs r on r.id = s.run_id where s.data->>'answerId' is null`,
    );
    return rows.map((r) => ({ date: r.date as string, promptId: r.prompt_id as string, runId: r.run_id as string, playerId: r.player_id as string, text: r.text as string, at: Number(r.at) }));
  }
  async listReviewMarks() {
    return this.records<ReviewMark>(`select data from wd_review_marks`);
  }
  async saveReviewMarks(marks: ReviewMark[]) {
    if (marks.length === 0) return;
    // one statement, however many: a bulk dismiss shouldn't be hundreds of round trips
    await this.run(
      `insert into wd_review_marks (id, data) select m->>'id', m from jsonb_array_elements($1::jsonb) m
       on conflict (id) do update set data = excluded.data`,
      [JSON.stringify([...new Map(marks.map((m) => [m.id, m])).values()])],
    );
  }
  async deleteReviewMark(id: string) {
    await this.run(`delete from wd_review_marks where id = $1`, [id]);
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

  async saveRating(r: Rating) {
    // merged in the database, so a tap and a comment sent together can't undo each other
    await this.run(`insert into wd_ratings (id, dive, data) values ($1, $2, $3::jsonb) on conflict (id) do update set data = wd_ratings.data || excluded.data`, [r.id, r.puzzleNumber, JSON.stringify(r)]);
  }
  async getRating(id: string) {
    return (await this.records<Rating>(`select data from wd_ratings where id = $1`, [id]))[0];
  }
  async listRatings(puzzleNumber: number) {
    return this.records<Rating>(`select data from wd_ratings where dive = $1`, [puzzleNumber]);
  }

  async referralCodeOf(playerId: string) {
    const [row] = await this.run(`select code from wd_referral_codes where player_id = $1`, [playerId]);
    return row?.code as string | undefined;
  }
  async addReferralCode(playerId: string, code: string, now: number) {
    const [row] = await this.run(
      `with ins as (insert into wd_referral_codes (code, player_id, created_at) values ($1, $2, $3) on conflict do nothing returning code)
       select code from ins union all select code from wd_referral_codes where player_id = $2 limit 1`,
      [code, playerId, now],
    );
    return row?.code as string | undefined;
  }
  async referralCodeOwner(code: string) {
    const [row] = await this.run(`select player_id from wd_referral_codes where code = $1`, [code]);
    return row?.player_id as string | undefined;
  }
  async countReferralOpen(code: string) {
    await this.run(`insert into wd_referral_opens (code, opens) values ($1, 1) on conflict (code) do update set opens = wd_referral_opens.opens + 1`, [code]);
  }
  async openReferral(r: Pick<Referral, "inviteeId" | "referrerId" | "code" | "openedAt">, staleBefore: number) {
    const rows = await this.run(
      `insert into wd_referrals (invitee_id, referrer_id, code, opened_at) values ($1, $2, $3, $4)
       on conflict (invitee_id) do update set referrer_id = excluded.referrer_id, code = excluded.code, opened_at = excluded.opened_at
       where wd_referrals.counted_at is null and wd_referrals.opened_at < $5
       returning invitee_id`,
      [r.inviteeId, r.referrerId, r.code, r.openedAt, staleBefore],
    );
    return rows.length === 1;
  }
  async creditReferral(inviteeId: string, run: { id: string; startedAt: number; finishedAt: number }, ttl: number) {
    const [row] = await this.run(
      `update wd_referrals set counted_at = $4, run_id = $2
       where invitee_id = $1 and counted_at is null and opened_at <= $3 and $4::bigint <= opened_at + $5::bigint
       returning referrer_id`,
      [inviteeId, run.id, run.startedAt, run.finishedAt, ttl],
    );
    return row?.referrer_id as string | undefined;
  }
  async getReferral(inviteeId: string) {
    const [row] = await this.run(`select * from wd_referrals where invitee_id = $1`, [inviteeId]);
    if (!row) return undefined;
    const r: Referral = { inviteeId: row.invitee_id as string, referrerId: row.referrer_id as string, code: row.code as string, openedAt: Number(row.opened_at) };
    if (row.counted_at != null) r.countedAt = Number(row.counted_at);
    if (row.run_id != null) r.runId = row.run_id as string;
    return r;
  }
  async countReferrals(referrerId: string) {
    const [row] = await this.run(`select count(*)::int as n from wd_referrals where referrer_id = $1 and counted_at is not null`, [referrerId]);
    return Number(row.n);
  }

  async getReportColor(playerId: string) {
    const [row] = await this.run(`select color, announced from wd_report_colors where player_id = $1`, [playerId]);
    return row ? { color: row.color as string, announced: row.announced as string } : undefined;
  }
  async saveReportColor(playerId: string, color: string) {
    await this.run(`insert into wd_report_colors (player_id, color) values ($1, $2) on conflict (player_id) do update set color = excluded.color`, [playerId, color]);
  }
  async announceColor(playerId: string, newest: string) {
    const rows = await this.run(
      `insert into wd_report_colors (player_id, color, announced) values ($1, $2, $2)
       on conflict (player_id) do update set color = excluded.color, announced = excluded.announced where wd_report_colors.announced <> excluded.announced
       returning player_id`,
      [playerId, newest],
    );
    return rows.length === 1;
  }
  async referralStats(): Promise<ReferralStats> {
    const [row] = await this.run(
      `with ref as (select r.invitee_id, (x.data->>'puzzleNumber')::int as n from wd_referrals r join wd_runs x on x.id = r.run_id where r.counted_at is not null),
       launch as (select min(created_at) as t from wd_referral_codes),
       firsts as (select data->>'playerId' as p, min((data->>'startedAt')::bigint) as s from wd_runs
         where (data->>'counted')::boolean and data->>'finishedAt' is not null group by 1),
       latest as (select max((data->>'puzzleNumber')::int) as m from wd_dailies)
       select (select coalesce(sum(opens), 0)::int from wd_referral_opens) as opens,
         (select count(*)::int from ref) as joined,
         (select count(*)::int from firsts, launch where firsts.s >= launch.t) as new_players,
         (select count(*)::int from ref, latest where ref.n < latest.m) as can_return,
         (select count(*)::int from ref where exists (select 1 from wd_runs y where y.data->>'playerId' = ref.invitee_id and (y.data->>'puzzleNumber')::int = ref.n + 1)) as returned`,
    );
    const top = await this.run(
      `select c.code, coalesce(o.opens, 0)::int as opens, (count(r.invitee_id) filter (where r.counted_at is not null))::int as joined
       from wd_referral_codes c left join wd_referral_opens o on o.code = c.code left join wd_referrals r on r.code = c.code
       group by c.code, o.opens having coalesce(o.opens, 0) > 0 or count(r.invitee_id) filter (where r.counted_at is not null) > 0
       order by joined desc, opens desc, c.code limit 10`,
    );
    return {
      opens: Number(row.opens),
      joined: Number(row.joined),
      newPlayers: Number(row.new_players),
      canReturn: Number(row.can_return),
      returned: Number(row.returned),
      top: top.map((t) => ({ code: t.code as string, opens: Number(t.opens), joined: Number(t.joined) })),
    };
  }

  async getSetting(key: string) {
    const [row] = await this.run(`select value from wd_settings where key = $1`, [key]);
    return row?.value as string | undefined;
  }
  async setSetting(key: string, value: string) {
    await this.run(`insert into wd_settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`, [key, value]);
  }

  async getAdminEpoch() {
    const [row] = await this.run(`select value from wd_meta where key = 'admin-epoch'`);
    return Number(row?.value ?? 0);
  }
  async bumpAdminEpoch() {
    await this.run(`insert into wd_meta (key, value) values ('admin-epoch', 1) on conflict (key) do update set value = wd_meta.value + 1`);
  }

  /**
   * A sliding window, kept in the database so every instance sees the same total: one row per key
   * with the times of its allowed requests. One statement, so requests at once can't both get the
   * last place. Refused requests aren't added.
   */
  async rateLimit(key: string, limit: number, windowMs: number) {
    const [row] = await this.run(
      `insert into wd_ratehits (key, hits, allowed) values ($1, array[$2::bigint], true)
       on conflict (key) do update set (hits, allowed) = (
         select case when cardinality(kept) < $4::int then kept || $2::bigint else kept end, cardinality(kept) < $4::int
         from (select array(select h from unnest(wd_ratehits.hits) as h where h > $2::bigint - $3::bigint) as kept) as recent)
       returning allowed`,
      [key, Date.now(), windowMs, limit],
    );
    return !!row.allowed;
  }
}
