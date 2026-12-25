/**
 * Postgres schema changes, each with a way back. Records live whole in jsonb, so these only ever
 * add lookups derived from it: undoing one drops the derived column and keeps every record as it was.
 * `up` runs on every server start and is safe to repeat; `down` is run by hand
 * (`npm run db:migrate -- down <id>`), before deploying code from before the migration.
 */
export interface Migration {
  id: string;
  up: string[];
  down: string[];
  /** The game doesn't need it: if it fails, the server logs it and starts anyway. */
  optional?: boolean;
}

export const MIGRATIONS: Migration[] = [
  {
    // archived prompts (see Prompt.archivedAt): a column computed from the record, never written to
    id: "2026-12-21-prompt-archived-at",
    up: [
      `alter table wd_prompts add column if not exists archived_at bigint generated always as ((data->>'archivedAt')::bigint) stored`,
      `create index if not exists wd_prompts_archived on wd_prompts (archived_at)`,
    ],
    down: [`drop index if exists wd_prompts_archived`, `alter table wd_prompts drop column if exists archived_at`],
  },
  {
    // referrals (src/lib/referrals.ts): new tables only. Keys and the check do the rules: one code
    // per player, one referrer per invited player, nobody refers themselves
    id: "2026-12-22-referrals",
    optional: true,
    up: [
      `create table if not exists wd_referral_codes (code text primary key, player_id text not null unique, created_at bigint not null)`,
      `create table if not exists wd_referrals (invitee_id text primary key, referrer_id text not null, code text not null,
        opened_at bigint not null, counted_at bigint, run_id text, check (invitee_id <> referrer_id))`,
      `create index if not exists wd_referrals_referrer on wd_referrals (referrer_id) where counted_at is not null`,
      `create table if not exists wd_referral_opens (code text primary key, opens bigint not null)`,
    ],
    down: [`drop table if exists wd_referral_opens`, `drop table if exists wd_referrals`, `drop table if exists wd_referral_codes`],
  },
  {
    // the report card colour a player picked (reportColors.ts), and the newest one already announced
    id: "2026-12-22-report-colors",
    optional: true,
    up: [`create table if not exists wd_report_colors (player_id text primary key, color text not null, announced text not null default '')`],
    down: [`drop table if exists wd_report_colors`],
  },
  {
    // the dive queue (Store.getQueue): wd_scheduled holds one row per queued dive instead of the one
    // row 'next', which stays as it is and is simply the first in the queue. Only the version row is new.
    // Down keeps the first queued dive as 'next' for the old code and drops the rest of the queue.
    id: "2026-12-24-dive-queue",
    up: [`insert into wd_meta (key, value) values ('queue-version', 0) on conflict (key) do nothing`],
    down: [
      `delete from wd_scheduled where (data->>'puzzleNumber')::int > (select min((data->>'puzzleNumber')::int) from wd_scheduled)`,
      `update wd_scheduled set id = 'next'`,
      `delete from wd_meta where key = 'queue-version'`,
    ],
  },
];
