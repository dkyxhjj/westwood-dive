# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Bruin Dive: a free browser trivia game (UCLA campus trivia, "rarer answer scores more"). Next.js 16 App Router + React 19 + Zustand + Tailwind 4. Built from a PRD (see README.md for the full feature-to-code map) — read the README before making product decisions, it documents every default the PRD left open (tie rules, matcher guardrails, etc.).

## Commands

```bash
npm install
cp .env.example .env.local      # set ADMIN_PASSWORD and RUN_SECRET before running
npm run dev                     # http://localhost:3000
npm test                        # vitest run (matcher + scoring + game flow)
npm run check:prompts           # matching check on every approved prompt (--all for everything)
npm run build && npm start      # production build
npm run typecheck                # tsc --noEmit
npm run db:migrate -- down <id>  # undo a Postgres migration (src/lib/store/migrations.ts)
```

Run a single test file: `npx vitest run tests/matcher.test.ts`. Run a single test by name: `npx vitest run -t "name substring"`. Vitest runs with `WD_STORE=memory` (set in `vitest.config.ts`), so tests never touch `data/db.json`.

There is no lint script configured.

## Architecture

**Request flow is server-authoritative.** All game logic lives in `src/lib/game.ts`, which is the only module API routes call into. Routes under `src/app/api/run/**` are thin wrappers that authenticate (`authorizeRun` in `src/lib/http.ts`, checks the `x-run-token` header against an HMAC signed in `security.ts`) and call into `game.ts`. The client (`src/store/game.ts`, a Zustand store) never sees answer lists or correctness logic — it only drives a UI state machine (`idle → loading → preview → answering → feedback → done`) off server responses and a server-clock offset it computes per prompt load.

**Between prompts** the client waits on the result card for Next; `getRunPrompt` starts a prompt's clock (`ANSWER_MS`) when asked, so never prefetch it. Resuming between prompts goes back to the last card for the same reason. The run is finished the moment its last prompt is scored or times out (`settle` in `game.ts`; the client records result and streak then); "See results" only shows it, and the saved run's `lastCard` flag brings that card back after a reload.

**Storage is behind one interface.** `src/lib/store/types.ts` defines `Store` (content, schedule, runs, live counts, submissions, reports, rate limiting). `getStore()` in `src/lib/store/index.ts` uses `PgStore` (`postgres.ts`, Neon, `wd_` tables created on first use, seeded from `src/content/prompts.ts` only when `wd_prompts` is empty) whenever `DATABASE_URL` or `POSTGRES_URL` is set, and otherwise `LocalStore` (`local.ts`: memory plus a JSON dump to `data/db.json`, or pure memory with `WD_STORE=memory` or on Vercel without a database). Postgres keeps each record whole in a `data` jsonb column, so new fields need no migration. `tests/postgres.test.ts` runs both stores through the same cases with PGlite; add a case there when `Store` changes. One instance is cached on `globalThis` per process (a hot reload replaces a cached instance that lacks a new method; restart `npm run dev` after other `Store` changes); `resetStore()` is test-only.

**Answer matching** (`src/lib/matcher.ts`, `normalize.ts`, `damerau.ts`) is a pipeline: normalize → strip per-prompt filler words (only if unambiguous) → exact match against a compiled alias map → fuzzy match via length-scaled Damerau-Levenshtein (0 edits ≤4 chars, 1 edit 5–8, 2 edits 9+). Guardrails: inputs <2 chars rejected, no prefix matching, short/abbreviation aliases (<5 chars) are exact-only, and ties between two equally-close fuzzy candidates are rejected rather than guessed. `compileMatcher` is cached per prompt keyed by a content signature (`getMatcher`), so admin edits to a prompt invalidate the cache automatically. `tests/matcher-cases.csv` + `matcher.test.ts` is the regression set for this — add new typo/non-match cases there rather than inline in the test file.

**Did you mean**: only the answer's own name (an `exact` match without `alias`) is ever scored. An alias, fuzzy or tied match returns `status: "suggest"`; picking one only fills the input, and submitting it is an ordinary answer. What was typed is saved as a turned-down submission either way (Review lists what was submitted afterwards). So every answer's canonical name must match itself exactly (`content.test.ts` checks), and anything asking "is this on the list?" must require `matchedBy === "exact"` (aliases included).

**Matching check** (`src/lib/promptCheck.ts`): generated inputs, other prompts' answers as decoys and the admin's saved guesses, run through the matcher. Used by `npm run check:prompts` (`checkCli.ts`, read-only), the Prompts tab and the draft dive. Problems fail; warnings don't. Generated typos only go where the matcher forgives them (5+ letters, not an abbreviation). The Prompts tab also has a live "Try a guess" (`previewGuess`, run in the browser) and "real misses" (`promptMisses` in `stats.ts`, counted runs).

**Scoring** (`src/lib/scoring.ts`): an answer's points come only from its tier (`TIERS`). `Answer.tier` (admin or import) always wins; otherwise `Answer.rankTier`, stamped once by `stampRankTiers` from the prior's rank in the prompt (15/25/30/20/10%), applies. Equal-prior prompts get none and score as `DEFAULT_TIER`. Live counts feed the reveal stats only.

**Tier themes** (`src/lib/tierThemes.ts`): each preset (Report Card, the default, and Classic) sets tier labels, colours, share text and which badge and results components (`src/components/theme/parts.tsx`) players get. Internal tier names and points (`scoring.ts`) never change. The admin's choice is the `tierTheme` setting in the store, read per request in the root layout (`activeTheme.ts`), so every page is dynamic. Share text is rebuilt on the device (`shareOf`) so saved results follow the current preset. The admin keeps internal names and Classic colours, with the preset's label beside them. The Report Card results screen (`reportCard` in `parts.tsx`, `reportCard.css`) is cream and navy with Bricolage Grotesque (`font-grade`) for title, grades and score, and hand-drawn badges (`wobblePath` in `GradeBadge.tsx`, also used by the share image), each grade in its own colour (presets in `tierThemes.ts`). It is `bare`: no full-dive pill, rank line or average bar, only the overall grade (fixed ranges out of 700 in `OVERALL_FLOORS`, `src/lib/reportCard.ts`; also in the share text) and "Avg tonight". Under Report Card the finished page (`DoneHome`, class `rc-page`) also lists Your answers and the rating, all in cream. The mascot (`theme/Mascot.tsx`) is on the card, the header and the home card: `/mascot/<great|ok|rough>.png` by overall grade, falling back to `/mascot/mascot.png`.

**Publishing** (`src/lib/schedule.ts`): no dive depends on the clock. The current dive (`currentDive` in `game.ts`) is the highest number and stays live until the admin publishes another; nothing runs on a timer, and only a dive the admin scheduled publishes later. The next dive is picked by hand: seven blank slots (`src/lib/diveDraft.ts`, saved in the admin's browser). `publishNewDive` creates the next number and closes the one before; `replaceCurrentDive` keeps the number and bumps `version`. Both take the number the admin confirmed (`dive_changed` if stale). `Daily.date` / `Run.date` is the dive's id: a date for dives published under the old daily system, `dive-N` after that. Counts, finals and counted-run claims are filed under `editionKey(id, version)`, so only the newest version shows; unfinished runs on an old version get `dive_replaced`. `Prompt.position` only orders lists. Streaks follow dive numbers (`nextStreak` in `src/store/game.ts`).

**Scheduled dive** (`goLive` in `game.ts`): at most one, holding the next number. No cron: `publishedDives`/`currentDive` and every admin load publish it once its time passes, through `Store.publishScheduled`, one atomic step. While it waits, hand publishing a different dive is refused and its prompts can't be unapproved. Admin enters and reads times in Pacific (`time.ts`); storage is UTC.

**Reveal**: `publishNewDive` calls `finalizeDive`, which freezes the previous dive's counts into `FinalCounts` (never changes priors). `getReveal` takes a dive number or id and refuses the current dive.

**All answers** (`allAnswers`, `/api/answers`, `AllAnswers.tsx`): the one place a player gets a whole answer list. Closed dives: anyone. The live dive (and a closed prompt it reuses): only with a finished run by the player cookie and no unfinished counted run. Keep that check on the server.

**Done screen**: `DoneHome.tsx` shows home once the current dive is finished, from `/api/stats/public` (global counts only, CDN-cached 30s, nulls when hidden) and `/api/stats/me` (your total, this dive's average from 5 counted runs).

**Run counter**: `startRun` calls `Store.countRun` (idempotent per run), so quit and abandoned runs are in it and it equals counted plus practice. Totals are stored counters (`all` and per dive id), never a scan. `SHOW_RUN_COUNT=false` hides the home page line.

**Ratings** (`src/lib/ratings.ts`, `RateDive.tsx`): one 1-5 per player per dive number (older ones, saved out of 10 without `scale`, are read through `fivePoint`), on the results of a finished run until the next dive is published. Comments are sent only to admin (Stats tab and CSV), never back to the player.

**Leaving and finishing**: a run is finished, quit (`quitAt`, the Quit button), abandoned (no request for `IDLE_MS`; `lastSeenAt` is set by `liveRun`) or in progress (`runStatus`). A prompt left open is never turned into a timeout behind the player's back, including the last one. Only a finished counted run bumps the streak (`src/store/game.ts`; `playerHistory` does the same).

**Admin stats** (`src/lib/stats.ts`, `/api/admin/stats/*`, `StatsTab.tsx`): admin only. Players appear only as `playerTag` (6 hex of MD5, also computed in SQL); never send a player id, cookie or IP hash. Dive totals are grouped inside the store (`diveRunGroups`, `diveSlotGroups`) so a dive's runs aren't all loaded; `runState.ts` defines finished/quit/abandoned/miss/timeout and `postgres.ts` repeats those rules in SQL, so change both together.

**Anti-cheat surface**: answer lists and correctness never reach a player still playing (see All answers); prompts are released one at a time and only once the previous slot is resolved (`getRunPrompt` enforces ordering); the server clock plus a fixed grace period (`GRACE_MS`) decides timeouts, not the client's timer; run tokens are HMAC-signed (`runToken`/`verify` in `security.ts`); one *counted* run per player per dive is claimed via `claimCountedRun`, keyed on the anonymous player id in the cookie only, with later runs on it treated as uncounted practice. The hashed IP is stored on each run but not checked, so clearing cookies gives another counted run (accepted: an IP cap would hit players sharing campus Wi-Fi). Anything that changes a prompt’s state saves through `Store.saveRunIf`, so requests sent together cannot both be accepted. Per-IP rate limiting goes through `Store.rateLimit` (sliding window).

**Admin** (`/admin`, `src/app/api/admin/[...path]/route.ts`): single shared password (`ADMIN_PASSWORD`), session is a signed cookie (`isAdminSession`/`makeAdminSession`, checked by `hasAdminSession` in `http.ts`), not a user system. Logging out or changing the password ends every admin session. Answer edits keep the id (`withEditedAnswer`); deleting one that has ever scored sets `hidden` instead, so anything listing or matching answers must use `activeAnswers` (`types.ts`). Adding an answer (`withNewAnswer` in `content.ts`, used by the Prompts, Review and Reports tabs) can edit the prompt's wording in the same single save. Covers the review queue (`src/lib/review.ts`: built from rejected submissions on each read, so archived/filtered/matched are derived; only dismissals and restores are stored, as `ReviewMark`s), player reports (`src/lib/reports.ts`; answer-list edits shared via `src/lib/content.ts`), prompt/answer/alias editing, and hand-set rarity tiers, prompt order, and publishing dives. A prompt cannot be approved with fewer than `MIN_ANSWERS_TO_APPROVE` answers (5 if `completeSet`; use `minAnswersFor`) (`src/lib/approval.ts`, env `MIN_ANSWERS`, default 17 from the PRD; enforced server-side). API errors are codes; admin turns them into sentences with `src/lib/errorMessages.ts`, so a new `GameError` code needs an entry there.

**Deleting prompts** (Prompts tab, `DELETE /api/admin/prompts/{id}`, `removePrompt` in `schedule.ts`): `Store.removePrompt` checks usage and acts in one step (one SQL statement in `postgres.ts`). Never in a published dive or any run (replaced versions count): deleted for good (`LocalStore` keeps a tombstone so a deleted seed prompt stays gone). Used before: `archivedAt` is set and the record stays, so runs, reveals and stats read it as before. In the live (highest-numbered) or scheduled dive: refused with `prompt_in_live_dive:N` / `prompt_in_scheduled_dive:N`. Archived prompts are left out of the Prompts list (unless Show archived), the dive builder and `checkPrompts` (`pickable`); `POST .../restore` clears it. Anything that picks prompts for a dive must use `pickable`. Postgres schema changes go in `src/lib/store/migrations.ts` with a `down`; `up` runs on every start, `npm run db:migrate -- down <id>` undoes one. `archived_at` is a generated column read from the record, so dropping it loses nothing.

**Content**: `src/content/prompts.json` (loaded by `prompts.ts`) is what an empty store starts with; after that, admin edits live in the store. Tests use the older set in `tests/fixtures/prompts.ts`, swapped in by `vitest.config.ts`, except `content.test.ts`, which checks the real file. See `content/SOURCES.md` for sourcing rules before adding or editing prompts/answers.

## Key defaults baked into the code (see README for the full list)

- A dive stays live until the next is published by hand. One counted run per player per dive.
- Points come from the answer's tier, never from how many players gave it.
- Pool theme colours, border and shadow are variables in `src/app/theme.css`, used by player and admin screens; admin-only rules are in `src/app/admin/admin.css`.
- Classic's tier colors avoid blue/gold (UCLA brand rule) — see the presets in `tierThemes.ts` and the footer disclaimer in `layout.tsx`. Report Card's A (#2774AE) uses UCLA blue on purpose, at the owner's request; A+ is pink (#FF5FAE) so it stands apart from C's yellow.
