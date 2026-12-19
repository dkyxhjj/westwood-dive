-- Sketch of the PRD's 8 Postgres tables, for a Drizzle/Neon store that replaces src/lib/store/local.ts.
-- Live counts, played flags, run state and rate limits go to Redis (keys in the PRD, 48 h expiry).

create table prompts (
  id text primary key,
  text text not null,
  category text not null,
  source_note text not null default '',
  source_url text,
  as_of date not null,
  status text not null check (status in ('draft','approved','retired')),
  fillers text[] not null default '{}',
  last_used_on date,
  complete_set boolean not null default false,
  position int
);

create table answers (
  id text not null,
  prompt_id text not null references prompts(id),
  canonical text not null,
  tier text,
  rank_tier text,
  prior real not null default 1,
  primary key (prompt_id, id)
);

create table aliases (
  id bigserial primary key,
  prompt_id text not null,
  answer_id text not null,
  text text not null,
  alias_normalized text not null,
  kind text not null check (kind in ('canonical','alias','abbr','typo')),
  unique (prompt_id, alias_normalized),
  foreign key (prompt_id, answer_id) references answers(prompt_id, id)
);

create table dailies (
  date date primary key,
  puzzle_number int not null unique,
  prompt_ids text[] not null,
  auto boolean not null default true,
  published_at timestamptz not null default now()
);

create table runs (
  id text primary key,
  date date not null,
  player_id text not null,
  user_id text,
  counted boolean not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  total_score int not null default 0,
  ip_hash text not null
);
create unique index runs_one_counted_per_day on runs (date, player_id) where counted;

create table submissions (
  id text primary key,
  run_id text not null references runs(id),
  prompt_id text not null,
  raw_text text not null,
  answer_id text,
  matched_by text check (matched_by in ('exact','fuzzy')),
  tier text,
  points int not null default 0,
  submitted_at timestamptz not null
);

create table answer_counts (
  date date not null,
  prompt_id text not null,
  answer_id text not null,
  count int not null,
  final_share real,
  primary key (date, prompt_id, answer_id)
);

create table unmatched_inputs (
  date date not null,
  prompt_id text not null,
  normalized_text text not null,
  example text not null,
  count int not null default 1,
  resolved boolean not null default false,
  primary key (date, prompt_id, normalized_text)
);

create table wd_reports (
  id text primary key,
  puzzle_number int not null,
  run_id text not null references runs(id),
  player_id text not null,
  prompt_id text not null,
  typed text not null,
  suggested text not null,
  note text not null default '',
  created_at timestamptz not null,
  status text not null default 'open' check (status in ('open','accepted','dismissed')),
  unique (run_id, prompt_id)
);
