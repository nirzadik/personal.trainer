// Load-estimation data (CONTRACT-v4 Agent F): related-lift ratios, anchor cross-ratios, bodyweight strength
// standards and implement sizes. Pure data, no imports; core.estimateLoad reads it.
// Sources and rationale: docs/research/16-load-estimation.md (repo root).

/**
 * The anchor lifts. Every ratio chain ends at one of these, and each has a bodyweight standard (STANDARDS).
 * @type {ReadonlyArray<string>}
 */
export const ANCHORS = Object.freeze(["back_squat", "deadlift", "bench_press", "overhead_press", "barbell_row"]);

/**
 * Anchor ↔ anchor ratios (1RM of the key ÷ 1RM of the listed lift), used when an anchor has no data of its own.
 * Typical trained male: bench ≈ 0.63-0.9 × squat, deadlift ≈ 1.1-1.3 × squat, press ≈ 0.6-0.65 × bench.
 * @type {Readonly<Record<string, ReadonlyArray<[string, number]>>>}
 */
export const ANCHOR_CROSS = deepFreeze({
  back_squat: [["deadlift", 0.85], ["bench_press", 1.3]],
  deadlift: [["back_squat", 1.18], ["bench_press", 1.5]],
  bench_press: [["back_squat", 0.75], ["overhead_press", 1.6], ["barbell_row", 1.25]],
  overhead_press: [["bench_press", 0.63], ["back_squat", 0.47]],
  barbell_row: [["bench_press", 0.8], ["deadlift", 0.55]],
});

/**
 * Bodyweight strength standards: anchor 1RM as a multiple of bodyweight, by sex and level
 * [novice, late_novice, intermediate, advanced]. A blend of the ExRx/Kilgore-Rippetoe standards and the
 * StrengthLevel user-data tables (see the research note); "novice" here = a few months of consistent training.
 * @type {Readonly<Record<"male"|"female", Readonly<Record<string, ReadonlyArray<number>>>>>}
 */
export const STANDARDS = deepFreeze({
  male: {
    back_squat: [1.0, 1.25, 1.5, 2.0],
    deadlift: [1.25, 1.5, 1.8, 2.3],
    bench_press: [0.75, 0.95, 1.2, 1.5],
    overhead_press: [0.5, 0.6, 0.75, 0.95],
    barbell_row: [0.6, 0.75, 0.95, 1.2],
  },
  female: {
    back_squat: [0.75, 0.95, 1.15, 1.5],
    deadlift: [1.0, 1.2, 1.45, 1.85],
    bench_press: [0.45, 0.6, 0.75, 0.95],
    overhead_press: [0.3, 0.4, 0.5, 0.65],
    barbell_row: [0.4, 0.5, 0.65, 0.8],
  },
});
/** Level order of STANDARDS columns. */
export const LEVELS = Object.freeze(["novice", "late_novice", "intermediate", "advanced"]);
/** Bodyweight assumed when the profile has none (kg). */
export const DEFAULT_BODYWEIGHT = Object.freeze({ male: 78, female: 64, unknown: 70 });

/**
 * Related-lift ratios: for each loaded exercise, `"anchor:ratio anchor:ratio …"`, closest relation first.
 * ratio = this exercise's 1RM ÷ the listed lift's 1RM. Dumbbell / kettlebell loads are PER HAND (one implement);
 * single-implement lifts (goblet squat, DB snatch, KB swing, single DB overhead extension) are that one implement.
 * The first listed lift with data wins; every entry lists at least one ANCHORS lift so a standard always applies.
 * Exercises in WORKING (carries, sleds, swings) give a working load directly, not a 1RM.
 * @type {Readonly<Record<string, string>>}
 */
export const RATIOS = deepFreeze({
  // ---- squat (anchor back squat)
  front_squat: "back_squat:0.85 squat_clean:1.15",
  safety_bar_squat: "back_squat:0.9",
  box_squat: "back_squat:0.95",
  pause_squat: "back_squat:0.85",
  overhead_squat: "power_snatch:1.15 back_squat:0.6 overhead_press:0.95",
  zercher_squat: "back_squat:0.75 front_squat:0.9",
  goblet_squat: "front_squat:0.38 back_squat:0.32",
  dumbbell_front_squat: "front_squat:0.3 back_squat:0.25",
  kettlebell_front_squat: "front_squat:0.3 back_squat:0.25",
  hack_squat: "back_squat:0.9",
  leg_press: "back_squat:1.8",
  smith_squat: "back_squat:1.0",
  belt_squat: "back_squat:0.9",
  landmine_squat: "back_squat:0.5",
  sandbag_squat: "front_squat:0.7 back_squat:0.6",
  thruster: "overhead_press:1.15 front_squat:0.7 back_squat:0.6",
  dumbbell_thruster: "thruster:0.35 dumbbell_shoulder_press:0.95 overhead_press:0.4 back_squat:0.22",
  kettlebell_thruster: "dumbbell_thruster:1.0 kettlebell_press:0.95 overhead_press:0.38",
  // ---- hinge (anchor deadlift)
  sumo_deadlift: "deadlift:1.0",
  trap_bar_deadlift: "deadlift:1.05",
  romanian_deadlift: "deadlift:0.7",
  dumbbell_romanian_deadlift: "romanian_deadlift:0.42 deadlift:0.3",
  stiff_leg_deadlift: "romanian_deadlift:0.95 deadlift:0.65",
  single_leg_rdl: "dumbbell_romanian_deadlift:0.6 deadlift:0.18",
  dumbbell_deadlift: "deadlift:0.35",
  kettlebell_deadlift: "deadlift:0.4",
  good_morning: "deadlift:0.45 back_squat:0.5",
  rack_pull: "deadlift:1.1",
  hip_thrust: "deadlift:1.1 back_squat:1.3",
  dumbbell_hip_thrust: "hip_thrust:0.35 deadlift:0.4",
  machine_hip_thrust: "hip_thrust:0.9 deadlift:1.0",
  kettlebell_swing: "deadlift:0.2",
  american_kettlebell_swing: "kettlebell_swing:0.85 deadlift:0.17",
  cable_pull_through: "deadlift:0.35",
  sandbag_over_shoulder: "deadlift:0.6",
  sumo_deadlift_high_pull: "power_clean:0.7 deadlift:0.45",
  back_extension: "deadlift:0.25",
  // ---- lunge (anchor back squat; DB loads per hand)
  barbell_walking_lunge: "back_squat:0.5",
  dumbbell_walking_lunge: "bulgarian_split_squat:1.0 back_squat:0.22",
  barbell_reverse_lunge: "back_squat:0.55",
  overhead_walking_lunge: "overhead_press:0.4",
  dumbbell_step_up: "bulgarian_split_squat:0.9 back_squat:0.2",
  dumbbell_box_step_over: "bulgarian_split_squat:0.9 back_squat:0.2",
  single_leg_press: "leg_press:0.45 back_squat:0.8",
  bulgarian_split_squat: "dumbbell_walking_lunge:1.0 back_squat:0.22",
  split_squat: "bulgarian_split_squat:1.15 back_squat:0.25",
  reverse_lunge: "bulgarian_split_squat:1.1 back_squat:0.24",
  lunge: "bulgarian_split_squat:1.0 back_squat:0.22",
  walking_lunge: "dumbbell_walking_lunge:1.0 back_squat:0.22",
  step_up: "dumbbell_step_up:1.0 back_squat:0.2",
  lateral_lunge: "bulgarian_split_squat:0.8 back_squat:0.18",
  // ---- horizontal push (anchor bench press; DB per hand)
  incline_bench_press: "bench_press:0.82",
  close_grip_bench_press: "bench_press:0.88",
  floor_press: "bench_press:0.9",
  dumbbell_floor_press: "dumbbell_bench_press:1.0 bench_press:0.36",
  dumbbell_bench_press: "bench_press:0.37 incline_dumbbell_press:1.15",
  incline_dumbbell_press: "dumbbell_bench_press:0.87 bench_press:0.32",
  machine_chest_press: "bench_press:0.9",
  smith_bench_press: "bench_press:0.95",
  // ---- vertical push (anchor overhead press)
  push_press: "overhead_press:1.3",
  dumbbell_shoulder_press: "overhead_press:0.4 dumbbell_bench_press:0.7",
  arnold_press: "dumbbell_shoulder_press:0.85 overhead_press:0.34",
  kettlebell_press: "dumbbell_shoulder_press:0.95 overhead_press:0.38",
  machine_shoulder_press: "overhead_press:1.0",
  landmine_press: "overhead_press:0.6",
  dumbbell_push_press: "dumbbell_shoulder_press:1.25 overhead_press:0.5",
  // ---- horizontal / vertical pull (anchor barbell row)
  barbell_row: "bench_press:0.8",
  pendlay_row: "barbell_row:0.95",
  dumbbell_row: "barbell_row:0.45 bench_press:0.36",
  chest_supported_row: "dumbbell_row:0.75 barbell_row:0.35",
  seated_cable_row: "barbell_row:0.9",
  machine_row: "barbell_row:0.9",
  t_bar_row: "barbell_row:0.8",
  renegade_row: "dumbbell_row:0.45 barbell_row:0.2",
  lat_pulldown: "barbell_row:0.85",
  dumbbell_pullover: "dumbbell_bench_press:0.65 bench_press:0.25",
  // ---- carries (working load per hand for ~30-60 s)
  farmer_carry: "deadlift:0.35",
  suitcase_carry: "farmer_carry:0.8 deadlift:0.28",
  front_rack_carry: "farmer_carry:0.55 back_squat:0.18",
  overhead_carry: "dumbbell_shoulder_press:0.75 overhead_press:0.3",
  sandbag_carry: "deadlift:0.5",
  sled_push: "back_squat:0.6",
  sled_drag: "back_squat:0.5",
  // ---- core / isolation
  cable_crunch: "deadlift:0.35",
  pallof_press: "bench_press:0.15",
  cable_woodchop: "bench_press:0.2",
  landmine_rotation: "overhead_press:0.3",
  turkish_get_up: "kettlebell_press:0.85 overhead_press:0.3",
  lateral_raise: "dumbbell_shoulder_press:0.38 overhead_press:0.15",
  cable_lateral_raise: "overhead_press:0.1",
  front_raise: "dumbbell_shoulder_press:0.45 overhead_press:0.18",
  upright_row: "overhead_press:0.6 barbell_row:0.5",
  rear_delt_fly: "dumbbell_row:0.25 barbell_row:0.1",
  reverse_pec_deck: "barbell_row:0.4",
  face_pull: "barbell_row:0.35",
  external_rotation: "overhead_press:0.08",
  shrug: "deadlift:0.8",
  dumbbell_fly: "dumbbell_bench_press:0.5 bench_press:0.18",
  cable_fly: "bench_press:0.2",
  pec_deck: "bench_press:0.5",
  barbell_curl: "barbell_row:0.45 bench_press:0.4",
  ez_bar_curl: "barbell_curl:1.0 barbell_row:0.45",
  dumbbell_curl: "barbell_curl:0.45 barbell_row:0.2",
  hammer_curl: "dumbbell_curl:1.1 barbell_row:0.22",
  incline_dumbbell_curl: "dumbbell_curl:0.85 barbell_row:0.17",
  concentration_curl: "dumbbell_curl:0.85 barbell_row:0.17",
  spider_curl: "dumbbell_curl:0.75 barbell_row:0.15",
  zottman_curl: "dumbbell_curl:0.7 barbell_row:0.14",
  tate_press: "dumbbell_bench_press:0.4 bench_press:0.14",
  jefferson_curl: "deadlift:0.1",
  preacher_curl: "barbell_curl:0.85 barbell_row:0.38",
  cable_curl: "barbell_curl:0.9 barbell_row:0.4",
  triceps_pushdown: "bench_press:0.35",
  overhead_triceps_extension: "bench_press:0.25",
  skull_crusher: "close_grip_bench_press:0.4 bench_press:0.35",
  dumbbell_kickback: "bench_press:0.08",
  leg_extension: "back_squat:0.5",
  seated_leg_curl: "deadlift:0.35",
  lying_leg_curl: "deadlift:0.3",
  standing_calf_raise: "back_squat:0.9",
  seated_calf_raise: "back_squat:0.5",
  leg_press_calf_raise: "leg_press:0.6 back_squat:1.1",
  hip_abduction: "back_squat:0.5",
  adductor_machine: "back_squat:0.5",
  cable_kickback: "deadlift:0.1",
  straight_arm_pulldown: "lat_pulldown:0.4 barbell_row:0.35",
  wrist_curl: "barbell_curl:0.7 bench_press:0.3",
  reverse_curl: "barbell_curl:0.7 barbell_row:0.3",
  // ---- olympic lifts and their dumbbell / kettlebell versions (anchor back squat, deadlift, press)
  power_clean: "squat_clean:0.85 hang_power_clean:1.05 back_squat:0.68 deadlift:0.58 front_squat:0.8",
  hang_power_clean: "power_clean:0.95 squat_clean:0.8 back_squat:0.65 deadlift:0.55",
  squat_clean: "clean_and_jerk:1.05 front_squat:0.88 back_squat:0.78 deadlift:0.65",
  hang_squat_clean: "squat_clean:0.95 back_squat:0.74",
  power_snatch: "squat_snatch:0.85 power_clean:0.8 back_squat:0.54 overhead_press:0.85",
  hang_power_snatch: "power_snatch:0.95 back_squat:0.51",
  squat_snatch: "clean_and_jerk:0.8 squat_clean:0.8 back_squat:0.62",
  clean_and_jerk: "squat_clean:0.95 back_squat:0.75",
  push_jerk: "clean_and_jerk:1.0 push_press:1.1 overhead_press:1.4 back_squat:0.75",
  split_jerk: "clean_and_jerk:1.05 push_jerk:1.05 overhead_press:1.45",
  cluster: "thruster:1.0 squat_clean:0.75 overhead_press:1.1 back_squat:0.55",
  dumbbell_snatch: "power_snatch:0.45 dumbbell_push_press:0.85 overhead_press:0.42 back_squat:0.23",
  dumbbell_hang_clean: "power_clean:0.33 hang_power_clean:0.35 back_squat:0.22",
  dumbbell_clean_and_jerk: "dumbbell_push_press:0.9 overhead_press:0.45",
  devil_press: "dumbbell_snatch:0.7 overhead_press:0.3 deadlift:0.15",
  dumbbell_man_maker: "dumbbell_thruster:0.85 overhead_press:0.28",
  kettlebell_snatch: "dumbbell_snatch:0.9 overhead_press:0.38",
  kettlebell_clean: "dumbbell_hang_clean:1.1 deadlift:0.28",
  kettlebell_clean_and_press: "kettlebell_press:1.0 overhead_press:0.38",
  sandbag_clean: "power_clean:0.8 deadlift:0.5",
});

/**
 * Exercises whose ratio gives a working load (carries for ~30-60 s, sleds, kettlebell swings for 10-20 reps):
 * no rep conversion.
 * @type {ReadonlySet<string>}
 */
export const WORKING = Object.freeze(new Set(["farmer_carry", "suitcase_carry", "front_rack_carry", "overhead_carry", "sandbag_carry", "sled_push", "sled_drag", "kettlebell_swing", "american_kettlebell_swing"]));

/**
 * Dumbbell / kettlebell exercises done with ONE implement (the load is that dumbbell or bell, not "per hand").
 * @type {ReadonlySet<string>}
 */
export const SINGLE_IMPLEMENT = Object.freeze(new Set(["goblet_squat", "dumbbell_snatch", "kettlebell_snatch", "kettlebell_swing", "american_kettlebell_swing",
  "kettlebell_deadlift", "kettlebell_clean", "dumbbell_hip_thrust", "single_leg_rdl", "suitcase_carry", "overhead_walking_lunge", "turkish_get_up",
  "dumbbell_pullover", "overhead_triceps_extension"]));

/**
 * Fixed implements (balls): a sex-based default and range (kg), from the CrossFit standards (wall ball 9 / 6 kg)
 * and common gym sizes. [male, female].
 * @type {Readonly<Record<string, { male: [number, number, number], female: [number, number, number] }>>}
 */
export const FIXED_IMPLEMENTS = deepFreeze({
  wall_ball: { male: [9, 6, 9], female: [6, 4, 6] },
  med_ball_slam: { male: [12, 9, 15], female: [8, 6, 10] },
  med_ball_clean: { male: [12, 9, 20], female: [9, 6, 12] },
  rotational_med_ball_throw: { male: [6, 4, 8], female: [4, 3, 6] },
  medicine_ball_carry: { male: [14, 9, 20], female: [9, 6, 14] },
});

/** Kettlebell sizes (kg) used when a location lists none. */
export const KETTLEBELL_SIZES = Object.freeze([4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 36, 40, 48]);

/**
 * Implement rounding: step (kg) and minimum load. Barbell steps of 2.5 (1.25 kg plates per side), dumbbells 2.5
 * (the common fixed-DB step; adjustable DBs can go finer), machines and stacks 5, cables 2.5.
 * @type {Readonly<Record<string, { step: number, min: number }>>}
 */
export const IMPLEMENTS = deepFreeze({
  barbell: { step: 2.5, min: 20 },
  ez_bar: { step: 2.5, min: 10 },
  trap_bar: { step: 2.5, min: 25 },
  safety_squat_bar: { step: 2.5, min: 25 },
  landmine: { step: 2.5, min: 5 },
  dumbbells: { step: 2.5, min: 2.5 },
  kettlebell: { step: 4, min: 4 },
  plates: { step: 5, min: 5 },
  sandbag: { step: 5, min: 10 },
  sled: { step: 5, min: 10 },
  machine: { step: 5, min: 5 },
  cable: { step: 2.5, min: 2.5 },
});

/**
 * Cross-implement factors: a barbell 1RM to one dumbbell / kettlebell (per hand) and back. Used when an "any"
 * exercise (shrug, curl, upright row…) is done with another implement than its ratio assumes.
 */
export const PER_HAND_OF_BARBELL = 0.42;

function deepFreeze(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
