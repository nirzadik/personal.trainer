// CrossFit workouts as plan blocks: expand a library entry (wod-library.js) into a CondItem block, estimate how long
// it takes this kind of athlete, describe the goal, and judge whether a metcon is worth doing (metconIssues).
// Pure: depends on catalog.js and wod-library.js only, so core.js and metcon.js can both use it.
// Evidence: docs/research/21-crossfit-workouts.md (movement speeds §4, "bad workout" tests §5).

import { getExercise } from "./catalog.js";
import { getWod, WODS, allWods, setCustomWods } from "./wod-library.js";

export { getWod, WODS, allWods, setCustomWods };

const num = (x) => (x == null || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);

/** Item amount text → CondItem fields. "21-15-9", "max", "4 × 8" stay as `scheme` (shown as written). */
function amountFields(amount) {
  const a = String(amount);
  const out = { reps: null, calories: null, distanceM: null, durationSec: null, scheme: null };
  const m = /^(\d+)(c|m|s)?$/.exec(a);
  if (!m) out.scheme = a;
  else out[{ c: "calories", m: "distanceM", s: "durationSec" }[m[2]] ?? "reps"] = Number(m[1]);
  return out;
}

/**
 * A movement's amount as shown everywhere: "21-15-9", "max reps", "15 cal", "400 m", "30 s", "5".
 * `scheme` (library workouts and custom ladders) wins over the single-number fields.
 */
export function condAmountText(it) {
  if (!it) return "";
  const id = String(it.exerciseId ?? "");
  const unit = ERG.has(id) ? " cal" : "";
  if (it.scheme) return it.scheme === "max" ? `Max${unit}` : `${it.scheme}${unit}`;
  return [num(it.reps) ? String(num(it.reps)) : null, num(it.calories) ? `${num(it.calories)} cal` : null,
    num(it.distanceM) ? `${num(it.distanceM)} m` : null, num(it.durationSec) ? `${num(it.durationSec)} s` : null].filter(Boolean).join(" ");
}

/** The owner's own amount of an item ("10-7-4", "8", "15 cal") when it differs from Rx, else "". Block items carry Rx amounts. */
export const condYouAmount = (it) => (it?.you ? condAmountText({ exerciseId: it.exerciseId, ...amountFields(it.you) }) : "");
/** The block as the owner does it: `you` amounts in place of the Rx ones (time, goal and the logged session follow it). */
export function yourBlock(block) {
  if (!Array.isArray(block?.items) || !block.items.some((it) => it?.you)) return block;
  return { ...block, items: block.items.map((it) => (it?.you ? { ...it, ...amountFields(it.you), you: null } : it)) };
}

const BARBELL = new Set(["power_snatch", "hang_power_snatch", "squat_snatch", "power_clean", "hang_power_clean", "squat_clean", "hang_squat_clean",
  "clean_and_jerk", "push_jerk", "split_jerk", "push_press", "overhead_press", "front_squat", "back_squat", "overhead_squat", "deadlift", "sumo_deadlift",
  "thruster", "cluster", "bench_press", "sumo_deadlift_high_pull", "barbell_walking_lunge", "overhead_walking_lunge"]);
const DUMBBELL = /^dumbbell_|^devil_press$|^renegade_row$|^farmer_carry$/;
const STRICT_GYM = new Set(["pull_up", "chin_up", "chest_to_bar_pull_up", "handstand_push_up", "dip", "ring_dip", "pistol_squat", "wall_walk", "toes_to_bar",
  "l_sit", "handstand_walk", "bar_muscle_up", "ring_muscle_up", "rope_climb", "burpee_pull_up", "handstand_hold", "box_pike_push_up", "kipping_pull_up", "butterfly_pull_up"]);
const TRUNK = new Set(["sit_up", "v_up", "hollow_rock", "hollow_hold", "plank", "russian_twist", "mountain_climber", "dead_bug", "flutter_kick", "ghd_sit_up", "ab_wheel", "hanging_knee_raise"]);
const ERG = new Set(["row_cal", "rower", "bike_cal", "bike_erg", "assault_bike", "assault_bike_cal", "ski_cal", "ski_erg"]);
const MONO = new Set([...ERG, "run", "sprint", "shuttle_run", "hill_sprint", "single_under", "double_under", "treadmill_run"]);
/** Movements a "no kipping / no double unders" athlete can't be given (profile.preferences.crossfit.avoid). */
export const AVOID_MOVES = Object.freeze({ kipping: ["kipping_pull_up", "butterfly_pull_up", "bar_muscle_up", "ring_muscle_up"], double_under: ["double_under"] });

/** The load recipe of a library item: { rx: men's kg | null, rxText (when CrossFit gives no fixed load), pct, of } or null when it has none. */
export function wodItemLoad(wodId, exerciseId, index = null) {
  const w = wodId && typeof wodId === "object" ? wodId : getWod(wodId);
  if (!w) return null;
  const at = index != null && w.items[index]?.[0] === exerciseId ? w.items[index] : w.items.find((x) => x[0] === exerciseId);
  if (!at) return null;
  const o = at[2] ?? {};
  const bar = BARBELL.has(exerciseId) && w.bar ? { of: w.bar[0], pct: w.bar[1], rx: w.bar[2], rxText: w.bar[3] ?? null } : null;
  if (!bar && o.rx == null && o.pct == null) return null;
  return { rx: o.rx ?? (o.pct != null && bar ? null : bar?.rx ?? null), pct: o.pct ?? bar?.pct ?? null, of: o.of ?? bar?.of ?? null, rxText: bar?.rxText ?? null };
}

/** CrossFit's men's bars in kg: 65, 75, 95, 115, 135, 155, 185, 205, 225, 245, 275, 315 lb. */
export const RX_BARS = Object.freeze([29, 34, 43, 52, 61, 70, 84, 93, 102, 111, 125, 143]);
/** The standard bar closest to a load. */
export const standardBar = (kg) => RX_BARS.reduce((a, b) => (Math.abs(b - kg) < Math.abs(a - kg) ? b : a));
/**
 * 1RMs (kg) of the athlete an Rx bar is written for: median of Rx ÷ share over the library's own barbell items, the
 * rest by the lift ratios. An Rx load ÷ this = how heavy the workout is meant to feel, for anyone.
 */
export const RX_ATHLETE = Object.freeze({
  power_clean: 115, hang_power_clean: 110, squat_clean: 128, hang_squat_clean: 122, clean_and_jerk: 120, cluster: 90, power_snatch: 95, hang_power_snatch: 88, squat_snatch: 105,
  deadlift: 193, sumo_deadlift: 193, sumo_deadlift_high_pull: 75, front_squat: 124, back_squat: 165, overhead_squat: 107, thruster: 88, push_press: 121, push_jerk: 122, split_jerk: 128,
  overhead_press: 80, bench_press: 135, barbell_walking_lunge: 100, overhead_walking_lunge: 70,
});

/** Stimulus tier shown with the load: from the share of 1RM (light < 52 %, heavy ≥ 66 %), DBs moderate. */
function tierOf(load, exerciseId) {
  if (load?.pct != null) return load.pct >= 0.66 ? "heavy" : load.pct < 0.52 ? "light" : "moderate";
  if (load?.rx != null) return DUMBBELL.test(exerciseId) && load.rx < 20 ? "light" : "moderate";
  return null;
}

const FORMAT_RPE = { sprint: 9, power: 8, classic: 9, gym: 8, long: 8, intervals: 9 };

/**
 * A library workout as a conditioning block (CONTRACT-v6), at CrossFit's Rx amounts, with `you` beside an amount the
 * owner scales (withOwnerVersion fits it to them). The plan stores the whole block, plus `wod` (its id), `name`,
 * `goal` and `source`. Loads are filled later (metcon.fillWorkoutCondLoads). `light` (deload / tired) lowers the RPE.
 * @param {string} idOrName
 * @param {{ light?: boolean, targetRpe?: number|null, scaling?: string }} [opts]
 * @returns {object|null}
 */
export function wodBlock(idOrName, { light = false, targetRpe = null, scaling = "" } = {}) {
  const w = idOrName && typeof idOrName === "object" ? idOrName : getWod(idOrName);
  if (!w) return null;
  const items = w.items.map(([exerciseId, amount, o = {}], i) => {
    const load = wodItemLoad(w, exerciseId, i);
    return { exerciseId, name: getExercise(exerciseId)?.name ?? exerciseId, ...amountFields(amount), loadKg: null, notes: o.note ?? "", tier: tierOf(load, exerciseId),
      ...(o.you ? { you: o.you } : {}), ...(o.youNote ? { youNote: o.youNote } : {}) };
  });
  const block = {
    kind: "conditioning", wod: w.id, name: w.name, format: w.fmt, minutes: w.min ?? null, rounds: w.rounds ?? null, timeCapMin: null,
    workSec: w.work ?? null, restSec: w.rest ?? null, items, targetRpe: num(targetRpe) ?? (light ? 7 : FORMAT_RPE[w.type] ?? 8),
    scaling: String(scaling || "") || defaultScaling(w), notes: w.stim, source: w.custom ? `Coach's own${w.createdAt ? `, ${String(w.createdAt).slice(0, 10)}` : ""}` : w.date ? `CrossFit.com ${w.date}` : "CrossFit benchmark", adapted: w.adapted ?? null,
  };
  const g = wodGoal(block, w);
  block.goal = g.goal;
  if (g.capMin) block.timeCapMin = g.capMin;
  return block;
}

function defaultScaling(w) {
  const ids = w.items.map((x) => x[0]);
  const parts = [];
  if (w.bar || w.items.some((x) => x[2]?.pct)) parts.push("Bar −10%");
  else if (ids.some((x) => DUMBBELL.test(x))) parts.push("Lighter dumbbells");
  if (ids.includes("handstand_push_up")) parts.push("box pike push-ups for HSPU");
  else if (ids.includes("wall_walk")) parts.push("half wall walks");
  else if (ids.some((x) => /pull_up/.test(x))) parts.push("cut pull-ups by a third");
  else if (ids.includes("toes_to_bar")) parts.push("knee raises for toes-to-bar");
  if (!parts.length) parts.push("One round less");
  return `${parts.join("; ")}; same pace`;
}

// ---------------------------------------------------------------------------------------------- time estimate
/** Seconds per rep in a hard metcon, short breaks included (docs/research/21 §4: C-speeds, "fatigued"). */
const SEC = {
  thruster: 4, cluster: 6.5, power_clean: 4.4, hang_power_clean: 3.8, squat_clean: 6, hang_squat_clean: 5, clean_and_jerk: 6, power_snatch: 3.8, hang_power_snatch: 3.6,
  squat_snatch: 6.5, deadlift: 3.3, front_squat: 4, overhead_squat: 4.2, back_squat: 4, push_press: 2.8, push_jerk: 3, split_jerk: 4.5, overhead_press: 3.2, bench_press: 3.2,
  sumo_deadlift_high_pull: 2.8, barbell_walking_lunge: 3.2, dumbbell_snatch: 3, dumbbell_thruster: 4, dumbbell_hang_clean: 3.4, dumbbell_clean_and_jerk: 3.8, dumbbell_push_press: 2.8,
  dumbbell_deadlift: 2.6, dumbbell_walking_lunge: 3, dumbbell_step_up: 3.6, devil_press: 7.5, kettlebell_swing: 2.6, goblet_squat: 3.2, wall_ball: 3.4, burpee: 4.3, bar_facing_burpee: 5.2,
  lateral_burpee_over_dumbbell: 5, pull_up: 3.5, chin_up: 3.5, chest_to_bar_pull_up: 4.5, toes_to_bar: 5, hanging_knee_raise: 3, handstand_push_up: 5.5, push_up: 2.4, hand_release_push_up: 2.9,
  dip: 3.2, ring_dip: 4, pistol_squat: 4, wall_walk: 14, air_squat: 1.8, sit_up: 2.8, v_up: 3, hollow_rock: 2.5, walking_lunge: 2.3, single_under: 0.7, double_under: 0.7,
};
/** The same at Rx: CrossFit's standard for these is kipping, about twice as fast and less broken up than strict. */
const SEC_RX = { pull_up: 2.2, chin_up: 2.2, chest_to_bar_pull_up: 2.6, toes_to_bar: 3, handstand_push_up: 3.2 };
const isStrictNote = (it) => /\bstrict\b|chest to wall|L-sit/i.test(it?.notes ?? "");
const CHANGE_SEC = 12; // station change at home (checked against the owner's own 16-min AMRAP)

/** Reps (or cal / m / s) an amount adds up to: "21-15-9" → 45, "4 × 8" → 32. Null for "max" and open ladders. */
export function schemeTotal(scheme) {
  const s = String(scheme ?? "");
  const x = /^(\d+)\s*×\s*(\d+)$/.exec(s);
  if (x) return Number(x[1]) * Number(x[2]);
  if (!/^\d+(-\d+)+$/.test(s)) return null;
  return s.split("-").reduce((a, b) => a + Number(b), 0);
}
const schemeSets = (scheme) => (/^\d+(-\d+)+$/.test(String(scheme ?? "")) ? String(scheme).split("-").length : 1);

function itemSec(it, n) {
  const id = it.exerciseId;
  if (num(it.durationSec) > 0) return num(it.durationSec) * n * 1.15;
  if (num(it.distanceM) > 0) {
    const m = num(it.distanceM) * n;
    if (id === "rower" || id === "ski_erg") return m * 0.24; // 2:00 / 500 m
    if (id === "shuttle_run") return m * 0.36;
    if (/carry/.test(id)) return m * 0.75;
    if (/lunge/.test(id)) return m * 2.2;
    return m * (num(it.distanceM) <= 200 ? 0.25 : 0.3); // run: ~2:00 per 400 m under fatigue
  }
  if (num(it.calories) > 0 || ERG.has(id)) return (num(it.calories) ?? 0) * n * 4.4;
  return 0;
}
/**
 * Strict maxes the owner told us (profile.experience.knownLifts entries with reps and no load: { exerciseId:
 * "handstand_push_up", reps: 5 }), raised by a better logged bodyweight set. Id → reps in one unbroken set.
 */
export function strictMaxes(profile, sessions = []) {
  const out = {};
  for (const l of profile?.experience?.knownLifts ?? []) if (l?.exerciseId && num(l.reps) > 0 && !(num(l.loadKg) > 0)) out[l.exerciseId] = Math.max(out[l.exerciseId] ?? 0, Math.round(num(l.reps) + (num(l.rir) || 0)));
  if (Object.keys(out).length) for (const s of Array.isArray(sessions) ? sessions : []) for (const e of s?.status === "missed" ? [] : s?.strength ?? []) {
    if (out[e?.exerciseId]) for (const x of e.sets ?? []) if (x?.type !== "warmup" && !(num(x?.loadKg) > 0)) out[e.exerciseId] = Math.max(out[e.exerciseId], num(x?.reps) || 0);
  }
  return out;
}
/** Set size that lasts in a metcon or in practice: 40-60 % of the unbroken max ("2-3" for a max of 5). */
export function strictSetSize(max) {
  const lo = Math.max(1, Math.floor(max * 0.4)), hi = Math.max(1, Math.round(max * 0.6));
  return { lo, hi, text: lo === hi ? `${lo}` : `${lo}-${hi}` };
}
/** The largest total of a strict skill that is still a metcon and not a queue at the wall: ~5 × the max. */
export const strictBudget = (max) => max * 5;

/**
 * Strict share of CrossFit's reps for moves whose Rx is kipping (docs/research/21 §1: 40-60 %), and the total a strict
 * athlete can do as written. Written as strict on CrossFit.com already: three quarters of the pulls.
 */
const STRICT_SHARE = { pull_up: 24, chin_up: 24, chest_to_bar_pull_up: 15, toes_to_bar: 24, handstand_push_up: 15 };

/** Amount × factor, every number at least 1: "21-15-9" × 0.5 → "11-8-5", "4 × 8" → "4 × 4", "15" → "8". Null for "max" and open ladders. */
export function scaleAmount(amount, factor) {
  const s = String(amount ?? ""), cut = (n) => String(Math.max(1, Math.round(Number(n) * factor)));
  const x = /^(\d+)\s*×\s*(\d+)$/.exec(s);
  if (x) return `${x[1]} × ${cut(x[2])}`;
  if (/^\d+(-\d+)*$/.test(s)) return s.split("-").map(cut).join("-");
  return null;
}

/** Whole-workout reps of a block item (AMRAP rounds and EMOM turns estimated), or null when open-ended. */
export function itemTotal(block, i, entry = null, { rx = false } = {}) {
  const it = block.items[i];
  const s = schemeTotal(it.scheme);
  if (s != null) return s;
  if (it.scheme || !num(it.reps)) return null;
  if (block.format === "AMRAP") { const e = estimateMetcon(block, entry, { rx }); return e.roundSec ? Math.round((num(it.reps) * num(block.minutes) * 60) / e.roundSec) : null; }
  if (block.format === "EMOM") return Math.round((num(it.reps) * (num(block.minutes) || 10)) / Math.max(1, block.items.length));
  return num(it.reps) * (num(block.rounds) || 1);
}

/**
 * A metcon with the owner's own version beside Rx. The Rx amounts never change: an item the owner can't do as written
 * gets `you` (their amount) and `youNote` ("sets of 2-3"), and the goal and cap follow what they will really do.
 * The library's own `you` comes first; a workout written at Rx (an own one with std "rx", or one written into a plan)
 * gets the strict share for kipping moves. A known strict max decides over both.
 * @param {object} block conditioning block
 * @param {{ maxes?: object, avoid?: string[]|null, entry?: object|null }} [o] maxes: strictMaxes(); avoid: crossfitPrefs().avoid
 *   (null = unknown); entry: a library entry that isn't registered yet
 */
export function withOwnerVersion(block, { maxes = {}, avoid = null, entry = null } = {}) {
  if (!Array.isArray(block?.items) || !block.items.length) return block;
  const w = entry ?? (block.wod ? getWod(block.wod) : null);
  const library = !!w && (entry || isLibraryBlock(block));
  const atRx = w ? library && w.std === "rx" : true;
  const kips = Array.isArray(avoid) && !avoid.includes("kipping");
  const items = block.items.map((it, i) => {
    if (!it) return it;
    const { you: _y, youNote: _n, maxReps: _m, ...rx } = it;
    const o = library ? w.items[i][2] ?? {} : {};
    const amount = rx.scheme ?? (num(rx.reps) ? String(num(rx.reps)) : null);
    const total = itemTotal(block, i, w, { rx: true });
    const max = num(maxes?.[it.exerciseId]) || null, okTotal = STRICT_SHARE[it.exerciseId];
    let you = o.you ?? null, note = o.youNote ?? "";
    if (kips && okTotal && !isStrictNote(rx)) you = null;
    else if (!you && atRx && okTotal && !kips && total > okTotal) {
      const share = isStrictNote(rx) && it.exerciseId !== "handstand_push_up" ? 0.75 : 0.5;
      you = scaleAmount(amount, Math.max(share, okTotal / total));
    }
    if (max && total) {
      const budget = strictBudget(max);
      const mine = you ? schemeTotal(you) ?? (total * Number(you)) / (num(rx.reps) || 1) : total;
      if (total <= budget && biggestSet(amount) <= max) you = null; // they can do it as written
      else if (mine > budget) you = scaleAmount(amount, budget / total);
    }
    if (you === amount) you = null;
    if (max) {
      const size = strictSetSize(max), biggest = biggestSet(you ?? amount) ?? 0;
      if (biggest > size.hi) note = [note, `sets of ${size.text}`].filter(Boolean).join(", ");
    }
    return { ...rx, ...(max ? { maxReps: max } : {}), ...(you ? { you } : {}), ...(note ? { youNote: note } : {}) };
  });
  const out = { ...block, items };
  const g = block.wod || block.goal ? wodGoal(out, entry) : null;
  return g?.goal ? { ...out, goal: g.goal, ...(g.capMin ? { timeCapMin: g.capMin } : {}) } : out;
}
/** The biggest single set in an amount: 21 of "21-15-9", 8 of "4 × 8". */
export const biggestSet = (amount) => { const n = String(amount ?? "").match(/\d+/g)?.map(Number) ?? []; return /×/.test(amount) ? n[1] : n.length ? Math.max(...n) : null; };

/**
 * A stored library block in today's shape. Plans saved before the Rx change hold the cut reps ("10-7-4"): when every
 * amount is the entry's Rx or `you` amount, show Rx with the cut one as `you`. Anything the owner changed stays.
 */
export function rxShaped(block) {
  const w = block?.wod ? getWod(block.wod) : null;
  if (!w || w.custom || !Array.isArray(block.items) || block.items.length !== w.items.length || isLibraryBlock(block)) return block;
  const same = (it, amount) => { const a = amountFields(amount); return Object.keys(a).every((k) => (it?.[k] ?? null) === a[k]); };
  const hit = w.items.every(([id, amount, o = {}], i) => { const it = block.items[i]; return same(it, amount) ? it.exerciseId === id : !!o.you && same(it, o.you) && (it.exerciseId === id || /pull_up$/.test(id)); });
  if (!hit) return block;
  return { ...block, adapted: w.adapted ?? null, items: block.items.map((it, i) => {
    const [exerciseId, amount, o = {}] = w.items[i];
    if (same(it, amount)) return it;
    const cue = /sets of [\d-]+/.exec(it.notes ?? "")?.[0];
    return { ...it, exerciseId, name: getExercise(exerciseId)?.name ?? it.name, ...amountFields(amount), notes: o.note ?? "", you: o.you, ...(cue || o.youNote ? { youNote: [o.youNote, cue].filter(Boolean).join(", ") } : {}) };
  }) };
}

/** Big strict totals mean more breaks: pull-ups past ~25 and HSPU past ~15 reps slow down. */
const strictFactor = (id, total, max = null) => (max ? 1 + (Math.max(0, Math.ceil(total / strictSetSize(max).hi) - 1) * 12) / (total * (SEC[id] ?? 3) || 1) : /pull_up|chin_up/.test(id) && total > 25 ? 1.35 : id === "handstand_push_up" && total > 15 ? 1.4 : 1);
/** Heavier bars are slower: singles from ~70 % of 1RM. */
const heavyFactor = (tier, pct) => (pct >= 0.76 ? 2.2 : pct >= 0.68 ? 1.6 : pct >= 0.62 || tier === "heavy" ? 1.25 : 1);

/**
 * Estimated work of a metcon: { totalSec, roundSec } in seconds for task formats and per-round formats (null when it
 * can't be read, e.g. only "max" sets). The owner's version (`you` amounts) unless `rx`: CrossFit's reps and standards.
 */
export function estimateMetcon(block, entry = null, { rx = false } = {}) {
  const lib = entry ?? block?.wod;
  if (!rx) block = yourBlock(block);
  const items = Array.isArray(block?.items) ? block.items.filter(Boolean) : [];
  if (!items.length) return { totalSec: null, roundSec: null };
  const rounds = num(block.rounds) || 1;
  let total = 0, round = 0, changes = 0;
  items.forEach((it, i) => {
    const load = lib ? wodItemLoad(lib, it.exerciseId, i) : null;
    const kip = rx && SEC_RX[it.exerciseId] && !isStrictNote(it);
    let per = (kip ? SEC_RX[it.exerciseId] : SEC[it.exerciseId] ?? 3) * heavyFactor(it.tier, load?.pct ?? 0);
    const t = schemeTotal(it.scheme);
    if (!kip) per *= strictFactor(it.exerciseId, t ?? (num(it.reps) || 0) * rounds, rx ? null : num(it.maxReps));
    if (t != null) {
      total += ERG.has(it.exerciseId) ? t * 4.4 : t * per;
      round += (ERG.has(it.exerciseId) ? t * 4.4 : t * per) / Math.max(1, schemeSets(it.scheme));
      changes += /×/.test(it.scheme) ? Number(/^\d+/.exec(it.scheme)[0]) : schemeSets(it.scheme);
      return;
    }
    const one = num(it.reps) > 0 ? num(it.reps) * per : itemSec(it, 1);
    total += one * rounds;
    round += one;
    changes += rounds;
  });
  const ch = items.length > 1 || rounds > 1 ? CHANGE_SEC : 0;
  return { totalSec: total ? Math.round(total + Math.max(0, changes - 1) * ch) : null, roundSec: round ? Math.round(round + items.length * ch) : null };
}

/** { goal: "8-11 min" | "5-6 rounds" | "", capMin } for a block: the target the athlete can hit or miss. */
export function wodGoal(block, entry = null) {
  const w = entry ?? (block?.wod ? getWod(block.wod) : null);
  const e = estimateMetcon(block, w);
  if (w?.goal && (entry || isLibraryBlock(block))) return { goal: w.goal, capMin: null };
  const openEnded = (block?.items ?? []).some((it) => it?.scheme && schemeTotal(it.scheme) == null);
  if (["FOR_TIME", "RFT", "CHIPPER"].includes(block?.format)) {
    let sec = e.totalSec;
    if (!sec) return { goal: "", capMin: null };
    // penalties and other amounts the scheme can't say (library `total`)
    for (const [i, x] of (w?.items ?? []).entries()) if (x[2]?.total && num(block.items?.[i]?.reps) > 0) sec += (x[2].total - num(block.items[i].reps)) * (SEC[x[0]] ?? 3);
    const lo = Math.max(1, Math.round((sec * 0.85) / 60)), hi = Math.max(lo + 1, Math.round((sec * 1.15) / 60));
    return { goal: `${lo}-${hi} min`, capMin: Math.ceil((sec * 1.4) / 60) };
  }
  if (block?.format === "AMRAP" && num(block.minutes) > 0 && e.roundSec && !openEnded) {
    const r = (num(block.minutes) * 60) / e.roundSec;
    const lo = Math.max(1, Math.round(r * 0.9)), hi = Math.max(lo + 1, Math.round(r * 1.15));
    return { goal: `${lo}-${hi} rounds`, capMin: null };
  }
  const max = (block?.items ?? []).map((it, i) => ({ it, t: w?.items?.[i]?.[2]?.total })).filter((x) => x.it?.scheme && x.t && schemeTotal(x.it.scheme) == null && x.it.scheme !== "1-2-3-…");
  if (max.length === 1) return { goal: `${Math.round(max[0].t * 0.85)}+ ${ERG.has(max[0].it.exerciseId) ? "calories" : "reps"} in total`, capMin: null };
  const ladder = (block?.items ?? []).find((it) => /…$/.test(String(it?.scheme ?? "")));
  if (ladder) {
    const t = w?.items?.find((x) => x[0] === ladder.exerciseId)?.[2]?.total;
    const step = Number(/^\d+/.exec(ladder.scheme)[0]) || 1;
    if (t) return { goal: `finish the round of ${Math.floor((Math.sqrt(1 + (8 * t) / step) - 1) / 2) * step}`, capMin: null };
  }
  if (block?.format === "INTERVALS") return { goal: "every round within 5% of the first", capMin: null };
  if (block?.format === "EMOM") return { goal: "every minute, no misses", capMin: null };
  return { goal: "", capMin: null };
}

/** Whole minutes on the clock of a metcon, estimated for task formats without a cap (the cap is not the plan). */
export function metconMinutes(block, entry = null, opts = {}) {
  if (num(block?.minutes) > 0) return num(block.minutes);
  if (num(block?.workSec) > 0) return ((num(block.rounds) || 1) * (num(block.workSec) + (num(block.restSec) || 0))) / 60;
  const e = estimateMetcon(block, entry, opts);
  return e.totalSec ? e.totalSec / 60 : num(block?.timeCapMin) ?? null;
}

// ---------------------------------------------------------------------------------------------- quality
/** Barbell movement? */
export const isBarbellMove = (id) => BARBELL.has(id);
export const isErg = (id) => ERG.has(id);
export const secPerRep = (id) => SEC[id] ?? null;

export const metconTraits = (block) => {
  const ids = (block?.items ?? []).map((it) => it?.exerciseId).filter(Boolean);
  const loaded = (block?.items ?? []).filter((it) => it && (BARBELL.has(it.exerciseId) || DUMBBELL.test(it.exerciseId) || ["wall_ball", "kettlebell_swing", "goblet_squat", "american_kettlebell_swing"].includes(it.exerciseId)));
  return {
    ids, barbell: ids.some((x) => BARBELL.has(x)), gym: ids.some((x) => STRICT_GYM.has(x) && x !== "handstand_hold"), erg: ids.some((x) => ERG.has(x)),
    mono: ids.some((x) => MONO.has(x)), trunk: ids.some((x) => TRUNK.has(x)),
    heavy: loaded.some((it) => it.tier === "heavy" || (it.tier === "moderate" && BARBELL.has(it.exerciseId))),
    realLoad: loaded.some((it) => BARBELL.has(it.exerciseId) || ["moderate", "heavy"].includes(it.tier)),
  };
};

/** True when a block still is the library workout it names (same movements and amounts), so it can be sent as just its id. */
export function isLibraryBlock(block) {
  const w = block?.wod ? getWod(block.wod) : null;
  if (!w || !Array.isArray(block.items) || block.items.length !== w.items.length || block.format !== w.fmt) return false;
  if ((num(block.minutes) ?? null) !== (w.min ?? null) || (num(block.rounds) ?? null) !== (w.rounds ?? null)) return false;
  return w.items.every(([id, amount], i) => {
    const it = block.items[i], a = amountFields(amount);
    return it?.exerciseId === id && Object.keys(a).every((k) => (it[k] ?? null) === a[k]);
  });
}

/**
 * Why a metcon isn't worth doing for an experienced athlete (docs/research/21 §5), as short reasons; [] = fine.
 * Checked on CrossFit days of an athlete with regular conditioning experience, outside deload / return weeks.
 * @param {object} block
 * @param {{ light?: boolean, main?: boolean, avoid?: string[] }} [opts] main: the session's main metcon (not a finisher)
 * @returns {string[]}
 */
export function metconIssues(block, { light = false, main = true, avoid = [] } = {}) {
  const out = [];
  const t = metconTraits(block);
  if (!t.ids.length) return out;
  const banned = new Set(avoid.flatMap((a) => AVOID_MOVES[a] ?? [a]));
  const bad = t.ids.filter((x) => banned.has(x));
  if (bad.length) out.push(`${bad.join(", ")}: the owner can't do it`);
  if (light) return out;
  const allMono = t.ids.every((x) => MONO.has(x));
  if (!main) return t.erg && t.trunk && !t.barbell && !t.gym ? [...out, "erg calories + light load + abs: a filler, not a finisher"] : out;
  if (t.erg && t.trunk && !t.barbell && !t.gym) out.push("erg calories + light load + abs: a filler, not a metcon");
  else if (!allMono && !t.realLoad && !t.gym && !(block.format === "TABATA" || num(block.targetRpe) >= 9)) out.push("no barbell, moderate or heavy load, or strict gymnastics: too easy");
  if (num(block.targetRpe) != null && num(block.targetRpe) <= 7) out.push(`RPE ${block.targetRpe}: CrossFit days aim for 8-9`);
  const min = metconMinutes(block);
  if (min != null && min < 8 && !block.wod && !t.heavy) out.push(`~${Math.round(min)} min without a heavy bar: too short`);
  if (block.format === "EMOM" && !t.heavy && num(block.minutes) > 0) {
    const e = estimateMetcon(block);
    const perMin = e.roundSec && (t.ids.length ? (e.roundSec - t.ids.length * CHANGE_SEC) / t.ids.length : null);
    if (perMin && perMin < 28) out.push(`~${Math.round(perMin)} s of light work a minute: half the EMOM is rest`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- owner
/**
 * The owner's CrossFit wishes (profile.preferences.crossfit): { daysPerWeek, strengthFirst, intensity, avoid, notes }.
 * avoid: "kipping", "double_under" (AVOID_MOVES keys) or exercise ids; "cannot do double unders" in the notes counts too.
 */
export function crossfitPrefs(profile) {
  const p = profile?.preferences?.crossfit && typeof profile.preferences.crossfit === "object" ? profile.preferences.crossfit : {};
  const avoid = new Set(Array.isArray(p.avoid) ? p.avoid : []);
  if (/(?:cannot|can't|no)\s+(?:do\s+)?double.?unders?/i.test(String(profile?.experience?.conditioning?.notes ?? ""))) avoid.add("double_under");
  const days = Number(p.daysPerWeek);
  return { daysPerWeek: days >= 1 && days <= 6 ? Math.round(days) : null, strengthFirst: p.strengthFirst !== false, intensity: ["hard", "mixed", "moderate"].includes(p.intensity) ? p.intensity : null, avoid: [...avoid], notes: String(p.notes ?? "") };
}

/** Hard library metcons are for cleared adults with regular conditioning; everyone else follows the ramp rules. */
export function isRegularCrossfitter(profile) {
  const age = num(profile?.age);
  return profile?.experience?.conditioning?.experience === "regular" && profile?.screening?.outcome !== "needs_clearance"
    && profile?.screening?.pregnant !== true && !(age != null && age < 18) && crossfitPrefs(profile).intensity !== "moderate";
}
