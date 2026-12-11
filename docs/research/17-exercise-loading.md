# 17. Exercise loading: sides, implements, loadability (2026-12)

Owner requests (2026-12-11, CONTRACT-v5):
1. "When there is an exercise for two legs/hands/sides etc. write it in the reps - for example - Bulgarian split squats: 9 each leg"
2. "When there is an exercise that I work weights write if it's one or two weights, for example - Bulgarian split squat 2x22.5 kg"
3. "There are some exercises that can't take weight in them, for example the dead bug. Run a research for each exercise if it can be done with weight or not, and if yes - which kind of weights"

Live evidence: Dead Bug logged as `loadKg: 0` sets; Bulgarian Split Squat logged as `19.5 kg × 8` with no way to tell per hand vs total or per leg.

Data: `app/src/exercise-loading.js` (`EXERCISE_LOADING`, all 265 catalog exercises). Check: `app/tests/exercise-loading-data.test.mjs`.

## Method

For every catalog exercise (`src/catalog.js`, 265 entries) we decided four fields:

- **sides**: `null` (both sides at once, or whole body) | `leg` | `arm` | `side`. Set when the exercise is done one side at a time and coaches prescribe the count **per side** ("3 × 9 each leg", "3 × 30 s each side"). Rule used: unilateral moves (single-leg / single-arm / one-side carries, holds and anti-rotation work) and alternating strength moves (lunges, step-ups, bird dog, Russian twist) count per side. **Exception:** alternating *conditioning* moves whose standard is a total count (CrossFit alternating DB snatch 22.1, box step-overs, jumping lunges, mountain climbers, handstand shoulder taps) stay `null`; writing "each leg" there would double the CrossFit volume. Those entries carry a `note`.
- **load**: `none` (never externally loaded in common practice), `optional` (a bodyweight move commonly loaded: vest, belt, plate, DBs), `required` (the exercise needs the implement). Judged by common real-world coaching practice, not "someone has done it" (the owner's anchor: a weighted dead bug exists but is rare → none). A load that only appears as a rare novelty, or whose coaching sources say it is impractical beyond a few kg, is `none`, with a note on the usual progression.
- **implements**: the realistic ways to load it, most common first, from the 18 ids in `IMPLEMENTS`. The first one is the `defaultImplement` in every entry.
- **loadKg = one implement** (file header): "2×22.5 kg" for a pair, "22.5 kg" for one DB / bell / barbell total / machine stack, "+10 kg" for a vest or dip belt.

Consistency with the catalog is enforced by the test, not by hand: a `load_reps` exercise is never `none`; calorie (erg) exercises are always `none`; when the catalog *requires* a load tool (its `equipment.all`, or an `equipment.any` made only of load tools) the load is `required` and that tool is among the implements (and is the default when it is in `all`); a `required` exercise always has a load tool in the catalog; equipment used as a fixture (the Smith bar for inverted rows, the barbell / dumbbell you jump over in burpee variants, the band in band-assisted pull-ups) is listed explicitly. Single-leg / single-arm names ⇒ the matching side; strength lunge-pattern moves count per leg; barbell Olympic lifts are bilateral; a one-side carry uses one implement.

Seed entries (bulgarian_split_squat, dead_bug, dumbbell_bench_press, dumbbell_row, farmer_carry, suitcase_carry, push_up, back_squat) were checked and kept unchanged (Agent I's tests use them). One seed value is debatable, see "Seed review".

## Sources

Per group, with the borderline calls below:
- **Barbell / machine / cable lifts** (squat, hinge, presses, rows, isolation): the implement is the exercise; NSCA *Essentials of Strength Training and Conditioning* (4th ed.) exercise technique chapters and the ACE Exercise Library (acefitness.org/resources/everyone/exercise-library) for the standard implement and the unilateral / bilateral form. ExRx (exrx.net) organises its directory by implement (Barbell, Dumbbell, Cable, Lever, Body Weight, Weighted); it could not be fetched from this environment (exrx.net is outside the session's allowed network), so it was used from prior knowledge only.
- **Single-leg work** (BSS, split squat, lunges, step-ups, SL RDL): per-leg prescriptions and DB-pair / goblet loading are standard in NSCA and Boyle-style programs (Stack, "You're probably drastically underestimating your strength…", on Boyle loading RFESS with DBs/KBs in goblet or suitcase position: stack.com/?p=299954). The owner's anchor: BSS = 9 each leg, 2×22.5 kg.
- **Kettlebell work**: StrongFirst / RKC practice: the KB press, clean and clean-and-press are single-arm, prescribed per arm; swings are two-handed with one bell; the snatch alternates hands and is counted in total (the SSST is 100 total).
- **CrossFit movements**: CrossFit movement standards and Open scorecards. 22.1: 12 DB snatches alternating arms after each rep, counted in total (games-assets.crossfit.com 2022 22.1 scorecard). 2025 Service Cup W3: DB box step-overs with two DBs in the hang (games.crossfit.com/workouts/service-cup/2025/3); 19.3: DB box step-ups with one DB; so box step-overs take one or two DBs, total reps. Wall ball 9/6 kg, med ball and sandbag moves (docs/research/15-crossfit-loads.md). Murph: a 20/14 lb vest worn for the whole workout (crossfit.com/murph-workout).
- **Bodyweight / gymnastics progressions**: Eric Cressey, "10 Ways to Progress Inverted Rows" (ericcressey.com/10-inverted-row-progressions/: weight vest is one of the progressions); Muscle & Strength exercise profiles for the plate-on-chest and vest inverted row; Catalyst Athletics exercise library, Side Plank ("difficulty can be increased by adding weight to the hip": catalystathletics.com/exercise/498/Side-Plank/); Bodybuilding.com and weighttraining.guide "Weighted sissy squat" (plate at the chest); Legion Athletics and Garage Gym Reviews on hanging leg raises (a DB between the feet only works with light loads; progress to cable crunches instead); weighted dead-hang guides (dip belt, after ≥45 s bodyweight hangs).
- **Weighted-vest walking**: NPR (2025-08-25) and Axios (2025-06-26) on the rucking / weighted-vest walking trend (vest sales +50 % in the year to May 2025, Circana), Ohio State Health on starting at 5-10 lb, Healio (2026) on the limited bone-density evidence. Common in practice, so `walk` and `incline_walk` are `optional` (vest).

## Counts

| load | n |  | sides | n |
|---|---|---|---|---|
| none | 77 |  | null | 222 |
| optional | 35 |  | leg | 20 |
| required | 153 |  | arm | 10 |
| | | | side | 13 |

## Borderline calls and why

| Exercise | Call | Why |
|---|---|---|
| dead_bug | none, sides null (seed) | Owner anchor. Weighted dead bugs exist but are rare. |
| air_squat | optional (weight_vest only) | Held weights turn it into a goblet / front squat (their own exercises); the common load is a vest (Murph, vest workouts). |
| wall_sit | optional (plate) | A plate on the thighs is a common progression, like the plank plate. |
| sissy_squat | optional (plate) | Plate-at-chest sissy squats are a standard bodybuilding variant (Bodybuilding.com, weighttraining.guide). |
| single_leg_rdl | required (dumbbell_single) | The catalog only plans it with a DB/KB; the bodyweight version is a balance / warm-up drill. |
| single_leg_glute_bridge | optional (DB / plate on the hip) | Physio and glute programs load it lightly; most sets are bodyweight. |
| pistol_squat | optional (KB held in front) | The goblet / counterbalance pistol is a standard KB progression; CrossFit pistols are bodyweight. |
| skater_squat, cossack_squat, lateral_lunge | optional | DBs held in front (skater) or a goblet bell (cossack, lateral lunge) are the usual loading. |
| incline / diamond / hand-release push-up | none | Regressions or technique standards; they're progressed by hand position, not load. |
| deficit_push_up, ring_push_up | optional (vest) | Vest-loaded harder variants appear in calisthenics progressions. |
| bench_dip | optional (plate on lap) | Common in bodybuilding gyms. |
| inverted_row | optional (vest, plate on chest) | One of Cressey's ten progressions; M&S profiles. |
| ring_row | none | Scaled by body angle; loading it is rare. |
| kipping / butterfly / C2B / jumping / negative / band-assisted pull-ups, rope climb, muscle-ups | none | Skill / conditioning variants. Murph's vest is a workout-wide modifier: write it in the workout notes; strict pull_up and push_up take the vest as `optional`. |
| hanging_leg_raise | none | Sources: a DB between the feet works only with light loads (~5 kg) and gives few options; progress to toes-to-bar or a cable crunch. |
| side_plank | optional (plate / DB on the hip) | Catalyst Athletics lists it as the progression; Copenhagen plank stays none (rare). |
| crunch, sit_up, russian_twist | optional (plate / med ball / DB) | Plate-at-chest crunches and sit-ups and med-ball Russian twists are gym staples. GHD sit-ups, V-ups, leg raises, hollow work: none. |
| nordic_curl, glute_ham_raise | none | Progressed by range and eccentric control; loaded versions are rare. |
| dead_hang | optional (dip belt) | Weighted hangs are standard grip training (dip belt), though most sets are bodyweight. |
| jump_squat | optional (DB pair, trap bar, barbell, vest) | Loaded jump squats are common in athletic S&C. Box jumps, broad jumps and burpees: none. |
| walk, incline_walk | optional (weight_vest) | Weighted-vest walking / rucking is common (sources above). Run, erg, bike, swim: none. |
| overhead_walking_lunge | required, default plate | One implement overhead; plates are the most common gym and class version, barbell is the CrossFit Rx (metcon.js). |
| dumbbell_box_step_over | default dumbbell_single, sides null | CrossFit standards allow one or two DBs; reps are counted in total. |
| dumbbell_snatch, kettlebell_snatch | sides null | Alternating arms, counted in total (22.1; SSST). |
| kettlebell_press, kettlebell_clean, kettlebell_clean_and_press | sides arm, kettlebell_single first | Single-arm is the classic KB form; double-KB is the second implement. |
| kettlebell_thruster, kettlebell_front_squat | kettlebell_pair first | "Double kettlebell front squat" (catalog alias) and double-KB thrusters are the standard; a single bell in the rack is an offset variant. |
| overhead_carry | sides arm, single DB/KB | Waiter walk (catalog alias) is one bell per arm. Two-hand plate / barbell overhead carries aren't listed, since they'd conflict with per-arm counting. |
| landmine_press | sides arm | The catalog aliases are half-kneeling / single-arm. |
| renegade_row, dumbbell_kickback, cable_lateral_raise, external_rotation | sides arm | Prescribed per arm in practice. |
| band exercises (8) | required, implements ["band"] | The band is the load but has no kg; the notes say "name the band". The app should show the band, not a kg field (see the integration notes). |
| assisted_pull_up | required (machine) | loadKg is the counterweight assistance: less is harder. |
| sled_push / sled_drag | required (sled) | loadKg is the load on the sled. |
| bird_dog, bicycle_crunch | sides side | Alternating, prescribed per side (McGill-style bird dog holds). |

## Seed review

All eight seed entries were kept unchanged. One debatable value: **dead_bug `sides: null`**. The dead bug alternates sides and is often prescribed "8-10 each side", which is how bird_dog is set here. The seed is fixed by the contract (Agent I's tests use it); changing it to `"side"` is a one-line follow-up if the owner wants "10 each side" on dead bugs.

## Disagreements with `load-ratios.js` (Agent F data) and `metcon.js`

1. `SINGLE_IMPLEMENT` vs this data's defaults. These have a single DB/KB default but aren't in `SINGLE_IMPLEMENT`, so `core.estimateLoad` labels them "per hand":
   - two-hand single implement, where "per hand" is wrong: **dumbbell_box_step_over** (also `metcon.js` count 1), **dumbbell_clean_and_jerk** (metcon count 1), **lateral_lunge** (goblet). Its ratio `bulgarian_split_squat:0.8` is a per-hand ratio applied to one goblet bell, which is probably too light; ~1.2-1.5 × BSS per hand would fit better.
   - one-arm moves (kettlebell_press, kettlebell_clean_and_press, dumbbell_row, overhead_carry, dumbbell_kickback): the number is right (one implement in one hand), but "each arm" fits better than "per hand".
2. `overhead_walking_lunge` is in `SINGLE_IMPLEMENT` (correct). Its default here is `plate`, while metcon.js uses barbell first. Both are one implement, so the kg is the same.
3. `metcon.js` counts **kettlebell_thruster** and **kettlebell_front_squat** as one bell (`KB()` count 1), but `load-ratios.js` (per-hand ratios from the DB versions) and this data (kettlebell_pair, catalog alias "double kettlebell front squat") treat them as a pair.
4. Required exercises without a ratio: the 8 band exercises (no kg, expected) and assisted_pull_up (assistance, expected). Every other required exercise has a RATIOS, FIXED_IMPLEMENTS or ANCHORS entry. No `none` exercise has a ratio.

## Integration notes (for the app, Agent I / integrator)

- Band exercises are `required` with `["band"]` only, and the catalog logs them as `reps` (no kg). `formatLoad` should show the band, never "0 kg".
- `note` explains the conditioning moves whose reps are totals despite alternating sides; the header's "alternating moves count per side" rule applies to strength work.

## Full table (grouped by catalog pattern; the first implement is the default)

### squat (23)

| id | sides | load | implements (default first) |
|---|---|---|---|
| back_squat | — | required | barbell, smith |
| front_squat | — | required | barbell |
| safety_bar_squat | — | required | barbell |
| box_squat | — | required | barbell |
| pause_squat | — | required | barbell |
| overhead_squat | — | required | barbell |
| zercher_squat | — | required | barbell, sandbag |
| goblet_squat | — | required | dumbbell_single, kettlebell_single |
| dumbbell_front_squat | — | required | dumbbell_pair |
| kettlebell_front_squat | — | required | kettlebell_pair, kettlebell_single |
| hack_squat | — | required | machine |
| leg_press | — | required | machine |
| smith_squat | — | required | smith |
| belt_squat | — | required | machine, dip_belt |
| landmine_squat | — | required | landmine |
| air_squat | — | optional | weight_vest |
| wall_sit | — | optional | plate, weight_vest, dumbbell_pair |
| sissy_squat | — | optional | plate, weight_vest |
| sandbag_squat | — | required | sandbag |
| thruster | — | required | barbell |
| dumbbell_thruster | — | required | dumbbell_pair, dumbbell_single |
| kettlebell_thruster | — | required | kettlebell_pair, kettlebell_single |
| wall_ball | — | required | med_ball |

### hinge (23)

| id | sides | load | implements (default first) |
|---|---|---|---|
| deadlift | — | required | barbell |
| sumo_deadlift | — | required | barbell |
| trap_bar_deadlift | — | required | trap_bar |
| romanian_deadlift | — | required | barbell |
| dumbbell_romanian_deadlift | — | required | dumbbell_pair, kettlebell_pair |
| stiff_leg_deadlift | — | required | barbell, dumbbell_pair |
| single_leg_rdl | leg | required | dumbbell_single, kettlebell_single, dumbbell_pair, landmine |
| dumbbell_deadlift | — | required | dumbbell_pair |
| kettlebell_deadlift | — | required | kettlebell_single, kettlebell_pair |
| good_morning | — | required | barbell |
| rack_pull | — | required | barbell |
| hip_thrust | — | required | barbell, smith |
| dumbbell_hip_thrust | — | required | dumbbell_single, kettlebell_single |
| machine_hip_thrust | — | required | machine |
| glute_bridge | — | optional | barbell, dumbbell_single, plate, band |
| single_leg_glute_bridge | leg | optional | dumbbell_single, plate |
| kettlebell_swing | — | required | kettlebell_single, dumbbell_single |
| american_kettlebell_swing | — | required | kettlebell_single, dumbbell_single |
| back_extension | — | optional | plate, dumbbell_single, barbell, band |
| cable_pull_through | — | required | cable |
| band_pull_through | — | required | band |
| sandbag_over_shoulder | — | required | sandbag |
| sumo_deadlift_high_pull | — | required | barbell, kettlebell_single |

### lunge (17)

| id | sides | load | implements (default first) |
|---|---|---|---|
| bulgarian_split_squat | leg | optional | dumbbell_pair, kettlebell_pair, barbell, dumbbell_single, smith |
| split_squat | leg | optional | dumbbell_pair, barbell, kettlebell_pair, dumbbell_single, smith |
| reverse_lunge | leg | optional | dumbbell_pair, barbell, kettlebell_pair, dumbbell_single |
| lunge | leg | optional | dumbbell_pair, barbell, kettlebell_pair, dumbbell_single |
| walking_lunge | leg | optional | dumbbell_pair, kettlebell_pair, barbell, plate, sandbag |
| barbell_walking_lunge | leg | required | barbell |
| dumbbell_walking_lunge | leg | required | dumbbell_pair, dumbbell_single |
| barbell_reverse_lunge | leg | required | barbell |
| overhead_walking_lunge | leg | required | plate, barbell, dumbbell_single, kettlebell_single |
| step_up | leg | optional | dumbbell_pair, weight_vest, barbell, kettlebell_pair, sandbag |
| dumbbell_step_up | leg | required | dumbbell_pair, dumbbell_single |
| dumbbell_box_step_over | — | required | dumbbell_single, dumbbell_pair, med_ball |
| lateral_lunge | leg | optional | dumbbell_single, kettlebell_single, dumbbell_pair |
| cossack_squat | leg | optional | kettlebell_single, dumbbell_single |
| pistol_squat | leg | optional | kettlebell_single, dumbbell_single, weight_vest |
| skater_squat | leg | optional | dumbbell_pair, weight_vest |
| single_leg_press | leg | required | machine |

### h_push (18)

| id | sides | load | implements (default first) |
|---|---|---|---|
| bench_press | — | required | barbell |
| incline_bench_press | — | required | barbell |
| close_grip_bench_press | — | required | barbell |
| floor_press | — | required | barbell |
| dumbbell_floor_press | — | required | dumbbell_pair, kettlebell_pair |
| dumbbell_bench_press | — | required | dumbbell_pair |
| incline_dumbbell_press | — | required | dumbbell_pair |
| machine_chest_press | — | required | machine |
| smith_bench_press | — | required | smith |
| push_up | — | optional | weight_vest, plate, band |
| incline_push_up | — | none | — |
| hand_release_push_up | — | none | — |
| diamond_push_up | — | none | — |
| deficit_push_up | — | optional | weight_vest, plate, band |
| ring_push_up | — | optional | weight_vest |
| dip | — | optional | dip_belt, weight_vest, dumbbell_single |
| ring_dip | — | optional | weight_vest, dip_belt |
| bench_dip | — | optional | plate |

### v_push (11)

| id | sides | load | implements (default first) |
|---|---|---|---|
| overhead_press | — | required | barbell |
| push_press | — | required | barbell |
| dumbbell_shoulder_press | — | required | dumbbell_pair, dumbbell_single |
| arnold_press | — | required | dumbbell_pair |
| kettlebell_press | arm | required | kettlebell_single, kettlebell_pair |
| machine_shoulder_press | — | required | machine |
| landmine_press | arm | required | landmine |
| dumbbell_push_press | — | required | dumbbell_pair |
| pike_push_up | — | none | — |
| box_pike_push_up | — | none | — |
| handstand_push_up | — | none | — |

### h_pull (11)

| id | sides | load | implements (default first) |
|---|---|---|---|
| barbell_row | — | required | barbell |
| pendlay_row | — | required | barbell |
| dumbbell_row | arm | required | dumbbell_single, kettlebell_single |
| chest_supported_row | — | required | dumbbell_pair, kettlebell_pair |
| seated_cable_row | — | required | cable, machine |
| machine_row | — | required | machine |
| t_bar_row | — | required | landmine, machine |
| inverted_row | — | optional | weight_vest, plate |
| ring_row | — | none | — |
| renegade_row | arm | required | dumbbell_pair, kettlebell_pair |
| band_row | — | required | band |

### v_pull (13)

| id | sides | load | implements (default first) |
|---|---|---|---|
| pull_up | — | optional | dip_belt, weight_vest, dumbbell_single |
| chin_up | — | optional | dip_belt, weight_vest, dumbbell_single |
| kipping_pull_up | — | none | — |
| butterfly_pull_up | — | none | — |
| chest_to_bar_pull_up | — | none | — |
| jumping_pull_up | — | none | — |
| band_assisted_pull_up | — | none | — |
| negative_pull_up | — | none | — |
| assisted_pull_up | — | required | machine |
| lat_pulldown | — | required | machine, cable |
| band_pulldown | — | required | band |
| dumbbell_pullover | — | required | dumbbell_single, kettlebell_single, plate |
| pull_to_stand | — | none | — |

### carry (8)

| id | sides | load | implements (default first) |
|---|---|---|---|
| farmer_carry | — | required | dumbbell_pair, kettlebell_pair, trap_bar |
| suitcase_carry | side | required | dumbbell_single, kettlebell_single |
| front_rack_carry | — | required | kettlebell_pair, dumbbell_pair |
| overhead_carry | arm | required | dumbbell_single, kettlebell_single |
| sandbag_carry | — | required | sandbag |
| medicine_ball_carry | — | required | med_ball |
| sled_push | — | required | sled |
| sled_drag | — | required | sled |

### core (29)

| id | sides | load | implements (default first) |
|---|---|---|---|
| plank | — | optional | plate, weight_vest |
| side_plank | side | optional | plate, dumbbell_single |
| copenhagen_plank | side | none | — |
| ab_wheel_rollout | — | none | — |
| hanging_leg_raise | — | none | — |
| hanging_knee_raise | — | none | — |
| toes_to_bar | — | none | — |
| knees_to_elbows | — | none | — |
| cable_crunch | — | required | cable |
| crunch | — | optional | plate, dumbbell_single, med_ball |
| bicycle_crunch | side | none | — |
| sit_up | — | optional | plate, med_ball, dumbbell_single |
| ghd_sit_up | — | none | — |
| v_up | — | none | — |
| lying_leg_raise | — | none | — |
| dead_bug | — | none | — |
| bird_dog | side | none | — |
| hollow_hold | — | none | — |
| superman_hold | — | none | — |
| hollow_rock | — | none | — |
| pallof_press | side | required | cable, band |
| russian_twist | side | optional | plate, med_ball, dumbbell_single, kettlebell_single |
| cable_woodchop | side | required | cable, band |
| landmine_rotation | side | required | landmine |
| l_sit | — | none | — |
| mountain_climber | — | none | — |
| bear_crawl | — | none | — |
| inchworm | — | none | — |
| turkish_get_up | side | required | kettlebell_single, dumbbell_single |

### isolation (44)

| id | sides | load | implements (default first) |
|---|---|---|---|
| lateral_raise | — | required | dumbbell_pair, dumbbell_single |
| cable_lateral_raise | arm | required | cable |
| band_lateral_raise | — | required | band |
| front_raise | — | required | dumbbell_pair, plate, cable, barbell |
| upright_row | — | required | barbell, ez_bar, dumbbell_pair, cable |
| rear_delt_fly | — | required | dumbbell_pair, cable |
| reverse_pec_deck | — | required | machine |
| face_pull | — | required | cable, band |
| band_pull_apart | — | required | band |
| external_rotation | arm | required | cable, band, dumbbell_single |
| shrug | — | required | barbell, dumbbell_pair, trap_bar, smith |
| dumbbell_fly | — | required | dumbbell_pair |
| cable_fly | — | required | cable |
| pec_deck | — | required | machine |
| barbell_curl | — | required | barbell |
| ez_bar_curl | — | required | ez_bar |
| dumbbell_curl | — | required | dumbbell_pair |
| hammer_curl | — | required | dumbbell_pair, cable |
| incline_dumbbell_curl | — | required | dumbbell_pair |
| preacher_curl | — | required | ez_bar, dumbbell_single, barbell, machine |
| cable_curl | — | required | cable |
| band_curl | — | required | band |
| triceps_pushdown | — | required | cable |
| overhead_triceps_extension | — | required | dumbbell_single, cable, ez_bar, kettlebell_single |
| skull_crusher | — | required | ez_bar, barbell, dumbbell_pair |
| dumbbell_kickback | arm | required | dumbbell_single |
| band_pushdown | — | required | band |
| leg_extension | — | required | machine |
| seated_leg_curl | — | required | machine |
| lying_leg_curl | — | required | machine |
| nordic_curl | — | none | — |
| glute_ham_raise | — | none | — |
| standing_calf_raise | — | required | machine, smith, dumbbell_pair, barbell |
| seated_calf_raise | — | required | machine |
| single_leg_calf_raise | leg | optional | dumbbell_single, weight_vest |
| leg_press_calf_raise | — | required | machine |
| hip_abduction | — | required | machine, cable, band |
| adductor_machine | — | required | machine, cable |
| band_lateral_walk | side | required | band |
| cable_kickback | leg | required | cable |
| straight_arm_pulldown | — | required | cable, band |
| wrist_curl | — | required | barbell, dumbbell_pair |
| reverse_curl | — | required | ez_bar, barbell, dumbbell_pair |
| dead_hang | — | optional | dip_belt, weight_vest |

### plyo (18)

| id | sides | load | implements (default first) |
|---|---|---|---|
| jump_squat | — | optional | dumbbell_pair, trap_bar, barbell, weight_vest |
| box_jump | — | none | — |
| box_jump_over | — | none | — |
| burpee | — | none | — |
| step_back_burpee | — | none | — |
| burpee_broad_jump | — | none | — |
| lateral_burpee_over_dumbbell | — | none | — |
| burpee_box_jump_over | — | none | — |
| bar_facing_burpee | — | none | — |
| burpee_pull_up | — | none | — |
| broad_jump | — | none | — |
| tuck_jump | — | none | — |
| jumping_lunge | — | none | — |
| lateral_bound | side | none | — |
| jumping_jack | — | none | — |
| high_knees | — | none | — |
| med_ball_slam | — | required | med_ball |
| rotational_med_ball_throw | side | required | med_ball |

### olympic (21)

| id | sides | load | implements (default first) |
|---|---|---|---|
| med_ball_clean | — | required | med_ball |
| devil_press | — | required | dumbbell_pair |
| dumbbell_man_maker | — | required | dumbbell_pair |
| power_clean | — | required | barbell |
| hang_power_clean | — | required | barbell |
| squat_clean | — | required | barbell |
| hang_squat_clean | — | required | barbell |
| power_snatch | — | required | barbell |
| hang_power_snatch | — | required | barbell |
| squat_snatch | — | required | barbell |
| clean_and_jerk | — | required | barbell |
| push_jerk | — | required | barbell |
| split_jerk | — | required | barbell |
| cluster | — | required | barbell |
| dumbbell_snatch | — | required | dumbbell_single, kettlebell_single |
| dumbbell_hang_clean | — | required | dumbbell_pair, dumbbell_single |
| dumbbell_clean_and_jerk | — | required | dumbbell_single, dumbbell_pair |
| kettlebell_snatch | — | required | kettlebell_single |
| kettlebell_clean | arm | required | kettlebell_single, kettlebell_pair |
| kettlebell_clean_and_press | arm | required | kettlebell_single, kettlebell_pair |
| sandbag_clean | — | required | sandbag |

### gymnastics (8)

| id | sides | load | implements (default first) |
|---|---|---|---|
| rope_climb | — | none | — |
| bar_muscle_up | — | none | — |
| ring_muscle_up | — | none | — |
| muscle_up_transition | — | none | — |
| handstand_walk | — | none | — |
| handstand_hold | — | none | — |
| handstand_shoulder_tap | — | none | — |
| wall_walk | — | none | — |

### cardio (21)

| id | sides | load | implements (default first) |
|---|---|---|---|
| single_under | — | none | — |
| double_under | — | none | — |
| battle_rope | — | none | — |
| shuttle_run | — | none | — |
| sprint | — | none | — |
| hill_sprint | — | none | — |
| run | — | none | — |
| treadmill_run | — | none | — |
| incline_walk | — | optional | weight_vest |
| walk | — | optional | weight_vest |
| rower | — | none | — |
| row_cal | — | none | — |
| ski_erg | — | none | — |
| ski_cal | — | none | — |
| assault_bike | — | none | — |
| assault_bike_cal | — | none | — |
| bike_erg | — | none | — |
| bike_cal | — | none | — |
| stair_climber | — | none | — |
| elliptical | — | none | — |
| swim | — | none | — |
