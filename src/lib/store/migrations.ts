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
];
