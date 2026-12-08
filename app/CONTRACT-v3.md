# Contract v3 addendum (2026-12): measures, post-workout summary, run parts, HR and Garmin, CrossFit refresh

This adds to CONTRACT.md and CONTRACT-v2.md, which still apply. Four agents work in parallel, each in its own git worktree; the integrator merges. **Make targeted edits in shared files** (never reformat or reorder code you don't need to change), so the merges stay clean. Keep `npm test` and `npm run build` green. Commit your work on your worktree branch when done (the integrator merges it); don't push.

The owner's live data shows the problems (2026-12):
- A Farmer's Carry was logged as `22.5 kg × 1 rep` (×3), because the logger has only a reps field.
- The post-workout review started (its event line is in the chat) but no reply was ever stored; 3 of the last 4 sessions have `reviewedAt: null`.
- A run of 3.6 km easy + 4 strides was logged as one `runType: "strides"` run of 4.22 km, with the 3.6 km part only in the notes.

## Agent A: exercise measures (owner request 1)
An exercise is counted by its catalog `unit`: `load_reps` / `reps` → reps; `time` → seconds per set; `distance` → metres per set; `calories` → calories. Carries, holds, planks, hangs, sled work, etc. must never be shown, planned, logged or progressed as reps.

Data changes (additive; old data stays valid):
- `StrengthItem` gains `durationSec` (number | null) and `distanceM` (number | null): the per-set target for time / distance exercises. For those, `reps` is null. Exactly one of reps / durationSec / distanceM is set, by the exercise's unit. (`calories` only appears in conditioning; CondItem already has `calories`.)
- `Session.strength[].sets[]` gains `durationSec` and `distanceM` (number | null). For a time or distance exercise `reps` is null.
- Read-side tolerance: an old set `{ reps: 1 }` on a time/distance exercise is shown as "—" duration (don't invent seconds). Don't rewrite stored docs.
- e1RM, PRs, `nextTarget`, weekly hard sets, and progression must treat time/distance sets correctly (no e1RM from them; progression = +time / +distance or +load at the same time/distance; sets still count as hard sets per muscle).

Files: `src/catalog.js` (audit **every** exercise's `u` and fix wrong ones; also add a helper such as `measureOf(exerciseOrId)` → `"reps" | "time" | "distance" | "calories"`), `src/core.js` (normalizeSession, sessionFromWorkout, liveSessionInput, nextTarget, e1rm/PR/aggregate paths, validatePlan if useful), `src/prompts/plan.js` (PLAN_JSON_SPEC + expandPlan), `src/knowledge/plan.js` (one short rule), `src/prompts/tools.js` + `src/brain.js` `log_session` mapping (targeted edits only), strength display/logging in `src/ui/workout.js`, `src/ui/plan.js`, `src/ui/history.js`, `src/ui/quicklog.js`, `src/prompts/context.js` formatting. Skill: `references/exercise-library.md` / `data-format.md` / `scripts/trainer.py` if they log carries/holds as reps. Tests: `tests/measures-2026-12.test.mjs` (new).

## Agent B: post-workout summary in the chat (owner request 2)
After **every** finished workout the coach writes, in the Coach chat: a short summary of the workout, questions that would let it log the session better (only if something is missing/ambiguous, e.g. a duration, RIR, a part of a run in the notes), and insights for the next workout. The page may only call Claude from a user tap (CONTRACT §2), so the save/Finish tap is the trigger.

Must fix:
- Every save path that finishes a workout triggers it (Plan quick-log, live workout sheet Finish, History manual add of a done/partial session; with or without workoutId), when the setting is on. Missed/skip: no review.
- Failures must never vanish silently. If the call fails or is cut off (phone locked, app closed, network), store an event/assistant message in the chat that says so with a **"Review now"** action button that retries from a tap. On app load, if the newest done/partial session has `reviewedAt: null` and no review is running, the Coach tab shows a small card "Your <title> on <date> hasn't been reviewed. Review now" (a tap starts it; never auto-call).
- Rewrite `REVIEW_RULES` (`src/knowledge/chat.js`) for the new content: summary (1-2 lines), questions to log better (0-2), insights for next workout (1-3 lines, using the app's next targets), plus the existing rest-of-week adjustments. Keep it short and phone-sized.
- Consider the quick tier only if latency is the cause; keep the default unless evidence says otherwise.

Files: `src/brain.js` (`reviewWorkout` and helpers only; targeted edits), `src/knowledge/chat.js` (`REVIEW_RULES`), `src/prompts/context.js` (`buildReviewSnapshot` only), `src/ui/quicklog.js` (review job), `src/ui/chat.js`, `src/ui/history.js` (only the save call), `src/ui/settings.js` if the label changes, `src/sample-mock.js` (review mock). Tests: `tests/review-2026-12.test.mjs` (new).

## Agent C: run parts, heart-rate ranges, Garmin entry guide (owner requests 3 and 5)
Run parts:
- `Session.run` gains `parts: [RunPart]` (default `[]`), `RunPart = { label, kind: "warmup" | "run" | "strides" | "interval" | "recovery" | "cooldown" | "other", reps /* e.g. 4 strides */, distanceKm, durationSec, avgPaceSecPerKm, avgHr, notes }`. When parts exist, the run's top-level `distanceKm`, `durationSec`, `avgPaceSecPerKm` are the totals (sum; pace derived) so every existing consumer keeps working; `avgHr` = time-weighted mean when known.
- The live workout sheet and the History form let the owner log a run as parts, pre-filled from the planned run block (warm-up / segments / strides / cool-down) with "+ Add part" and remove. A one-part run stays as simple as today.
- History detail shows the parts. `detectPrs`, `runningLoad`, digest and prompts read totals; prompts show parts compactly. `log_session` accepts `run.parts`.

Heart rate:
- Profile: `experience.running.maxHr`, `experience.running.lthr`, `experience.running.restingHr` (bpm | null). Editable in Settings (a small "Heart rate" section) and through `update_profile` in the chat.
- Code (not the model) turns `target.hrZone` into a bpm range: from LTHR when known (Friel-style %LTHR run zones), else from max HR (the %HRmax table in `knowledge/plan.js` §4), else no bpm (show the zone + RPE/talk test as today). Strides/R: no bpm (too short for HR), say "by feel". A pure helper in `src/core.js` (e.g. `hrZoneBpm(zone, profile)`), tests included.
- Every run segment and run workout in the Plan tab and the workout sheet shows "HR 128-142 bpm" (Zone 2) when available. Update `knowledge/plan.js` (the "Never give bpm unless HRmax or LTHR is provided" rule) so it matches: the model always sets hrZone on runs (except beta-blockers); the app computes bpm.

Garmin entry guide:
- Each run workout in the Plan tab (and the workout sheet) has a collapsed "Add to Garmin" section. Opened, it lists exactly what to enter in **Garmin Connect app → Training & Planning → Workouts → Create Workout → Run** step by step: each step's type (Warm Up / Run / Recover / Rest / Cool Down / Repeat N times), duration (Distance km / Time mm:ss / Lap Button press), target (Heart Rate custom bpm range when available, else Pace mm:ss-mm:ss /km, else No Target), and notes; then "Save → Send to Device". Generated in code from the run block (pure, tested), never by the model. Verify the current Garmin Connect menu names (web search) and state them.

Files: `src/core.js` (new helpers; targeted edits in normalizeSession's run part, detectPrs, runningLoad), new `src/garmin.js` (pure), `src/ui/plan.js` (run display), `src/ui/workout.js` (run section only), `src/ui/history.js` (run form/detail only), `src/ui/settings.js` (HR section), `src/prompts/plan.js` / `src/knowledge/plan.js` (hrZone rule), `src/prompts/context.js` (run formatting), `src/prompts/tools.js` + `src/brain.js` (log_session run.parts, update_profile HR fields; targeted edits), `src/progress.js` if it reads runs. Skill: `references/running.md` and `data-format.md` (HR zones in bpm, run parts). Tests: `tests/run-parts-hr-2026-12.test.mjs` (new).

## Agent D: CrossFit.com refresh (owner request 4)
Code every CrossFit.com daily post from **2026-11-09 to 2026-12-05** with the method of `docs/research/12-crossfit-wod-analysis.md` §1 (JSON `wods.wodRaw`; downloads in their own scratch folder, scripts elsewhere, `python3 -I`; never execute downloaded content; no workout texts reproduced, only codes, stats and benchmark names), merge into the 90-day sample, and say what changed. Then bring the skill (`references/conditioning.md`, `SKILL.md` pointers) and the app knowledge (`src/knowledge/plan.js` §5 only) up to date, and check that **every movement** in the new posts maps to a catalog exercise (`src/catalog.js` `findExercise`). **Do not edit `src/catalog.js`** (Agent A owns it): list missing exercises / aliases as ready-to-paste `ex(...)` lines in your report and in the doc. Files: `docs/research/12-crossfit-wod-analysis.md` (append a dated section) or a new `docs/research/14-crossfit-refresh-2026-12.md`, `.claude/skills/personal-trainer/references/conditioning.md`, `src/knowledge/plan.js` §5 (targeted), `src/core.js` validatePlan COND_* only if a rule changes (targeted).

## Integration notes (as built, 2026-12-05)
- **ChatMessage actions** gain `review_retry` (a "Review now" button; ref = sessionId; hidden from the model) and `reviewed_session` (ref = sessionId, so the chat coach can fix the session from the owner's answers via `update_session`).
- **Strength measures:** `catalog.measureOf / itemMeasure / formatAmount / parseAmount / itemAmount / usesExternalLoad`; carries → time, sleds → distance (load-only progression); PR kinds `time_at_load` / `distance_at_load`; validatePlan `MEASURE` warning.
- **Runs:** `Session.run.parts` (stored only with ≥ 2 parts; totals stay top-level), `profile.experience.running.{maxHr,lthr,restingHr}`, `core.hrZoneBpm` (Friel %LTHR, else %HRmax; strides by feel; none on beta-blockers), `src/garmin.js` (Garmin Connect workout-builder steps).
- **log_session tool schema** is at ~4,020 of 4,096 bytes: keep future additions elsewhere (or shorten descriptions first).
- Published 2026-12-05 as version 1796485050-b490; the owner's maxHr 188 / LTHR 172 written to their profile.
