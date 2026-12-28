# Contract v7 addendum (2026-12-27): own metcons, and a tester for every plan

Why and evidence: `docs/research/25-metcon-design-and-plan-test.md` (repo root).

## Own metcons
- **Storage:** `data/users/<uid>/library/metcons/<id>`; `store.metcons.list() / add(entry) / remove(id)` (add and remove return `undo`). Documents hold `items` as objects (`metconToDoc` / `metconFromDoc`), since the db takes no nested arrays. Backups carry `data.metcons`; a backup without it leaves the stored ones alone.
- **Library:** `setCustomWods(entries)` registers them; `getWod`, `allWods` and `pickWods` then treat them like the CrossFit.com ones (`custom: true`, id `my_…`, a bonus until first done). Loaded at app start and before plan runs, plan edits and the metcon tools.
- **Design:** `src/metcon-design.js` (pure): `designToWod(design)` → `{ entry, problems }`, `checkMetcon(entry, { profile, sessions, today })` → `{ ok, minutes, issues: [{ level: "fix"|"note", text }], closest }`, `designBrief`. Rules, blueprints and rep budgets: `src/knowledge/metcon-design.js`.
- **Chat tool `create_metcon`:** without `movements` it returns the brief; with a design it checks, and saves only when nothing is marked "fix". `{ remove: id }` deletes one. Action `created_metcon` (undo on the card). `find_metcons { own: true }` lists them. Chat has 12 tools.

## Rx first (2026-12-28)
- Library `amount` = CrossFit's reps; item options `you`, `youNote`; `bar[3]` = Rx text when the post fixes no load. Own metcons carry `std: "rx"` and `rx` per barbell item; older ones (share of 1RM only) keep their reps and get a standard bar for display.
- `CondItem` gains `you` (amount text: "10-7-4", "8", "45c"), `youNote`; both app-computed (`withOwnerVersion(block, { maxes, avoid, entry })`) and never sent back as plan JSON. The Rx amount fields are never changed for the owner; a chat edit of a library metcon's reps sets `you`.
- `estimateMetcon` / `metconMinutes` / `wodGoal` = the owner's version; `{ rx: true }` = the workout as written (used by `checkMetcon`). `sessionFromWorkout` logs the owner's amounts.
- `rxShaped(block)` reads plans saved before this.

## Plan tester (runPlan)
write → `testing` → `improving` → `retesting` → `saving` (progress phases).
- `buildTestPrompt` (rules: `PLAN_TEST_RULES`) → `normalizeReview`: `{ score, issues, accepted, good, solved }`.
- Improve runs when there is a high or medium issue or a validator error. `buildImprovePrompt` asks for the changed workouts only; `mergeImproved` puts them in by id and applies a new order. The result is normalized, strengthened and validated like any plan, and kept only if validator errors don't increase and the second score isn't lower.
- **Failures never cost the plan.** A failed tester or improve call leaves the plan as it was; validator errors then still get the one repair call (v1). Stop cancels everything. Without `PLAN_TEST_RULES` in the injected knowledge the old flow runs.
- **`Plan.review`:** `{ status: "passed"|"tested"|"improved"|"skipped", at, score, scoreBefore, issues: [{ workout, severity, problem, fix, solved: true|false|null }], left, accepted: [{ code, workout, why }], good, changed: [ids], changes: [text] }`. `solved: null` = improved, but the second test didn't run. Never sent back in plan prompts; `get_plan` gives the coach a short version.
- **Draft card:** score, what changed, what is still open; warnings the tester accepted move into "What the test found".

## Skill files
`npm run build:skill` writes `.claude/skills/crossfit-metcon-builder/scripts/metcon.mjs` and `.claude/skills/personal-trainer/references/plan-test.md`; a test fails when they are out of date.
