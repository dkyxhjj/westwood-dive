# Content sources and review status

All starter content in `src/content/prompts.ts` was written on 2026-12-18 from general knowledge.
**None of it has been checked against the official lists yet.** Treat every prompt as needing review
before launch (PRD: "Answer bank pipeline", steps 1 to 3).

| Prompt id | Status | Answers | Source of truth to check against | Notes |
|---|---|---|---|---|
| big-ten | approved (starter) | 17 | Big Ten membership list | "UW" left out on purpose (Washington or Wisconsin). |

## Priors and rarity tiers

Prior weights are my rough guesses at how often students would say each answer (weight 1 = long tail).
They only rank the default tiers, once per answer. Replace them with seed-survey counts, or set tiers
by hand in the admin Prompts tab. A prompt whose priors are all equal needs its tiers set by hand.

## Aliases

Aliases came from common campus usage (BPlate, YRL, Pauley, Rende, CS...). Run the student alias
survey and check the admin review queue daily for missing slang.
