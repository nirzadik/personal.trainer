# Contract v5 addendum (2026-12-11): sides, implement count, loadability

Adds to CONTRACT.md and v2-v4. Two agents in parallel, each in a git worktree branched from `claude/focused-ptolemy-48v164`; the integrator merges. Targeted edits in shared files; `npm test` and `npm run build` green; commit on your worktree branch with the attribution lines from your prompt; don't push.

Owner requests (verbatim):
1. "When there is an exercise for two legs/hands/sides etc. write it in the reps - for example - Bulgarian split squats: 9 each leg"
2. "When there is an exercise that I work weights write if it's one or two weights, for example - Bulgarian split squat 2x22.5 kg"
3. "There are some exercises that can't take weight in them, for example the dead bug. Run a research for each exercise if it can be done with weight or not, and if yes - which kind of weights"

Live evidence: the owner logged Dead Bug as `loadKg: 0` sets and Bulgarian Split Squat as `19.5 kg × 8` with no way to tell per hand vs total or per leg.

## Shared data: `src/exercise-loading.js` (`EXERCISE_LOADING`, `IMPLEMENTS`)
The file's header defines the entry `{ sides, load, implements, defaultImplement, note? }` and the rule: **loadKg is the weight of one implement** (pair → "2×22.5 kg", single → "22.5 kg", vest/belt → "+10 kg"). It holds seed entries now.
- **Agent H owns this file** and fills it for every catalog exercise (265 + any later).
- **Agent I never edits it**; I's tests may build their own fixture objects, or use the seed ids (bulgarian_split_squat, dead_bug, dumbbell_bench_press, dumbbell_row, farmer_carry, suitcase_carry, push_up, back_squat), which keep their values.

## Agent H: research every exercise (request 3, data for 1 and 2)
For each exercise in `src/catalog.js` decide `sides`, `load`, `implements` (most common first) and `defaultImplement`, from coaching references (NSCA/ACE/ExRx exercise directories, CrossFit movement standards, reputable coaching sites; web search), with the owner's examples as anchors: dead bug → none; BSS → each leg, DB pair. Judge "can it take weight" by real-world practice, not by "someone somewhere has done it" (a weighted dead bug exists but is rare → none; plank with a plate on the back is common enough → optional, plate). Write `docs/research/17-exercise-loading.md` (method, sources, a table of all exercises grouped by pattern, the borderline calls and why). Add a test `tests/exercise-loading-data.test.mjs`: every catalog id has an entry; values valid against `IMPLEMENTS`; defaultImplement ∈ implements; load none ⇔ implements empty; consistency with the catalog (`unit` load_reps → load ≠ none; `equipment` requirements fit the implements). Also update the skill's `references/exercise-library.md` (how to write sides and implement counts; the loadability rule) and `references/data-format.md`. Do not edit any other source file except the catalog's aliases if you find a wrong one (report it).

## Agent I: show and log sides, implement count and loadability (requests 1, 2, 3 in the app)
- `catalog.js` helpers (append; don't edit `ex(...)` lines): `loadingOf(exerciseOrId)` → the entry, falling back from catalog fields when missing (unit / equipment / modality) so unknown ids still work; `sidesLabel(ex)` → "each leg" | "each arm" | "each side" | ""; `implementCount(implement)` → 2 for *_pair, else 1; `formatLoad(kg, implement)` → "2×22.5 kg" | "22.5 kg" | "+10 kg" | "BW"; `canLoad(ex)`.
- Plan `StrengthItem` and `CondItem` gain `implement` (string | null; null = defaultImplement). Session strength entries gain `implement` (per exercise; sets keep `loadKg` as one implement's weight). Old data without it = defaultImplement. PLAN_JSON_SPEC/expandPlan: the model may set implement; code validates it against `implements` and fills the default; for load "none" exercises code forces `loadKg: null` (validatePlan warns `LOAD_NOT_ALLOWED` if the model gave one).
- Display everywhere (Plan card, live workout sheet targets and steppers, quick-log, History list/detail/form, chat context and prompts, review snapshot, Garmin/summary text if they list strength): reps/time/distance carry the side label ("3 × 9 each leg", "3 × 30 s each side"), loads carry the count ("2×22.5 kg"). Load "none" exercises show no load field at all (no stepper, no "BW"/"0 kg"); "optional" ones show "BW" with an optional "+ kg" control; logging a 0 kg on a none-exercise stores null.
- The live sheet / History form let the owner change the implement when the exercise allows several (a small picker: "2 DBs / 1 DB / KB pair / barbell …"), defaulting to the plan's.
- `core.estimateLoad` and `metcon.js` should use `loadingOf` for per-hand vs single (they already have perHand / implement notions: reconcile, don't duplicate). nextTarget / e1RM unaffected by sides (per-side reps are the reps).
- Prompts/knowledge (targeted, mind the byte budgets: REVIEW_RULES ~2,997/3,000 — don't add there): the coach writes "9 each leg" and "2×22.5 kg", and never gives a load for a none-exercise. Chat tool schemas: `log_session` is near its 4,096-byte cap; add `implement` only if it fits after trimming descriptions.
- Tests: `tests/sides-implements-2026-12.test.mjs`. Playwright dev-mode screenshots (390x844 @2x) of a plan card and the live sheet showing "3 × 9 each leg · 2×22.5 kg" and a dead bug with no load: `app/docs/screens/sides-2026-12-*.png`.
