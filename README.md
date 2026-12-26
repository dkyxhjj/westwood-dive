# Bruin Dive (MVP)

A free browser trivia game for UCLA students: 7 campus prompts a dive, 30 seconds each,
and the rarer your correct answer, the more it scores. Built from the "UCLA rare-answer trivia game PRD"
(Dec 18, 2026). Working title from the PRD; fan-made, not affiliated with UCLA.

## Run it locally

Needs Node 20+ (tested on Node 22).

```bash
npm install
cp .env.example .env.local      # then set ADMIN_PASSWORD and RUN_SECRET
npm run dev                     # http://localhost:3000
npm test                        # matcher test set + scoring + game flow (Vitest)
npm run typecheck               # tsc --noEmit
npm run check:prompts           # matching check on every approved prompt (--all for everything)
npm run build && npm start      # production build
```

- Game: `/`  · How to play: `/how-to-play` · Results: `/results/{dive number}` · Admin: `/admin`
- Data is saved to `data/db.json` (set `WD_STORE=memory` to keep nothing). Delete the file to reset.

## What's built (PRD MVP scope)

| PRD feature | Where |
|---|---|
| A dive: 7 prompts, 30 s each (`ANSWER_MS`), Next button between prompts, first valid answer locks, timeout = 0, max 700 | `src/lib/game.ts`, `src/components/GameShell.tsx`, `src/store/game.ts` (Zustand state machine: idle → loading → answering → feedback → done) |
| Server-side matching: normalize, per-prompt filler stripping with collision check, exact alias map, strict Damerau-Levenshtein (≤4 chars none, 5–8 one edit, 9+ two), inputs under 2 chars rejected, no prefix matching, short codes exact-only | `src/lib/matcher.ts`, `src/lib/normalize.ts`, `src/lib/damerau.ts` |
| Matcher test set (CSV of typos that must pass and made-up words that must fail) | `tests/matcher-cases.csv`, `tests/matcher.test.ts` |
| Rarity scoring: each answer's tier is set by hand in admin; Legendary 100, Epic 85, Rare 60, Uncommon 30, Common 10; unset answers get a bucket from their prior's rank in the prompt (top 15% Common, next 25% Uncommon, 30% Rare, 20% Epic, last 10% Legendary). If all priors are equal they show "needs a tier" and score as Uncommon. Live counts only feed the reveal stats | `src/lib/scoring.ts` |
| No reuse of an answer within a run | `game.ts` (`usedKeys`) |
| Anti-cheat: answer lists never reach a player still playing, prompts released one at a time, server clock with 1.5 s grace, signed run token, one counted run per player per dive (by the anonymous player cookie), rate limits per player cookie (10 run starts and 30 answers a minute) with a much higher per-IP backstop, and 5 admin sign-ins a minute per IP | `game.ts`, `src/lib/http.ts`, `src/lib/limits.ts`, `src/lib/security.ts` |
| Results screen + share text (worded by the tier theme), Web Share API with clipboard fallback | `ResultsSummary.tsx`, `ShareButton.tsx`, `src/lib/tierThemes.ts` |
| Anonymous play with local streaks, resume after refresh | `src/store/game.ts` (local storage) |
| Last dive's reveal (top and rarest answers), open once the next dive is published | `/api/daily/[date]/reveal`, `RevealPanel.tsx` |
| A dive's counts are frozen for its reveal when the next one is published | `finalizeDive` in `src/lib/game.ts` |
| Rare-answer line on the graded card (counted runs, from 20 accepted answers on the prompt): "You're the first to say Anaheim!", "Only 1 other person said Anaheim" or "Only 3 others said Anaheim" (the player's own answer not counted) at 5% or less; nothing for a common answer, never in the share text, no effect on points | `src/lib/rareLine.ts`, `accept` in `src/lib/game.ts` |
| "Beat my score" links: a counted run's share text says "Beat my N:" over a link with `beat=DIVE-SCORE` (referral code kept); a friend opening it while that dive is current sees "A friend scored N on this dive. Can you beat it?" above Start, and how they did against it under their total once their counted run is done. Kept on the device only, never on the server | `src/lib/beat.ts`, `shareOf` in `ResultsSummary.tsx`, `useBeat` in `GameShell.tsx` |
| Coming back: on the finished page, one box with the next-dive countdown, "Play Dive #N to make it a K-dive streak" (not shown with no streak; "an 8-dive streak"), "Your best is N" when the best beats the streak, and a "Remind me" button (Apple/Outlook or Google; under Classic, under Share result) that adds "New Bruin Dive", 9 PM Pacific nightly for 14 nights, to the player's own calendar (`.ics` for iPhone/desktop, Google Calendar for Android and as a second choice). Admin switch, off by default | `Tomorrow.tsx`, `ComeBack` in `DoneHome.tsx` (Classic), `src/lib/reminder.ts`, `/api/reminder`, `RemindersToggle.tsx` (admin Settings tab) |
| The roast (Report Card, counted runs, admin "Roasts" switch, off by default): at the foot of the finished report card the bear says one line about the worst answer (60 fixed lines, picked by rule: all A, mostly F, mostly D, any D, a typed miss, a blank, worst C, worst B; no repeats per group; the same roast on reload), and the page's one Share opens into "Share roast", a 1080 x 1350 picture drawn in the browser with the answer hidden behind a bar (or opens it to save where files can't be shared), and "Share score", the usual text. Share taps (result and roast) are counted per dive and shown in Stats | `src/lib/roast.ts`, `src/components/theme/Roast.tsx`, `drawRoast.ts`, `src/lib/roastPicture.ts`, `src/lib/shares.ts`, `/api/stats/share` |
| Player reports of missed answers (another name for an existing answer, or a new one), reviewed in the admin Reports tab, where requests for the same new answer are grouped | `src/lib/reports.ts`, `ReportMissed.tsx` |
| Admin panel (password, owner only): review queue (grouped, current dive, one-offs and junk hidden, older dives archived, reversible dismissals) with one-click "add alias" / "new answer", prompts (approve/retire, edit source note, add answers and aliases), hand-set rarity tiers, dive order (up/down), a dive queue (next-dive draft, Add to queue: each queued dive goes live at 9 PM Pacific on the following nights; reorder, edit, remove, or publish the first now; Replace current dive), paste or upload import as draft (prompt, category, an optional source note line and links line, then `canonical,aliases,tier` lines, with a preview and line-numbered checks); an import whose wording matches a prompt, or one picked in the preview, overwrites that prompt's list in place (same id, so a queued dive keeps it), with a list of what changes, a "keep answers and aliases that aren't in this file" box, and a "Download current list" file to undo it; refused for the live dive, archived prompts and anything changed since the preview | `/admin`, `src/app/api/admin/[...path]/route.ts` |
| Admin Stats tab, drawn as a dive: a dive picker; the descent (counted runs in the sky, one water band per prompt narrowing with the runs that reached it, a card per prompt with percent right, top answer and "N left here" / Toughest / Easiest pills, opening to picks and rejected inputs; finished share on the seabed); where finished runs landed by grade (bubbles, median marked); total plays per dive for the latest 8; answers by report-card grade (A+ to F, misses and time-outs as one F); ratings and comments; a "See every run" link to Players. Admin Players tab, right after Stats: the same dive picker (one pick for both tabs), every run (players shown as a short hash) with run details, player history and a CSV export, and referrals | `src/lib/stats.ts`, `StatsTab.tsx`, `PlayersTab.tsx`, `src/app/admin/stats/` |
| Tier themes: Report Card (default) or Classic, chosen in the admin | `src/lib/tierThemes.ts`, `src/components/theme/` |
| The dive (Report Card): the bear sinks one foot per point, so its depth is always the run's score; the answer card shows each answer's dive and the results show the whole run, "You dove 210 ft" | `src/lib/dive.ts`, `src/components/tiers/DiveScene.tsx`, `DiveProfile.tsx`, `sea.css` |
| Admin search over prompts, and over a prompt's answers and aliases | `src/lib/adminSearch.ts`, `SearchBar.tsx` |
| Test matching: try a guess as you type, saved test lines, a report with add and remove alias buttons and the number of passed tests, and real misses from counted runs | `MatchTest.tsx`, `MatchReport.tsx`, `src/lib/promptCheck.ts` |
| Christmas look (Settings tab switch, off by default): pine page, falling snow, string lights, a Santa hat on the bear, snow on the cards, a candy cane edge on the question sheet and a red Start, over the current theme; looks only, admin pages unchanged, no deploy to turn on or off | `src/app/christmas.css`, `src/lib/christmasSetting.ts`, `ChristmasToggle.tsx` |
| Test this dive (Schedule tab, the draft or a queued dive being edited, any filled slots): type guesses like a player, one prompt at a time, and see what each does (counts with its grade and feet, asks "Did you mean", or doesn't count), the same as a run would; Fix saves a guess as an alias or a new graded answer on the spot. Also the D answers, a quick list check (another prompt's answer that scores here, a name under two answers, a saved guess that no longer works, an answer on two prompts; each can be called fine), and what players typed before that still gets nothing. All in the browser in a fraction of a second; nothing is a play. Queueing, replacing and publishing never wait for it | `DiveTest.tsx`, `src/lib/diveTest.ts`, `src/lib/quickCheck.ts` |
| Finishing: prompt and score header, Quit button, Full dive badge, "better than X%" from 10 counted runs; admin drop-off chart | `GameShell.tsx`, `runRank` in `src/lib/game.ts`, `src/lib/runState.ts` |
| Brand rules: own name, pool-blue theme (colours in `theme.css`), `BD` monogram, no logos or marks, "not affiliated" footer; optional photo credit from `CAMPUS_CREDIT` | `src/app/layout.tsx`, `theme.css`, `globals.css` |

### API (matches the PRD endpoint table)

- `POST /api/run/start` → run id, signed token, puzzle number
- `GET /api/run/{runId}/prompt/{i}` (header `x-run-token`) → prompt text + server deadline
- `POST /api/run/{runId}/answer` `{ index, text }` → valid, answer, tier, points; with `typed` when it counted as an alias or typo; or `status: "suggest"` with "did you mean" options; `final: true` (sent by the browser at 0 with what is in the box) closes the prompt instead: an answer, with `typed` when it was corrected, or `time_up`
- `POST /api/run/{runId}/finish` → total, per-prompt tiers, rarest answers so far, share text
- `GET|POST /api/run/{runId}/report` → missed-answer form data / send a report (finished runs only, 10 a minute per player)
- `GET /api/run/{runId}` → progress (used to resume after a refresh)
- `POST /api/run/{runId}/quit`, `GET /api/run/{runId}/details`, `GET /api/run/{runId}/rank`, `GET|POST /api/run/{runId}/rating`
- `GET /api/daily/today` → the current dive
- `GET /api/answers?dive=N&prompt=i` → every accepted answer (see "All answers" below)
- `GET /api/stats/public`, `GET /api/stats/me` → counts for the finished screen
- `GET /api/daily/{dive}/reveal` → final top/rarest answers (closed dives only)
- `GET|POST|PATCH|PUT /api/admin/*` → admin (cookie session)

## Defaults I picked where the PRD left it open

- **No daily reset:** the newest dive stays live until the next one is published. Only queued dives go up on their own, at 9 PM Pacific; nothing else about the time of day creates, ends or swaps a dive.
- **Publishing:** dives are built by hand from seven blank slots and added to a queue. The first queued dive goes live at the next 9:00 PM Pacific, the next one the night after, and so on; each makes the next number current, closes the previous one and reveals its answers. With nothing queued the live dive stays. "Publish now" puts the first queued dive up at once (the rest keep their nights); removing or reordering closes gaps by refilling the same nights in order. "Replace current dive" keeps the number and bumps the version, so everyone can play it again. One counted run per player per dive; a streak is consecutive dives whose counted run was finished.
- **Points:** come from the answer's tier only, so they don't depend on who else has played.
- **Nicknames and clear typos count at once; "Did you mean" is for the unsure ones:** an answer's own name, any listed alias, and a clear-winner typo of one slip (6 or more letters, same first letter, and a last word that is a word of the name, or else (`lastWordCounts`) not 1 or 2 letters, a digit or a Roman numeral, and 3 letters only when the name's last word has 4 or more: "Boelter Hal" counts, "Engineering V" or "Engineering 5" never becomes "Engineering IV") count the moment they are submitted (`countsAtOnce` in `matcher.ts`); anything but the own name comes back with `typed`, and the card says what it counted as. Except a narrower alias (`isNarrower`): one that has every word of the answer's own name plus a word that adds meaning ("Diddy Riese Cookie" under Cookie), plurals read as the same word; small words, words for a kind of place or thing ("hall", "cafe", "fee"), the prompt's own words and fillers, single letters and anything with a digit add none. A guess that hits one, exactly or through a typo, gets a one-answer "Did you mean Cookie?" first; at time's up it still counts as that answer. The answer's own name always counts as before. Bigger typos and ties get a "Did you mean" list of up to 3 answers, closest first. Only when nothing else matched, a weak match (`weakMatch`) offers one answer if exactly one fits: two neighbours swapped in 3 to 5 letters, one missing or extra final "s", one more edit (2 for 7 to 11 letters, 3 for 12+, same first letter), or two or more typed words that are whole words of one name making up half its letters, or that contain every word of a name that is half of what was typed. A single word never gets a weak match. Tapping an offer submits it; Enter takes a lone offer only after 500 ms (`PICK_ENTER_MS`) and does nothing with several. This replaces the PRD's rule of rejecting two equally close answers.
- **Sound:** made in the browser (`src/lib/sound.ts`, Web Audio, no files): Start, the dive (deeper sounds lower; only the landing in Classic or with reduced motion; none on a card brought back by a reload), a wrong guess, "Did you mean", a heartbeat for the last 5 seconds, Next, and the results chord. On by default; the speaker in the header (and beside Quit while the phone keyboard is up) turns it off, remembered on the device (`wd_sound`).
- **What's in the box at 0 is submitted:** when the timer runs out the box locks and its text goes to the server once (`closeAtTimeUp` in `game.ts`). Its own name, an alias or a typo the matcher accepts counts as that answer; so does the only answer "Did you mean" would offer. Several offers, none or an empty box: time's up. It uses the usual 1.5 s grace (`GRACE_MS`), retries once inside it, and never replaces an answer already accepted. A corrected answer's card says “santa monca” counted as Santa Monica State Beach (`countedAs.ts`; only in the reply, like the rare line).
- **Beta label and sharing:** a BETA pill and a dismissible home banner, both off with `NEXT_PUBLIC_BETA=false`. Icons are `src/app/icon.*` and `apple-icon.png`; the share image is `opengraph-image.tsx`, with links built from `NEXT_PUBLIC_SITE_URL`.
- **All answers:** results list every accepted answer per prompt (points, then name; aliases not shown; the player's own marked, across their runs on that dive). The live dive's lists need a finished run; `/api/answers`.
- **Extra matcher guards:** an input that only adds or drops whole words isn't treated as a typo ("Michigan Tech" doesn't match "Michigan"); a filler-stripped key that is the start of another answer's name isn't added ("Bruin" alone doesn't mean Bruin Plaza). ALL-CAPS codes (COM SCI, STATS) are exact-match only.
- **Counted run:** claimed when a player presses Start; later runs on that dive are practice and don't touch counts. The check is the player cookie only, so clearing cookies gives another.
- **Internal tier names** (Common to Legendary) and their points never change with the theme, so stored runs and answer lists stay the same. The admin shows these names with the theme's label beside them.

## Tier themes

The admin's **Tier theme** switch picks what every player sees, from their next page load, with no redeploy. The choice is saved in the store.

| Internal tier | Points | Report Card (default) | Classic |
|---|---|---|---|
| Common | 10 | D, orange | Common 🟦 |
| Uncommon | 30 | C, yellow | Uncommon 🟩 |
| Rare | 60 | B, light green | Rare 🟧 |
| Epic | 85 | A, green | Epic 🟥 |
| Legendary | 100 | A+, gold with a sparkle | Legendary 🟪 |
| Missed | 0 | F, red 🟥 | ⬛ |

Report Card shows the finished screen as a report card and shares one grade per line. Classic shows seven tier squares.

### The dive (Report Card only)

The bear starts on a diving board, and each right answer sinks it one foot per point from where it already was: 10 points and then 10 more is 20 ft. Its depth is always the run's score, worked out from the points the run already has (nothing extra is stored), and the sea floor is the most the run can score (700 ft for seven prompts). A miss adds nothing: at 0 ft the bear belly flops and is back on the board for the next prompt; under water it stays where it is and shakes. Practice runs dive the same way.

- **Answer card** (`DiveScene.tsx`, styles in `sea.css`): the bear on the left, and a slip on the right with the answer, its grade badge, the total depth ("20 ft") and "+10 pts". The name shows at once, the depth counts up while the bear sinks, and the badge and points show when it lands. Only the slice of sea that answer passes through is drawn. The sinking times are one table, `SINK_SECONDS` in `src/lib/dive.ts` (D 0.6 s up to A+ 1.8 s, after a 0.42 s jump); the feet come from the tier's points. The scenery follows the total depth (fish and kelp, a whale, jellyfish, anglerfish, then the shipwreck and treasure at the floor), and the water changes colour at the overall grade ranges (`OVERALL_FLOORS`).
- **Nothing gives the grade away early**: the score pill, the answer sheet and the A+ vibration wait for the landing. Next, a tap anywhere or reduced motion lands it at once, and Next works from the first frame. The screen-reader line is immediate and adds the depth ("20 feet deep"). A card brought back by a reload shows landed.
- **Results** (`DiveProfile.tsx`): "You dove 210 ft" inside the report card, between the grades and the total, on the finished page and on a practice run's results. It shows the whole sea, a line stepping down once per prompt, a dot in each grade's colour, and the bear at the final depth. It is worked out from the saved summary's slots, so older saved results get it too. The line draws once, right after the game ends. To add a preset, add it to `src/lib/tierThemes.ts`; a new badge or results layout also needs an entry in `src/components/theme/parts.tsx`.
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
- Content: 150–200 reviewed prompts with official-source lists, seed survey for priors and aliases (see `content/SOURCES.md`); the Python pipeline
- Analytics events (run_start, prompt_view, answer_submit, run_finish, share_click, reveal_view) via Vercel Analytics / PostHog
- Playwright test of the game flow; Motion animations (CSS animations are used for now); shadcn/ui
- v1 items: UCLA Google sign-in, group leaderboards, themed packs, archive, rivalry week
