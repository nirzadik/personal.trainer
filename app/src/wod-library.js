// The CrossFit workout library: real CrossFit.com workouts and named benchmarks at their Rx loads and reps (only the
// kit differs: no double unders, box, rings or GHD), with a scaled version for a strict-only athlete beside them. The plan writer and the chat coach PICK from here
// (wod-picker.js) instead of inventing metcons. Research and sources: docs/research/21-crossfit-workouts.md.
//
// One entry: { id, name, date | null (CrossFit.com post; a benchmark page when null), fmt, min, rounds, work, rest,
//   type, stim, a: Part A lifts that fit it, adapted: what differs from the original besides `you`, items }
// type: "sprint" (≤ 6 min, all-out) · "power" (heavy or fast barbell, small sets) · "classic" (8-15 min couplet or
//   triplet) · "gym" (strict gymnastics lead) · "long" (≥ 18 min) · "intervals" (work with planned rest)
// item: [exerciseId, amount, { you, youNote, rx, pct, of, note, total }]
//   amount = CrossFit's own (Rx) reps; you = the version for an athlete who does strict gymnastics or needs less volume
//   amount: "15" reps · "15c" calories · "400m" · "30s" · "21-15-9" (a scheme) · "max"
//   rx  = CrossFit's load for men in kg (per DB)            pct, of = the owner's load: share of their own 1RM of `of`
//   total = reps over the whole workout when the amount can't say it (ladders, "max": a typical score)
// goal overrides the computed target when the format needs words.
// `bar` puts one load on every barbell item (one bar, one load): [of, pct, rx, text when the post gives no fixed load].

const W = (id, name, date, fmt, shape, type, stim, a, items, extra = {}) => ({ id, name, date, fmt, ...shape, type, stim, a, items, ...extra });

const ENTRIES = [
  // ---------- sprints: one hard push, under ~6 min ----------
  W("grace", "Grace", "2026-09-21", "FOR_TIME", {}, "sprint", "All-out: touch-and-go first, then fast singles", ["front_squat", "pull_up"],
    [["clean_and_jerk", "30"]], { bar: ["power_clean", 0.58, 61] }),
  W("isabel", "Isabel", "2025-12-23", "FOR_TIME", {}, "sprint", "Fast singles from the start; no long breaks", ["front_squat", "pull_up"],
    [["power_snatch", "30"]], { bar: ["power_snatch", 0.7, 61] }),
  W("randy", "Randy", "2024-04-10", "FOR_TIME", {}, "sprint", "Light bar, big sets: 3-6 sets in total", ["front_squat", "pull_up"],
    [["power_snatch", "75"]], { bar: ["power_snatch", 0.5, 34] }),
  W("jerk_ohs_5", "Jerk + overhead squat", "2026-11-20", "AMRAP", { min: 5 }, "sprint", "Five heavy minutes; hang on to the bar", ["power_snatch", "power_clean"],
    [["split_jerk", "5"], ["overhead_squat", "5"]], { bar: ["overhead_squat", 0.68, null, "75% of your split jerk 1RM"] }),
  W("hang_clean_burpee", "Unbroken cleans + burpees", "2026-09-09", "FOR_TIME", {}, "sprint", "Every clean set unbroken, burpees fast", ["overhead_press", "bench_press", "pull_up"],
    [["hang_power_clean", "15-12-9"], ["bar_facing_burpee", "15-12-9"]], { bar: ["hang_power_clean", 0.65, null, "60-70% of 1RM"] }),
  W("sham", "Sham", "2026-05-27", "RFT", { rounds: 7 }, "classic", "Unbroken pulls, sprint every 100 m", ["overhead_press", "bench_press", "pull_up"],
    [["deadlift", "11"], ["run", "100m"]], { bar: ["deadlift", 0.45, 84] }),

  // ---------- power: heavy or fast bar, small sets ----------
  W("dt", "DT", "2024-02-21", "RFT", { rounds: 5 }, "power", "One bar: deadlifts and cleans in 1-2 sets, short rests", ["overhead_press", "pull_up", "handstand_push_up"],
    [["deadlift", "12"], ["hang_power_clean", "9"], ["push_jerk", "6"]], { bar: ["power_clean", 0.65, 70] }),
  W("bar_complex_10", "Ten-round snatch complex", "2024-05-22", "RFT", { rounds: 10 }, "power", "Each round unbroken; breathe only between rounds", ["pull_up", "bench_press"],
    [["deadlift", "4"], ["hang_power_snatch", "3"], ["overhead_squat", "2"]], { bar: ["power_snatch", 0.72, 70] }),
  W("ingrid", "Ingrid", "2024-08-07", "RFT", { rounds: 10 }, "power", "Small sets, fast transitions, no place to rest", ["front_squat", "pull_up"],
    [["power_snatch", "3"], ["bar_facing_burpee", "3"]], { bar: ["power_snatch", 0.75, 61] }),
  W("clean_front_squat_14", "Heavy clean + front squat", "2024-05-31", "AMRAP", { min: 14 }, "power", "Heavy sevens on one bar; front rack never rests", ["overhead_press", "bench_press", "pull_up"],
    [["hang_power_clean", "7"], ["front_squat", "7"]], { bar: ["power_clean", 0.68, 93] }),
  W("jerk_front_squat_ladder", "Jerk + front squat ladder", "2024-08-20", "FOR_TIME", {}, "power", "Sets grow each round; the 8s and 10s decide it", ["power_clean", "pull_up"],
    [["push_jerk", "2-4-6-8-10"], ["front_squat", "2-4-6-8-10"]], { bar: ["power_clean", 0.7, 84] }),
  W("clean_squat_clean_100", "Clean sandwich", "2024-09-03", "FOR_TIME", {}, "power", "Big front-squat block between two grip tests", ["overhead_press", "pull_up"],
    [["hang_power_clean", "25"], ["front_squat", "50"], ["hang_power_clean", "25"]], { bar: ["power_clean", 0.55, 75] }),
  W("pit_stop", "Pit Stop", "2024-10-16", "FOR_TIME", {}, "power", "Bar gets lighter as you tire; strip plates fast", ["overhead_press", "pull_up"],
    [["deadlift", "21", { rx: 143, pct: 0.66, of: "deadlift" }], ["hang_power_clean", "15", { rx: 102, pct: 0.74, of: "power_clean" }], ["front_squat", "9", { rx: 61, pct: 0.57, of: "front_squat" }]]),
  W("heavy_to_light", "Heavy to light", "2024-10-18", "FOR_TIME", {}, "power", "Three lifts, load drops while reps rise", ["overhead_press", "pull_up"],
    [["deadlift", "9", { rx: 143, pct: 0.74, of: "deadlift" }], ["front_squat", "15", { rx: 102, pct: 0.66, of: "front_squat" }], ["clean_and_jerk", "21", { rx: 61, pct: 0.58, of: "power_clean" }]]),
  W("wall_walk_heavy_pull", "Wall walks + heavy pulls", "2024-12-28", "AMRAP", { min: 8 }, "power", "Low reps, high tension; smooth, no rushing the bar", ["front_squat", "power_snatch"],
    [["wall_walk", "2"], ["deadlift", "2"]], { bar: ["deadlift", 0.74, 143] }),
  W("jerk_back_squat", "Jerk + back squat", "2025-01-07", "RFT", { rounds: 5 }, "power", "Same bar for both; legs drive every rep", ["pull_up", "power_snatch"],
    [["push_jerk", "12"], ["back_squat", "12"]], { bar: ["power_clean", 0.6, 61] }),
  W("heavy_fives_burpee", "Heavy fives + burpees", "2025-02-19", "RFT", { rounds: 5 }, "power", "Unbroken fives at a heavy load, steady burpees", ["overhead_press", "bench_press", "pull_up"],
    [["deadlift", "5"], ["bar_facing_burpee", "10"]], { bar: ["deadlift", 0.68, 125] }),
  W("clean_hspu_10_2", "Heavy clean + strict HSPU", "2025-05-06", "FOR_TIME", {}, "power", "Heavy singles, then controlled inverted pressing", ["pull_up", "front_squat"],
    [["power_clean", "10-8-6-4-2"], ["handstand_push_up", "10-8-6-4-2", { you: "6-5-4-3-2", note: "strict" }]], { bar: ["power_clean", 0.78, 102] }),
  W("floor_to_overhead_60", "Floor to overhead", "2025-06-03", "FOR_TIME", {}, "power", "One bar moves up the body; break before you must", ["overhead_press", "pull_up"],
    [["deadlift", "30"], ["hang_squat_clean", "20"], ["push_jerk", "10"]], { bar: ["power_clean", 0.65, 93] }),
  W("fifty_cleans", "50 power cleans", "2025-10-14", "FOR_TIME", {}, "power", "Metronome singles: same rhythm first to last", ["overhead_press", "bench_press", "pull_up"],
    [["power_clean", "50"]], { bar: ["power_clean", 0.7, 84] }),
  W("snatch_db_thruster", "Snatch + DB thruster", "2026-10-30", "RFT", { rounds: 5 }, "power", "Heavy snatches shrink; the thrusters never do", ["pull_up", "bench_press"],
    [["power_snatch", "15-12-9-6-3"], ["dumbbell_thruster", "15", { rx: 15 }]], { bar: ["power_snatch", 0.68, 70] }),
  W("clean_jerk_climb", "Climbing clean and jerk", "2025-11-12", "AMRAP", { min: 10 }, "power", "Reps and load climb every round until something gives", ["front_squat", "pull_up"],
    [["wall_walk", "1-2-3-…", { total: 10 }], ["clean_and_jerk", "1-2-3-…", { total: 10, note: "+2.5-5 kg each round" }]], { bar: ["power_clean", 0.68, 93] }),
  W("squat_snatch_10", "Ten minutes of heavy snatch", "2024-10-04", "AMRAP", { min: 10 }, "power", "Heavy singles: a clean lift every 20-30 s, no misses", ["pull_up", "bench_press"],
    [["squat_snatch", "max", { total: 24 }]], { bar: ["power_snatch", 0.8, 70] }),
  W("death_by_clean", "Death by power clean", "2025-08-08", "EMOM", { min: 14 }, "power", "Minute 1 = 1 rep, add 1 a minute until you miss", ["overhead_press", "pull_up"],
    [["power_clean", "1-2-3-…", { total: 78 }]], { bar: ["power_clean", 0.65, 75] }),
  W("snatch_waves", "Snatch waves", "2025-03-03", "EMOM", { min: 15 }, "power", "Reps fall 3-2-1 as the bar gets heavier", ["pull_up", "handstand_push_up"],
    [["power_snatch", "3", { note: "min 1-5", total: 15 }], ["power_snatch", "2", { note: "min 6-10, heavier", total: 10, pct: 0.78, of: "power_snatch" }], ["power_snatch", "1", { note: "min 11-15, heaviest", total: 5, pct: 0.86, of: "power_snatch" }]], { bar: ["power_snatch", 0.7, null, "for load"] }),
  W("clean_jerk_waves", "Clean and jerk waves", "2024-06-04", "EMOM", { min: 15 }, "power", "Three 5-min waves, 1 min apart, each one heavier", ["pull_up", "front_squat"],
    [["clean_and_jerk", "5", { note: "min 1-5", total: 25 }], ["clean_and_jerk", "3", { note: "min 6-10, heavier", total: 15, pct: 0.7, of: "power_clean" }], ["clean_and_jerk", "1", { note: "min 11-15, heaviest", total: 5, pct: 0.82, of: "power_clean" }]], { bar: ["power_clean", 0.58, null, "for load"] }),
  W("deadlift_shuttle_emom", "Heavy tens + shuttle", "2025-09-09", "EMOM", { min: 12 }, "power", "Odd: unbroken heavy ten. Even: sprint the shuttle", ["overhead_press", "bench_press"],
    [["deadlift", "10", { note: "odd minutes" }], ["shuttle_run", "105m", { note: "even minutes, 7 × 15 m" }]], { bar: ["deadlift", 0.64, null, "your choice of load"] }),
  W("clean_run_clean", "Clean, run, clean", "2026-05-11", "FOR_TIME", {}, "power", "Hold the same clean pace after the 800", ["overhead_press", "pull_up"],
    [["power_clean", "30"], ["run", "800m"], ["power_clean", "30"]], { bar: ["power_clean", 0.62, 70] }),

  // ---------- intervals: hard work, planned rest ----------
  W("sprint_clean_jerk", "Sprint + clean and jerk", "2026-04-21", "INTERVALS", { rounds: 8, work: 60, rest: 180 }, "intervals", "Full power for a minute; repeat the same score", ["pull_up", "bench_press"],
    [["run", "100m"], ["clean_and_jerk", "max", { total: 64 }]], { bar: ["power_clean", 0.55, 52] }),
  W("snatch_windows", "Snatch windows 4-3-2", "2026-05-08", "INTERVALS", { min: 16 }, "power", "4, 3, 2 min of snatches; rest = work; bar goes up", ["pull_up", "bench_press"],
    [["power_snatch", "max", { note: "4 min, rest 4", total: 22, rx: 70, pct: 0.74, of: "power_snatch" }], ["power_snatch", "max", { note: "3 min, rest 3", total: 12, rx: 84, pct: 0.84, of: "power_snatch" }], ["power_snatch", "max", { note: "2 min", total: 6, rx: 93, pct: 0.92, of: "power_snatch" }]], { goal: "40+ reps in total" }),
  W("snatch_burpee_windows", "Snatch then burpees", "2025-10-29", "INTERVALS", { rounds: 4, work: 120, rest: 120 }, "intervals", "Fewer snatches, more burpees every window", ["front_squat", "pull_up"],
    [["hang_power_snatch", "20-15-10-5"], ["bar_facing_burpee", "max", { total: 50 }]], { bar: ["power_snatch", 0.6, 52] }),
  W("shuttle_back_squat", "Shuttle + back squat", "2026-12-23", "INTERVALS", { rounds: 5, work: 120, rest: 120 }, "intervals", "Sprint, then big squat sets on tired legs", ["overhead_press", "pull_up", "bench_press"],
    [["shuttle_run", "150m", { note: "10 × 15 m" }], ["back_squat", "max", { total: 60 }]], { bar: ["back_squat", 0.58, 102] }),
  W("jerk_sprint_e5", "Heavy jerks + sprint", "2026-10-12", "INTERVALS", { rounds: 5, min: 25 }, "power", "Every 5 min: heavy five, rest 30 s, flat-out 100 m", ["pull_up", "front_squat"],
    [["push_jerk", "5"], ["run", "100m", { note: "all-out" }]], { bar: ["power_clean", 0.8, null, "about 75% of your jerk 1RM"], goal: "same sprint time all 5 rounds" }),
  W("front_squat_climb", "Climbing front squat", "2026-06-06", "INTERVALS", { rounds: 5, work: 150, rest: 0 }, "intervals", "Every 2:30; load climbs, what's left is rest", ["pull_up", "bench_press"],
    [["front_squat", "20-16-12-8-4", { note: "+10 kg each round" }], ["bar_facing_burpee", "12"]], { bar: ["front_squat", 0.36, 43] }),
  W("snatch_row_e5", "Heavy snatch + 500 row", "2025-05-10", "INTERVALS", { rounds: 5, min: 25 }, "intervals", "Every 5 min: heavy five, hard 500; recover fully", ["bench_press", "overhead_press"],
    [["power_snatch", "5"], ["rower", "500m"]], { bar: ["power_snatch", 0.75, null, "your choice of load"] }),
  W("dt_bike_intervals", "DT + bike intervals", "2024-09-23", "INTERVALS", { rounds: 5, work: 120, rest: 60 }, "intervals", "Bar unbroken so there's time left for the bike", ["overhead_press", "pull_up"],
    [["deadlift", "12"], ["hang_power_clean", "9"], ["push_jerk", "6"], ["bike_cal", "max", { total: 50 }]], { bar: ["power_clean", 0.58, 70] }),
  W("row_clean_intervals", "Row + max cleans", "2026-10-19", "INTERVALS", { rounds: 5, work: 120, rest: 120 }, "intervals", "Sprint the row to buy time for big clean sets", ["bench_press", "overhead_press"],
    [["row_cal", "20c", { you: "15c" }], ["hang_power_clean", "max", { total: 65 }]], { bar: ["power_clean", 0.55, 52] }),
  W("interval_nancy", "Interval Nancy", "2026-02-16", "INTERVALS", { rounds: 5, min: 25 }, "intervals", "Every 5 min: race the round, rest what's left", ["pull_up", "bench_press"],
    [["run", "400m"], ["overhead_squat", "15"]], { bar: ["overhead_squat", 0.54, 43] }),
  W("row_snatch_burpee_3", "Row, DB snatch, burpees", "2026-07-29", "INTERVALS", { rounds: 5, work: 180, rest: 60 }, "intervals", "Three-minute races scored on the burpees", ["front_squat", "bench_press"],
    [["row_cal", "20c", { you: "15c" }], ["dumbbell_snatch", "20", { rx: 22.5, note: "from the hang, alternate" }], ["lateral_burpee_over_dumbbell", "max", { total: 50 }]]),
  W("tabata_bodyweight", "Tabata four", "2026-03-30", "TABATA", { min: 16, rounds: 8, work: 20, rest: 10 }, "intervals", "8 rounds of each move; score the lowest round", ["power_clean", "front_squat"],
    [["air_squat", "max", { total: 120 }], ["push_up", "max", { total: 80 }], ["sit_up", "max", { total: 80 }], ["walking_lunge", "max", { total: 100 }]], { goal: "lowest round: 14 squats, 9 push-ups, 9 sit-ups" }),

  // ---------- classics: couplets and triplets, 8-16 min ----------
  W("elizabeth", "Elizabeth", "2025-05-30", "FOR_TIME", {}, "classic", "Cleans in quick sets; keep the dips off failure", ["front_squat", "pull_up"],
    [["power_clean", "21-15-9"], ["dip", "21-15-9", { you: "18-12-9" }]], { bar: ["power_clean", 0.6, 61], adapted: "bar dips for ring dips" }),
  W("diane", "Diane", "2024-03-26", "FOR_TIME", {}, "classic", "Fast hinge sets against an upside-down press", ["power_snatch", "pull_up"],
    [["deadlift", "21-15-9"], ["handstand_push_up", "21-15-9", { you: "10-7-4" }]], { bar: ["deadlift", 0.58, 102] }),
  W("deadlift_pull_up", "Deadlift + strict pull-up", "2024-11-06", "FOR_TIME", {}, "classic", "Two hard pulls; plan your grip breaks", ["bench_press", "overhead_press"],
    [["deadlift", "21-15-9"], ["pull_up", "21-15-9", { you: "15-12-9", note: "strict" }]], { bar: ["deadlift", 0.58, 102] }),
  W("snatch_hspu", "Snatch + strict HSPU", "2024-11-09", "FOR_TIME", {}, "classic", "Shoulders fade: small sets from the start", ["front_squat", "pull_up"],
    [["power_snatch", "21-15-9"], ["handstand_push_up", "21-15-9", { you: "10-7-4", note: "strict" }]], { bar: ["power_snatch", 0.65, 61] }),
  W("back_squat_dip", "Back squat + dips", "2024-02-09", "FOR_TIME", {}, "classic", "Big squat sets, then dips on tired triceps", ["power_snatch", "pull_up"],
    [["back_squat", "15-12-9"], ["dip", "30-24-18", { you: "20-16-12" }]], { bar: ["back_squat", 0.62, 102], adapted: "bar dips for ring dips" }),
  W("pull_up_ohs", "Strict pull-up + overhead squat", "2026-10-02", "FOR_TIME", {}, "classic", "Strict pulls, then a stable bar overhead", ["power_clean", "bench_press"],
    [["pull_up", "21-15-9", { you: "15-12-9", note: "strict" }], ["overhead_squat", "21-15-9"]], { bar: ["overhead_squat", 0.6, 61] }),
  W("pull_up_push_press_ladder", "Pull-up + push press ladder", "2026-06-03", "AMRAP", { min: 7 }, "classic", "1-1, 2-2, 3-3…: go fast early, survive the 7s", ["push_press", "front_squat"],
    [["pull_up", "1-2-3-…", { total: 28 }], ["push_press", "1-2-3-…", { total: 28 }]], { bar: ["push_press", 0.58, 70] }),
  W("pull_up_squat_clean_12", "Pull-up + heavy squat clean", "2026-11-04", "AMRAP", { min: 12 }, "power", "Three heavy cleans every round, never rushed", ["overhead_press", "bench_press"],
    [["pull_up", "15", { you: "7" }], ["squat_clean", "3"]], { bar: ["power_clean", 0.8, 111] }),
  W("snatch_pull_up_3", "Light snatch + pull-up", "2024-01-08", "RFT", { rounds: 3 }, "sprint", "Snatches unbroken, pull-ups in two sets", ["front_squat", "bench_press"],
    [["hang_power_snatch", "15"], ["pull_up", "15", { you: "8" }]], { bar: ["hang_power_snatch", 0.62, 43] }),
  W("cluster_run", "Cluster + 400s", "2024-01-27", "FOR_TIME", { rounds: 3 }, "classic", "Clusters as quick singles, hard 400s", ["pull_up", "bench_press"],
    [["cluster", "12-9-6"], ["run", "400m"]], { bar: ["cluster", 0.58, 52] }),
  W("squat_snatch_shuttle", "Squat snatch + shuttle", "2024-07-16", "FOR_TIME", { rounds: 5 }, "classic", "Precise snatches, then short fast legs", ["pull_up", "bench_press"],
    [["squat_snatch", "10-8-6-4-2"], ["shuttle_run", "60m", { note: "4 × 15 m" }]], { bar: ["power_snatch", 0.72, 84] }),
  W("seven_sevens", "Seven sevens", "2024-09-28", "RFT", { rounds: 7 }, "classic", "Constant bar; burpees are the only change", ["pull_up", "bench_press"],
    [["hang_power_clean", "7"], ["front_squat", "7"], ["push_press", "7"], ["bar_facing_burpee", "7"]], { bar: ["power_clean", 0.5, 52] }),
  W("donny", "Donny", null, "FOR_TIME", {}, "classic", "Down and back up; save something for the last 21", ["overhead_press", "pull_up"],
    [["deadlift", "21-15-9-9-15-21"], ["burpee", "21-15-9-9-15-21"]], { bar: ["deadlift", 0.5, 102] }),
  W("larry", "Larry", null, "FOR_TIME", {}, "long", "Squats unbroken, burpees at one honest pace", ["pull_up", "bench_press"],
    [["front_squat", "21-18-15-12-9-6-3"], ["bar_facing_burpee", "21-18-15-12-9-6-3"]], { bar: ["front_squat", 0.42, 52] }),
  W("tup", "T.U.P.", null, "FOR_TIME", { rounds: 5 }, "classic", "Pulling comes twice a round: manage your grip", ["overhead_press", "bench_press"],
    [["power_clean", "15-12-9-6-3"], ["pull_up", "15-12-9-6-3", { you: "5-5-4-3-2" }], ["front_squat", "15-12-9-6-3"], ["pull_up", "15-12-9-6-3", { you: "5-5-4-3-2" }]], { bar: ["power_clean", 0.57, 61] }),
  W("scotty", "Scotty", null, "AMRAP", { min: 11 }, "classic", "Heavy fives set the tone; the rest is engine", ["overhead_press", "pull_up"],
    [["deadlift", "5"], ["wall_ball", "18", { rx: 9 }], ["bar_facing_burpee", "17"]], { bar: ["deadlift", 0.68, 143] }),
  W("high_pull_push_up", "High pull + push-up", "2024-01-06", "RFT", { rounds: 8 }, "classic", "Quick light sets with no long pauses", ["front_squat", "power_clean"],
    [["sumo_deadlift_high_pull", "10"], ["hand_release_push_up", "12"]], { bar: ["sumo_deadlift_high_pull", 0.6, 43] }),
  W("nancy", "Nancy", "2024-10-26", "RFT", { rounds: 5 }, "classic", "Run hard, then keep the bar quiet overhead", ["pull_up", "bench_press"],
    [["run", "400m"], ["overhead_squat", "15"]], { bar: ["overhead_squat", 0.54, 43] }),
  W("thruster_t2b_burpee", "Heavy thruster triplet", "2025-05-31", "AMRAP", { min: 15 }, "classic", "Small heavy thrusters in a grinding round", ["power_clean", "deadlift"],
    [["thruster", "5"], ["toes_to_bar", "10", { you: "5" }], ["burpee", "15"]], { bar: ["thruster", 0.65, 75] }),
  W("omar", "Omar", "2026-06-29", "FOR_TIME", { rounds: 3 }, "classic", "Every block is longer; start calm", ["pull_up", "bench_press"],
    [["thruster", "10-20-30"], ["bar_facing_burpee", "15-25-35"]], { bar: ["thruster", 0.52, 43] }),
  W("db_dt", "Dumbbell DT", "2025-06-21", "AMRAP", { min: 10 }, "classic", "Grip is the limiter: hang on to the dumbbells", ["overhead_press", "front_squat"],
    [["dumbbell_deadlift", "12", { rx: 22.5 }], ["dumbbell_hang_clean", "9", { rx: 22.5 }], ["dumbbell_push_press", "6", { rx: 22.5 }]]),
  W("db_clean_carry", "DB clean, press, carry", "2026-08-01", "RFT", { rounds: 5 }, "classic", "The dumbbells never rest; grip decides the pace", ["front_squat", "power_snatch"],
    [["dumbbell_hang_clean", "10", { rx: 22.5 }], ["dumbbell_push_press", "10", { rx: 22.5 }], ["farmer_carry", "200m", { rx: 22.5 }]]),
  W("open_25_1", "Open 25.1", "2025-02-28", "AMRAP", { min: 15 }, "classic", "+3 reps a round: minute two's pace must last", ["power_snatch", "pull_up"],
    [["lateral_burpee_over_dumbbell", "3-6-9-…", { total: 84 }], ["dumbbell_clean_and_jerk", "3-6-9-…", { rx: 22.5, total: 84, note: "from the hang" }], ["walking_lunge", "9m", { note: "every round" }]]),
  W("run_db_press", "Runs + DB push press", "2025-04-09", "FOR_TIME", {}, "classic", "Runs get shorter and faster as shoulders fill", ["front_squat", "deadlift"],
    [["run", "800m"], ["dumbbell_push_press", "25", { rx: 22.5 }], ["run", "400m"], ["dumbbell_push_press", "20", { rx: 22.5 }], ["run", "200m"], ["dumbbell_push_press", "15", { rx: 22.5 }]]),
  W("db_clean_t2b_run", "DB squat clean, T2B, run", "2025-04-30", "RFT", { rounds: 3 }, "classic", "Whole body: nothing local ever gets a rest", ["overhead_press", "bench_press"],
    [["dumbbell_hang_clean", "12", { rx: 22.5, note: "from the floor, catch in a squat" }], ["toes_to_bar", "24", { you: "8" }], ["run", "400m"]]),
  W("deadlift_push_up_4", "Deadlift + push-up", "2026-10-17", "RFT", { rounds: 4 }, "classic", "Two simple moves in big sets, pushed hard", ["power_snatch", "front_squat"],
    [["deadlift", "25"], ["push_up", "25"]], { bar: ["deadlift", 0.45, 84] }),
  W("deadlift_run_3", "Deadlift + 800s", "2025-11-22", "RFT", { rounds: 3 }, "long", "Big deadlift sets on running legs", ["overhead_press", "bench_press"],
    [["deadlift", "25"], ["run", "800m"]], { bar: ["deadlift", 0.5, 102] }),
  W("press_run_4", "Press + 400s", "2026-01-21", "RFT", { rounds: 4 }, "classic", "Press in two sets or fewer straight off the run", ["overhead_press"],
    [["run", "400m"], ["overhead_press", "12"]], { bar: ["overhead_press", 0.55, null, "50-60% of your heaviest set"] }),
  W("bench_pull_up_ladder", "Bench + pull-up countdown", "2026-06-15", "FOR_TIME", {}, "classic", "Push and pull strength in shrinking sets", ["power_clean", "front_squat"],
    [["bench_press", "10-9-8-7-6-5-4-3-2-1"], ["chest_to_bar_pull_up", "10-9-8-7-6-5-4-3-2-1", { you: "7-6-6-5-5-4-3-2-1-1", youNote: "chin over the bar" }]], { bar: ["bench_press", 0.62, 84] }),
  W("run_thruster_pull_up", "Run, thruster, pull-up", "2026-12-12", "FOR_TIME", {}, "classic", "Hard 800, one thruster set, then slow pulls", ["power_snatch", "deadlift"],
    [["run", "800m"], ["thruster", "21"], ["pull_up", "21", { you: "15", note: "L-sit position" }]], { bar: ["thruster", 0.43, 34] }),

  // ---------- strict gymnastics lead ----------
  W("jt", "J.T.", "2025-08-26", "FOR_TIME", {}, "gym", "Three presses in a row: break before failure", ["front_squat", "power_clean"],
    [["handstand_push_up", "21-15-9", { you: "10-7-4" }], ["dip", "21-15-9", { you: "15-12-9" }], ["push_up", "21-15-9"]], { adapted: "bar dips for ring dips" }),
  W("strict_nicole", "Strict Nicole", "2025-08-11", "AMRAP", { min: 20 }, "gym", "Every run ends in one big strict set, 1-2 short of failure", ["bench_press", "power_clean"],
    [["run", "400m"], ["pull_up", "max", { total: 40, note: "one set" }]]),
  W("wade", "Wade", null, "CHIPPER", {}, "long", "Strict gymnastics between two runs; never to failure", ["power_clean", "front_squat"],
    [["run", "1200m"], ["pull_up", "4 × 12", { you: "4 × 8", note: "strict; 4 rounds of these three" }], ["dip", "4 × 9", { note: "strict" }], ["handstand_push_up", "4 × 6", { you: "4 × 4", note: "strict" }], ["run", "1200m"]], { adapted: "no 9 kg vest" }),
  W("pull_up_penalty", "Pull-ups with a price", "2026-10-14", "FOR_TIME", {}, "gym", "Each time you break the pull-ups: 10 rack lunges", ["push_press", "power_clean"],
    [["pull_up", "50", { you: "35", note: "strict" }], ["barbell_walking_lunge", "10", { note: "after every break", total: 50 }]], { bar: ["barbell_walking_lunge", 0.75, 84], adapted: "front-rack lunges" }),
  W("wall_walk_pistol", "Wall walk + pistol", "2024-12-11", "RFT", { rounds: 5 }, "gym", "Shoulder tension against single-leg stamina", ["power_clean", "deadlift"],
    [["wall_walk", "6", { you: "3" }], ["pistol_squat", "30", { you: "20", note: "alternate legs" }]]),
  W("run_wall_walk", "400s + wall walks", "2025-09-20", "RFT", { rounds: 5 }, "gym", "Hard breathing into careful inverted work", ["front_squat", "pull_up"],
    [["run", "400m"], ["wall_walk", "5", { you: "3" }]]),
  W("run_hspu", "400s + strict HSPU", "2024-05-24", "RFT", { rounds: 3 }, "gym", "Fast 400s that end in a precise press", ["front_squat", "power_clean"],
    [["run", "400m"], ["handstand_push_up", "15", { you: "7", note: "chest to wall" }]]),
  W("pistol_press_wall", "Pistol, DB press, wall walk", "2026-11-30", "FOR_TIME", { rounds: 4 }, "gym", "Balance, press, inversion under a high pulse", ["power_snatch", "deadlift"],
    [["pistol_squat", "18-14-10-6"], ["dumbbell_push_press", "18-14-10-6", { rx: 22.5 }], ["wall_walk", "4", { you: "2" }]]),
  W("c2b_push_up_lunge", "Strict chest-to-bar triplet", "2024-04-09", "RFT", { rounds: 3 }, "gym", "Strict upper body with loaded legs in between", ["power_clean", "push_press"],
    [["chest_to_bar_pull_up", "10", { you: "6", note: "strict" }], ["hand_release_push_up", "20"], ["dumbbell_walking_lunge", "30", { rx: 15 }]]),
  W("thruster_holds", "Thruster + holds", "2025-12-20", "RFT", { rounds: 5 }, "gym", "Pulse up on thrusters, then hold still anyway", ["power_clean", "pull_up"],
    [["thruster", "10"], ["l_sit", "20s"], ["handstand_hold", "30s"]], { bar: ["thruster", 0.53, 43] }),
  W("l_sit_run", "L-sit + 400s", "2025-07-08", "RFT", { rounds: 4 }, "gym", "Hold under tension, then loosen up at speed", ["power_clean", "front_squat", "deadlift"],
    [["l_sit", "60s", { note: "in as few holds as you can" }], ["run", "400m"]]),
  W("push_up_rack_lunge", "Push-ups + rack lunge", "2024-10-12", "RFT", { rounds: 3 }, "classic", "High-rep pushing and one long loaded lunge", ["power_clean", "pull_up"],
    [["push_up", "50", { you: "35" }], ["barbell_walking_lunge", "50m"]], { bar: ["barbell_walking_lunge", 0.64, 52] }),

  // ---------- with an erg: the machine has a job ----------
  W("row_deadlift", "Row + deadlift", "2024-04-26", "RFT", { rounds: 5 }, "classic", "Short fast rows into unbroken tens", ["overhead_press", "bench_press"],
    [["rower", "300m"], ["deadlift", "10"]], { bar: ["deadlift", 0.58, 102] }),
  W("row_bench", "Row + bench", "2025-11-17", "RFT", { rounds: 5 }, "long", "Pull hard, press hard; neither hurts the other", ["power_clean", "front_squat"],
    [["rower", "500m"], ["bench_press", "15"]], { bar: ["bench_press", 0.48, 61] }),
  W("row_ohs_descend", "Descending row + overhead squat", "2024-12-02", "CHIPPER", {}, "long", "Rows get shorter and must get faster", ["pull_up", "bench_press"],
    [["rower", "1000m"], ["overhead_squat", "21"], ["rower", "750m"], ["overhead_squat", "15"], ["rower", "500m"], ["overhead_squat", "9"], ["rower", "250m"]], { bar: ["overhead_squat", 0.57, 61] }),
  W("row_jerk_10", "Row + push jerk", "2025-10-24", "AMRAP", { min: 10 }, "classic", "Sprint the row, jerks in one set", ["front_squat", "pull_up"],
    [["row_cal", "15c"], ["push_jerk", "10"]], { bar: ["power_clean", 0.55, 61] }),
  W("row_thruster", "Row + thruster", "2026-07-15", "FOR_TIME", {}, "classic", "All legs and lungs: go out fast and hang on", ["pull_up", "power_snatch"],
    [["row_cal", "21-15-9", { note: "calories" }], ["thruster", "21-15-9"]], { bar: ["thruster", 0.5, 43] }),
  W("row_back_squat", "Long row + back squat", "2026-02-24", "FOR_TIME", { rounds: 3 }, "long", "Steady rows, then heavy squat sets", ["pull_up", "overhead_press"],
    [["row_cal", "75c", { you: "45c" }], ["back_squat", "21-15-9"]], { bar: ["back_squat", 0.52, 84] }),
  W("bench_bike", "Bench + bike countdown", "2025-05-13", "FOR_TIME", {}, "long", "Press strength while the legs do the breathing", ["power_clean", "front_squat"],
    [["bench_press", "21-18-15-12-9-6-3"], ["bike_cal", "21-18-15-12-9-6-3", { note: "calories" }]], { bar: ["bench_press", 0.55, 84] }),
  W("bike_clean_jerk", "Bike, clean and jerk, bike", "2024-11-04", "FOR_TIME", {}, "classic", "Hot start, heavy singles, empty the tank", ["pull_up", "bench_press"],
    [["bike_cal", "20c"], ["clean_and_jerk", "20"], ["bike_cal", "20c"]], { bar: ["power_clean", 0.68, 75] }),
  W("snatch_bike_snatch", "Snatch, bike, snatch", "2026-04-15", "FOR_TIME", {}, "sprint", "Two fast snatch sets around a hard bike", ["front_squat", "pull_up"],
    [["power_snatch", "15"], ["bike_cal", "30c", { you: "25c" }], ["power_snatch", "15"]], { bar: ["power_snatch", 0.65, 52] }),
  W("row_lunge_12", "Row + DB lunge, then max row", "2026-11-28", "AMRAP", { min: 12 }, "classic", "4 rounds fast, then max calories to 12:00", ["pull_up", "power_snatch"],
    [["row_cal", "15c", { total: 90, note: "4 rounds, then max" }], ["dumbbell_walking_lunge", "15m", { rx: 22.5, note: "4 rounds" }]], { goal: "4 rounds by 9:30, then 35+ calories" }),
];

const freeze = (o) => { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
/** @type {ReadonlyArray<object>} */
export const WODS = freeze(ENTRIES);
const BY_ID = new Map(WODS.map((w) => [w.id, w]));

// The coach's own metcons (metcon-design.js), loaded from storage at start and after each new one. Same entry format,
// plus `custom: true`, `createdAt` and `why`; ids start with "my_" so they never clash with the list above.
let customWods = [];
/** Replace the coach's own metcons known to this page. @param {object[]} entries */
export function setCustomWods(entries) {
  customWods = (Array.isArray(entries) ? entries : []).filter((w) => w && /^my_/.test(String(w.id)) && Array.isArray(w.items) && w.items.length).map(freeze);
}
/** CrossFit.com workouts plus the coach's own. */
export const allWods = () => (customWods.length ? [...WODS, ...customWods] : WODS);

/** The library entry for an id (or a name: "Grace", "open 25.1"), or null. */
export function getWod(idOrName) {
  const k = String(idOrName ?? "").trim();
  if (!k) return null;
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return BY_ID.get(k) ?? customWods.find((w) => w.id === k)
    ?? allWods().find((w) => norm(w.id) === norm(k) || norm(w.name) === norm(k)) ?? null;
}
