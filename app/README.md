# Personal Trainer app

A private claude.ai Artifact for one owner: a chat coach, workout history and a weekly plan. It covers gym, running and HIIT. Claude is called through the `sample` capability on the owner's Claude plan; data lives in the artifact's `db`.

- **Live app:** https://claude.ai/artifact/KqESMFqUQDTYnM7axLPMqd (private to the owner)
- **Contract / architecture:** [CONTRACT.md](CONTRACT.md), [CONTRACT-v2.md](CONTRACT-v2.md) (addendum)
- **Reviews:** [docs/reviews/](docs/reviews/) (latest: [2026-11 architecture review](docs/reviews/2026-11-architecture-review.md))
- **Platform contracts:** [docs/runtime-types/](docs/runtime-types/) (`sample`, `db`, `user`, `downloads`; authoritative)

## Develop
```bash
cd app
npm install          # esbuild (dev only)
npm test             # node --test: core, catalog, store, brain, progress, swap, plan generation, review regressions
npm run dev          # http://localhost:8080/index.html  (mock mode; add ?seed for sample data)
npm run build        # → dist/personal-trainer.html (the page that gets published)
```
On localhost (or a `file:` URL, or with `?mock`) there is no `window.claude`, so the app runs on in-memory mocks (`store-mock.js`, `sample-mock.js`). On any other host without `window.claude` it starts with nothing available and says so, so a re-hosted copy can never collect workouts into browser-only storage.

## Module map
```
src/core.js, catalog.js      pure training logic and the exercise catalog (no I/O)
src/load-ratios.js           pure data for core.estimateLoad: related-lift ratios, strength standards, implements
src/wod-library.js           92 CrossFit.com workouts (data)
src/wods.js                  pure: library workout → plan block, time estimate, goal, "bad metcon" checks
src/wod-picker.js            pure: which workouts to offer; replaces weak metcons in a plan
src/metcon.js                pure: CrossFit Rx loads per tier / benchmark and the owner's metcon load (Rx · You)
src/progress.js, swap.js     pure: progression digest for planning, exercise swaps
src/store.js                 all persistence, under data/users/<uid>/ (undo on every write)
src/brain.js, prompts/*      every Claude call (chat, plan, review, comment, summary) and the 11 chat tools
src/knowledge/*              coaching rules as prompt text
src/ui/*, main.js            the three tabs; reads through store subscriptions
src/env.js, *-mock.js        runtime detection and dev mocks
```
Dependencies point one way: ui → brain → prompts / progress / core → catalog; store depends on nothing.

## Coaching knowledge
The rules the app sends to Claude are plain Markdown inside `src/knowledge/*.js` (one template string per file):

| File | Used for |
|---|---|
| `plan.js` | Designing each week's plan: safety gating, strength (heavy lifts §3.2, muscle overlap §3.3), running, CrossFit Part A + metcon (§5), hybrid scheduling, brevity limits |
| `chat.js` | The coach chat (`CHAT_RULES`) and the post-workout review (`REVIEW_RULES`) |
| `onboarding.js` | The first-run intake |
| `comment.js` | The short coach comment on each logged session |

The plan checker in `src/core.js` (`validatePlan`) enforces the parts that can be checked in code, as warnings shown on the draft: HEAVY_MISSING / HEAVY_TOO_MANY / HEAVY_SETUP, MUSCLE_STACK, CF_PART_A, COND_REPEAT, COND_TIME_DOMAIN, COND_MOVE_REPEAT, COND_SAME_AS_LAST, MEASURE, plus errors for equipment, session length and run load. Change a rule in the knowledge text and, when it is checkable, in `validatePlan`, then run `npm test`.

Plan fields used by these rules: `"heavy": true` on 1-2 main compounds per gym strength workout (a **Heavy** tag in the UI); `"label": "Strength" | "Power" | "Skill" | "Gymnastics"` on Part A of a CrossFit workout (the block title); `"everySec"` for EMOM-style sets ("every 90 s").

Measures (2026-12): each exercise is counted by its catalog unit (`catalog.measureOf`): reps; **time** (seconds per set: carries, planks, holds, hangs); **distance** (metres per set: sleds, crawls, handstand walks, sprints); calories (ergs, conditioning only). A strength item of a time / distance exercise has `"durationSec"` / `"distanceM"` and `reps: null`, and so do its logged sets. e1RM and reps PRs skip them (they get `time_at_load` / `distance_at_load` PRs); `nextTarget` adds 5-10 s (or m) up to 1.5 × the prescription, then load (sleds: load only). Old sets such as `reps: 1` on a carry show "—".

Start loads (2026-12, CONTRACT-v4 Agent F): the coach never says it doesn't know a weight. `core.estimateLoad(exerciseId, { sessions, profile, reps, rir, today, locationId })` returns `{ loadKg, lo, hi, basis, from, note }` for every loaded exercise: own log → own `knownLifts` → a related lift × the ratio table (`src/load-ratios.js`) → the anchor lift's bodyweight standard for the owner's sex and level; rounded to the implement and capped by the location's dumbbells / kettlebells. `nextTarget` uses it for first exposures (`reason: "no_history"` with `lo` / `hi` / `basis` and a "First time: start at X kg, range lo-hi" note), so the Plan tab, the workout sheet prefill and every prompt show a number; `get_exercise_info` returns it as `startLoad`. Ratios and sources: `docs/research/16-load-estimation.md` (repo root).

RIR-free logging (2026-12, Agent J): the owner logs load × reps and Easy / Fine / Hard; RIR is the coach's aim, shown once per exercise ("Aim: RIR 2 · 2 reps left in the tank"; Plan card "aim RIR 2"), never a per-set field. Logged entries carry `targetRir` (from the plan item; `log_session` fills it from the plan) and sets `rir: null`. `core.effectiveRir(set, entry)` = the stored RIR, else the aim (default 2) read through the tag's band (Hard ≈ 0-1 → min(aim − 1, 1), Easy ≈ 4+ → max(aim + 2, 4), Fine / untagged → aim; 2026-12, docs/research/20); nextTarget, e1RM (reliability `"assumed"`), PRs, hard sets per muscle and estimateLoad read it. The post-workout review saves an RIR the notes state (`update_session` `rir: [{exerciseId, rir, set}]`) and may ask one RIR question only on a signal (reviewGaps "RIR differs?"). Old sessions keep their stored RIR.

RIR and sets per exercise (2026-12, Agent K; `docs/research/18`-`20`): the aim depends on the exercise category and the block week (`core.RIR_SCHEME`, `rirCategory`, `rirAim`, `rirAims`): heavy lifts 3 · 3 · 2 · 2 · deload 4, other compounds 3 · 2 · 2 · 1 · 4, isolation 2 · 2 · 1 · 1 · 3 (Wk 1 · 2 · 3-4 · 5+ · deload), Olympic lifts and jumps 3, hinges and lunges ≥ 2, calibration / return weeks 3; holds, carries and sleds have no RIR (time-based cue "end 3-5 s before form breaks"). The digest carries `rirAim` for the week being written; PLAN_RULES §3.1 has the table and the sets-per-exercise rules; `validatePlan` warns `RIR_SCHEME` (a flat RIR ≥ 3 or isolation at RIR ≥ 3 in a build week ≥ 2, a targetRir on a hold or carry, a deadlift / heavy hinge below RIR 2 or as AMRAP). A single "hard" at an aim of 3 holds the load on every progression model (only a logged RIR far below the aim cuts after one exposure).

CrossFit workouts (2026-12, [CONTRACT-v6](CONTRACT-v6.md); `docs/research/21`-`24`): metcons come from a library of 92 CrossFit.com workouts (`src/wod-library.js`). `src/wod-picker.js` offers eight per plan by equipment, skills and recent sessions; the model answers with an id and the app fills in movements, loads (min of Rx and a share of the owner's 1RM) and a goal. `validatePlan` warns METCON_WEAK and CF_DAYS, and `strengthenMetcons` replaces a weak or repeated metcon. The chat has `find_metcons` and `update_plan_workout {metcon}`. After editing the library run `node tools/wod-reference.mjs` to update the skill's copy.

Own metcons and the plan tester (2026-12, [CONTRACT-v7](CONTRACT-v7.md); `docs/research/25`): the chat's `create_metcon` designs a new workout, `src/metcon-design.js` checks it, and it joins the library plans pick from. Every plan is written, tested by a separate call, improved and tested again before the draft is saved; the result is `Plan.review`, shown on the draft. After changing the library, the design rules, the time model or `PLAN_TEST_RULES`, run `npm run build:skill`.

Progress per workout, muscle coverage, variety, "Ask" (2026-12, `docs/research/26`-`28`): targets are set per workout, not per exercise. `core.workoutTargets` lets two loads go up (novices three), holds the rest (`reason: "turn_hold"`) and rotates; use it, not `nextTarget`, wherever a whole workout is shown. `core.progressionReport` is the tester's table for this, `core.muscleCoverage` its table of sets per muscle: the tester judges whether the week works most muscles, and no validation rule fixes a number for arms. `withRepRange` turns a fixed rep number on a double-progression accessory into a range. New warning: NO_CHANGE_UP. A `knownLifts` entry with reps and no load is a strict max (`wods.strictMaxes`): it sets the set size, total and time of that move in metcons. "Ask" on every exercise (plan, live workout, history) opens the Coach tab with the question started (`quicklog.askCoachButton`).

**Metcons are Rx workouts (2026-12-28).** A metcon is chosen, designed and judged at CrossFit's Rx loads and reps; nothing about it is fitted to the owner except what they can't do at all (kit, `crossfit.avoid`, dislikes). Library items (`src/wod-library.js`) hold CrossFit.com's own reps, with `you` = the scaled reps; `wods.withOwnerVersion` puts the owner's reps (`you`, `youNote`: library value, strict share of kipping moves, known strict max) beside the unchanged Rx amount, and `yourBlock` is the block as they do it (time, goal, the log). `designToWod` takes `rxKg` for barbells and derives the share of 1RM from `RX_ATHLETE`; `rxShaped` shows plans saved before this in the new form. Shown as "Rx 21-15-9 · You 10-7-4, sets of 2-3" and "Rx 102 kg · You 90 kg".

Metcon loads (2026-12, CONTRACT-v4 Agent E): every loaded CondItem carries `tier` (written by the plan model), `rxKg` (CrossFit's Rx for the tier, or a named benchmark's: Fran 43/29, Grace 61/43, Diane 102/70, DT 70/47.5…), `advKg` (the owner's load: last metcon log → `core.estimateLoad` at the metcon reps, RIR 3-4 → Rx × experience; capped at Rx and by the location's DBs / KBs) and `loadKg` (the prescribed load), all filled by `src/metcon.js` (code wins at generation). The Plan card and the live sheet show "Rx 43 kg · You 40 kg" (DB pairs "Rx 2×22.5 · You 2×17.5 kg"); the sheet's "Loads used" steppers and the History form log `Session.conditioning[].items` (log_session / update_session field `movements`). Sources: `docs/research/15-crossfit-loads.md` (repo root).

## Publish
Publish `dist/personal-trainer.html` to the same artifact URL with capabilities
`{ sample: {}, db: { rules: [{ path: "", read: "owner", write: "owner" }] }, user: {}, downloads: true }`.
Data in `db` survives republishes.
