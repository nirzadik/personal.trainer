// Metcon loads (CONTRACT-v4, Agent E): CrossFit Rx standards per movement and stimulus tier, and the owner's own
// ("adv") load from their history. Pure: no DOM, no platform calls; depends on catalog.js only (core.js imports
// this module, so it must not import core.js).
//
// Rx numbers are CrossFit's own, in kg as the CrossFit Games scorecards convert them (95 lb = 43 kg, 135 = 61,
// 185 = 84, 225 = 102; DB 50/35 lb = 22.5/15 kg; KB 53/35 lb = 24/16 kg; wall ball 20/14 lb = 9/6 kg to
// 10/9 ft = 3.05/2.74 m; box 24/20 in = 61/51 cm). Sources and the tier evidence: docs/research/15-crossfit-loads.md.
//
// The adv load: (1) the movement's last logged metcon load (Session.conditioning[].items), else (2) its own strength
// e1RM (logged sets or profile.experience.knownLifts) × the tier's % of 1RM, else (3) a related lift's e1RM × a
// ratio × that %, else (4) Rx × an experience factor (CrossFit.com's intermediate ≈ 60-70 % and beginner ≈ 35-45 %
// of Rx). Then capped at Rx and by the location's kit (dumbbellMaxKg, kettlebellsKg), rounded to the implement.
// Never null for a loaded movement. Integrator: when core.estimateLoad (Agent F) exists, step (3) may delegate to it.

import { getExercise, findExercise, usesExternalLoad } from "./catalog.js";

/** Stimulus tiers, by CrossFit's unbroken-set definitions: light ≥ 20 reps fresh, moderate 6-19, heavy ≤ 5. */
export const METCON_TIERS = Object.freeze(["light", "moderate", "heavy"]);

/**
 * Rx loads in kg per implement family and tier: [male, female]. DB / KB loads are per implement (per hand).
 * @type {Readonly<Record<string, Readonly<Record<string, readonly [number, number]>>>>}
 */
export const RX_FAMILIES = deepFreeze({
  barbell: { light: [43, 29], moderate: [61, 43], heavy: [84, 57] },        // 95/65, 135/95, 185/125 lb
  bb_overhead: { light: [34, 25], moderate: [61, 43], heavy: [84, 57] },    // snatch / jerk / push press: 75/55 light (Fight Gone Bad)
  sdhp: { light: [34, 25], moderate: [43, 29], heavy: [61, 43] },           // sumo deadlift high pull: 75/55, 95/65
  deadlift: { light: [61, 43], moderate: [84, 57], heavy: [102, 70] },      // 135/95, 185/125, 225/155 (Diane)
  dumbbell: { light: [15, 10], moderate: [22.5, 15], heavy: [32, 22.5] },   // 35/20(≈10 kg metric), 50/35, 70/50 lb
  kettlebell: { light: [16, 12], moderate: [24, 16], heavy: [32, 24] },     // 35/26, 53/35, 70/53 lb
  medball: { light: [6, 4], moderate: [9, 6], heavy: [14, 9] },             // 14/10, 20/14, 30/20 lb
  sandbag: { light: [45, 34], moderate: [68, 45], heavy: [68, 45] },        // 150/100 lb
});

/** Share of the movement's 1RM used per tier for the owner's load (light ≥ 20 unbroken ≈ 50 %, moderate ≈ 60 %, heavy ≤ 5 ≈ 75 %). */
export const TIER_PCT_1RM = Object.freeze({ light: 0.5, moderate: 0.6, heavy: 0.75 });

const BB = (family, related, extra = {}) => ({ family, implement: "barbell", count: 1, related, ...extra });
const DB = (count, related, extra = {}) => ({ family: "dumbbell", implement: "dumbbell", count, related, ...extra });
const KB = (related, extra = {}) => ({ family: "kettlebell", implement: "kettlebell", count: 1, related, ...extra });
const MB = (extra = {}) => ({ family: "medball", implement: "medball", count: 1, related: [], ...extra });
const SB = (related) => ({ family: "sandbag", implement: "sandbag", count: 1, related });
const BOX = { rxNote: ["61 cm box", "51 cm box"] };

/**
 * Loaded metcon movements: implement family, implements per rep (2 = a pair of DBs), the related lifts that
 * estimate this movement's 1RM ([exerciseId, ratio]: 1RM here ≈ ratio × that lift's e1RM; per hand for DB / KB),
 * an optional fallback implement when the location lacks the first, a default tier, and non-load standards.
 * Ratios are conservative strength-coach rules of thumb (e.g. front squat ≈ 0.85 × back squat, power clean ≈
 * 0.65 × back squat, push press ≈ 1.3 × strict press); see docs/research/15-crossfit-loads.md §4.
 * @type {Readonly<Record<string, object>>}
 */
export const METCON_MOVES = deepFreeze({
  thruster: BB("barbell", [["front_squat", 0.8], ["back_squat", 0.68], ["push_press", 0.9], ["overhead_press", 1.15]]),
  overhead_squat: BB("barbell", [["power_snatch", 1.3], ["front_squat", 0.76], ["back_squat", 0.65], ["overhead_press", 1.1]]),
  front_squat: BB("barbell", [["back_squat", 0.85]]),
  back_squat: BB("barbell", [["front_squat", 1.18], ["deadlift", 0.85]]),
  power_clean: BB("barbell", [["hang_power_clean", 1.05], ["squat_clean", 0.87], ["front_squat", 0.76], ["back_squat", 0.65], ["deadlift", 0.6]]),
  hang_power_clean: BB("barbell", [["power_clean", 0.95], ["squat_clean", 0.83], ["front_squat", 0.72], ["back_squat", 0.62], ["deadlift", 0.57]]),
  squat_clean: BB("barbell", [["power_clean", 1.15], ["front_squat", 0.88], ["back_squat", 0.75]]),
  hang_squat_clean: BB("barbell", [["squat_clean", 0.95], ["power_clean", 1.1], ["front_squat", 0.84], ["back_squat", 0.71]]),
  clean_and_jerk: BB("barbell", [["power_clean", 0.95], ["squat_clean", 0.92], ["back_squat", 0.62], ["overhead_press", 1.15]]),
  cluster: BB("barbell", [["thruster", 1], ["squat_clean", 0.85], ["front_squat", 0.75], ["back_squat", 0.64]]),
  barbell_walking_lunge: BB("barbell", [["back_squat", 0.6], ["front_squat", 0.7]]),
  overhead_walking_lunge: BB("barbell", [["overhead_press", 0.7], ["push_press", 0.55]], { alt: { implement: "dumbbell", family: "dumbbell", count: 1, related: [["overhead_press", 0.35]] } }),
  power_snatch: BB("bb_overhead", [["hang_power_snatch", 1.05], ["power_clean", 0.78], ["overhead_squat", 0.75], ["back_squat", 0.5], ["overhead_press", 0.9]]),
  hang_power_snatch: BB("bb_overhead", [["power_snatch", 0.95], ["power_clean", 0.74], ["back_squat", 0.48], ["overhead_press", 0.85]]),
  squat_snatch: BB("bb_overhead", [["power_snatch", 1.15], ["overhead_squat", 0.85], ["back_squat", 0.55]]),
  push_press: BB("bb_overhead", [["overhead_press", 1.3], ["push_jerk", 0.9]]),
  push_jerk: BB("bb_overhead", [["push_press", 1.1], ["overhead_press", 1.4]]),
  split_jerk: BB("bb_overhead", [["push_jerk", 1.05], ["push_press", 1.15], ["overhead_press", 1.45]]),
  overhead_press: BB("bb_overhead", [["push_press", 0.77], ["bench_press", 0.65]], { tier: "light" }),
  sumo_deadlift_high_pull: BB("sdhp", [["power_clean", 0.85], ["deadlift", 0.5], ["back_squat", 0.55]], { alt: { implement: "kettlebell", family: "kettlebell", count: 1, related: [["deadlift", 0.35]] } }),
  deadlift: BB("deadlift", [["back_squat", 1.15], ["trap_bar_deadlift", 0.95], ["romanian_deadlift", 1.35]]),
  sumo_deadlift: BB("deadlift", [["deadlift", 1], ["back_squat", 1.15]]),
  dumbbell_thruster: DB(2, [["kettlebell_thruster", 1], ["dumbbell_push_press", 1], ["dumbbell_shoulder_press", 1.2], ["thruster", 0.4], ["overhead_press", 0.46], ["front_squat", 0.3]]),
  dumbbell_front_squat: DB(2, [["front_squat", 0.35], ["back_squat", 0.3]]),
  dumbbell_push_press: DB(2, [["dumbbell_shoulder_press", 1.25], ["push_press", 0.4], ["overhead_press", 0.52]]),
  dumbbell_hang_clean: DB(2, [["power_clean", 0.4], ["hang_power_clean", 0.42], ["deadlift", 0.3]]),
  dumbbell_walking_lunge: DB(2, [["dumbbell_step_up", 1], ["back_squat", 0.28]]),
  dumbbell_step_up: DB(2, [["dumbbell_walking_lunge", 1], ["back_squat", 0.28]]),
  dumbbell_box_step_over: DB(1, [["back_squat", 0.42]], BOX),
  devil_press: DB(2, [["dumbbell_snatch", 0.85], ["power_clean", 0.33], ["overhead_press", 0.38]]),
  dumbbell_man_maker: DB(2, [["devil_press", 0.95], ["overhead_press", 0.35]]),
  dumbbell_snatch: DB(1, [["kettlebell_snatch", 1], ["power_snatch", 0.45], ["power_clean", 0.38], ["dumbbell_shoulder_press", 1.15], ["overhead_press", 0.46]]),
  dumbbell_clean_and_jerk: DB(1, [["dumbbell_snatch", 1.05], ["power_clean", 0.4], ["overhead_press", 0.48]]),
  dumbbell_deadlift: DB(2, [["deadlift", 0.45], ["dumbbell_romanian_deadlift", 1.2]]),
  renegade_row: DB(2, [["dumbbell_row", 0.7]], { tier: "light" }),
  farmer_carry: DB(2, [["deadlift", 0.45], ["trap_bar_deadlift", 0.42]], { tier: "heavy", alt: { implement: "kettlebell", family: "kettlebell", count: 2, related: [["deadlift", 0.45]] } }),
  suitcase_carry: DB(1, [["deadlift", 0.35]], { alt: { implement: "kettlebell", family: "kettlebell", count: 1, related: [["deadlift", 0.35]] } }),
  front_rack_carry: KB([["front_squat", 0.3]], { count: 2, alt: { implement: "dumbbell", family: "dumbbell", count: 2, related: [["front_squat", 0.3]] } }),
  overhead_carry: DB(1, [["overhead_press", 0.4]], { alt: { implement: "kettlebell", family: "kettlebell", count: 1, related: [["overhead_press", 0.4]] } }),
  kettlebell_swing: KB([["american_kettlebell_swing", 1.15], ["deadlift", 0.35], ["romanian_deadlift", 0.45], ["back_squat", 0.35]]),
  american_kettlebell_swing: KB([["kettlebell_swing", 0.85], ["deadlift", 0.3]]),
  goblet_squat: KB([["kettlebell_front_squat", 1.2], ["front_squat", 0.4], ["back_squat", 0.35]], { alt: { implement: "dumbbell", family: "dumbbell", count: 1, related: [["front_squat", 0.4], ["back_squat", 0.35]] } }),
  kettlebell_snatch: KB([["dumbbell_snatch", 1], ["overhead_press", 0.46]]),
  kettlebell_clean: KB([["power_clean", 0.42], ["deadlift", 0.35]]),
  kettlebell_clean_and_press: KB([["kettlebell_press", 1], ["overhead_press", 0.42]]),
  kettlebell_press: KB([["overhead_press", 0.42]]),
  kettlebell_thruster: KB([["dumbbell_thruster", 1], ["overhead_press", 0.46]]),
  kettlebell_front_squat: KB([["goblet_squat", 0.85], ["front_squat", 0.38], ["back_squat", 0.33]]),
  kettlebell_deadlift: KB([["deadlift", 0.4]], { tier: "heavy" }),
  turkish_get_up: KB([["overhead_press", 0.35]], { tier: "light" }),
  wall_ball: MB({ rxNote: ["to 3.05 m", "to 2.74 m"] }),
  med_ball_clean: MB(),
  medicine_ball_carry: MB({ tier: "heavy" }),
  med_ball_slam: MB({ tier: "heavy" }),
  rotational_med_ball_throw: MB({ tier: "light" }),
  sandbag_clean: SB([["power_clean", 0.9], ["deadlift", 0.5]]),
  sandbag_over_shoulder: SB([["deadlift", 0.55]]),
  sandbag_squat: SB([["front_squat", 0.7], ["back_squat", 0.6]]),
  sandbag_carry: SB([["deadlift", 0.6]]),
});

/** Unloaded moves whose catalog equipment still lists a load tool or bench (they are bodyweight in a metcon). */
const NOT_LOADED = new Set(["bar_facing_burpee", "lateral_burpee_over_dumbbell", "inverted_row", "box_pike_push_up"]);
/** Box standards for non-loaded moves (CrossFit Rx: 24 / 20 in). */
const BOX_MOVES = new Set(["box_jump", "box_jump_over", "burpee_box_jump_over"]);

/**
 * Named benchmark workouts with fixed Rx loads, [male, female] kg, from crossfit.com/benchmark/<name> and the
 * 2026 CrossFit.com posts (docs/research/15-crossfit-loads.md §2). The name is matched in the workout title or the
 * block notes. `box` overrides the box height note.
 * @type {Readonly<Record<string, { loads: Record<string, [number, number]>, box?: [string, string] }>>}
 */
export const BENCHMARKS = deepFreeze({
  Fran: { loads: { thruster: [43, 29] } },
  Grace: { loads: { clean_and_jerk: [61, 43], power_clean: [61, 43] } },
  Isabel: { loads: { power_snatch: [61, 43], squat_snatch: [61, 43], hang_power_snatch: [61, 43] } },
  Elizabeth: { loads: { squat_clean: [61, 43], power_clean: [61, 43], hang_squat_clean: [61, 43], hang_power_clean: [61, 43] } },
  Diane: { loads: { deadlift: [102, 70] } },
  DT: { loads: { deadlift: [70, 47.5], hang_power_clean: [70, 47.5], push_jerk: [70, 47.5] } },
  Karen: { loads: { wall_ball: [9, 6] } },
  Nancy: { loads: { overhead_squat: [43, 29] } },
  Helen: { loads: { kettlebell_swing: [24, 16], american_kettlebell_swing: [24, 16] } },
  "Fight Gone Bad": { loads: { wall_ball: [9, 6], sumo_deadlift_high_pull: [34, 25], push_press: [34, 25] }, box: ["51 cm box", "51 cm box"] },
  Andi: { loads: { hang_power_snatch: [29, 20], push_press: [29, 20], sumo_deadlift_high_pull: [29, 20], front_squat: [29, 20] } },
});
const BENCHMARK_RE = new RegExp(`(^|[^A-Za-z])(${Object.keys(BENCHMARKS).sort((a, b) => b.length - a.length).join("|")})(?![A-Za-z])`);

/** Standard kettlebell sizes (kg), used when a location lists none. */
const KB_SIZES = [4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 36, 40, 48];
/** Common medicine / wall ball sizes (kg). */
const BALL_SIZES = [3, 4, 5, 6, 7, 8, 9, 10, 12, 14];
/** Default load when nothing is known and there is no Rx (an empty bar, light DBs / KB / ball). */
const DEFAULT_KG = { barbell: [20, 15], dumbbell: [10, 7.5], kettlebell: [12, 8], medball: [6, 4], sandbag: [20, 15], other: [10, 5] };
/** Days of metcon / strength history that count. */
const HISTORY_DAYS = 365;

const num = (x) => (x == null || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const r1 = (x) => Math.round(x * 10) / 10;

function deepFreeze(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** "female" → 1, anything else → 0 (index into [male, female]). */
const sexIdx = (sex) => (String(sex || "").toLowerCase().startsWith("f") ? 1 : 0);

/**
 * The movement's metcon spec (family, implement, count, related lifts), or null for an unloaded / unknown move.
 * With `equipment` (a Set of EQUIPMENT ids at the location) the fallback implement is used when the first is absent.
 * @param {string} exerciseId
 * @param {Set<string>|string[]|null} [equipment]
 * @returns {{ family: string, implement: string, count: number, related: Array<[string, number]>, tier?: string, rxNote?: string[] }|null}
 */
export function metconMove(exerciseId, equipment = null) {
  const m = METCON_MOVES[exerciseId];
  if (!m) return null;
  const eq = equipment ? (equipment instanceof Set ? equipment : new Set(equipment)) : null;
  const toolOf = { barbell: "barbell", dumbbell: "dumbbells", kettlebell: "kettlebell" };
  if (m.alt && eq && eq.size && toolOf[m.implement] && !eq.has(toolOf[m.implement]) && eq.has(toolOf[m.alt.implement])) {
    return { ...m, ...m.alt, alt: undefined };
  }
  return m;
}

/**
 * True when the movement takes an external load in a metcon (so it needs an Rx and a personal load).
 * @param {string} exerciseId
 * @returns {boolean}
 */
export function isLoadedMove(exerciseId) {
  if (!exerciseId) return false;
  if (METCON_MOVES[exerciseId]) return true;
  if (NOT_LOADED.has(exerciseId)) return false;
  const ex = getExercise(exerciseId);
  if (!ex || ["plyo", "cardio", "gymnastics"].includes(ex.pattern)) return false;
  return usesExternalLoad(ex);
}

/**
 * The named benchmark in a text (workout title, block notes), or null. Names are matched case-sensitively as
 * CrossFit writes them ("Fran", "DT", "Fight Gone Bad").
 * @param {...string} texts
 * @returns {string|null}
 */
export function benchmarkOf(...texts) {
  for (const t of texts) {
    const m = BENCHMARK_RE.exec(String(t ?? ""));
    if (m) return m[2];
  }
  return null;
}

/**
 * The item's stimulus tier: its own `tier` when valid, else the move's default, else from the reps by CrossFit's
 * unbroken-set bands for barbells (≥ 15 → light, ≤ 5 → heavy, else moderate); DB / KB / ball standards default
 * to "moderate" (the Rx standard).
 * @param {object} item CondItem
 * @returns {"light"|"moderate"|"heavy"}
 */
export function inferTier(item) {
  const t = String(item?.tier ?? "").toLowerCase();
  if (METCON_TIERS.includes(t)) return t;
  const m = METCON_MOVES[item?.exerciseId];
  if (m?.tier) return m.tier;
  if (!m || m.implement !== "barbell") return "moderate";
  const reps = num(item?.reps);
  if (reps == null) return "moderate";
  return reps >= 15 ? "light" : reps <= 5 ? "heavy" : "moderate";
}

/**
 * CrossFit's Rx load for a movement, in kg for the owner's sex (DB / KB per implement), or null for an unloaded
 * or unknown move. A named benchmark's fixed load wins over the tier.
 * @param {string} exerciseId
 * @param {{ sex?: string|null, tier?: string, benchmark?: string|null, equipment?: Set<string>|null }} [opts]
 * @returns {number|null}
 */
export function rxLoad(exerciseId, { sex = null, tier = "moderate", benchmark = null, equipment = null } = {}) {
  const i = sexIdx(sex);
  const bm = benchmark && BENCHMARKS[benchmark]?.loads?.[exerciseId];
  if (bm) return bm[i];
  const m = metconMove(exerciseId, equipment);
  if (!m) return null;
  const fam = RX_FAMILIES[m.family];
  const t = METCON_TIERS.includes(tier) ? tier : "moderate";
  return fam?.[t]?.[i] ?? null;
}

/**
 * Non-load Rx standard for the owner's sex: box height, wall-ball target. Null when none.
 * @param {string} exerciseId
 * @param {{ sex?: string|null, benchmark?: string|null }} [opts]
 * @returns {string|null}
 */
export function rxNote(exerciseId, { sex = null, benchmark = null } = {}) {
  const i = sexIdx(sex);
  const bmBox = benchmark && BENCHMARKS[benchmark]?.box;
  if (BOX_MOVES.has(exerciseId)) return (bmBox || BOX.rxNote)[i];
  const m = METCON_MOVES[exerciseId];
  if (exerciseId === "dumbbell_box_step_over" && bmBox) return bmBox[i];
  return m?.rxNote?.[i] ?? null;
}

// ---------------------------------------------------------------------------------------------- history

const dateOf = (s) => (typeof s?.date === "string" ? s.date : "");
function daysBefore(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}
const epley = (load, reps, rir = 0) => {
  const total = reps + (num(rir) || 0);
  return total <= 1 ? load : load * (1 + total / 30);
};

/**
 * The movement's most recent metcon load (Session.conditioning[].items), or null.
 * @param {object[]} sessions
 * @param {string} exerciseId
 * @param {string} [today] YYYY-MM-DD; sessions after it and older than a year are ignored
 * @returns {{ loadKg: number, date: string }|null}
 */
export function lastMetconLoad(sessions, exerciseId, today = "") {
  const from = today ? daysBefore(today, HISTORY_DAYS) : "";
  let best = null;
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!isObj(s) || s.status === "missed") continue;
    const d = dateOf(s);
    if ((today && d > today) || (from && d < from)) continue;
    for (const c of Array.isArray(s.conditioning) ? s.conditioning : []) {
      for (const it of Array.isArray(c?.items) ? c.items : []) {
        const kg = num(it?.loadKg);
        if (it?.exerciseId === exerciseId && kg > 0 && (!best || d >= best.date)) best = { loadKg: kg, date: d };
      }
    }
  }
  return best;
}

/**
 * Best recent e1RM of a lift (Epley with reps + RIR, sets of ≤ 12 reps; warm-ups and bodyweight sets skipped) from
 * logged strength sets in the last year, else from profile.experience.knownLifts.
 * @param {object[]} sessions
 * @param {string} exerciseId
 * @param {{ profile?: object|null, today?: string }} [opts]
 * @returns {{ e1rm: number, source: "history"|"profile", text: string }|null}
 */
export function liftE1rm(sessions, exerciseId, { profile = null, today = "" } = {}) {
  const from = today ? daysBefore(today, HISTORY_DAYS) : "";
  let best = null;
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!isObj(s)) continue;
    const d = dateOf(s);
    if ((today && d > today) || (from && d < from)) continue;
    for (const e of Array.isArray(s.strength) ? s.strength : []) {
      if (e?.exerciseId !== exerciseId) continue;
      for (const st of Array.isArray(e.sets) ? e.sets : []) {
        const load = num(st?.loadKg), reps = num(st?.reps);
        if (st?.type === "warmup" || !(load > 0) || !(reps > 0) || reps + (num(st.rir) || 0) > 12) continue;
        const v = epley(load, reps, st.rir);
        if (!best || v > best.e1rm) best = { e1rm: v, source: "history", text: `${exerciseId} ${load}×${reps}` };
      }
    }
  }
  if (best) return best;
  for (const k of Array.isArray(profile?.experience?.knownLifts) ? profile.experience.knownLifts : []) {
    const load = num(k?.loadKg), reps = num(k?.reps) ?? 1;
    if (k?.exerciseId !== exerciseId || !(load > 0) || !(reps > 0) || reps > 15) continue;
    const v = epley(load, reps, k.rir);
    if (!best || v > best.e1rm) best = { e1rm: v, source: "profile", text: `${exerciseId} ${load}×${reps}` };
  }
  return best;
}

/** Equipment ids at a location (no implied items; enough for the implement checks here). */
function locationOf(profile, locationId) {
  const eq = profile?.equipment;
  const locs = Array.isArray(eq?.locations) ? eq.locations : [];
  return locs.find((l) => l?.id === (locationId || eq?.defaultLocationId)) || (!locationId ? locs[0] : null) || null;
}

/** Experience factor of Rx when there is no history (CrossFit.com intermediate ≈ 60-70 %, beginner ≈ 35-45 %). */
function experienceFactor(profile, family) {
  const cond = String(profile?.experience?.conditioning?.experience || "").toLowerCase();
  const level = String(profile?.experience?.level || "").toLowerCase();
  const regular = cond === "regular" || level === "advanced";
  const some = cond === "some" || level === "intermediate";
  if (family === "medball") return regular ? 1 : some ? 0.75 : 0.5;
  return regular ? 0.8 : some ? 0.65 : 0.45;
}

/**
 * Round a load to what the implement allows at the location: barbell 2.5 kg (≥ the empty bar), DBs 2.5 kg up to
 * dumbbellMaxKg, a kettlebell from kettlebellsKg (the heaviest at or under the value, else the lightest), balls to
 * common sizes. Rounds to the nearest step.
 * @param {number} kg
 * @param {{ implement: string, location?: object|null, sex?: string|null }} opts
 * @returns {number}
 */
export function roundToImplement(kg, { implement, location = null, sex = null }) {
  const nearest = (list, v) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), list[0]);
  if (implement === "barbell") return Math.max(sexIdx(sex) ? 15 : 20, Math.round(kg / 2.5) * 2.5);
  if (implement === "dumbbell") {
    const max = num(location?.dumbbellMaxKg);
    const v = Math.max(2.5, Math.round(kg / 2.5) * 2.5);
    return max > 0 ? Math.min(v, max) : v;
  }
  if (implement === "kettlebell") {
    const own = (Array.isArray(location?.kettlebellsKg) ? location.kettlebellsKg : []).map(num).filter((x) => x > 0).sort((a, b) => a - b);
    if (own.length) {
      const under = own.filter((x) => x <= kg + 1e-9);
      return under.length ? under[under.length - 1] : own[0];
    }
    return nearest(KB_SIZES, kg);
  }
  if (implement === "medball") return nearest(BALL_SIZES, kg);
  if (implement === "sandbag") return Math.max(5, Math.round(kg / 5) * 5);
  return Math.max(1, Math.round(kg / 2.5) * 2.5);
}

/**
 * The owner's own ("adv") load for a loaded metcon movement, from history (see the file header for the order),
 * capped at Rx and by the location's kit, rounded to the implement. Null only for unloaded moves.
 * @param {string} exerciseId
 * @param {{ tier?: string, sessions?: object[], profile?: object|null, locationId?: string|null, rxKg?: number|null,
 *   today?: string, equipment?: Set<string>|null }} [opts]
 * @returns {{ loadKg: number, basis: "metcon_history"|"history"|"profile"|"related_lift"|"rx_scaled"|"default", from: string }|null}
 */
export function advLoad(exerciseId, { tier = "moderate", sessions = [], profile = null, locationId = null, rxKg = null, today = "", equipment = null } = {}) {
  if (!isLoadedMove(exerciseId)) return null;
  const sex = profile?.sex ?? null;
  const location = locationOf(profile, locationId);
  const eq = equipment ?? (Array.isArray(location?.items) ? new Set(location.items) : null);
  const m = metconMove(exerciseId, eq) || { family: "other", implement: implementOf(exerciseId), count: 1, related: [] };
  const pct = TIER_PCT_1RM[tier] ?? TIER_PCT_1RM.moderate;
  const rx = num(rxKg);
  let raw = null, basis = "default", from = "";
  const metcon = lastMetconLoad(sessions, exerciseId, today);
  if (metcon) {
    raw = metcon.loadKg;
    basis = "metcon_history";
    from = `${exerciseId} ${metcon.loadKg} kg in a metcon ${metcon.date}`;
  } else {
    for (const [id, ratio] of [[exerciseId, 1], ...(m.related || [])]) {
      const e = liftE1rm(sessions, id, { profile, today });
      if (!e) continue;
      raw = e.e1rm * ratio * pct;
      basis = id === exerciseId ? e.source : "related_lift";
      from = `${e.text} (e1RM ${Math.round(e.e1rm)})${id === exerciseId ? "" : ` × ${ratio}`} × ${Math.round(pct * 100)}%`;
      break;
    }
  }
  if (raw == null && rx != null) {
    const f = experienceFactor(profile, m.family);
    raw = rx * f;
    basis = "rx_scaled";
    from = `Rx ${rx} × ${f}`;
  }
  if (raw == null) {
    raw = (DEFAULT_KG[m.implement] || DEFAULT_KG.other)[sexIdx(sex)];
    basis = "default";
    from = "a light start";
  }
  if (rx != null) raw = Math.min(raw, rx);
  let kg = roundToImplement(raw, { implement: m.implement, location, sex });
  if (rx != null && kg > rx) kg = rx; // a barbell floor or a single KB above Rx: Rx is the ceiling
  return { loadKg: r1(kg), basis, from };
}

function implementOf(exerciseId) {
  const ex = getExercise(exerciseId);
  const ids = [...(ex?.equipment?.all || []), ...(ex?.equipment?.any || [])];
  if (ids.includes("barbell")) return "barbell";
  if (ids.includes("dumbbells")) return "dumbbell";
  if (ids.includes("kettlebell")) return "kettlebell";
  if (ids.some((x) => ["medicine_ball", "wall_ball", "slam_ball"].includes(x))) return "medball";
  if (ids.includes("sandbag")) return "sandbag";
  return "other";
}

/**
 * Rx and personal loads for one CondItem in its workout: tier, rxKg, advKg, loadKg (the prescribed default:
 * an explicit item.loadKg, else advKg ?? rxKg), rxNote, count (implements per rep: 2 = a DB pair), basis, from.
 * Unloaded moves: all loads null (rxNote may hold a box height).
 * @param {object} item CondItem
 * @param {{ workout?: object|null, block?: object|null, profile?: object|null, sessions?: object[], today?: string,
 *   keepLoad?: boolean }} [ctx] keepLoad false ignores item.loadKg (plan generation: code wins)
 * @returns {{ tier: string|null, rxKg: number|null, advKg: number|null, loadKg: number|null, rxNote: string|null,
 *   count: number, basis: string|null, from: string }}
 */
export function condItemLoads(item, { workout = null, block = null, profile = null, sessions = [], today = "", keepLoad = true } = {}) {
  const id = resolveId(item);
  const sex = profile?.sex ?? null;
  const benchmark = benchmarkOf(workout?.title, block?.notes, workout?.intent);
  const location = locationOf(profile, workout?.locationId);
  const eq = Array.isArray(location?.items) ? new Set(location.items) : null;
  const note = id ? rxNote(id, { sex, benchmark }) : null;
  if (!id || !isLoadedMove(id)) {
    return { tier: null, rxKg: null, advKg: null, loadKg: keepLoad ? num(item?.loadKg) : null, rxNote: note, count: 1, basis: null, from: "" };
  }
  const tier = inferTier({ ...item, exerciseId: id });
  const rxKg = rxLoad(id, { sex, tier, benchmark, equipment: eq });
  const adv = advLoad(id, { tier, sessions, profile, locationId: workout?.locationId ?? null, rxKg, today, equipment: eq });
  const own = keepLoad ? num(item?.loadKg) : null;
  const m = metconMove(id, eq);
  return {
    tier, rxKg, advKg: adv?.loadKg ?? null, loadKg: own > 0 ? own : adv?.loadKg ?? rxKg, rxNote: note,
    count: m?.count ?? 1, basis: adv?.basis ?? null, from: adv?.from ?? "",
  };
}

function resolveId(item) {
  const id = item?.exerciseId;
  if (id && getExercise(id)) return id;
  const ex = findExercise(id || item?.name || "", { modality: "conditioning" }) || findExercise(id || item?.name || "");
  return ex?.id ?? (typeof id === "string" ? id : null);
}

/**
 * A CondItem with tier / rxKg / advKg / loadKg / rxNote filled. `force` recomputes them all, loadKg included
 * (plan generation: the model writes the movement and tier, code writes every number, so a model-written load
 * never contradicts the Rx table); otherwise only missing fields (undefined, as in a plan saved before 2026-12;
 * loadKg null) are filled and stored values are kept (an owner's edit of loadKg stays).
 * @param {object} item
 * @param {object} ctx condItemLoads context
 * @param {{ force?: boolean }} [opts]
 * @returns {object}
 */
export function fillCondItem(item, ctx = {}, { force = false } = {}) {
  if (!isObj(item)) return item;
  const L = condItemLoads(item, { ...ctx, keepLoad: !force });
  const out = { ...item };
  const need = (k) => force || out[k] === undefined;
  if (L.tier && need("tier")) out.tier = L.tier;
  if (need("rxKg")) out.rxKg = L.rxKg;
  if (need("advKg")) out.advKg = L.advKg;
  if (force || out.loadKg == null) out.loadKg = L.loadKg;
  if (need("rxNote")) out.rxNote = L.rxNote;
  return out;
}

/**
 * A workout with every conditioning item's loads filled (fillCondItem). Returns a new object; the input is kept.
 * @param {object} workout
 * @param {{ profile?: object|null, sessions?: object[], today?: string }} ctx
 * @param {{ force?: boolean }} [opts]
 * @returns {object}
 */
export function fillWorkoutCondLoads(workout, ctx = {}, opts = {}) {
  if (!isObj(workout) || !Array.isArray(workout.blocks)) return workout;
  return {
    ...workout,
    blocks: workout.blocks.map((b) => (isObj(b) && b.kind === "conditioning" && Array.isArray(b.items)
      ? { ...b, items: b.items.map((it) => fillCondItem(it, { ...ctx, workout, block: b }, opts)) }
      : b)),
  };
}

/**
 * A plan with every conditioning item's loads filled (fillWorkoutCondLoads on each workout).
 * @param {object} plan
 * @param {{ profile?: object|null, sessions?: object[], today?: string }} ctx
 * @param {{ force?: boolean }} [opts]
 * @returns {object}
 */
export function fillPlanCondLoads(plan, ctx = {}, opts = {}) {
  if (!isObj(plan) || !Array.isArray(plan.workouts)) return plan;
  return { ...plan, workouts: plan.workouts.map((w) => fillWorkoutCondLoads(w, ctx, opts)) };
}

// ---------------------------------------------------------------------------------------------- text

/** "40", "2×17.5" (a DB pair), with an optional " kg". */
export function kgText(kg, count = 1, unit = false) {
  const v = num(kg);
  if (v == null) return "";
  const n = String(r1(v)).replace(/\.0$/, "");
  return `${count === 2 ? `2×${n}` : n}${unit ? " kg" : ""}`;
}

/**
 * The display line for a metcon movement's loads: "Rx 43 kg · You 40 kg"; a DB pair "Rx 2×22.5 · You 2×17.5 kg";
 * with only a personal load "You 20 kg"; a box or target standard appended ("Rx 9 kg to 3.05 m · You 9 kg").
 * Empty for an unloaded move with no standard.
 * @param {{ rxKg?: number|null, loadKg?: number|null, advKg?: number|null, rxNote?: string|null, count?: number }} l
 * @returns {string}
 */
export function condLoadText(l) {
  const { rx, you } = condLoadParts(l);
  return [rx, you].filter(Boolean).join(" · ");
}

/**
 * The two halves of condLoadText: { rx: "Rx 43 kg" | "Rx 2×22.5" | "Rx 61 cm box" | "", you: "You 40 kg" | "" }.
 * @param {{ rxKg?: number|null, loadKg?: number|null, advKg?: number|null, rxNote?: string|null, count?: number }} l
 * @returns {{ rx: string, you: string }}
 */
export function condLoadParts(l) {
  const count = l?.count === 2 ? 2 : 1;
  const you = num(l?.loadKg) ?? num(l?.advKg);
  const rx = num(l?.rxKg);
  const note = l?.rxNote ? String(l.rxNote) : "";
  return {
    rx: rx != null ? `Rx ${kgText(rx, count, count !== 2)}${note ? ` ${note}` : ""}` : note ? `Rx ${note}` : "",
    you: you != null ? `You ${kgText(you, count, true)}` : "",
  };
}

/**
 * Compact text of a CondItem's loads for prompts: "[heavy] Rx 84 / you 57.5 kg", "Rx 2×22.5 / you 2×17.5 kg".
 * @param {object} item CondItem with rxKg / advKg / loadKg (fillCondItem)
 * @returns {string}
 */
export function condLoadPromptText(item) {
  if (!isObj(item)) return "";
  const count = metconMove(item.exerciseId)?.count ?? 1;
  const you = num(item.loadKg) ?? num(item.advKg);
  const rx = num(item.rxKg);
  if (rx == null && you == null) return item.rxNote ? `Rx ${item.rxNote}` : "";
  const tier = item.tier ? `[${item.tier}] ` : "";
  return `${tier}${rx != null ? `Rx ${kgText(rx, count)}${item.rxNote ? ` ${item.rxNote}` : ""} / ` : ""}you ${kgText(you, count, true)}`;
}

/**
 * Session.conditioning[].items in the stored shape: { exerciseId, name, reps, calories, distanceM, durationSec,
 * loadKg, notes } (numbers or null); names resolve to catalog ids; entries with neither id nor name are dropped.
 * Load strings like "2x17.5" or "60 kg" are read (a "2x" prefix marks a pair; the load stays per hand).
 * @param {unknown} items
 * @returns {object[]}
 */
export function normalizeCondItems(items) {
  if (!Array.isArray(items)) return [];
  const pos = (v) => { const n = num(v); return n != null && n >= 0 ? n : null; };
  const load = (v) => {
    if (typeof v === "string") {
      const m = /(\d+(?:[.,]\d+)?)\s*(?:kg)?\s*$/i.exec(v.trim());
      return m ? pos(m[1].replace(",", ".")) : null;
    }
    return pos(v);
  };
  return items.filter(isObj).map((it) => {
    const raw = it.exerciseId || it.name || "";
    const ex = (it.exerciseId && getExercise(it.exerciseId)) || (raw ? findExercise(String(raw)) : null);
    return {
      exerciseId: ex?.id ?? (it.exerciseId ? String(it.exerciseId) : null),
      name: String(it.name || ex?.name || it.exerciseId || ""),
      reps: pos(it.reps), calories: pos(it.calories), distanceM: pos(it.distanceM), durationSec: pos(it.durationSec),
      loadKg: load(it.loadKg ?? it.kg ?? it.load),
      notes: String(it.notes || ""),
    };
  }).filter((it) => it.exerciseId || it.name);
}

/**
 * Compact text of logged metcon loads for prompts: "hang_power_clean 60, dumbbell_thruster 2×17.5 kg"
 * (only items with a load), or "".
 * @param {object[]} items Session.conditioning[].items
 * @returns {string}
 */
export function condItemsPromptText(items) {
  const loaded = (Array.isArray(items) ? items : []).filter((it) => isObj(it) && num(it.loadKg) > 0);
  if (!loaded.length) return "";
  return `${loaded.slice(0, 6).map((it) => `${it.exerciseId || String(it.name || "").slice(0, 24)} ${kgText(it.loadKg, metconMove(it.exerciseId)?.count ?? 1)}`).join(", ")} kg`;
}
