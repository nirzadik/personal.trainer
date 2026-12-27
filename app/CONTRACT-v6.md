# Contract v6 addendum (2026-12-27): CrossFit workouts from a library

Why: the coach's metcons were light, short and all alike. Evidence and rules: `docs/research/21-crossfit-workouts.md` (repo root).

## Data
- `src/wod-library.js`: `WODS`, `getWod(idOrName)`. 92 CrossFit.com workouts; the entry format is documented at the top of the file.
- Conditioning block, new optional fields: `wod` (library id), `name`, `goal`; CondItem: `scheme` ("21-15-9", "1-2-3-…"). An edit that changes the format drops `wod`. Logged sessions keep `wod` and `name`, so nothing repeats too soon.
- `profile.preferences.crossfit`: `{ daysPerWeek, strengthFirst, intensity: "hard" | "mixed" | "moderate", avoid: ["kipping", "double_under", <exerciseId>…], notes }`.

## Modules
- `src/wods.js` (pure): `wodBlock`, `estimateMetcon`, `wodGoal`, `metconMinutes`, `metconIssues`, `isLibraryBlock`, `crossfitPrefs`, `isRegularCrossfitter`.
- `src/wod-picker.js` (pure): `pickWods` (what the prompt and `find_metcons` list), `wodLine`, `strengthenMetcons` (the no-model safety net, run before validation and after a repair).
- `src/metcon.js`: library loads = min(Rx, share × estimated 1RM), basis `share_of_1rm`.

## Plan generation
The prompt lists the picked workouts under "CrossFit workouts to choose from"; the model answers `{"kind":"conditioning","wod":"dt"}` and `expandPlan` fills in the rest. No list for newcomers, uncleared owners or `intensity: "moderate"`.
Checks: `METCON_WEAK` (warning), `CF_DAYS` (warning; an error with `strictCrossfit`, i.e. when the owner gave no special instruction), Part A up to 21 minutes.

## Chat
`find_metcons` (feel, maxMinutes, minMinutes, erg, run, barbell, include, exclude, easier) and `update_plan_workout { metcon: <id | name | "none"> }`. `MAX_TOOLS` is 16; the runtime's own `limits().tools.maxCount` still wins.

## Skill
`node tools/wod-reference.mjs` rewrites `.claude/skills/personal-trainer/references/crossfit-workouts.md`; a test fails when it is out of date.
