# 21. CrossFit workouts: why the coach's metcons were weak, and what changed (2026-12-27)

Three separate pieces of research, then one set of rules used by both the app and the skill:

- [22-crossfit-archive-2024-2026.md](22-crossfit-archive-2024-2026.md): how CrossFit.com builds workouts. 1,090 daily posts (2024-01-03 to 2026-12-27), 777 coded workouts, 688 metcons.
- [23-crossfit-method.md](23-crossfit-method.md): CrossFit's own programming method (Level 1 and 2 guides, staff articles, the Journal).
- [24-crossfit-practice.md](24-crossfit-practice.md): movement speeds, loads and week design from studies, Open norms and practitioners.

The workouts themselves: `app/src/wod-library.js` (the app picks from it) and `.claude/skills/personal-trainer/references/crossfit-workouts.md` (generated from it by `app/tools/wod-reference.mjs`).

## 1. What was wrong

1. **No workouts, only rules about workouts.** The coach invented each metcon. The one example it saw began with "Row 12 calories", and it copied that.
2. **The rules pushed effort down:** "default to light", a hard-day budget and "moderate metcon, RPE ≤7".
3. **Weak metcons only raised a warning.** Nothing replaced them.
4. **The archive says the opposite of what it wrote.** Five of the app's own metcons against CrossFit.com:

| | App (5) | CrossFit.com (688 metcons) |
|---|---|---|
| Barbell or high-skill gymnastics | 0 of 5 | 77% of mixed metcons |
| Heavy or power metcon | 0 of 5 | 31% |
| Uses an erg | 5 of 5 | 23% |
| 9-13 calorie erg dose each round | 4 of 5 | 1.4% of round-based metcons |
| Light core as the third movement | 4 of 5 | 6% of triplets |

## 2. Conclusions

- **Most metcons need no machine and count no calories.** 77% have no erg, 53% no cyclical work at all, 12% count calories. When an erg is used the dose is real: 15-30 calories or 250-1,000 m beside a real lift.
- **Short means heavy; long means lighter with more running.** Heavy and power metcons are mostly couplets of about 9 minutes with 36-60 heavy reps.
- **Two or three movements**, mostly for time. EMOMs are rare (10 of 777) and used for heavy lifts. The same work felt like RPE 4 as an EMOM and 7 when done for time.
- **Purpose first:** pick the job, clock, functions and load, then reps, then check the time. The first round should be "hard but possible".
- **Loads come from the athlete's own 1RM**, with Rx as the ceiling: light 35-50%, moderate 50-65%, heavy 65-75%, power EMOM 70-80%, the strength part 80-90%.
- **A blanket RPE 7 cap has no support.** Limit the number of hard metcons (two a week, ≥48 h apart), not the effort in them. RPE ≤7 suits deload and return weeks, newcomers and easy runs.
- **Strength before every metcon is the owner's choice, not CrossFit's pattern.** The archive does both on 2% of days, and CrossFit staff say to do it rarely. If done: one lift, 10-20 minutes, never to failure, and either unrelated to the metcon or repeated in it much lighter.
- **Without kipping**, pull-ups, toes-to-bar and handstand push-ups are cut to about 40-60% of the written reps (25-40 strict pull-ups, 10-25 HSPU in total).

**Update 2026-12-28 (owner's decision):** the workout itself is always the Rx one, CrossFit's loads and reps. The athlete's 1RM and strict limits only make their own version, shown beside Rx.

## 3. What was built

| Conclusion | App | Skill |
|---|---|---|
| Pick, don't invent | 92 workouts in `wod-library.js`; `wod-picker.js` offers 8 per plan by equipment, skills, loads and what was done in the last weeks (at least 2 heavy or power, at least half over 10 minutes, few ergs) | `crossfit-workouts.md`, rule 6 of "Design the plan" |
| Own loads | `metcon.js`: min(Rx, % × estimated 1RM) | the % beside each lift |
| Weak metcons can't slip through | `core.validatePlan` METCON_WEAK and CF_DAYS; `strengthenMetcons` swaps a weak or repeated metcon for a library one without asking the model again | "A bad metcon" list, `conditioning.md` §2a |
| Hard by default | RPE 8-9 in the plan rules and the week digest | same |
| Strength part + metcon, twice a week | `profile.preferences.crossfit` (days a week, how hard, what to avoid) | `conditioning.md` §2a, §9 |
| Change a whole workout | chat tools `find_metcons` and `update_plan_workout {metcon}` | – |
| A target to beat | a goal time or rounds on each metcon | the goal on each entry |

Newcomers and anyone not cleared still follow the ramp-in; the library is not offered to them.

## 4. Movement speeds (seconds per rep in a hard metcon, short breaks included)

Time = reps × speed + 12 s per station change, shown as ±15%. Used by `estimateMetcon` in `app/src/wods.js`.

| Movement | s | Movement | s | Movement | s |
|---|---|---|---|---|---|
| Thruster | 4 | Deadlift | 3.3 | Strict pull-up | 3.5 |
| Power clean | 4.4 | Front squat | 4 | Chest-to-bar | 4.5 |
| Hang power clean | 3.8 | Overhead squat | 4.2 | Toes-to-bar (strict) | 5 |
| Clean and jerk | 6 | Push press / jerk | 2.8 / 3 | Strict HSPU | 5.5 |
| Power snatch | 3.8 | DB thruster | 4 | Bar dip | 3.2 |
| Burpee / bar-facing | 4.3 / 5.2 | DB snatch | 3 | Push-up | 2.4 |
| Wall walk | 14 | KB swing | 2.6 | Pistol | 4 |
| Row or bike, per calorie | 4.4 | Wall ball | 3.4 | Air squat | 1.8 |

Bars from about 62% of 1RM are slower (×1.25, ×1.6 from 68%, ×2.2 from 76%), and so are strict pull-ups past 25 reps (×1.35) and HSPU past 15 (×1.4). Run 400 m ≈ 2:00; row 500 m ≈ 2:00.

**How good is it?** With 6 s per change, 14 of 18 published workouts came out within 20% of the median result. Part of the table was tuned on those same workouts, so this is a fit, not a test. The heavy-bar and strict factors are estimates. Correct from logged results.

## 5. "Bad workout" tests

`metconIssues` in `app/src/wods.js` flags a CrossFit-day metcon for a regular athlete, outside light weeks, when:

1. it holds a movement they can't do (kipping, double unders…);
2. it is erg calories + light load + abs, with no barbell or gymnastics;
3. it has no barbell, moderate or heavy load, or strict gymnastics (sprints and Tabata excepted);
4. it asks for RPE ≤7;
5. it is under 8 minutes with no heavy bar;
6. it is an EMOM of light work with less than about 28 s of work a minute.

All five old app metcons fail. All 92 library workouts pass.

## 6. Limits

- For-time durations are modelled, not measured, because CrossFit.com rarely states them.
- One coder. Movement lists were right in 44 of 46 and 44 of 45 hand checks.
- The archive is written for affiliates and many levels; the share of a movement there is not proof that it is best for one person.
- Of the 1,090 days, 312 were rest days and one was left out (it let the reader choose any hero workout).
- Some practitioner sites and Games pages could not be opened; those claims are marked as snippets in 24.
- Dated library entries were checked against the original posts; benchmarks without a date come from crossfit.com/benchmark. Changes from the original are listed on each entry; the reduced strict reps are our estimate.
