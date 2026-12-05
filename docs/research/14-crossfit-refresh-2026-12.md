# 14: CrossFit.com refresh, 2026-11-09 to 2026-12-05 (merged with the 90-day sample)

Research date: 2026-12-05. Purpose: code every CrossFit.com daily post since the end of the `12-crossfit-wod-analysis.md` sample, merge the new days into its statistics, say what changed, and check that every movement in the new posts maps to an app catalog exercise. Tags as in doc 12: **[D]** measured from the coded sample, **[CF]** CrossFit's own text.

## 1. Method

- **Sample:** every daily post from **2026-11-09 to 2026-12-05 (27 consecutive days: 20 training, 7 rest)**, coded with doc 12 §1's scheme by the same rules (one coder). Merged sample: **2026-08-11 to 2026-12-05, 117 days: 84 training, 33 rest**.
- **Access:** `GET https://www.crossfit.com/workout/YYYY/MM/DD` with the header `Accept: application/json` returns the JSON the page script uses (`wods.wodRaw`, Markdown). All 27 new days returned 200. I also downloaded the 90 old days again (all 200) to extract their movement names and the "compare to" dates; the old coding was not changed. Raw files went to their own scratch download folder, parsing scripts lived in a separate folder and ran with `python3 -I`. Nothing downloaded was executed or committed.
- **Stats:** computed by a script from the coding tables (doc 12 §7 and §6 below). Rerunning it on doc 12's table reproduced every doc 12 figure, so old and new numbers are comparable.
- **Limits:** 20 new training days is a small sample (one late-autumn month with two Hero workouts); time domains are estimates for an intermediate-to-Rx athlete. Workout texts are not reproduced: only codes, aggregate statistics and benchmark names.

## 2. Statistics: new month vs doc 12 vs merged [D]

| Measure | Doc 12 (64 training days) | New (20) | **Merged (84)** |
|---|---|---|---|
| Training : rest | 64 : 26 (71%) | 20 : 7 (74%) | **84 : 33 (72%)** |
| Rest days | Thu and Sun, every week | Thu and Sun, every week | **Thu and Sun in all 19 weeks read (07-27 to 12-05)**; never >3 training days in a row |
| Format | FT 30, RFT 20, CHIP 5, STR 14, INT 14, AMRAP 11, TWO 5, TEAM 2% | FT 35, RFT 15, CHIP 5, STR 20, INT 10, AMRAP 15, TWO 0% | **FT 31, RFT 19, CHIP 5 (task priority 55%), STR 15, INT 13, AMRAP 12, TWO 4, TEAM 1%** |
| Movements per day | single 17, couplet 42, triplet 25, 4+ 16% | 30 / 40 / 20 / 10% | **20 / 42 / 24 / 14%** |
| Movements, conditioning only | n=55: 9 / 47 / 25 / 18% | n=16: 12 / 50 / 25 / 12% | **n=71: 10 / 48 / 25 / 17%** |
| Modalities per day | one 33, two 52, three 16% | 40 / 40 / 20% | **35 / 49 / 17%** |
| Modality sets | G+W 27, W 20, MGW 16, M+W 14, M+G 11, M 6, G 6% | W 30, MGW 20, G+W 20, M+G 10, M+W 10, G 5, M 5% | **G+W 25, W 23, MGW 17, M+W 13, M+G 11, M 6, G 6%** |
| Modality present | W 77, G 59, M 47% | W 80, G 55, M 45% | **W 77, G 58, M 46%** |
| Time domain, conditioning | ≤5 5, 6-10 18, 11-20 55, >20 22%; median 15 (IQR 11-20, range 5-50) | 6 / 12 / 56 / 25%; median 14.5 (IQR 11-21, range 5-60) | **6 / 17 / 55 / 23%; median 15 (IQR 11-20, range 5-60)** |
| Brief's bands S <8 / M 8-20 / L >20 | 15 / 62 / 24% | 12 / 62 / 25% | **14 / 62 / 24%** |
| Conditioning load | unloaded 27, light 29, moderate 33, heavy 11% | 25 / 25 / 38 / 12% | **27 / 28 / 34 / 11%** |
| Strength (heavy) days | 9 (14%); in 9 of 13 weeks | 4 (20%); 1 in each of the 4 weeks | **13 (15%); in 13 of 17 weeks.** Heavy exposure (strength day or heavy metcon) in 16 of 17 weeks |
| Heavy-loaded metcons | 8 days; one week with 2 | 2 days, in different weeks | **10 days; ≤1 per week in 16 of 17 weeks** |
| Two-part days (strength + metcon on the mainsite) | 3 (5%) | 0 | **3 (4%)**: heavy work is a day of its own |
| Numeric time/split target in the stimulus note | 39/55 (71%) | 14/16 (88%) | **53/71 (75%)** |
| Load cued by set size | 32/55 (58%) | 11/16 (69%) | **43/71 (61%)** |
| Named benchmarks | 13 (20%) | 3 (15%): Helen; Heroes CHAD1000X and Owen (new) | **16 (19%)**: Girls 6 + Elizabeth variant, Heroes 3, other benchmarks 5, tribute 1 |
| Retests ("compare to") | 20 (31%); median gap ≈ 8.5 months (56 days-15 years) | 7 (35%); median gap ≈ 5.5 months (54-502 days) | **27 (32%, ≈1.6/week); median gap ≈ 7.3 months (54 days-15 years)**; the shortest gaps were strength lifts (54-113 days) and Fight Gone Bad (67 days) |
| Consecutive training-day pairs | n=38: same format 6, same modality set 1, same time band 9, all three 0 | n=12: 2 / 0 / 3 / 0 | **n=50: 8 / 1 / 12 / all three 0**; never two strength days in a row; two >20-min pieces in a row once |
| Rest-bounded blocks | 26; ≥2 time bands in 23; strength day in 9 | 8; 6; 4 | **34; ≥2 time bands in 29; strength day in 13** |
| Scaling: intermediate "same as Rx" | 27% | 35% | **29%**; when changed: load 66%, volume 61%, substitution 29%, range/standard 22% |
| Scaling: beginner "same as Rx" | 11% | 25% (all 4 strength days, the bike intervals) | **14%**; when changed: volume 81%, substitution 71%, load 67%, range/standard 8% |
| Notes on deliberate overlap | 5 | 3 ("intentional" repeated hip extension, a day that repeats yesterday's lower-body work, push press + wall walk interference) | **8 (≈1 every 2 weeks)** |
| Eccentric-heavy beginner volume above our ramp caps | 2 days of 25-30 jumping pull-ups; 50 sit-ups | 36 jumping pull-ups (1 day), 24 jumping pull-ups/C2B + 21 ring rows (1 day), 500 unweighted step-ups (1 day) | **5 days**; our ramp-in caps still win |

**Week shape (4 new weeks):** each had exactly one standalone heavy day (deadlift waves, front squat triples, power snatch triples, back squat fives), one long piece or interval day, 0-1 short pieces and 2-3 medium couplets/triplets: the same shape doc 12 described (≈1 heavy, ≈1 long or interval, 0-2 short, 2-4 medium). Mondays were a test day (benchmark or heavy retest) in 2 of 4 weeks.

**Movement families in the new month:** barbell Olympic lifts or their parts on 6 of 20 days (one heavy power snatch day; snatch, hang power clean, split jerk, hang squat clean and a clean-squat-press-thruster complex in metcons); muscle-ups (ring or bar) in 3 of 16 metcons with jumping or low-ring transitions as the scaled options; rope climbs twice (pull-to-stands for beginners); GHD sit-ups once, scaled "to parallel" (intermediate) and AbMat (beginner), the same gate we use; a run in one metcon each week.

## 3. What changed vs doc 12

1. **Nothing structural.** The rest pattern (Thu/Sun), the weekly shape, the format mix, the 11-20 min centre (55%, median 15), the load mix and "never repeat format + modalities + time domain on consecutive days" (now 0 of 50 pairs) all held. Merged percentages moved by ≤3 points except where listed below.
2. **Heavy days were weekly.** 4 strength days in 4 weeks (20% vs 14%), all retests with relative loads, and both scaled tiers were "same as Rx'd" on all 4. Merged: a standalone heavy day in 13 of 17 weeks, and no two-part days in the new month. The mainsite keeps heavy work as its own day rather than as a Part A.
3. **Retests came sooner.** Median gap to the linked attempt fell from ≈8.5 to ≈5.5 months in the new month (merged ≈7.3); the retest rate stayed about a third of training days.
4. **Stimulus notes got more numeric:** 88% of new metcons gave a numeric time or split target (merged 75%, was 71%), and 69% cued load by set size (merged 61%, was 58%).
5. **Range of time domains widened** to a 60-min Hero (CHAD1000X; the note offered first-timers half the volume or a 30-min cap), and long pieces were 25% of new metcons (merged 24%).
6. **Two scoring structures that doc 12 did not list as variety tools recurred:** a load that climbs each round of a descending rep scheme (21-15-9 with weight 1-2-3; 2 new days, plus 1 old day) and fixed rounds followed by max calories or reps in the remaining time (1 new day). Added to the "make it interesting" menus (§5).
7. **Beginner versions still exceeded our ramp-in caps** on eccentric-heavy movements (up to 36 jumping pull-ups), confirming doc 12's note: our caps stay.
8. **Rules unchanged in code.** Every `validatePlan` COND_* check (COND_REPEAT, COND_TIME_DOMAIN, COND_MOVE_REPEAT, COND_SAME_AS_LAST, COND_NO_STIMULUS) and CF_PART_A is still consistent with the merged data: no movement appeared in more than one metcon in any new week, every new week had ≥2 metcon time domains by the app's bins (≤5 / ≤10 / ≤20 / >20 min), although the last week's metcons all sat at 10-18 min next to its heavy day (6 of 8 rest-bounded blocks mixed S/M/L/H bands), and no consecutive pair repeated format + modalities + time domain. The mainsite had one week with 2 heavy metcons (doc 12 sample); our "≤1 heavy metcon per week" stays as the conservative hybrid rule.

## 4. Movement coverage vs the app catalog

Checked with `findExercise()` from `app/src/catalog.js` (node), for every movement named in the new posts (Rx, intermediate and beginner versions) and for the movement lines of the old 90 days (spot check). The proposed lines below were tested in a scratch copy of the catalog: with them, `tests/catalog.test.mjs` passes (12/12) and every name below resolves as listed. `catalog.js` was **not** edited (Agent A owns it).

**New posts (55 names).** Resolve correctly: run, kettlebell swing (Russian), pull-up, ring row, snatch / squat snatch, power snatch, handstand walk, bear crawl, step-up, deadlift, Echo/air bike calories, ring muscle-up, rope climb, bench press, front squat, box jump, hang power clean, split jerk, overhead squat, push jerk, row, suitcase carry, GHD sit-up, AbMat sit-up, back squat, bar muscle-up, burpee, double-/single-under, power clean, push press, thruster, toes-to-bar, hanging knee raise, bar hang (dead hang), pistol / single-leg squat, DB push press, wall walk, reverse lunge, hang squat clean, chest-to-bar pull-up, jumping pull-up.

| Name in the posts | Today | Fix |
|---|---|---|
| handstand shoulder taps | missing | new `handstand_shoulder_tap` |
| low-ring muscle-up transition; jumping muscle-up; jumping bar muscle-up | missing / → `bar_muscle_up` (wrong) | new `muscle_up_transition` |
| pull-to-stand (rope) | missing | new `pull_to_stand` |
| inchworm | missing | new `inchworm` |
| dumbbell front rack walking lunge | missing (`front rack walking lunge` → `barbell_reverse_lunge`) | alias on `dumbbell_walking_lunge`; new `barbell_walking_lunge` for the barbell version |
| jumping chest-to-bar pull-up | → `chest_to_bar_pull_up` (wrong) | alias on `jumping_pull_up` |
| seated leg raise | → `hanging_leg_raise` (wrong) | alias on `lying_leg_raise` |
| rowing calories | missing (`row calories` works) | alias on `row_cal` |
| single-leg squat to a box | → `pistol_squat` | alias on `pistol_squat` (box pistol) |
| ruck step-up | → `step_up` | alias on `step_up` |
| muscle-up (unqualified; on CrossFit.com this means rings) | → `bar_muscle_up` | optional: move the alias "muscle up" from `bar_muscle_up` to `ring_muscle_up` (then change the `"muscle-ups": "bar_muscle_up"` case in `tests/catalog.test.mjs`) |
| 400-meter run, 1,600-meter run, 500-meter row | missing (the word "meter" is kept by `normalizeName`) | add `"meter", "metre"` to `STOP` in `catalog.js` (tested: catalog tests pass; "800-meter run" → `run`). Do not add "foot"/"feet": that breaks the "feet elevated pike push up" case |
| barbell complex (power clean + front squat + push press + thruster) | missing | no entry: log the four lifts (or the heaviest) |

**Old 90 days (spot check).** Also missing or mis-resolved: back-rack / barbell front-rack walking lunge, knees-to-chest (→ none), L-sit muscle-up, medicine-ball bear-hug carry, superman hold, plank hold, seated leg-raise hold (L-sit scaling), GHD hip extension, foot-assisted ring dip, burpee to a target, power clean and jerk (→ `power_clean`), hang squat snatch (→ `hang_power_snatch`), "press" (→ `leg_press`; on CrossFit.com it is the strict press), recovery walk, push-ups from the knees, medicine-ball box step-over. Left as notes: medicine-ball run and seated rope lock-off (rare scaling drills).

**Ready-to-paste lines** (new entries; append inside `EXERCISES`). Units follow CONTRACT-v3 (carries/holds → "time"; match whatever unit Agent A settles on for the other carries):

```js
  ex("handstand_shoulder_tap", "Handstand Shoulder Tap", "gymnastics", "front_delts", "triceps abs upper_back", "", { m: C, k: 4, js: "overhead wrist_extension", alt: "handstand_hold wall_walk bear_crawl", aka: "handstand shoulder taps, wall facing shoulder tap, hs shoulder tap" }),
  ex("pull_to_stand", "Rope Pull-to-Stand", "v_pull", "lats biceps forearms", "abs", "climbing_rope", { m: C, k: 1, js: "grip", alt: "rope_climb ring_row jumping_pull_up", aka: "pull to stand, rope pull to stand, lying rope pull up" }),
  ex("muscle_up_transition", "Muscle-Up Transition", "gymnastics", "lats triceps", "chest biceps", "/ rings pullup_bar", { m: C, k: 3, js: "shoulder_extension grip", alt: "ring_muscle_up bar_muscle_up ring_dip", aka: "low ring muscle up transition, low ring transition, jumping muscle up, jumping ring muscle up, jumping bar muscle up, banded muscle up transition" }),
  ex("inchworm", "Inchworm", "core", "abs front_delts", "hamstrings chest", "", { m: C, js: "wrist_extension", alt: "bear_crawl wall_walk plank", aka: "walkout, hand walkout, inchworm push up" }),
  ex("barbell_walking_lunge", "Barbell Walking Lunge", "lunge", "quads glutes", "adductors abs upper_back", "barbell", { m: SC, k: 3, js: `${KFD} spinal_axial`, alt: "dumbbell_walking_lunge barbell_reverse_lunge overhead_walking_lunge", aka: "front rack walking lunge, barbell front rack walking lunge, back rack walking lunge, back rack lunge" }),
  ex("superman_hold", "Superman Hold", "core", "lower_back glutes", "upper_back", "", { u: "time", alt: "back_extension bird_dog hollow_hold", aka: "superman, superman hold on the ghd" }),
  ex("medicine_ball_carry", "Medicine-Ball Carry", "carry", "upper_back abs", "biceps forearms", "medicine_ball", { m: SC, u: "time", k: 1, alt: "sandbag_carry front_rack_carry farmer_carry", aka: "med ball carry, medicine ball bear hug carry, med ball bear hug carry" }),
```

**Aliases to add** (prepend to each existing entry's `aka`; `jumping_pull_up` has no `aka` yet):

| Exercise id | Add to `aka` |
|---|---|
| `jumping_pull_up` | `aka: "jumping chest to bar pull up, jumping c2b"` |
| `lying_leg_raise` | seated leg raise |
| `hanging_knee_raise` | knees to chest, hanging knees to chest |
| `overhead_press` | press |
| `clean_and_jerk` | power clean and jerk |
| `squat_snatch` | hang squat snatch |
| `row_cal` | rowing calories |
| `burpee` | burpee to a target, target burpee |
| `plank` | plank hold |
| `back_extension` | ghd hip extension, hip extension, ghd back extension |
| `ring_dip` | assisted ring dip, foot assisted ring dip |
| `walk` | recovery walk |
| `pistol_squat` | single leg squat to a box, box pistol |
| `dumbbell_walking_lunge` | dumbbell front rack walking lunge, dumbbell goblet hold walking lunge, single dumbbell walking lunge |
| `step_up` | ruck step up, weight vest step up |
| `l_sit` | seated leg raise hold |
| `push_up` | knee push up, push ups from the knees |
| `dumbbell_box_step_over` | medicine ball box step over |
| `ring_muscle_up` | l sit muscle up, strict muscle up (plus "muscle up" if it is moved from `bar_muscle_up`) |

## 5. Changes made to the skill and the app

- `references/conditioning.md`: sources line and every mainsite figure updated to the merged 117-day sample (§1, §2, §6, §7, §8, §9, §11); the "make the metcon interesting" list gains the two recurring structures from §3 item 6.
- `app/src/knowledge/plan.js` §5.3 item 6: the same two structures added to the rep-scheme/structure menu. No other rule changed.
- `app/src/core.js` `validatePlan`: no change (§3 item 8). `SKILL.md`: no change needed (its pointers name `conditioning.md` sections whose numbers did not change).
- `12-crossfit-wod-analysis.md`: a one-line pointer to this refresh.

## 6. Per-day coding, 2026-11-09 to 2026-12-05

Columns as doc 12 §7: date, format, modalities / distinct movements, time domain (S <8, M 8-20, L >20 min; H = heavy strength) ~estimated minutes, conditioning load (N/L/M/H), tags, intermediate / beginner scaling (L load, V volume, S substitution, R range/standard; = as Rx). The 11-27 complex counts as its 4 lifts (3 stations).

| Day | Format | Mod / n | Time | Load | Tags | Int / Beg |
|---|---|---|---|---|---|---|
| 11-09 Mon | RFT | MGW / 3 | M ~11 | L | girl retest | VR / VSL |
| 11-10 Tue | FT | GW / 2 | S ~6 | H |  | SL / SL |
| 11-11 Wed | FT | W / 1 | L ~60 | L | hero retest | L / VLR |
| 11-12 Thu | rest | | | | | |
| 11-13 Fri | STR | W / 1 | H | H | retest | = / = |
| 11-14 Sat | AMRAP | MG / 2 | M ~12 | N |  | VS / VS |
| 11-15 Sun | rest | | | | | |
| 11-16 Mon | INT | GW / 2 | L ~24 | M |  | VRL / VSL |
| 11-17 Tue | STR | W / 1 | H | H | retest | = / = |
| 11-18 Wed | FT | MGW / 3 | L ~22 | M |  | VRL / VRL |
| 11-19 Thu | rest | | | | | |
| 11-20 Fri | AMRAP | W / 2 | S ~5 | H |  | = / SL |
| 11-21 Sat | RFT | MGW / 3 | M ~18 | L |  | VRL / VSL |
| 11-22 Sun | rest | | | | | |
| 11-23 Mon | STR | W / 1 | H | H | retest | = / = |
| 11-24 Tue | RFT | MW / 2 | L ~35 | M | hero | L / VL |
| 11-25 Wed | FT | G / 2 | M ~15 | N |  | VS / VS |
| 11-26 Thu | rest | | | | | |
| 11-27 Fri | CHIP | MGW / 6 | M ~16 | L |  | VSL / VSL |
| 11-28 Sat | AMRAP | MW / 2 | M ~12 | M |  | = / VL |
| 11-29 Sun | rest | | | | | |
| 11-30 Mon | FT | GW / 3 | M ~10 | M |  | VRL / VSL |
| 12-01 Tue | FT | MG / 2 | M ~12 | N | retest | VR / VS |
| 12-02 Wed | STR | W / 1 | H | H | retest | = / = |
| 12-03 Thu | rest | | | | | |
| 12-04 Fri | INT | M / 1 | M ~18 | N |  | = / = |
| 12-05 Sat | FT | GW / 4 | M ~14 | M |  | VL / SL |

Rest-day posts carried articles (Hero list, nutrition, recovery, concurrent training, protein) and no workout.

## 7. Sources

- Daily workouts, JSON for `https://www.crossfit.com/workout/2026/11/09` … `/2026/12/05`, and again `/2026/08/11` … `/2026/11/08` for movement names and retest dates (browse: https://www.crossfit.com/workout).
- Everything else as in `12-crossfit-wod-analysis.md` §8.
