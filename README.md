# Bruin Dive (MVP)

A free daily browser trivia game for UCLA students: 7 campus prompts a day, 25 seconds each,
and the rarer your correct answer, the more it scores. Built from the "UCLA rare-answer trivia game PRD"
(Dec 18, 2026). Working title from the PRD; fan-made, not affiliated with UCLA.

## Run it locally

Needs Node 20+ (tested on Node 22).

```bash
npm install
cp .env.example .env.local      # then set ADMIN_PASSWORD and RUN_SECRET
npm run dev                     # http://localhost:3000
npm test                        # matcher test set + scoring + game flow (Vitest)
npm run build && npm start      # production build
```

- Game: `/`  · How to play: `/how-to-play` · Results: `/results/YYYY-MM-DD` · Admin: `/admin`
- Data is saved to `data/db.json` (set `WD_STORE=memory` to keep nothing). Delete the file to reset.

## What's built (PRD MVP scope)

| PRD feature | Where |
|---|---|
| Daily dive: 7 prompts, 3 s preview, 25 s answer, first valid answer locks, timeout = 0, max 700 | `src/lib/game.ts`, `src/components/GameShell.tsx`, `src/store/game.ts` (Zustand state machine: idle → preview → answering → feedback → done) |
| Server-side matching: normalize, per-prompt filler stripping with collision check, exact alias map, strict Damerau-Levenshtein (≤4 chars none, 5–8 one edit, 9+ two), inputs under 2 chars rejected, no prefix matching, short codes exact-only | `src/lib/matcher.ts`, `src/lib/normalize.ts`, `src/lib/damerau.ts` |
| Matcher test set (CSV of typos that must pass and made-up words that must fail) | `tests/matcher-cases.csv`, `tests/matcher.test.ts` |
| Rarity scoring: each answer's tier is set by hand in admin; Legendary 100, Epic 85, Rare 60, Uncommon 30, Common 10; unset answers get a bucket from their prior's rank in the prompt (top 15% Common, next 25% Uncommon, 30% Rare, 20% Epic, last 10% Legendary). If all priors are equal they show "needs a tier" and score as Uncommon. Live counts only feed the reveal stats | `src/lib/scoring.ts` |
| No reuse of an answer within a run | `game.ts` (`usedKeys`) |
| Anti-cheat: answer lists never sent to the browser, prompts released one at a time, server clock with 1.5 s grace, signed run token, one counted run per player per day (cookie id + hashed IP stored), rate limits (30 answers/min per IP) | `game.ts`, `src/lib/http.ts`, `src/lib/security.ts` |
| Results screen + share text (`Bruin Dive #1 · 540/700` + 7 tier squares + link), Web Share API with clipboard fallback | `ResultsSummary.tsx`, `ShareButton.tsx`, `src/lib/share.ts` |
| Anonymous play with local streaks, resume after refresh | `src/store/game.ts` (local storage) |
| Yesterday's reveal (top and rarest answers, only after the day ends) | `/api/daily/[date]/reveal`, `RevealPanel.tsx` |
| Nightly job: freeze the counts of a published dive for the reveal (publishes today's only with `AUTO_PUBLISH=true`) | `/api/cron/finalize`, `vercel.json` (08:05 UTC) |
| Player reports of missed answers, reviewed in the admin Reports tab | `src/lib/reports.ts`, `ReportMissed.tsx` |
| Admin panel (password, owner only): review queue with one-click "add alias" / "new answer", prompts (approve/retire, edit source note, add answers and aliases), hand-set rarity tiers, dive order (up/down), hand publishing of dives (next-dive draft, publish, edit or unpublish until played), paste or upload import as draft (prompt, category, an optional source note line and links line, then `canonical,aliases,tier` lines, with a preview and line-numbered checks) | `/admin`, `src/app/api/admin/[...path]/route.ts` |
| Brand rules: own name, navy, ivory and muted gold theme, tier colours without blue/gold, `BD` monogram, no logos or marks; background photo `public/campus.webp`, credit from `public/campus-credit.txt`, "not affiliated" footer | `src/app/layout.tsx`, `globals.css` |

### API (matches the PRD endpoint table)

- `POST /api/run/start` → run id, signed token, puzzle number
- `GET /api/run/{runId}/prompt/{i}` (header `x-run-token`) → prompt text + server deadline
- `POST /api/run/{runId}/answer` `{ index, text }` → valid, answer, tier, points
- `POST /api/run/{runId}/finish` → total, per-prompt tiers, rarest answers so far, share text
- `GET|POST /api/run/{runId}/report` → missed-answer form data / send a report (finished runs only, 10 a minute per player)
- `GET /api/run/{runId}` → progress (used to resume after a refresh)
- `GET /api/daily/{date}/reveal` → final top/rarest answers (past days only)
- `GET|POST|PATCH|PUT /api/admin/*` → admin (cookie session)

## Defaults I picked where the PRD left it open

- **Daily reset:** midnight Pacific for everyone (`America/Los_Angeles`). Dive numbers count published dives in order, stored on each dive, so a skipped day leaves no gap.
- **Publishing (beta):** by hand. Nothing creates a dive unless `AUTO_PUBLISH=true`; a day without one says so on the home page. "Publish for today" replaces today's dive even after people have played it: same number, new version, and everyone can play it.
- **Points:** come from the answer's tier only, so they don't depend on who else has played.
- **Dive order:** the draft (or, with `AUTO_PUBLISH=true`, the automatic) dive #N takes 7 approved prompts in a row from the admin's order, starting at ((N-1)×7) mod the number approved and wrapping.
- **Tie rule for fuzzy matches:** accept a single candidate, or a clear winner by edit distance; reject when two answers are equally close (PRD: "If two answers are equally close, reject").
- **Extra matcher guards:** an input that only adds or drops whole words isn't treated as a typo ("Michigan Tech" doesn't match "Michigan"); a filler-stripped key that is the start of another answer's name isn't added ("Bruin" alone doesn't mean Bruin Plaza). ALL-CAPS codes (COM SCI, STATS) are exact-match only.
- **Counted run:** claimed when a player presses Start; later runs that day are practice and don't touch counts.
- **Tier colours / squares:** Legendary 🟪, Epic 🟥, Rare 🟧, Uncommon 🟩, Common 🟦, timeout ⬛.
- **Approval rule:** the admin can't approve a prompt with fewer than 17 answers. Set `MIN_ANSWERS` to change the number. A prompt ticked "Complete set" (every valid answer is listed) needs only 5.

## Storage and the production stack

Storage sits behind the `Store` interface (`src/lib/store/types.ts`), with two implementations.

- **Local:** `LocalStore` keeps everything in memory and saves it to `data/db.json`.
- **Production:** when `DATABASE_URL` or `POSTGRES_URL` is set, `PgStore` keeps everything in
  Postgres (Neon), in tables prefixed `wd_`. It creates the tables on first use and seeds prompts
  from `src/content/prompts.ts` only if there are none. Prompts in your local `data/db.json` are not
  copied over; add them through Admin, Import.

On Vercel, add Neon under the project's Storage tab. Without a database, a deployment keeps data in
memory only and loses it between requests.

## Not done yet (from the PRD)

- `waitUntil` writes after the response
- Vercel BotID on run start and answer submit; spike check (down-weighting one IP range) in the nightly finalize
- Email alert when the next 14 days can't be filled (the cron reports `enoughFor7PerDay` but sends nothing)
- Content: 150–200 reviewed prompts with official-source lists, seed survey for priors and aliases (see `content/SOURCES.md`); the Python pipeline
- Analytics events (run_start, prompt_view, answer_submit, run_finish, share_click, reveal_view) via Vercel Analytics / PostHog
- Playwright test of the game flow; Motion animations (CSS animations are used for now); shadcn/ui
- v1 items: UCLA Google sign-in, group leaderboards, themed packs, archive, rivalry week
