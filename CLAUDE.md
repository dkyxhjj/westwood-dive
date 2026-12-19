# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Bruin Dive: a free daily browser trivia game (UCLA campus trivia, "rarer answer scores more"). Next.js 16 App Router + React 19 + Zustand + Tailwind 4. Built from a PRD (see README.md for the full feature-to-code map) — read the README before making product decisions, it documents every default the PRD left open (daily reset time, tie rules, matcher guardrails, etc.).

## Commands

```bash
npm install
cp .env.example .env.local      # set ADMIN_PASSWORD and RUN_SECRET before running
npm run dev                     # http://localhost:3000
npm test                        # vitest run (matcher + scoring + game flow)
npm run build && npm start      # production build
npm run typecheck                # tsc --noEmit
```

Run a single test file: `npx vitest run tests/matcher.test.ts`. Run a single test by name: `npx vitest run -t "name substring"`. Vitest runs with `WD_STORE=memory` (set in `vitest.config.ts`), so tests never touch `data/db.json`.

There is no lint script configured.

## Architecture

**Request flow is server-authoritative.** All game logic lives in `src/lib/game.ts`, which is the only module API routes call into. Routes under `src/app/api/run/**` are thin wrappers that authenticate (`authorizeRun` in `src/lib/http.ts`, checks the `x-run-token` header against an HMAC signed in `security.ts`) and call into `game.ts`. The client (`src/store/game.ts`, a Zustand store) never sees answer lists or correctness logic — it only drives a UI state machine (`idle → loading → preview → answering → feedback → done`) off server responses and a server-clock offset it computes per prompt load.

**Storage is behind one interface.** `src/lib/store/types.ts` defines `Store` (content, schedule, runs, live counts, submissions, reports, rate limiting). `getStore()` in `src/lib/store/index.ts` uses `PgStore` (`postgres.ts`, Neon, `wd_` tables created on first use, seeded from `src/content/prompts.ts` only when `wd_prompts` is empty) whenever `DATABASE_URL` or `POSTGRES_URL` is set, and otherwise `LocalStore` (`local.ts`: memory plus a JSON dump to `data/db.json`, or pure memory with `WD_STORE=memory` or on Vercel without a database). Postgres keeps each record whole in a `data` jsonb column, so new fields need no migration. `tests/postgres.test.ts` runs both stores through the same cases with PGlite; add a case there when `Store` changes. One instance is cached on `globalThis` per process (restart `npm run dev` after changing `Store`); `resetStore()` is test-only.

**Answer matching** (`src/lib/matcher.ts`, `normalize.ts`, `damerau.ts`) is a pipeline: normalize → strip per-prompt filler words (only if unambiguous) → exact match against a compiled alias map → fuzzy match via length-scaled Damerau-Levenshtein (0 edits ≤4 chars, 1 edit 5–8, 2 edits 9+). Guardrails: inputs <2 chars rejected, no prefix matching, short/abbreviation aliases (<5 chars) are exact-only, and ties between two equally-close fuzzy candidates are rejected rather than guessed. `compileMatcher` is cached per prompt keyed by a content signature (`getMatcher`), so admin edits to a prompt invalidate the cache automatically. `tests/matcher-cases.csv` + `matcher.test.ts` is the regression set for this — add new typo/non-match cases there rather than inline in the test file.

**Scoring** (`src/lib/scoring.ts`): an answer's points come only from its tier (`TIERS`). `Answer.tier` (admin or import) always wins; otherwise `Answer.rankTier`, stamped once by `stampRankTiers` from the prior's rank in the prompt (15/25/30/20/10%), applies. Equal-prior prompts get none and score as `DEFAULT_TIER`. Live counts feed the reveal stats only.

**Publishing** (`src/lib/schedule.ts`): dives are hand-published from the admin Schedule tab; `diveFor(date)` returns the published dive or undefined, and creates one only when `AUTO_PUBLISH=true`. `publishDive`/`editDive`/`unpublishDive` enforce the lock (no changes once any run exists on that date; no unpublish if a later dive has been played). `Daily.puzzleNumber` is stored: published dives count up in date order, and played ones are never renumbered. `replaceToday` swaps today's dive even after play: same number, `version`+1. Counts, finals and counted-run claims are filed under `editionKey(date, version)` (`types.ts`), so only the newest version shows; unfinished runs on an old version get `dive_replaced`. With `AUTO_PUBLISH` off the next dive is picked by hand: seven blank slots (`src/lib/diveDraft.ts`, saved in the admin's browser), and publishing needs exactly 7. `planPrompts(n)` (auto publish only) is the rotation: approved prompts sorted by `Prompt.position` (unset last, ties by id), dive #N takes 7 in a row from ((N-1)*7) mod count. `src/lib/time.ts` has the Pacific-time day boundary.

**Nightly finalize** (`/api/cron/finalize`, triggered by Vercel Cron per `vercel.json` at 08:05 UTC): freezes each prompt's counts for the day into `FinalCounts` (`finalizeDay` in `game.ts`); it never changes priors. It's safe to call more than once (idempotent — skips prompts that already have a `FinalCounts` row for that date). `getReveal` (used by `/api/daily/[date]/reveal`) calls it defensively before reading, and only ever exposes past days.

**Done screen**: `DoneHome.tsx` shows home once today is finished, from `/api/stats/public` (global counts only, CDN-cached 30s, nulls when hidden) and `/api/stats/me` (your total, today's average from 5 counted runs, whether tomorrow is published).

**Run counter**: `tally` in `game.ts` calls `Store.countFinishedRun` (idempotent per run) once every prompt is resolved; `finalizeDay` closes runs abandoned on their last prompt. Totals are stored counters (`all` and per date), never a scan. `SHOW_RUN_COUNT=false` hides the home page line.

**Anti-cheat surface**: answer lists and correctness never reach the client; prompts are released one at a time and only once the previous slot is resolved (`getRunPrompt` enforces ordering); the server clock plus a fixed grace period (`GRACE_MS`) decides timeouts, not the client's timer; run tokens are HMAC-signed (`runToken`/`verify` in `security.ts`); one *counted* run per player per day is claimed via `claimCountedRun` (cookie-based anonymous player id + hashed IP), with later runs that day treated as uncounted practice; per-IP rate limiting goes through `Store.rateLimit`.

**Admin** (`/admin`, `src/app/api/admin/[...path]/route.ts`): single shared password (`ADMIN_PASSWORD`), session is a signed cookie (`isAdminSession`/`makeAdminSession`), not a user system. Answer edits keep the id (`withEditedAnswer`); deleting one that has ever scored sets `hidden` instead, so anything listing or matching answers must use `activeAnswers` (`types.ts`). Adding an answer (`withNewAnswer` in `content.ts`, used by the Prompts, Review and Reports tabs) can edit the prompt's wording in the same single save. Covers the unmatched-input review queue, player reports (`src/lib/reports.ts`; answer-list edits shared via `src/lib/content.ts`), prompt/answer/alias editing, and hand-set rarity tiers, dive order, and publishing dives. A prompt cannot be approved with fewer than `MIN_ANSWERS_TO_APPROVE` answers (5 if `completeSet`; use `minAnswersFor`) (`src/lib/approval.ts`, env `MIN_ANSWERS`, default 17 from the PRD; enforced server-side). API errors are codes; admin turns them into sentences with `src/lib/errorMessages.ts`, so a new `GameError` code needs an entry there.

**Content**: `src/content/prompts.json` (loaded by `prompts.ts`) is what an empty store starts with; after that, admin edits live in the store. Tests use the older set in `tests/fixtures/prompts.ts`, swapped in by `vitest.config.ts`, except `content.test.ts`, which checks the real file. See `content/SOURCES.md` for sourcing rules before adding or editing prompts/answers.

## Key defaults baked into the code (see README for the full list)

- Daily reset at midnight Pacific for all players; dives are published by hand unless `AUTO_PUBLISH=true`.
- Points come from the answer's tier, never from how many players gave it.
- Tier colors avoid blue/gold (UCLA brand rule) — see `TIERS` in `scoring.ts` and the footer disclaimer in `layout.tsx`.
