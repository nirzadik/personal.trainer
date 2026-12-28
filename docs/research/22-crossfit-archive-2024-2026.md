# How CrossFit.com builds workouts: 1,090 daily posts, 2024-01-03 to 2026-12-27

Source for every number unless linked otherwise: the daily workout pages, `https://www.crossfit.com/workout/YYYY/MM/DD`, one JSON per day. Dates below link to the page. Text marked **[inference]** is my judgement, not archive data.

## 1. Bottom line

- The site's normal metcon is **2-3 movements, one of them heavy or skilled, about 8-20 minutes**. 77% of mixed metcons contain a barbell or high-skill gymnastics. None of the app's five do.
- **Calories are the exception.** 77% of all metcons have no erg, 53% have no run, row, bike, ski, swim or ruck, and only 12% count erg calories.
- **31% of metcons are heavy or power metcons**, mostly couplets, median about 9 minutes.
- "12 cal bike + light dumbbell + abs" hardly exists. An erg dose of 9-13 cal inside a short round appears in 4 of 277 round-based metcons (1.4%). Erg plus light core appears in fewer than 1%.

## 2. Sample, method, error

1,090 days: 312 rest days, 777 coded workouts, 1 excluded ("Hero of your choice", 2024-09-11).

A Python parser takes the Rx part of each post (not scaling or notes) and extracts movements, reps, calories, metres, men's loads, format and clock.

| Group | n |
|---|---|
| Heavy days ("for load") | 106 (14%): 89 lifting only, 17 with a metcon after |
| Metcons (everything except lifting-only days) | 688 |
| of which mixed (not pure run/row/bike) | 633 |
| Pure monostructural | 55 (7%) |

**Shape change.** 2024 posts give loads as bare pounds and use a "Scaling" heading. From about 2025 they name the implement ("95-lb barbell") and use "Stimulus and Strategy". One parser handles both.

**Hand checks against raw text.** After each check I fixed the errors I found, so these are pre-fix rates. I took no fresh sample after the last fixes.

| Check | Movement list right | Format | Loads | Quantities |
|---|---|---|---|---|
| 46 random workouts | 44/46 | not scored separately | not scored separately | not scored separately |
| 45 fresh random workouts | 44/45 | 45/45 | 45/45 | 43/45 |

A separate keyword search found 1,919 workout-movement pairs; the parser missed about 10 (0.5%). Known gaps: one barbell complex defined only in a note, and "every time you break" penalties. One coder, no second reader.

**Weakest numbers: durations.** AMRAP clocks are exact. For-time durations are my model (seconds per rep). Against 71 workouts with a stated target, mostly "X minutes or less", the model gives about 0.77 of the limit. Treat the time bands as approximate. Rep totals come only from rounds-for-time and for-time workouts.

## 3. Movements

Share of all 777 workouts (%):

| Group | Movements |
|---|---|
| Engine | run 19.4, row 13.5, double-under 9.0, bike 7.3 |
| Barbell | snatch 12.1, clean 11.7, deadlift 10.7, thruster 5.3, jerk/shoulder-to-overhead 5.3, back squat 4.6, front squat 4.4, push press 4.2, clean and jerk 3.5, overhead squat 3.3, bench 2.8 |
| Bar, rings, rope | pull-up 7.7, toes-to-bar 5.1, ring muscle-up 4.8, rope climb 4.5, chest-to-bar 3.6, ring dip 3.0, strict pull-up 2.2 |
| Inversion | wall walk 3.5, HSPU 3.1, handstand walk 2.8, strict HSPU 2.6, handstand hold 1.2 |
| Bodyweight and other | burpee 10.4, box jump 8.8, wall ball 5.7, air squat 5.0, lunge 4.9, push-up 4.8, KB swing 4.2, sit-up 3.7, pistol 1.9, plank/hollow 0.8 |

Shares you asked for:

| Contains | All 777 | Mixed metcons (633) |
|---|---|---|
| Barbell | 48% | 45% |
| Pull-up-bar gymnastics | 23% | 28% |
| Any upper-body pull | - | 39% |
| Inversion | 12% | 15% |
| Running | 21% | 21% |
| Any external load | - | 73% |
| Dumbbell / kettlebell | - | 15% / 7% |
| **Barbell or high-skill gymnastics** | - | **77%** |

## 4. Erg, monostructural and core

| | All metcons (688) | Mixed (633) |
|---|---|---|
| No erg | **527 (77%)** | 496 (78%) |
| No run/row/bike/ski/swim/ruck | **364 (53%)** | 364 (58%) |
| Also no jump rope | 308 (45%) | 308 (49%) |
| Erg measured in calories | 84 (12%) | 80 (13%) |

- **Erg dose.** Per round it is usually 15-30 cal; medians per set are 18 cal bike and 24 cal row. Medians per for-time workout are 61 cal bike, 100 cal row, or a 2,000 m row.
- **The four 9-13 cal cases** pair the erg with something hard: legless rope climbs ([2025-02-05](https://www.crossfit.com/workout/2025/02/05), repeated [2025-04-02](https://www.crossfit.com/workout/2025/04/02)), chest-to-bar pull-ups ([2025-12-19](https://www.crossfit.com/workout/2025/12/19)), or runs and 34 kg dumbbell snatches ([2025-01-10](https://www.crossfit.com/workout/2025/01/10)).
- **Core is not a filler.** Sit-ups or planks appear in 15 of 241 triplets (6%). When sit-ups do appear, the median total is 150: they are the task, not the rest.

## 5. Couplets, triplets, variety

Mixed metcons by number of movements: one 28, **two 263, three 241**, four 66, five 24, six or more 11.

- **Couplets:** overhead squat + run 5, burpee + snatch 5, pull-up + thruster 4, deadlift + HSPU 4, then ring muscle-up + snatch, back squat + run, clean + front squat, back squat + ring muscle-up, deadlift + run (3 each).
- **Triplets, by family:** burpee + Olympic lift + row 6, air squat + pull-up + push-up 4, deadlift + clean + jerk (DT type) 4, pull-up + run + swing (Helen type) 4.
- **Variety:** 203 of the 241 triplets are different family combinations. Even the top couplet appears only five times in three years. About 7% of days exactly repeat an earlier workout.
- **Logic of pairing:** 96 couplets are weightlifting + gymnastics, 65 weightlifting + monostructural, 50 gymnastics + monostructural, and only 32 pure gymnastics and 17 pure weightlifting.

## 6. Rep schemes, totals, loads

**Schemes.** Rounds for time: 3 rounds 63, 5 rounds 42, 10 rounds 14, 4 rounds 13. Descending: 21-15-9 18, 21-18-15-12-9-6-3 8, 10-to-1 6, 30-20-10 5, 10-8-6-4-2 4. AMRAP clocks: 20 min 32, 10 min 25, 12 min 17, 8 min 11, 15 min 11. EMOMs are rare (10 of 777).

**Total reps in for-time work and men's Rx load** (medians, middle half in brackets):

| Movement | Total reps | Men's Rx, kg |
|---|---|---|
| Snatch | 48 (30-90) | 61 (52-70) |
| Clean | 45 (30-55) | 70 (61-84) |
| Deadlift | 45 (30-50) | 102 (84-125) |
| Thruster | 49 (44-60) | 43 (43-52) |
| Jerk/shoulder-to-overhead | 45 (30-60) | 70 (61-84) |
| Clean and jerk | 30 (21-52) | 61 (52-65) |
| Front squat | 49 (30-59) | 84 (52-88) |
| Back squat | 55 (41-76) | 84 (61-102) |
| Overhead squat | 45 | 61 (43-70) |
| Pull-up | 45 (36-95) | - |
| Toes-to-bar | 60 (50-87) | - |
| HSPU, any / strict | 45 / 45 | - |
| Ring dip | 55 (45-75) | - |
| Wall walk | 16 (12-23) | - |
| Burpee | 60 (45-90) | - |
| Wall ball | 100 (83-150) | 9.1 |
| Push-up / air squat | 98 / 155 | - |
| KB swing | 75 (63-105) | 24 (24-32) |
| Dumbbell snatch, clean, lunge | - | 22.7; no dumbbell snatch is lighter |
| Run | 1,600 m (1,200-2,400) | - |

**Load, reps and time move together.**

| | up to 8 min | 8-15 min | over 15 min |
|---|---|---|---|
| Clean, kg | 84 | 77 | 61 |
| Deadlift, kg | 102 | 102 | 84 |
| Snatch, kg | 61 | 70 | 45 |

Deadlifts at 102 kg run 30-75 reps, at 143 kg 9-40. Snatches at 34 kg run 75-90 reps, at 61 kg 21-45, at 84 kg 15-30.

**By time band** (500 continuous mixed metcons):

| Minutes | up to 5 | 5-8 | 8-12 | 12-20 | over 20 |
|---|---|---|---|---|---|
| Workouts | 30 | 81 | 156 | 177 | 56 |
| Has barbell | 63% | 64% | 46% | 30% | 23% |
| Has heavy barbell | 40% | 46% | 33% | 19% | 12% |
| Has high-skill gymnastics | 53% | 54% | 59% | 56% | 38% |
| Has erg | 3% | 9% | 18% | 23% | 27% |
| Has run | 0% | 5% | 13% | 27% | 48% |
| Mean movements | 1.8 | 2.2 | 2.6 | 3.0 | 3.6 |

So: **short means heavy, few movements, no machine; long means lighter, more movements, more running.** Skill stays constant until 20 minutes.

## 7. Heavy and power metcons

**Heavy (my definition):** men's Rx at or above about: deadlift 100 kg, clean or jerk 69, snatch, overhead squat or lunge 61, squat 83, thruster, press or high pull 52, bench 83; or a bodyweight-based bar, a 70 lb dumbbell, a 150 lb sandbag.
**Power (my definition):** lifts are at least half the movements, and the work lasts at most 8 minutes, or comes in bouts of at most 3 minutes, or is an EMOM or strength + metcon.

| | Count of 688 |
|---|---|
| Heavy | 176 (26%) |
| Power | 89 (13%) |
| **Either** | **213 (31%)** |
| Either, with no erg | 172 (25%) |

- **Shape:** two movements in 108 of 213, three in 60. Median 8.7 minutes. Of the power ones, 66 of 89 are couplets and 10 have an erg (partly a result of the definition).
- **Schemes:** 5 rounds (20), 21-15-9 (14), 3 rounds (11), 4 rounds (6), 10-to-1 (5), 10 rounds (5), 10-8-6-4-2 (4).
- **Volume:** heavy barbell reps total 36-60 (median 45), in sets of 5-12.

Five recurring designs, with real examples (men's Rx):

1. **One lift, fast:** Grace ([2026-09-21](https://www.crossfit.com/workout/2026/09/21)) and Isabel ([2025-12-23](https://www.crossfit.com/workout/2025/12/23)), 30 reps at 61 kg; 50 power cleans at 84 kg ([2025-10-14](https://www.crossfit.com/workout/2025/10/14)).
2. **One bar, several lifts:** DT, 70 kg ([2024-02-21](https://www.crossfit.com/workout/2024/02/21)); 30 deadlifts, 20 hang squat cleans, 10 overhead at 93 kg ([2025-06-03](https://www.crossfit.com/workout/2025/06/03)); Pit Stop, 143/102/61 kg ([2024-10-16](https://www.crossfit.com/workout/2024/10/16)).
3. **Heavy small sets + burpee or strict gymnastics:** 5 rounds of 5 deadlifts at 125 kg and 10 burpees ([2025-02-19](https://www.crossfit.com/workout/2025/02/19)); 10-8-6-4-2 cleans at 102 kg and strict HSPU ([2025-05-06](https://www.crossfit.com/workout/2025/05/06)).
4. **Power intervals:** 8 x 1 min of 100 m sprint + max clean and jerks at 52 kg, rest 3 min ([2026-04-21](https://www.crossfit.com/workout/2026/04/21)); 5 x 2 min of shuttles + max back squats at 102 kg, rest 2 min ([2026-12-23](https://www.crossfit.com/workout/2026/12/23)).
5. **Barbell EMOM:** 15 min power snatch, 3s then 2s then 1s ([2025-03-03](https://www.crossfit.com/workout/2025/03/03)); 12 min of 3 front squats ([2025-09-01](https://www.crossfit.com/workout/2025/09/01)); power clean "death by" at 75 kg ([2025-08-08](https://www.crossfit.com/workout/2025/08/08)).

## 8. Week and month

- **Rhythm:** rest on Thursday and Sunday, five training days.
- **Heavy days:** one in 88 of 152 full weeks, none in 56, two or more in 8. About 2-4 a month, and rising: 27, 31, 48 per year. Usual schemes: 3-3-3-3-3 (13), 5-5-5-5-5 (11), 1-1-1-1-1 (6).
- **Monostructural days:** never more than one a week; present in 54 of 152 weeks.
- **Barbell days:** two (67 weeks) or three (53). **Pull or hang days:** one (69) or two (62). **Run days:** one (114).
- **Time domains:** 131 of 152 weeks use three or four different bands.
- **No repeats next day:** consecutive training days share a movement family 3% of the time, against 25% for random pairs.
- **Benchmarks and heroes:** about 100 days (13%). Open, Quarterfinal, Games-type tests: 48 (6%).
- **Skill days:** almost none (under 1%). Skill is trained inside metcons.
- **Strength then metcon on one day: only 17 (2%).** The follow-up is usually short and re-uses the lifted pattern: overhead squat 8x4 then a 6 min AMRAP ([2026-04-22](https://www.crossfit.com/workout/2026/04/22)); push press 3-3-3-3-3 then a 7 min ladder of strict pull-ups and push presses ([2026-06-03](https://www.crossfit.com/workout/2026/06/03)); press EMOM then 4 rounds of run + press ([2026-01-21](https://www.crossfit.com/workout/2026/01/21)). **"Strength or technique first, then a metcon" on every CrossFit day is a choice, not something the archive models.**

## 9. The app's workouts against the data

| | App (5 workouts) | Archive |
|---|---|---|
| Barbell | 0 of 5 | 45% |
| Bar, ring or inverted work inside the metcon | 0 of 5 | pull-up bar 28%, inversion 15% |
| Barbell or high-skill gymnastics | 0 of 5 | 77% |
| Heavy or power metcon | 0 of 5 | 31% |
| Erg | 5 of 5 | 22% |
| 12 cal bike per round | 4 of 5 | 9-13 cal erg: 1.4% |
| Light core as third movement | 4 of 5 (V-up, sit-up or hollow rock) | 6% of triplets |
| Dumbbell load | 15 kg | 22.7 kg |
| Goblet squat | 16 kg | 24-32 kg |
| Duration | 8-14 min only | 22% up to 8 min, 31% 8-12, 35% 12-20, 11% longer |

What is wrong, in order of size:

1. **No limiting element.** All 11 of the archive's 8-minute AMRAPs hold a loaded lift or high-skill gymnastics, and none has an erg. The app's have little load and no skill to push against.
2. **The machine leads every time**, at a dose too small to be hard and too long to be a break.
3. **The third slot is spent on abs**, which add little demand **[inference]**.
4. **One skeleton.** Four of five are "12 cal bike + easy movement + easy movement".

## 10. Design rules

**Supported by the data**

1. At least three of four metcons contain a barbell lift or a high-skill gymnastics movement (77%).
2. Two or three movements. A fourth only beyond 12 minutes.
3. At most about one metcon in four uses an erg, and one in eight counts calories. About half have no monostructural work.
4. When an erg is used, make it count: 15-30 cal or 300-1,000 m per round, next to a real lift.
5. About one metcon in three is heavy or power: a couplet or one-bar triplet, 36-60 heavy reps, sets of 5-12, 4-12 minutes.
6. Pick the time band first. Up to 8 min: heavy, two movements, no machine. 8-12: moderate load or skill. 12-20: triplet, lighter bar, perhaps a run. Over 20: run and bodyweight.
7. Pair weightlifting with gymnastics by default, weightlifting with running next. Two lifts on one bar is a legitimate third option.
8. Core only as a real task (hanging, L-sit, or 60+ reps), never as a 10-rep filler.
9. Rotate: no movement family on consecutive CrossFit days, different time bands within a week, no triplet repeated except as a benchmark retest.
10. Include a named benchmark about every seventh or eighth workout.

**[inference]**

*(Update 2026-12-28: 11 and 12 describe the athlete's own version, shown beside the workout. The workout stays at Rx.)*

11. Full Rx is a large share of a lighter athlete's maximum: set loads from the athlete's own 1RM, with Rx as the ceiling.
12. Without kipping, cut pull-up, toes-to-bar and HSPU sets to about 40-60% of the written reps, so the time band holds.
13. With two CrossFit days, make one a heavy or power metcon of 4-10 minutes and the other 12-20 minutes with gymnastics and, on some weeks, a run.
14. When strength comes first, keep the metcon short and either re-use the lifted pattern lighter, as the archive does, or avoid it completely.
