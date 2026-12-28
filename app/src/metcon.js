// Metcon loads (CONTRACT-v4, Agent E): CrossFit Rx standards per movement and stimulus tier, and the owner's own
// ("adv") load from their history. Pure: no DOM, no platform calls. Depends on catalog.js and core.estimateLoad
// (an import cycle with core.js, which is safe: neither module calls the other while loading).
//
// Rx numbers are CrossFit's own, in kg as the CrossFit Games scorecards convert them (95 lb = 43 kg, 135 = 61,
// 185 = 84, 225 = 102; DB 50/35 lb = 22.5/15 kg; KB 53/35 lb = 24/16 kg; wall ball 20/14 lb = 9/6 kg to
// 10/9 ft = 3.05/2.74 m; box 24/20 in = 61/51 cm). Sources and the tier evidence: docs/research/15-crossfit-loads.md.
//
// The adv load: (1) the movement's last logged metcon load (Session.conditioning[].items), else (2) core.estimateLoad
// (Agent F: own logged sets / knownLifts, else a related lift from src/load-ratios.js, else a bodyweight standard)
// for the metcon's reps at RIR 3 (RIR 4 for sets of ≤ 5), else (3) Rx × an experience factor (CrossFit.com's
// intermediate ≈ 60-70 % and beginner ≈ 35-45 % of Rx). Then capped at Rx and by the location's kit (dumbbellMaxKg,
// kettlebellsKg), rounded to the implement. Never null for a loaded movement.

import { getExercise, findExercise, usesExternalLoad, loadingOf, implementCount, parseImplement } from "./catalog.js";
import { estimateLoad } from "./core.js";
import { condYouAmount, condAmountText, rxShaped, wodItemLoad, RX_ATHLETE, standardBar } from "./wods.js";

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

/** Reps per set assumed for a tier when the item gives no number (carries, distance lunges). */
export const TIER_REPS = Object.freeze({ light: 20, moderate: 10, heavy: 5 });

const BB = (family, extra = {}) => ({ family, implement: "barbell", count: 1, ...extra });
const DB = (count, extra = {}) => ({ family: "dumbbell", implement: "dumbbell", count, ...extra });
const KB = (extra = {}) => ({ family: "kettlebell", implement: "kettlebell", count: 1, ...extra });
const MB = (extra = {}) => ({ family: "medball", implement: "medball", count: 1, ...extra });
const SB = () => ({ family: "sandbag", implement: "sandbag", count: 1 });
const BOX = { rxNote: ["61 cm box", "51 cm box"] };

/**
 * Loaded metcon movements: Rx family, implement, implements per rep (2 = a pair of DBs), an optional fallback
 * implement when the location lacks the first, a default tier, and non-load standards (box height, wall-ball
 * target). The personal load's lift ratios live in src/load-ratios.js (core.estimateLoad).
 * @type {Readonly<Record<string, object>>}
 */
export const METCON_MOVES = deepFreeze({
  thruster: BB("barbell"),
  overhead_squat: BB("barbell"),
  front_squat: BB("barbell"),
  back_squat: BB("barbell"),
  power_clean: BB("barbell"),
  hang_power_clean: BB("barbell"),
  squat_clean: BB("barbell"),
  hang_squat_clean: BB("barbell"),
  clean_and_jerk: BB("barbell"),
  cluster: BB("barbell"),
  barbell_walking_lunge: BB("barbell"),
  overhead_walking_lunge: BB("barbell", { alt: { implement: "dumbbell", family: "dumbbell", count: 1 } }),
  power_snatch: BB("bb_overhead"),
  hang_power_snatch: BB("bb_overhead"),
  squat_snatch: BB("bb_overhead"),
  push_press: BB("bb_overhead"),
  push_jerk: BB("bb_overhead"),
  split_jerk: BB("bb_overhead"),
  overhead_press: BB("bb_overhead", { tier: "light" }),
  sumo_deadlift_high_pull: BB("sdhp", { alt: { implement: "kettlebell", family: "kettlebell", count: 1 } }),
  deadlift: BB("deadlift"),
  sumo_deadlift: BB("deadlift"),
  dumbbell_thruster: DB(2),
  dumbbell_front_squat: DB(2),
  dumbbell_push_press: DB(2),
  dumbbell_hang_clean: DB(2),
  dumbbell_walking_lunge: DB(2),
  dumbbell_step_up: DB(2),
  dumbbell_box_step_over: DB(1, BOX),
  devil_press: DB(2),
  dumbbell_man_maker: DB(2),
  dumbbell_snatch: DB(1),
  dumbbell_clean_and_jerk: DB(1),
  dumbbell_deadlift: DB(2),
  renegade_row: DB(2, { tier: "light" }),
  farmer_carry: DB(2, { tier: "heavy", alt: { implement: "kettlebell", family: "kettlebell", count: 2 } }),
  suitcase_carry: DB(1, { alt: { implement: "kettlebell", family: "kettlebell", count: 1 } }),
  front_rack_carry: KB({ count: 2, alt: { implement: "dumbbell", family: "dumbbell", count: 2 } }),
  overhead_carry: DB(1, { alt: { implement: "kettlebell", family: "kettlebell", count: 1 } }),
  kettlebell_swing: KB(),
  american_kettlebell_swing: KB(),
  goblet_squat: KB({ alt: { implement: "dumbbell", family: "dumbbell", count: 1 } }),
  kettlebell_snatch: KB(),
  kettlebell_clean: KB(),
  kettlebell_clean_and_press: KB(),
  kettlebell_press: KB(),
  kettlebell_thruster: KB(),
  kettlebell_front_squat: KB(),
  kettlebell_deadlift: KB({ tier: "heavy" }),
  turkish_get_up: KB({ tier: "light" }),
  wall_ball: MB({ rxNote: ["to 3.05 m", "to 2.74 m"] }),
  med_ball_clean: MB(),
  medicine_ball_carry: MB({ tier: "heavy" }),
  med_ball_slam: MB({ tier: "heavy" }),
  rotational_med_ball_throw: MB({ tier: "light" }),
  sandbag_clean: SB(),
  sandbag_over_shoulder: SB(),
  sandbag_squat: SB(),
  sandbag_carry: SB(),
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
 * The movement's metcon spec (Rx family, implement, count), or null for an unloaded / unknown move.
 * With `equipment` (a Set of EQUIPMENT ids at the location) the fallback implement is used when the first is absent.
 * @param {string} exerciseId
 * @param {Set<string>|string[]|null} [equipment]
 * @returns {{ family: string, implement: string, count: number, tier?: string, rxNote?: string[] }|null}
 */
export function metconMove(exerciseId, equipment = null) {
  const m = METCON_MOVES[exerciseId];
  if (!m) return null;
  const eq = equipment ? (equipment instanceof Set ? equipment : new Set(equipment)) : null;
  const toolOf = { barbell: "barbell", dumbbell: "dumbbells", kettlebell: "kettlebell" };
  const out = m.alt && eq && eq.size && toolOf[m.implement] && !eq.has(toolOf[m.implement]) && eq.has(toolOf[m.alt.implement])
    ? { ...m, ...m.alt, alt: undefined } : m;
  return withDataCount(exerciseId, out);
}

/**
 * CONTRACT-v5: the researched loading data (catalog.loadingOf, src/exercise-loading.js) decides one or two DBs / KBs
 * when it lists that family; METCON_MOVES' count is the fallback for exercises not researched yet.
 */
function withDataCount(exerciseId, m) {
  if (m.implement !== "dumbbell" && m.implement !== "kettlebell") return m;
  const L = loadingOf(exerciseId);
  if (L.source !== "data") return m;
  const hit = L.implements.find((x) => x.startsWith(`${m.implement}_`));
  const count = hit ? implementCount(hit) : m.count;
  return count === m.count ? m : { ...m, count };
}

/**
 * Implements per rep for a CondItem: its own `implement` (CONTRACT-v5: "dumbbell_pair" → 2) when set, else the
 * movement's (metconMove).
 * @param {object|null|undefined} item CondItem or logged metcon item { exerciseId, implement? }
 * @param {Set<string>|string[]|null} [equipment]
 * @returns {1|2}
 */
export function condItemCount(item, equipment = null) {
  const own = parseImplement(item?.implement);
  if (own) return implementCount(own);
  return metconMove(item?.exerciseId, equipment)?.count === 2 ? 2 : 1;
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
 * @param {{ tier?: string, reps?: number|null, sessions?: object[], profile?: object|null, locationId?: string|null,
 *   rxKg?: number|null, today?: string, equipment?: Set<string>|null }} [opts] reps: per set in the metcon (default
 *   TIER_REPS[tier])
 * @returns {{ loadKg: number, basis: "metcon_history"|"history"|"profile"|"related_lift"|"bodyweight_standard"|"rx_scaled"|"default", from: string }|null}
 */
export function advLoad(exerciseId, { tier = "moderate", reps = null, sessions = [], profile = null, locationId = null, rxKg = null, today = "", equipment = null } = {}) {
  if (!isLoadedMove(exerciseId)) return null;
  const sex = profile?.sex ?? null;
  const location = locationOf(profile, locationId);
  const eq = equipment ?? (Array.isArray(location?.items) ? new Set(location.items) : null);
  const m = metconMove(exerciseId, eq) || { family: "other", implement: implementOf(exerciseId), count: 1, related: [] };
  const rx = num(rxKg);
  let raw = null, basis = "default", from = "";
  const metcon = lastMetconLoad(sessions, exerciseId, today);
  if (metcon) {
    raw = metcon.loadKg;
    basis = "metcon_history";
    from = `${exerciseId} ${metcon.loadKg} kg in a metcon ${metcon.date}`;
  } else {
    // core.estimateLoad (Agent F): the metcon's reps at RIR 3-4 (a pace you can hold round after round)
    const n = num(reps) > 0 ? Math.round(num(reps)) : TIER_REPS[tier] ?? TIER_REPS.moderate;
    const est = estimateLoad(exerciseId, { sessions, profile, reps: n, rir: n <= 5 ? 4 : 3, today: today || undefined, locationId: locationId ?? undefined });
    if (num(est?.loadKg) > 0) {
      raw = num(est.loadKg);
      basis = est.basis;
      from = `${est.from || est.basis} → ${n} reps @ RIR ${n <= 5 ? 4 : 3}`;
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
  let note = id ? rxNote(id, { sex, benchmark }) : null;
  if (!id || !isLoadedMove(id)) {
    return { tier: null, rxKg: null, advKg: null, loadKg: keepLoad ? num(item?.loadKg) : null, rxNote: note, count: 1, basis: null, from: "" };
  }
  const tier = inferTier({ ...item, exerciseId: id });
  // CONTRACT-v6: a library workout (block.wod) brings CrossFit's own load and, for a barbell, a share of the owner's 1RM
  const recipe = block?.wod ? wodItemLoad(block.wod, id, Array.isArray(block.items) ? block.items.indexOf(item) : null) : null;
  // CrossFit's text when the post fixes no load ("75% of 1RM"); own metcons from before 2026-12-28 hold only a share
  if (recipe?.rxText) note = recipe.rxText;
  const share = recipe?.pct && recipe.rx == null && !recipe.rxText && RX_ATHLETE[recipe.of] ? standardBar(recipe.pct * RX_ATHLETE[recipe.of]) : null;
  const rxKg = recipe ? wodRx(recipe.rx ?? share, sex) : rxLoad(id, { sex, tier, benchmark, equipment: eq });
  if (recipe?.pct && recipe.of) {
    const own1rm = num(estimateLoad(recipe.of, { sessions, profile, reps: 1, rir: 0, today: today || undefined, locationId: workout?.locationId ?? undefined })?.loadKg);
    if (own1rm > 0) {
      const kg = roundToImplement(Math.min(own1rm * recipe.pct, rxKg ?? Infinity), { implement: "barbell", location, sex });
      const own = keepLoad ? num(item?.loadKg) : null;
      return { tier, rxKg, advKg: kg, loadKg: own > 0 ? own : kg, rxNote: note, count: 1, basis: "share_of_1rm", from: `${Math.round(recipe.pct * 100)}% of ${recipe.of} ~${own1rm} kg` };
    }
  }
  const reps = num(item?.reps) ?? num(/^\s*(\d+)/.exec(String(item?.reps ?? ""))?.[1]);
  const adv = advLoad(id, { tier, reps, sessions, profile, locationId: workout?.locationId ?? null, rxKg, today, equipment: eq });
  // a library workout uses ONE set of dumbbells: the lightest of the loads its same-weight movements allow
  if (recipe && adv) {
    for (const other of block.items) {
      const r = other !== item && other?.exerciseId ? wodItemLoad(block.wod, other.exerciseId) : null;
      if (!r || r.pct || r.rx !== recipe.rx || metconMove(other.exerciseId, eq)?.implement !== metconMove(id, eq)?.implement) continue;
      const o = advLoad(other.exerciseId, { tier: inferTier(other), reps: num(other.reps), sessions, profile, locationId: workout?.locationId ?? null, rxKg, today, equipment: eq });
      if (num(o?.loadKg) > 0 && o.loadKg < adv.loadKg) adv.loadKg = o.loadKg;
    }
  }
  const own = keepLoad ? num(item?.loadKg) : null;
  return {
    tier, rxKg, advKg: adv?.loadKg ?? null, loadKg: own > 0 ? own : adv?.loadKg ?? rxKg, rxNote: note,
    count: condItemCount({ ...item, exerciseId: id }, eq), basis: adv?.basis ?? null, from: adv?.from ?? "",
  };
}

/** CrossFit's men's load for the owner's sex (women's bars run at about 2/3 of the men's). */
const wodRx = (rx, sex) => (num(rx) == null ? null : sexIdx(sex) ? Math.round(num(rx) * 0.68) : num(rx));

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
    blocks: workout.blocks.map(rxShaped).map((b) => (isObj(b) && b.kind === "conditioning" && Array.isArray(b.items)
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
 * with only a personal load "You 20 kg"; a box or target standard appended ("Rx 9 kg to 3.05 m · You 9 kg"); a scaled
 * amount "Rx 21-15-9 · You 10-7-4, sets of 2-3". Empty for an unloaded move with no standard and no scaled amount.
 * @param {object} l CondItem fields: rxKg, loadKg, advKg, rxNote, count; you, youNote and the Rx amount
 * @returns {string}
 */
export function condLoadText(l) {
  const { rx, you } = condLoadParts(l);
  return [rx, you].filter(Boolean).join(" · ");
}

/**
 * The two halves of condLoadText: { rx: "Rx 43 kg" | "Rx 2×22.5" | "Rx 61 cm box" | "", you: "You 40 kg" | "" }.
 * @param {object} l
 * @returns {{ rx: string, you: string }}
 */
export function condLoadParts(l) {
  const count = l?.count === 2 ? 2 : 1;
  const you = num(l?.loadKg) ?? num(l?.advKg);
  const rx = num(l?.rxKg);
  const note = l?.rxNote ? String(l.rxNote) : "";
  const rxLoadText = rx != null ? `${kgText(rx, count, count !== 2)}${note ? ` ${note}` : ""}` : note;
  const mine = condYouAmount(l), cue = l?.youNote ? String(l.youNote) : "";
  const youText = [mine, you != null ? kgText(you, count, true) : "", cue].filter(Boolean).join(mine && you != null ? " @ " : ", ");
  return {
    rx: rxLoadText || mine ? `Rx ${[mine ? condAmountText(l) : "", rxLoadText].filter(Boolean).join(" @ ")}` : "",
    you: youText ? `You ${youText}` : "",
  };
}

/**
 * Compact text of a CondItem's loads for prompts: "[heavy] Rx 84 / you 57.5 kg", "Rx 2×22.5 / you 2×17.5 kg".
 * @param {object} item CondItem with rxKg / advKg / loadKg (fillCondItem)
 * @returns {string}
 */
export function condLoadPromptText(item) {
  if (!isObj(item)) return "";
  const count = condItemCount(item);
  const you = num(item.loadKg) ?? num(item.advKg);
  const rx = num(item.rxKg);
  const mine = [condYouAmount(item), item.youNote].filter(Boolean).join(", ");
  const reps = mine ? `(you ${mine})` : "";
  if (rx == null && you == null) return [item.rxNote ? `Rx ${item.rxNote}` : "", reps].filter(Boolean).join(" ");
  const tier = item.tier ? `[${item.tier}] ` : "";
  const std = [rx != null ? kgText(rx, count) : "", item.rxNote ?? ""].filter(Boolean).join(" ");
  return [`${tier}${std ? `Rx ${std} / ` : ""}you ${kgText(you, count, true)}`, reps].filter(Boolean).join(" ");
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
  return `${loaded.slice(0, 6).map((it) => `${it.exerciseId || String(it.name || "").slice(0, 24)} ${kgText(it.loadKg, condItemCount(it))}`).join(", ")} kg`;
}
