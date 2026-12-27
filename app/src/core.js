// Pure training logic (owner: Agent A). See CONTRACT.md §5.2.
// No DOM, no platform calls. Strength progression / e1RM / stall rules are a faithful port of
// .claude/skills/personal-trainer/scripts/trainer.py (proved by tests/core.test.mjs).
import { EXERCISES, EQUIPMENT, getExercise, findExercise, expandEquipment, equipmentCheck, measureOf, itemMeasure, usesExternalLoad, loadingOf, implementCount, resolveImplement, parseImplement, needsKg } from "./catalog.js";
import { condItemLoads, kgText } from "./metcon.js";
import { condAmountText, metconIssues, metconMinutes, getWod, crossfitPrefs, isRegularCrossfitter } from "./wods.js";
import {
  ANCHORS as LOAD_ANCHORS, ANCHOR_CROSS as LOAD_ANCHOR_CROSS, STANDARDS, LEVELS as LOAD_LEVELS, DEFAULT_BODYWEIGHT, RATIOS as LOAD_RATIOS,
  WORKING as LOAD_WORKING, SINGLE_IMPLEMENT, FIXED_IMPLEMENTS, KETTLEBELL_SIZES, IMPLEMENTS as LOAD_IMPLEMENTS_STEP, PER_HAND_OF_BARBELL as LOAD_PER_HAND,
} from "./load-ratios.js";

// ================================================================== numbers & dates
const num = (x) => (typeof x === "number" ? (Number.isFinite(x) ? x : null) : x == null || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const clean = (x) => Number.parseFloat(x.toFixed(10));

/**
 * Epley estimated 1RM using reps-to-failure = reps + RIR. When reps + RIR ≤ 1 the load itself is returned.
 * @param {number} loadKg
 * @param {number} reps
 * @param {number} [rir=0]
 * @returns {number|null} unrounded estimate, or null for a non-positive load or reps
 */
export function e1rm(loadKg, reps, rir = 0) {
  const load = num(loadKg), r = num(reps);
  if (load == null || r == null || load <= 0 || r <= 0) return null;
  const total = r + (num(rir) || 0);
  return total <= 1 ? load : load * (1 + total / 30);
}

// ------------------------------------------------------------------ RIR-free logging (2026-12)
// The owner logs load × reps (+ Easy / Fine / Hard); RIR is the coach's aim (StrengthItem.targetRir, copied to
// Session.strength[].targetRir). A set without a logged RIR is read as the aim, nudged by the feedback tag.
/** Default aim when neither the logged entry nor the plan item names one. */
export const DEFAULT_TARGET_RIR = 2;
/** Which entry a set belongs to (filled where sets are gathered: exposures, detectPrs, sessionE1rm). */
const SET_ENTRY = new WeakMap();
const tagSets = (entry) => { for (const s of entry?.sets || []) if (s && typeof s === "object") SET_ENTRY.set(s, entry); };

/**
 * The RIR a set is read at, and where it comes from. Order: the set's logged RIR (a number: old logs, or one the
 * owner volunteered / the review wrote from the notes) → the entry's aim (`entry.targetRir`, else `fallbackTarget`,
 * else 2) nudged by the entry's feedback. The tags map to RIR bands (docs/research/18 §5): Hard ≈ 0-1, Fine ≈ the
 * aim, Easy ≈ 4+. So "hard" → min(aim − 1, 1) (≥ 0: a "hard" set at aim 3 is read at 1, not 2, which is "fine"
 * territory), "easy" → max(aim + 2, 4) (an "easy" set at aim 1 is read at 4, not 3); "fine" or untagged → the aim.
 * @param {{ rir?: number|string|null }|null} set
 * @param {{ targetRir?: number|string|null, feedback?: string|null }|null} [entry] the Session.strength[] entry
 * @param {number|string|null} [fallbackTarget] the aim to use when the entry has none (e.g. the plan item's)
 * @returns {{ rir: number, source: "logged"|"hard"|"easy"|"target" }}
 */
export function rirInfo(set, entry = null, fallbackTarget = null) {
  const logged = num(set?.rir);
  if (logged != null) return { rir: logged, source: "logged" };
  const aimRaw = entry?.targetRir ?? fallbackTarget;
  const aim = aimRaw == null || aimRaw === "" ? DEFAULT_TARGET_RIR : parseTargetRir(aimRaw);
  const fb = normalizeFeedback(entry?.feedback);
  if (fb === "hard") return { rir: Math.max(0, Math.min(aim - 1, 1)), source: "hard" };
  if (fb === "easy") return { rir: Math.max(aim + 2, 4), source: "easy" };
  return { rir: aim, source: "target" };
}

/**
 * Effective RIR of a logged set (rirInfo's number): the logged RIR, else the entry's aim (default 2) nudged by its
 * Easy / Fine / Hard tag (hard → min(aim − 1, 1), easy → max(aim + 2, 4), fine / untagged → the aim). Used by nextTarget, e1RM,
 * PRs, hard-set counts and load estimates, so an owner who never types an RIR still progresses.
 * @param {{ rir?: number|string|null }|null} set
 * @param {{ targetRir?: number|string|null, feedback?: string|null }|null} [entry]
 * @param {number|string|null} [fallbackTarget]
 * @returns {number}
 */
export function effectiveRir(set, entry = null, fallbackTarget = null) {
  return rirInfo(set, entry, fallbackTarget).rir;
}
// ------------------------------------------------------------------ RIR aim by category × block week (2026-12)
// docs/research/18 (proximity to failure) + 19 (sets per exercise), merged in docs/research/20: one RIR for every
// exercise and week is not what the evidence or the major systems do. Strength is flat across ~1-6 RIR while fatigue
// rises near failure, so heavy lifts sit at 2-3; growth keeps rising toward 0-2 RIR and RIR estimates are worst far
// from failure and in high-rep sets, so isolation ends closer; the aim falls across the block, then a light deload.
/**
 * RIR aim per category for block weeks [1, 2, 3-4, 5+, deload]. Calibration and return weeks use RIR_CALIBRATION.
 * main = the heavy lifts; compound = other compounds, single-leg and bodyweight pulls / dips; isolation = isolation
 * and machine moves (the last set may go to 0 from Wk 3); power = Olympic lifts, jumps, throws (stop at the first
 * slow rep). Hinges (deadlift, RDL, swings…) and lunges / split squats never go below RIR_FLOOR_HINGE_LUNGE. Holds,
 * carries and sleds have no RIR: they are dosed by time or distance, ending 3-5 s before form breaks.
 */
export const RIR_SCHEME = Object.freeze({
  main: Object.freeze([3, 3, 2, 2, 4]),
  compound: Object.freeze([3, 2, 2, 1, 4]),
  isolation: Object.freeze([2, 2, 1, 1, 3]),
  power: Object.freeze([3, 3, 3, 3, 4]),
});
/** First week of a plan, new exercises, returns after a layoff: RIR 3 everywhere (3-4 in the research). */
export const RIR_CALIBRATION = 3;
export const RIR_FLOOR_HINGE_LUNGE = 2;

/**
 * Which RIR category a strength item belongs to: "timed" (holds, carries, sleds: no RIR), "power" (olympic / plyo),
 * "main" (heavy: true), "isolation" (catalog pattern isolation), else "compound" (core moves dosed in reps included).
 * @param {{ exerciseId?: string, name?: string, heavy?: boolean }} item
 * @returns {"timed"|"power"|"main"|"isolation"|"compound"}
 */
export function rirCategory(item) {
  const ex = item?.exerciseId ? getExercise(item.exerciseId) : findExercise(item?.name);
  const m = itemMeasure(item, ex?.id);
  if (m === "time" || m === "distance") return "timed";
  if (ex && ["olympic", "plyo"].includes(ex.pattern)) return "power";
  if (item?.heavy === true) return "main";
  return ex?.pattern === "isolation" ? "isolation" : "compound";
}

/**
 * The week's RIR aim for a category (RIR_SCHEME by block week; deload column for phase "deload"; RIR_CALIBRATION for
 * phase "calibrate" / "return"; taper and race weeks use Wk 1). null for "timed".
 * @param {string} category rirCategory's value
 * @param {{ week?: number, phase?: string }} [block] the plan's (or digest's) block
 * @param {{ pattern?: string }} [ex] the catalog exercise: hinges and lunges keep RIR ≥ 2
 * @returns {number|null}
 */
export function rirAim(category, block = {}, ex = null) {
  const row = RIR_SCHEME[category];
  if (!row) return null;
  const phase = String(block?.phase ?? "build").toLowerCase();
  const wk = Math.max(1, Math.trunc(num(block?.week) ?? 1));
  let aim = phase === "calibrate" || phase === "return" ? RIR_CALIBRATION
    : phase === "deload" ? row[4]
      : phase === "taper" || phase === "race" ? row[0]
        : row[wk <= 1 ? 0 : wk === 2 ? 1 : wk <= 4 ? 2 : 3];
  if (["hinge", "lunge"].includes(ex?.pattern)) aim = Math.max(aim, RIR_FLOOR_HINGE_LUNGE);
  return aim;
}

/**
 * This week's aims per category, as the plan digest shows them ({ main, compound, isolation, power }).
 * @param {{ week?: number, phase?: string }} block
 * @returns {{ main: number, compound: number, isolation: number, power: number }}
 */
export function rirAims(block = {}) {
  return Object.fromEntries(Object.keys(RIR_SCHEME).map((c) => [c, rirAim(c, block)]));
}

/** rirInfo for a set gathered from history (its entry looked up in SET_ENTRY). */
const setRir = (s, fallbackTarget = null) => rirInfo(s, SET_ENTRY.get(s) ?? null, fallbackTarget);

function setE1rm(s) {
  if (!s || s.bodyweight) return null; // trainer.py: "bw" loads are not numeric → no e1RM
  return e1rm(s.loadKg, s.reps, setRir(s).rir);
}
const hasRir = (s) => num(s?.rir) != null;
const isWarmup = (s) => /^(warmup|warm-up|warm up|w)$/i.test(String(s?.type ?? "").trim());

/** Port of trainer.py session_e1rm → { value (unrounded, 0 when none), tag }; unlogged RIRs read via setRir. */
function sessionE1rmRaw(sets) {
  let pool = (sets || []).filter((s) => !isWarmup(s) && setE1rm(s));
  if (!pool.length) return { value: 0, tag: "none" };
  let tag = "ok";
  const withRir = pool.filter(hasRir);
  if (withRir.length) pool = withRir;
  else tag = "assumed"; // RIR-free logging: read at the aim (± the Easy / Hard tag)
  const ok = pool.filter((s) => num(s.reps) + setRir(s).rir <= 12);
  if (ok.length) pool = ok;
  else tag = "high_rep";
  return { value: Math.max(...pool.map(setE1rm)), tag };
}
const unreliable = (tag) => tag === "high_rep" || tag === "none";

/**
 * Best e1RM of one exposure plus a reliability tag (trainer.py session_e1rm rules): uses only RIR-logged
 * sets when any exist; otherwise every set at its effective RIR (effectiveRir: the aim, nudged by Easy / Hard)
 * tagged "assumed"; prefers sets with reps + RIR ≤ 12 ("high_rep" when only longer sets exist). Warm-ups and
 * bodyweight sets are ignored.
 * @param {Array<{type?: string, loadKg: number|null, bodyweight?: boolean, reps: number, rir: number|null}>} sets
 * @param {{ targetRir?: number|null, feedback?: string|null }|null} [entry] the Session.strength[] entry the sets
 *   belong to (its aim and feedback read unlogged RIRs; default aim 2)
 * @returns {{ value: number|null, reliability: "ok"|"assumed"|"high_rep"|"none" }} value rounded to 0.1 kg
 */
export function sessionE1rm(sets, entry = null) {
  if (entry && typeof entry === "object") for (const s of sets || []) if (s && typeof s === "object") SET_ENTRY.set(s, entry);
  const { value, tag } = sessionE1rmRaw(sets);
  return { value: tag === "none" ? null : r1(value), reliability: tag };
}

/**
 * Round to the nearest increment (ties to even, like Python's round(), so results match trainer.py).
 * @param {number} x
 * @param {number} inc
 * @returns {number}
 */
export function roundTo(x, inc) {
  if (!(inc > 0) || !Number.isFinite(x)) return x;
  const q = x / inc, f = Math.floor(q);
  const n = Math.abs(q - f - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(q);
  return clean(n * inc);
}

/**
 * Percentage loads of a base (e1RM or working weight), rounded to the available increment.
 * @param {number} baseKg
 * @param {number[]} pcts e.g. [70, 80, 90]
 * @param {number} [inc=2.5]
 * @returns {Array<{pct: number, raw: number, rounded: number}>}
 */
export function pctLoads(baseKg, pcts, inc = 2.5) {
  return (pcts || []).map((pct) => {
    const raw = (baseKg * pct) / 100;
    return { pct, raw: r2(raw), rounded: roundTo(raw, inc) };
  });
}

/**
 * Average pace.
 * @param {number} distanceKm
 * @param {number} durationSec
 * @returns {number|null} whole seconds per km
 */
export function paceSecPerKm(distanceKm, durationSec) {
  const d = num(distanceKm), t = num(durationSec);
  if (!(d > 0) || !(t > 0)) return null;
  return Math.round(t / d);
}

/**
 * @param {number|null} secPerKm
 * @returns {string} "5:32/km", or "" when unknown
 */
export function formatPace(secPerKm) {
  const s = num(secPerKm);
  if (!(s > 0)) return "";
  const total = Math.round(s);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}/km`;
}

/**
 * Parse a duration to seconds. "45:30" = mm:ss, "1:02:10" = h:mm:ss, a bare number ("45" or 45) = minutes.
 * Also accepts unit forms: "1h 5m", "45 min", "90s", "1:05h"-free text like "50min".
 * @param {string|number} str
 * @returns {number|null} seconds
 */
export function parseDuration(str) {
  if (typeof str === "number") return Number.isFinite(str) && str >= 0 ? Math.round(str * 60) : null;
  const s = String(str ?? "").trim().toLowerCase();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 60);
  if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(s)) {
    const parts = s.split(":").map(Number);
    if (parts.slice(1).some((p) => p >= 60)) return null;
    return Math.round(parts.reduce((acc, p) => acc * 60 + p, 0));
  }
  const re = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|mins?|minutes?|s|secs?|seconds?)\b/g;
  let total = 0, matched = "", m;
  while ((m = re.exec(s))) {
    const v = Number(m[1]);
    total += m[2].startsWith("h") ? v * 3600 : m[2].startsWith("m") ? v * 60 : v;
    matched += m[0];
  }
  return matched && s.replace(re, "").replace(/[\s,and]+/g, "") === "" ? Math.round(total) : null;
}

/**
 * @param {number|null} sec
 * @returns {string} "45:30", "1:02:10", or "" when unknown
 */
export function formatDuration(sec) {
  const v = num(sec);
  if (v == null || v < 0) return "";
  const t = Math.round(v), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

// Daniels/Gilbert running equations (VDOT).
const vdotPct = (t) => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
const vo2AtSpeed = (v) => -4.6 + 0.182258 * v + 0.000104 * v * v; // v in m/min
const speedAtVo2 = (o) => (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (4.6 + o))) / (2 * 0.000104);
const vdotOf = (meters, sec) => vo2AtSpeed(meters / (sec / 60)) / vdotPct(sec / 60);
function raceSec(vdot, meters) { // time whose VDOT equals `vdot` (bisection; VDOT falls as time grows)
  let lo = 30, hi = 60 * 60 * 12;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (vdotOf(meters, mid) > vdot) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/**
 * Training paces from a race or time trial (Daniels VDOT equations), matching the pace table in
 * knowledge/plan.js §4.2: E = 70-62 % VDOT, T = 88.5-86.5 %, I = 100-97.5 %, R = 107-104 %, race paces from
 * equivalent race times. All paces are whole seconds per km; ranges are [fast, slow].
 * @param {{ distanceKm: number, timeSec: number }} race
 * @returns {{ vdot: number, easy: number[], marathon: number, half: number, tenK: number, fiveK: number,
 *   threshold: number[], interval: number[], repetition: number[] } | null} null for invalid input
 */
export function paceZones({ distanceKm, timeSec } = {}) {
  const d = num(distanceKm), t = num(timeSec);
  if (!(d >= 1) || !(t > 0)) return null;
  const v = vdotOf(d * 1000, t);
  if (!(v > 0) || !Number.isFinite(v)) return null;
  const at = (f) => Math.round(60000 / speedAtVo2(v * f));
  const race = (km) => Math.round(raceSec(v, km * 1000) / km);
  return {
    vdot: r1(v),
    easy: [at(0.70), at(0.62)],
    marathon: race(42.195), half: race(21.0975), tenK: race(10), fiveK: race(5),
    threshold: [at(0.885), at(0.865)],
    interval: [at(1.0), at(0.975)],
    repetition: [at(1.07), at(1.04)],
  };
}

/**
 * Local calendar date.
 * @param {Date} [now=new Date()]
 * @returns {string} YYYY-MM-DD
 */
export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function isoToUtc(iso) {
  if (iso instanceof Date) iso = todayISO(iso);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
}
function utcToIso(ms) { return new Date(ms).toISOString().slice(0, 10); }
function addDays(iso, n) { return utcToIso(isoToUtc(iso) + n * 86400000); }
const isIso = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(isoToUtc(s));

/**
 * The Sunday on or before a date (weeks start on Sunday).
 * @param {string|Date} dateISO
 * @returns {string|null} YYYY-MM-DD
 */
export function weekStartOf(dateISO) {
  const ms = isoToUtc(dateISO);
  if (Number.isNaN(ms)) return null;
  return utcToIso(ms - new Date(ms).getUTCDay() * 86400000);
}

/**
 * Whole days from a to b (positive when b is later).
 * @param {string} aISO
 * @param {string} bISO
 * @returns {number|null}
 */
export function daysBetween(aISO, bISO) {
  const a = isoToUtc(aISO), b = isoToUtc(bISO);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 86400000);
}

// ================================================================== strength history & progression
const activeSessions = (sessions) => (sessions || []).filter((s) => s && s.status !== "missed");
function sortSessions(sessions) {
  return [...(sessions || [])].filter(Boolean).sort((a, b) =>
    String(a.date).localeCompare(String(b.date)) || String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) || String(a.id ?? "").localeCompare(String(b.id ?? "")));
}
function entryId(entry) {
  if (entry?.exerciseId && getExercise(entry.exerciseId)) return entry.exerciseId;
  return findExercise(entry?.exerciseId || entry?.name, { modality: "strength" })?.id ?? entry?.exerciseId ?? null;
}

// ------------------------------------------------------------------ exercise feedback (CONTRACT-v2)
/** How an exercise felt overall, as the owner tagged it (Session.strength[].feedback). */
export const FEEDBACK_VALUES = Object.freeze(["easy", "fine", "hard"]);
const FEEDBACK_SYNONYMS = {
  easy: "easy", "too easy": "easy", light: "easy", easier: "easy",
  fine: "fine", ok: "fine", okay: "fine", good: "fine", moderate: "fine", medium: "fine", "just right": "fine", normal: "fine",
  hard: "hard", "too hard": "hard", tough: "hard", heavy: "hard", brutal: "hard", difficult: "hard", harder: "hard",
};
/**
 * Normalize an exercise feedback value ("easy" | "fine" | "hard"); synonyms such as "ok" or "tough" are mapped,
 * anything else is null.
 * @param {unknown} v
 * @returns {"easy"|"fine"|"hard"|null}
 */
export function normalizeFeedback(v) {
  if (typeof v !== "string") return null;
  return FEEDBACK_SYNONYMS[v.trim().toLowerCase().replace(/[\s_-]+/g, " ")] ?? null;
}
/** Feedback of one exposure (all matching entries of that session): "hard" wins, then "easy", then "fine". */
function exposureFeedback(entries) {
  const fb = entries.map((e) => normalizeFeedback(e?.feedback)).filter(Boolean);
  return fb.includes("hard") ? "hard" : fb.includes("easy") ? "easy" : fb[0] ?? null;
}

/** exposures with the session attached (internal) */
function exposuresDetailed(sessions, exerciseId) {
  const out = [];
  for (const s of sortSessions(activeSessions(sessions))) {
    const sets = [];
    const entries = [];
    for (const entry of s.strength || []) {
      if (entryId(entry) !== exerciseId) continue;
      entries.push(entry);
      tagSets(entry);
      for (const set of entry.sets || []) if (!isWarmup(set)) sets.push(set);
    }
    if (sets.length) out.push({ date: s.date, sessionId: s.id ?? null, sets, session: s, feedback: exposureFeedback(entries) });
  }
  return out;
}

/**
 * Work sets of one exercise grouped per session, oldest first (trainer.py exposures). Missed sessions and
 * warm-up sets are excluded; entries without an id are matched by name via catalog.findExercise.
 * @param {object[]} sessions Session[]
 * @param {string} exerciseId
 * @returns {Array<{date: string, sessionId: string|null, sets: object[]}>}
 */
export function exposures(sessions, exerciseId) {
  return exposuresDetailed(sessions, exerciseId).map(({ date, sessionId, sets }) => ({ date, sessionId, sets }));
}

function parseRange(reps) {
  const m = /(\d+)\s*(?:[-–—]|to)\s*(\d+)/.exec(String(reps ?? ""));
  if (m) return { lo: Math.min(+m[1], +m[2]), hi: Math.max(+m[1], +m[2]) };
  const one = /(\d+)/.exec(String(reps ?? ""));
  return one ? { lo: +one[1], hi: +one[1] } : null;
}
function parseTargetRir(x) {
  if (typeof x === "number") return x;
  const nums = String(x ?? "").match(/\d+(\.\d+)?/g);
  return nums ? Math.min(...nums.map(Number)) : 2;
}
const fmtN = (x) => (x == null ? "-" : String(r1(x)));
const PAIN_WORDS = /pain|hurt|ache|sore|injur/i;

function painNote(session) {
  const pains = (session?.pain || []).filter((p) => num(p?.score) > 0);
  if (pains.length) return pains.map((p) => `${p.area || "pain"} ${p.score}/10`).join(", ");
  return PAIN_WORDS.test(session?.notes || "") ? "noted in session notes" : null;
}

/**
 * Next-session target for a StrengthItem (port of trainer.py `next`): double progression (default),
 * linear, rpe (autoregulated: ±~2.5 % per RIR point vs target) or none. Applies the layoff discount
 * (≥ 21 days: 85 %, ≥ 42 days: 75 %), an effort-overshoot hold and a pain reminder.
 * @param {object[]} sessions Session[]
 * @param {object} item StrengthItem { exerciseId, sets, reps "8-12"|"5"|"AMRAP", targetRir, loadKg, progression, incrementKg }
 * @param {{ today?: string, profile?: object|null, locationId?: string }} [opts] profile / locationId feed the
 *   first-exposure estimate (estimateLoad): with no history a loaded exercise gets a start load plus `lo` / `hi` / `basis`.
 * Owner feedback on the last exposure (Session.strength[].feedback, CONTRACT-v2): "easy" progresses as normal and
 * also adds the increment when every set was within 1 rep of the range top; "hard" holds the load (and reps);
 * "hard" on the last two exposures drops ~5-10 %; "hard" plus pain switches to the pain protocol (no progression).
 * @returns {{ loadKg: number|null, reps: string, note: string, reason: string, flags: string[] }}
 *   reason: no_history | layoff | add_load | add_reps | repeat | reduce | reset | effort_hold |
 *   rpe_increase | rpe_hold | rpe_reduce | no_progression | feedback_hold | feedback_reduce | pain_protocol.
 *   reps is a string ("8", "9/9/8", "AMRAP").
 *   flags may contain "effort_overshoot", "pain", "layoff", "feedback_easy", "feedback_fine", "feedback_hard".
 *   Time / distance items (catalog.itemMeasure: carries, planks, holds, sled work) return `reps: null` plus
 *   `durationSec` / `distanceM` (the other one null), see timedNextTarget; extra reasons add_time | add_distance.
 */
export function nextTarget(sessions, item0, { today, profile = null, locationId } = {}) {
  const day = today || todayISO();
  // CONTRACT-v5: a never-loaded exercise (dead bug) never gets a kg target, whatever the plan item says
  const loadability = loadingOf(item0?.exerciseId || item0?.name).load;
  const item = loadability === "none" && item0?.loadKg != null ? { ...item0, loadKg: null } : item0;
  const id = item?.exerciseId && getExercise(item.exerciseId) ? item.exerciseId : entryId(item || {});
  const range = parseRange(item?.reps);
  const lo = range?.lo ?? null, hi = range?.hi ?? null;
  const targetRir = parseTargetRir(item?.targetRir);
  const inc = num(item?.incrementKg) ?? 2.5;
  const model = ["double", "linear", "rpe", "none"].includes(item?.progression) ? item.progression : "double";
  const prescribed = String(item?.reps ?? (lo ?? ""));
  const flags = [];
  const result = (loadKg, reps, reason, notes) => ({ loadKg: loadKg == null ? null : clean(loadKg), reps: String(reps), note: notes.filter(Boolean).join(" "), reason, flags });

  const ex = exposuresDetailed(sessions, id);
  // carries, holds, sled work…: counted in seconds or metres per set, never reps (CONTRACT-v3)
  const measure = itemMeasure(item, id || undefined);
  if (measure === "time" || measure === "distance") return timedNextTarget(ex, item, { id, measure, day, inc, model, targetRir, sessions, profile, locationId });
  if (!ex.length) {
    // first exposure (CONTRACT-v4): a start load and a range from related lifts or standards, never "no load"
    const est = firstLoad(id, item, { sessions, profile, reps: lo ?? prescribed, rir: targetRir, today: day, locationId });
    if (est) return { ...result(est.loadKg, prescribed, "no_history", [est.text]), lo: est.lo, hi: est.hi, basis: est.basis };
    return result(num(item?.loadKg), prescribed, "no_history", [loadability === "none"
      ? `First time: ${lo ?? "the prescribed"} slow, controlled reps (~3 RIR); progress from what you log.`
      : loadability === "optional"
        ? `First time: bodyweight at ~3 RIR for ${lo ?? "the prescribed"} reps; add load only once the top of the range is easy.`
        : `First time: work up to a load that leaves ~3 RIR at ${lo ?? "the prescribed"} reps; progress from what you log.`]);
  }
  if (model === "none") return result(num(item?.loadKg), prescribed, "no_progression", ["No progression rule: use the prescribed load and reps."]);

  const last = ex[ex.length - 1];
  const loaded = last.sets.filter((s) => !s.bodyweight && num(s.loadKg) > 0);
  const reps = last.sets.map((s) => Math.trunc(num(s.reps) || 0));
  // effort is judged on the regular sets: a rep test's last set ("max reps, 1 in reserve") is meant to be near failure
  // RIR-free logging (2026-12): an unlogged RIR reads as the aim (the logged entry's, else this item's), nudged by
  // Easy / Hard (effectiveRir). The rpe model only autoregulates on a real signal (logged, easy or hard): "fine" or
  // untagged means "on target", which progresses by reps like double progression.
  const infos = withoutRepTest(last.sets).map((s) => setRir(s, targetRir));
  const minRir = infos.length ? Math.min(...infos.map((x) => x.rir)) : null;
  const signal = infos.filter((x) => x.source !== "target");
  const minRirSignal = signal.length ? Math.min(...signal.map((x) => x.rir)) : null;
  const daysAgo = daysBetween(last.date, day) ?? 0;
  const topLoad = loaded.length ? Math.max(...loaded.map((s) => num(s.loadKg))) : null;
  const nSets = reps.length;
  const notes = [];
  const pain = painNote(last.session);

  // bodyweight-only movement: progress reps (trainer.py has no layoff rule here; we add a caution note)
  if (topLoad == null) {
    const added = Math.max(0, ...last.sets.map((s) => num(s.loadKg) || 0));
    if (daysAgo >= 21) { flags.push("layoff"); notes.push(`${daysAgo} days since last time: ease back in at ~3 RIR with fewer sets.`); }
    if (pain) { flags.push("pain"); notes.push(`Pain was noted (${pain}): the pain protocol (traffic light) overrides this progression suggestion.`); }
    const bwFb = last.feedback ?? null;
    if (bwFb) flags.push(`feedback_${bwFb}`);
    if (bwFb === "hard") {
      const same = reps.every((r) => r === reps[0]) ? String(reps[0]) : reps.join("/");
      if (pain) return result(added || null, same, "pain_protocol", [`Felt hard and pain was noted (${pain}): follow the pain protocol (traffic light): no progression, an easier variation or less range until it settles.`]);
      const prevHard = ex.length >= 2 && ex[ex.length - 2].feedback === "hard";
      return result(added || null, same, "feedback_hold", [prevHard
        ? "Felt hard twice in a row: use an easier variation or 1-2 fewer reps per set and rebuild."
        : `Felt hard last time: repeat ${same} reps before adding more.`, ...notes]);
    }
    const easyBump = bwFb === "easy" && !pain && hi != null && Math.min(...reps) >= hi - 1;
    if (hi != null && (Math.min(...reps) >= hi || easyBump)) {
      return result(added + inc, lo, "add_load", [`${easyBump && Math.min(...reps) < hi ? `Felt easy and every set was within 1 rep of ${hi}.` : `All sets hit ${hi}.`} Add load (e.g. +${fmtN(inc)} kg) or a harder variation; reset to ${lo} reps.`, ...notes]);
    }
    const tgt = hi != null ? reps.map((r) => Math.min(r + 1, hi)).join("/") : prescribed;
    return result(added || null, tgt, "add_reps", [`Same variation, aim +1 rep per set toward ${hi ?? "a new best"} (keep ~${fmtN(targetRir)} RIR).`, ...notes]);
  }

  if (daysAgo >= 21) {
    const factor = daysAgo < 42 ? 0.85 : 0.75;
    flags.push("layoff");
    return result(roundTo(topLoad * factor, inc), lo ?? prescribed, "layoff",
      [`Layoff of ${daysAgo} days: restart at ~${fmtN(roundTo(topLoad * factor, inc))} kg (${Math.round(factor * 100)}%), ~3 RIR, fewer sets; rebuild over 2-4 weeks.`]);
  }

  const overshoot = minRir != null && minRir < targetRir - 1;
  // 2026-12: "hard" reads as ≤ 1 RIR, so at an aim ≥ 3 the tag alone overshoots; the feedback hold below says it
  // ("felt hard: hold"), so the logged-RIR effort note is kept for a real logged number
  const tagOnly = overshoot && infos.filter((x) => x.rir === minRir).every((x) => x.source === "hard");
  if (overshoot) {
    flags.push("effort_overshoot");
    if (!tagOnly) notes.push(`Effort note: a set reached RIR ${fmtN(minRir)} vs target ${fmtN(targetRir)}. Don't add load yet; consolidate first (and check readiness/pain notes).`);
  }
  if (pain) { flags.push("pain"); notes.push(`Pain was noted (${pain}): the pain protocol (traffic light) overrides this progression suggestion.`); }

  // owner feedback on the last exposure (CONTRACT-v2): hard → hold, hard twice → −5-10 %, hard + pain → pain protocol
  const fb = last.feedback ?? null;
  const prevFb = ex.length >= 2 ? ex[ex.length - 2].feedback ?? null : null;
  if (fb) flags.push(`feedback_${fb}`);
  if (fb === "hard" && pain) {
    return result(topLoad, lo ?? prescribed, "pain_protocol",
      [`Felt hard and pain was noted (${pain}): follow the pain protocol (traffic light): no load increase; cut range, load or volume, or swap the exercise if it stays above 3/10.`]);
  }
  if (fb === "hard" && prevFb === "hard") {
    let next = roundTo(topLoad * 0.925, inc);
    if (!(next < topLoad)) next = clean(topLoad - inc);
    return result(Math.max(0, next), lo ?? prescribed, "feedback_reduce",
      [`Felt hard twice in a row at ${fmtN(topLoad)} kg: drop ~5-10% to ${fmtN(next)} kg and rebuild. Check sleep, stress and food.`, ...notes]);
  }

  // 2026-12 (docs/research/26): a step over ~12 % (small dumbbells) is earned with two reps above the range first
  const nextStep = () => {
    const share = (to) => loadJump(id, topLoad, to, profile);
    let next = inc ? roundTo(topLoad + inc, inc) : topLoad;
    if (inc > 2.5 && share(next) > PROGRESSION.jump) next = roundTo(topLoad + 2.5, 2.5);
    return { next, big: share(next) > PROGRESSION.jump };
  };
  const bigStepReps = (next) => {
    const goal = reps.map((r) => Math.min(r + 1, hi + PROGRESSION.extraReps)).join("/");
    return result(topLoad, goal, "add_reps", [`Stay at ${fmtN(topLoad)} kg, aim for ${goal} reps: ${fmtN(next)} kg is a ${Math.round(loadJump(id, topLoad, next, profile) * 100)}% jump, so get ${hi + PROGRESSION.extraReps} on every set first.`, ...notes]);
  };
  const base = progressByModel();
  // a single "hard" holds (twice → −5-10 % above); a tag-only overshoot (aim ≥ 3) holds rather than effort-holds or
  // cuts 5 % on the rpe model: only a logged RIR far below the aim cuts after one exposure
  if (fb === "hard" && (["add_load", "add_reps", "rpe_increase"].includes(base.reason) || (tagOnly && ["effort_hold", "rpe_reduce"].includes(base.reason)))) {
    const same = reps.every((r) => r === reps[0]) ? String(reps[0]) : reps.join("/");
    return result(topLoad, same, "feedback_hold", [`Felt hard last time: hold ${fmtN(topLoad)} kg and repeat ${same} reps before progressing.`, ...notes]);
  }
  if (fb === "easy" && !overshoot && !pain && lo != null && hi != null && (model === "double" || model === "linear") &&
      ["add_reps", "repeat"].includes(base.reason) && Math.min(...reps) >= hi - 1) {
    const { next: step, big } = nextStep();
    if (big && model === "double" && Math.min(...reps) < hi + 1) return bigStepReps(step);
    const next = model === "double" ? step : inc ? roundTo(topLoad + inc, inc) : topLoad;
    const r = model === "linear" ? hi : lo;
    return result(next, r, "add_load", [`${fmtN(next)} kg for ${nSets}×${r}: it felt easy and the reps were within 1 of ${hi}, so add ${fmtN(inc)}.`, ...notes]);
  }
  return base;

  function progressByModel() {
  if (lo == null) { // AMRAP or unparseable reps: hold load, beat the rep count
    return result(topLoad, prescribed, "repeat", [`Repeat ${fmtN(topLoad)} kg; aim to beat last time's best of ${Math.max(...reps)} reps.`, ...notes]);
  }

  if (model === "linear") {
    const hit = reps.every((r) => r >= hi);
    if (hit && overshoot) return result(topLoad, hi, "effort_hold", [`Repeat ${fmtN(topLoad)} kg for ${nSets}×${hi}: reps were hit but effort overshot the target.`, ...notes]);
    if (hit) return result(topLoad + inc, hi, "add_load", [`${fmtN(topLoad + inc)} kg for ${nSets}×${hi} (linear +${fmtN(inc)}).`, ...notes]);
    let misses = 1;
    if (ex.length >= 2) {
      const prev = ex[ex.length - 2].sets;
      const prevLoad = Math.max(...prev.map((s) => (s.bodyweight ? 0 : num(s.loadKg) || 0)));
      if (prevLoad === topLoad && !prev.every((s) => Math.trunc(num(s.reps) || 0) >= hi)) misses = 2;
    }
    if (misses >= 2) {
      const reset = roundTo(topLoad * 0.9, inc);
      return result(reset, hi, "reset", [`Missed target twice at ${fmtN(topLoad)} kg: reset ~10% to ${fmtN(reset)} and rebuild, or switch this lift to double progression.`, ...notes]);
    }
    return result(topLoad, hi, "repeat", [`Repeat ${fmtN(topLoad)} kg for ${nSets}×${hi}.`, ...notes]);
  }

  if (model === "rpe" && minRirSignal != null) {
    const diff = minRirSignal - targetRir;
    if (diff >= 1 && Math.min(...reps) >= lo) {
      const pct = Math.min(0.1, 0.025 * diff);
      const next = Math.max(roundTo(topLoad * (1 + pct), inc), topLoad + inc);
      return result(next, hi, "rpe_increase", [`Effort was ${fmtN(diff)} RIR easier than target: add ~${Math.round(pct * 100)}% → ${fmtN(next)} kg.`, ...notes]);
    }
    if (diff <= -2) {
      const next = roundTo(topLoad * 0.95, inc);
      return result(next, hi, "rpe_reduce", [`Effort overshot the target by ${fmtN(-diff)} RIR: drop ~5% to ${fmtN(next)} kg.`, ...notes]);
    }
    return result(topLoad, hi, "rpe_hold", [`On target: repeat ${fmtN(topLoad)} kg @ ~${fmtN(targetRir)} RIR.`, ...notes]);
  }

  // double progression (default; rpe without an RIR signal (logged / easy / hard) falls back here)
  const allTop = reps.every((r) => r >= hi);
  const effortOk = minRir == null || minRir >= targetRir - 1;
  if (allTop && effortOk) {
    const { next, big } = nextStep();
    const tooSoon = big && !(Math.min(...reps) >= hi + PROGRESSION.extraReps);
    if (tooSoon) return bigStepReps(next);
    return result(next, lo, "add_load", [`${fmtN(next)} kg for ${nSets}×${lo} (all sets hit ${hi}: add ${fmtN(inc)}, reset to bottom of range).`, ...notes]);
  }
  if (Math.min(...reps) < lo) {
    let prevBad = false;
    if (ex.length >= 2) {
      const p = ex[ex.length - 2].sets;
      const pLoad = Math.max(...p.map((s) => (s.bodyweight ? 0 : num(s.loadKg) || 0)));
      prevBad = pLoad === topLoad && Math.min(...p.map((s) => Math.trunc(num(s.reps) || 0))) < lo;
    }
    if (prevBad) {
      const next = roundTo(topLoad * 0.93, inc);
      return result(next, lo, "reduce", [`Below ${lo} reps twice at ${fmtN(topLoad)} kg: drop 5-10% to ~${fmtN(next)} and rebuild. Check sleep, stress, deficit and whether the jump was too big.`, ...notes]);
    }
    return result(topLoad, lo, "repeat", [`Repeat ${fmtN(topLoad)} kg; aim for ≥${lo} reps on every set (one bad day is noise).`, ...notes]);
  }
  const tgt = reps.map((r) => Math.min(r + 1, hi)).join("/");
  return result(topLoad, tgt, "add_reps", [`Stay at ${fmtN(topLoad)} kg, aim for ${tgt} reps (@~${fmtN(targetRir)} RIR).`, ...notes]);
  }
}

// ------------------------------------------------------------------ how much goes up in one workout (2026-12)
/**
 * Limits on progress inside one workout (docs/research/26). No trial fixes the number of lifts; the numbers are the
 * coach's, built on: load steps of 2-10 % (ACSM), later exercises losing reps to fatigue, 1RM tests that vary ~4 %
 * from day to day, and reps progressing as well as load.
 * loadUps: exercises whose load may rise (novices 3) · share: of the known exercises that may rise at all (load, reps
 * or seconds) · jump: the largest load step before extra reps are asked for · extraReps: how many above the range.
 */
export const PROGRESSION = Object.freeze({ loadUps: 2, loadUpsNovice: 3, share: 2 / 3, jump: 0.125, extraReps: 2 });
const LOAD_UP = new Set(["add_load", "rpe_increase"]);
const AMOUNT_UP = new Set(["add_reps", "add_time", "add_distance"]);
/** Weeks that repeat loads instead of raising them. */
const HOLD_PHASES = new Set(["deload", "taper", "race"]);

/** A load step as a share of what is lifted (bodyweight moves count the body: +2.5 kg on a pull-up is ~3 %). */
function loadJump(id, from, to, profile = null) {
  const ex = getExercise(id);
  const base = (num(from) || 0) + (ex && isBodyweightExercise(ex) ? profileBasics(profile).bw : 0);
  return base > 0 ? ((num(to) || 0) - (num(from) || 0)) / base : 0;
}

/** Heaviest logged load, added load on bodyweight moves included (a pull-up set is stored as bodyweight + loadKg). */
const topLoadOf = (x) => Math.max(0, ...x.sets.map((s) => num(s.loadKg) || 0));
const workItems = (w) => (w?.blocks || []).filter((b) => b?.kind === "strength").flatMap((b) => (Array.isArray(b.items) ? b.items : [])).filter((it) => it && typeof it === "object" && (it.exerciseId || it.name));

/**
 * nextTarget for every strength item of one workout, with the per-workout limits applied: at most two loads go up
 * (three for novices) and a third of the known exercises repeats last time. Who goes first: the one that has repeated
 * its load longest, the heavy lifts and what felt easy get a head start, so the turn rotates. Deload, taper and race
 * weeks raise nothing.
 * @param {object[]} sessions
 * @param {object} workout Plan.workouts[]
 * @param {{ today?: string, profile?: object|null, phase?: string|null }} [opts] phase: plan.block.phase
 * @returns {Map<object, object>} item → nextTarget result (`reason: "turn_hold"` when it waits, with `ready` = the load it is ready for)
 */
export function workoutTargets(sessions, workout, { today, profile = null, phase = null } = {}) {
  const out = new Map();
  const rows = [];
  for (const it of workItems(workout)) {
    const target = nextTarget(sessions, it, { today, profile, locationId: workout?.locationId });
    out.set(it, target);
    const id = it.exerciseId && getExercise(it.exerciseId) ? it.exerciseId : entryId(it);
    const ex = exposuresDetailed(sessions, id);
    if (!ex.length) continue;
    const last = ex[ex.length - 1], top = topLoadOf(last);
    let waited = 0;
    for (let i = ex.length - 1; i >= 0 && topLoadOf(ex[i]) === top; i--) waited += 1;
    const kind = LOAD_UP.has(target.reason) && num(target.loadKg) > top ? "load" : LOAD_UP.has(target.reason) || AMOUNT_UP.has(target.reason) ? "amount" : null;
    rows.push({ it, target, last, top, kind, score: Math.min(waited, 5) + (it.heavy === true ? 1.5 : 0) + (last.feedback === "easy" ? 1 : 0) - rows.length * 0.01 });
  }
  const holdWeek = HOLD_PHASES.has(String(phase ?? ""));
  const maxLoads = holdWeek ? 0 : /novice/.test(profileBasics(profile).level) ? PROGRESSION.loadUpsNovice : PROGRESSION.loadUps;
  const maxUps = holdWeek ? 0 : Math.max(maxLoads, Math.ceil(rows.length * PROGRESSION.share));
  const byScore = (kind) => rows.filter((r) => r.kind === kind).sort((a, b) => b.score - a.score);
  const loads = byScore("load"), amounts = byScore("amount");
  const goes = new Set(loads.slice(0, maxLoads));
  for (const r of amounts.slice(0, Math.max(0, maxUps - goes.size))) goes.add(r);
  for (const r of [...loads, ...amounts]) if (!goes.has(r)) out.set(r.it, holdTarget(r, holdWeek));
  return out;
}

/** Last time's load and amount as today's target, for an exercise whose turn it isn't. */
function holdTarget({ target, last, top, kind }, holdWeek) {
  const loadKg = top > 0 ? clean(top) : null;
  const least = (f) => { const v = last.sets.map((s) => num(s[f])).filter((x) => x > 0); return v.length ? Math.min(...v) : null; };
  const durationSec = target.durationSec != null ? least("durationSec") ?? target.durationSec : null;
  const distanceM = target.distanceM != null ? least("distanceM") ?? target.distanceM : null;
  const reps = last.sets.map((s) => Math.trunc(num(s.reps) || 0));
  const timed = target.reps == null;
  const same = timed ? null : reps.every((r) => r === reps[0]) ? String(reps[0]) : reps.join("/");
  const what = `${loadKg != null ? `${fmtN(loadKg)} kg × ` : ""}${timed ? (durationSec != null ? `${fmtN(durationSec)} s` : `${fmtN(distanceM)} m`) : same}`;
  const note = holdWeek ? `Easier week: repeat ${what}, nothing goes up.`
    : kind === "load" ? `Repeat ${what}: ready for ${fmtN(target.loadKg)} kg, but other lifts go up today. It moves up when its turn comes.`
      : `Repeat ${what}: other exercises go up today.`;
  return {
    ...target, loadKg, reps: same, ...("durationSec" in target ? { durationSec, distanceM } : {}), reason: "turn_hold", note,
    ...(kind === "load" ? { ready: target.loadKg } : {}),
  };
}

/** Exercise id → target over a whole plan (the first workout that has it), with the per-workout limits applied. */
export function planTargets(sessions, plan, { today, profile = null } = {}) {
  const map = new Map();
  for (const w of plan?.workouts || []) {
    for (const [it, t] of workoutTargets(sessions, w, { today, profile, phase: plan?.block?.phase })) if (it.exerciseId && !map.has(it.exerciseId)) map.set(it.exerciseId, t);
  }
  return map;
}

/** A plan whose loads never exceed the app's targets (the number the owner sees); lighter loads stay the coach's. */
export function capPlanLoads(plan, sessions, { today, profile = null } = {}) {
  return { ...plan, workouts: (plan?.workouts || []).map((w) => {
    const targets = workoutTargets(sessions, w, { today, profile, phase: plan?.block?.phase });
    return { ...w, blocks: (w?.blocks || []).map((b) => (b?.kind !== "strength" || !Array.isArray(b.items) ? b : { ...b, items: b.items.map((it) => {
      const t = targets.get(it);
      return t && t.reason !== "no_history" && num(t.loadKg) != null && num(it.loadKg) > t.loadKg ? { ...it, loadKg: t.loadKg } : it;
    }) })) };
  }) };
}

/**
 * What each workout changes against the last logged time, for the plan tester: one row per exercise.
 * @returns {Array<{ workoutId: string, title: string, loadUps: number, ups: number, known: number, rows: Array<{ id: string, last: string, date: string|null, feedback: string|null, next: string, change: string, reason: string }> }>}
 */
export function progressionReport(plan, sessions, { today, profile = null } = {}) {
  const out = [];
  for (const w of plan?.workouts || []) {
    const rows = [];
    let loadUps = 0, ups = 0, known = 0;
    for (const [it, t] of workoutTargets(sessions, w, { today, profile, phase: plan?.block?.phase })) {
      const id = it.exerciseId || it.name;
      const ex = exposuresDetailed(sessions, id);
      const last = ex[ex.length - 1] ?? null, top = last ? topLoadOf(last) : 0;
      const amount = t.durationSec != null ? `${fmtN(t.durationSec)} s` : t.distanceM != null ? `${fmtN(t.distanceM)} m` : String(t.reps ?? "?").replace(/^(\d+)(?:\/\1)+$/, "$1");
      let change = "first time";
      if (last) {
        known += 1;
        const jump = loadJump(id, top, t.loadKg ?? 0, profile);
        const f = t.durationSec != null ? "durationSec" : t.distanceM != null ? "distanceM" : "reps";
        const least = (list) => Math.min(...list.map(Number).filter((x) => x > 0));
        const more = least(String(f === "reps" ? t.reps ?? "" : t[f]).split(/[^\d.]+/)) > least(last.sets.map((s) => s[f] ?? 0));
        const up = LOAD_UP.has(t.reason) || (num(t.loadKg) ?? 0) >= top && more;
        if (num(t.loadKg) > top) { change = `load +${fmtN(t.loadKg - top)} kg (+${Math.round(jump * 1000) / 10}%)`; loadUps += 1; } else if (num(t.loadKg) != null && t.loadKg < top) change = "load down";
        else change = more ? (f === "reps" ? "reps up" : "longer") : t.reason === "turn_hold" ? "same (waits its turn)" : "same";
        if (up) ups += 1;
      }
      rows.push({
        id, last: last ? fmtSets(last.sets, measureOf(id)) : "", date: last?.date ?? null, feedback: last?.feedback ?? null,
        next: `${it.sets ?? "?"}×${amount}${t.loadKg != null ? ` @ ${fmtN(t.loadKg)} kg` : ""}`, change, reason: t.reason,
      });
    }
    if (rows.length) out.push({ workoutId: w.id ?? "", title: w.title ?? "", loadUps, ups, known, rows });
  }
  return out;
}

/**
 * First-exposure load for nextTarget (CONTRACT-v4): the planned load (with the estimate's range around it), else
 * estimateLoad's start load; null for bodyweight exercises.
 * @returns {{ loadKg: number, lo: number, hi: number, basis: string, text: string }|null}
 */
function firstLoad(id, item, opts) {
  const planned = num(item?.loadKg);
  let est = null;
  try { est = id ? estimateLoad(id, opts) : null; } catch { est = null; }
  if (planned == null && est?.loadKg == null) return null;
  const loadKg = planned ?? est.loadKg;
  // a planned load keeps its own ±~7.5 % band (the estimate may come from a looser source than the plan)
  const step = num(item?.incrementKg) > 0 ? num(item.incrementKg) : 2.5;
  const lo = planned != null ? Math.min(loadKg, Math.max(0, roundTo(loadKg * 0.925, step))) : est.lo ?? loadKg;
  const hi = planned != null ? Math.max(loadKg, roundTo(loadKg * 1.075, step)) : est.hi ?? loadKg;
  const per = est?.perHand ? " per hand" : "";
  // CONTRACT-v5: a DB / KB pair without a per-hand estimate reads "2×22.5 kg" (loadKg is one implement)
  const two = !est?.perHand && implementCount(resolveImplement(id || item?.exerciseId || item?.name, item?.implement)) === 2 ? "2×" : "";
  const text = `First time: start at ${two}${fmtN(loadKg)} kg${per}${planned != null ? " (planned)" : ""}${lo < hi ? `, range ${fmtN(lo)}-${fmtN(hi)} kg` : ""}; adjust by the first set's feel (RIR ≥ 4 → up a step, ≤ 1 → down).${planned == null && est?.from ? ` Est. from ${est.from}.` : ""}`;
  return { loadKg, lo, hi, basis: planned != null ? "planned" : est.basis, text };
}

/** Sled work is progressed by load at a fixed lane length (no distance steps). */
const FIXED_DISTANCE = new Set(["sled_push", "sled_drag"]);
/** Step for time (s) / distance (m) progression: 5 below 30, else 10. */
const timedStep = (v) => (v < 30 ? 5 : 10);
/** Ceiling before load goes up: 1.5 × the prescribed amount (rounded to the step); sleds stay at the prescribed distance. */
function timedCap(measure, target, id) {
  if (measure === "distance" && FIXED_DISTANCE.has(id)) return target;
  const step = timedStep(target);
  return Math.max(target, Math.round((target * 1.5) / step) * step);
}
const timedValue = (s, measure) => num(measure === "time" ? s?.durationSec : s?.distanceM);

/**
 * nextTarget for a time / distance item (carry, plank, hold, hang, sled): double progression on the amount, then
 * load. All sets at the prescribed amount → +5-10 s (or m) per set up to 1.5 × the prescription, then +incrementKg
 * and back to the prescription (sleds: load only, the distance stays). Below the prescription → repeat; twice at the
 * same load → −~7 % load. Bodyweight holds at the ceiling → a harder variation or added load. Layoff discount,
 * effort overshoot, pain and owner feedback apply as for reps. An old set without seconds / metres (e.g. `reps: 1`
 * on a carry) is never read as an amount: the target repeats the prescription and asks to log the time.
 * @returns {{ loadKg: number|null, reps: null, durationSec: number|null, distanceM: number|null, note: string, reason: string, flags: string[] }}
 */
function timedNextTarget(ex, item, { id, measure, day, inc, model, targetRir, sessions = [], profile = null, locationId }) {
  const flags = [];
  const unit = measure === "time" ? "s" : "m";
  const per = measure === "time" ? "time" : "distance";
  const fmtV = (v) => (v == null ? "the planned " + per : `${fmtN(v)} ${unit}`);
  const out = (loadKg, value, reason, notes) => ({
    loadKg: loadKg == null ? null : clean(loadKg), reps: null,
    durationSec: measure === "time" ? (value == null ? null : Math.round(value)) : null,
    distanceM: measure === "distance" ? (value == null ? null : Math.round(value)) : null,
    note: notes.filter(Boolean).join(" "), reason, flags,
  });
  let target = num(measure === "time" ? item?.durationSec : item?.distanceM);
  const planned = num(item?.loadKg);
  if (!ex.length) {
    const est = firstLoad(id, item, { sessions, profile, today: day, locationId });
    if (est) return { ...out(est.loadKg, target, "no_history", [`${est.text.replace(/;.*$/, "")} for ${fmtV(target)} per set with good posture (~2 RIR); adjust by the first set.`]), lo: est.lo, hi: est.hi, basis: est.basis };
    const how = loadingOf(id || item?.name).load === "required" ? `Pick a load you can ${measure === "time" ? "hold" : "move"}` : measure === "time" ? "Hold it" : "Move";
    return out(planned, target, "no_history", [`First time: ${how.charAt(0).toLowerCase() + how.slice(1)} for ${fmtV(target)} per set with good posture (~2 RIR); progress from the ${measure === "time" ? "seconds" : "metres"} you log.`]);
  }
  if (model === "none") return out(planned, target, "no_progression", [`No progression rule: use the prescribed load and ${per}.`]);
  const last = ex[ex.length - 1];
  const loaded = last.sets.filter((s) => !s.bodyweight && num(s.loadKg) > 0);
  const topLoad = loaded.length ? Math.max(...loaded.map((s) => num(s.loadKg))) : null;
  const added = Math.max(0, ...last.sets.map((s) => num(s.loadKg) || 0));
  const vals = last.sets.map((s) => timedValue(s, measure)).filter((v) => v != null && v > 0);
  const rirs = last.sets.map((s) => setRir(s, targetRir).rir);
  const minRir = rirs.length ? Math.min(...rirs) : null;
  const daysAgo = daysBetween(last.date, day) ?? 0;
  const pain = painNote(last.session);
  const notes = [];
  const load = topLoad ?? (added || null);
  if (!vals.length) {
    return out(load ?? planned, target, "repeat", [`Last time's ${measure === "time" ? "seconds" : "metres"} weren't logged: repeat ${load != null ? `${fmtN(load)} kg` : "it"} for ${fmtV(target)} per set and log the ${per}.`]);
  }
  if (target == null) target = Math.max(...vals);
  const step = timedStep(target);
  const cap = timedCap(measure, target, id);
  const minV = Math.min(...vals);
  if (daysAgo >= 21) {
    flags.push("layoff");
    const factor = daysAgo < 42 ? 0.85 : 0.75;
    const next = topLoad != null ? roundTo(topLoad * factor, inc) : load;
    return out(next, target, "layoff", [`Layoff of ${daysAgo} days: ${topLoad != null ? `restart at ~${fmtN(next)} kg (${Math.round(factor * 100)}%)` : "ease back in"} for ${fmtV(target)}, ~3 RIR, fewer sets.`]);
  }
  const overshoot = minRir != null && minRir < targetRir - 1;
  if (overshoot) { flags.push("effort_overshoot"); notes.push(`Effort note: a set reached RIR ${fmtN(minRir)} vs target ${fmtN(targetRir)}. Hold before adding.`); }
  if (pain) { flags.push("pain"); notes.push(`Pain was noted (${pain}): the pain protocol (traffic light) overrides this progression suggestion.`); }
  const fb = last.feedback ?? null;
  const prevFb = ex.length >= 2 ? ex[ex.length - 2].feedback ?? null : null;
  if (fb) flags.push(`feedback_${fb}`);
  if (fb === "hard" && pain) return out(load, minV, "pain_protocol", [`Felt hard and pain was noted (${pain}): follow the pain protocol: no progression; less load, ${per} or a variation.`]);
  if (fb === "hard" && prevFb === "hard") {
    if (topLoad != null) {
      let next = roundTo(topLoad * 0.925, inc);
      if (!(next < topLoad)) next = clean(topLoad - inc);
      return out(Math.max(0, next), target, "feedback_reduce", [`Felt hard twice in a row at ${fmtN(topLoad)} kg: drop ~5-10% to ${fmtN(next)} kg for ${fmtV(target)}.`, ...notes]);
    }
    const shorter = Math.max(step, minV - step);
    return out(load, shorter, "feedback_reduce", [`Felt hard twice in a row: shorten to ${fmtV(shorter)} per set and rebuild.`, ...notes]);
  }
  if (fb === "hard") return out(load, minV, "feedback_hold", [`Felt hard last time: hold ${load != null ? `${fmtN(load)} kg for ` : ""}${fmtV(minV)} before progressing.`, ...notes]);
  if (overshoot) return out(load, Math.min(minV, cap), "effort_hold", notes);
  const easy = fb === "easy" && !pain;
  if (minV >= cap || (easy && minV >= target && minV >= cap - step)) {
    if (topLoad != null) {
      const next = inc ? roundTo(topLoad + inc, inc) : topLoad;
      return out(next, target, "add_load", [`All sets reached ${fmtV(minV)}: ${fmtN(next)} kg (+${fmtN(inc)}) and back to ${fmtV(target)}.`, ...notes]);
    }
    return out(load, cap, "add_load", [`All sets reached ${fmtV(minV)}: add load (vest or plate) or a harder variation, then go back to ${fmtV(target)}.`, ...notes]);
  }
  if (minV >= target || (easy && minV >= target - step)) {
    const next = Math.min(cap, Math.max(target, minV) + step);
    return out(load, next, measure === "time" ? "add_time" : "add_distance", [`${load != null ? `Stay at ${fmtN(load)} kg, ` : ""}${fmtV(next)} per set (+${step} ${unit}; at ${fmtV(cap)} add load).`, ...notes]);
  }
  if (ex.length >= 2 && topLoad != null) {
    const p = ex[ex.length - 2].sets;
    const pLoad = Math.max(...p.map((s) => (s.bodyweight ? 0 : num(s.loadKg) || 0)));
    const pVals = p.map((s) => timedValue(s, measure)).filter((v) => v != null && v > 0);
    if (pLoad === topLoad && pVals.length && Math.min(...pVals) < target) {
      const next = roundTo(topLoad * 0.93, inc);
      return out(next, target, "reduce", [`Short of ${fmtV(target)} twice at ${fmtN(topLoad)} kg: drop to ~${fmtN(next)} kg and rebuild.`, ...notes]);
    }
  }
  return out(load, target, "repeat", [`Repeat ${load != null ? `${fmtN(load)} kg ` : ""}and aim for ${fmtV(target)} on every set.`, ...notes]);
}

/** trainer.py fmt_sets with ×: "100×5,5,4@1 / 90×8" */
function fmtSets(sets, measure = "reps") {
  const out = [];
  let cur, reps = [];
  const timed = measure === "time" || measure === "distance";
  for (const s of sets) {
    const load = s.bodyweight ? (num(s.loadKg) ? `BW${num(s.loadKg) > 0 ? "+" : ""}${num(s.loadKg)}` : "BW") : String(num(s.loadKg) ?? "-");
    // time / distance sets: "24×40s,40s" / "60×20m"; an old reps-only set of a timed exercise shows "—" (never reps)
    const sec = num(s.durationSec), dist = num(s.distanceM);
    const amt = measure === "reps" && s.reps != null ? `${s.reps}` : measure === "distance" && dist != null ? `${dist}m`
      : sec != null ? `${sec}s` : dist != null ? `${dist}m` : timed ? "—" : `${s.reps}`;
    const rep = `${amt}${hasRir(s) ? `@${num(s.rir)}` : ""}`;
    if (load === cur) reps.push(rep);
    else { if (cur !== undefined) out.push(`${cur}×${reps.join(",")}`); cur = load; reps = [rep]; }
  }
  if (cur !== undefined) out.push(`${cur}×${reps.join(",")}`);
  return out.join(" / ");
}

/**
 * Work sets without a rep-test set: the last set when it has ≥ 3 more reps than every other work set (≥ 2 of them)
 * at ≥ 90 % of their top load. Returns the sets unchanged when there is no such set.
 * @param {object[]} sets work sets of one exposure
 * @returns {object[]}
 */
export function withoutRepTest(sets) {
  const work = (sets || []).filter((s) => !isWarmup(s));
  if (work.length < 3) return sets || [];
  const last = work[work.length - 1], rest = work.slice(0, -1);
  const top = Math.max(0, ...rest.map((s) => (s.bodyweight ? 0 : num(s.loadKg) || 0)));
  const maxReps = Math.max(...rest.map((s) => num(s.reps) || 0));
  const lastLoad = last.bodyweight ? 0 : num(last.loadKg) || 0;
  const isTest = (num(last.reps) || 0) >= maxReps + 3 && (top === 0 ? lastLoad === 0 : lastLoad >= 0.9 * top);
  return isTest ? (sets || []).filter((s) => s !== last) : sets || [];
}

/** trainer.py report flags: compare like with like (same reliability tag as the latest exposure). */
function stallFatigue(series) {
  const flags = [];
  if (!series.length) return flags;
  const lastTag = series[series.length - 1].tag;
  const comp = series.filter((p) => p.tag === lastTag && !unreliable(p.tag)).map((p) => p.value);
  if (comp.length >= 4) {
    const priorBest = Math.max(...comp.slice(0, -3));
    if (Math.max(...comp.slice(-3)) <= priorBest) flags.push("stall");
    const ref = Math.max(...comp.slice(-4, -1));
    if (ref && comp[comp.length - 1] <= 0.95 * ref) flags.push("fatigue");
  }
  return flags;
}

/**
 * History stats for one exercise (trainer.py report row).
 * @param {object[]} sessions Session[]
 * @param {string} exerciseId
 * @returns {{ exposures: number, last: {date: string, sessionId: string|null, sets: object[], display: string}|null,
 *   bestE1rm: number|null, trend: Array<{date: string, e1rm: number|null, reliability: string}>,
 *   flag: null|"stall"|"fatigue", flags: string[] }} bestE1rm uses reliable estimates only; flag is "fatigue"
 *   when both stall and fatigue apply (flags lists both). Time / distance exercises (catalog.measureOf) have no
 *   e1RM: bestE1rm null, trend e1rm null, no flags; display shows seconds / metres ("24×40s,40s").
 */
export function exerciseStats(sessions, exerciseId) {
  const ex = exposuresDetailed(sessions, exerciseId);
  // Time / distance exercises (carries, holds, sleds) have no e1RM: an old `reps: 1` carry set is not a 1RM.
  const measure = measureOf(exerciseId);
  const timed = measure === "time" || measure === "distance";
  // Trend and stall/fatigue flags compare like with like: a rep test (a last set taken to "max reps, 1 in reserve")
  // is judged on its regular sets, or the normal sessions after it would read as fatigue. bestE1rm keeps the test.
  const series = ex.map((x) => (timed ? { value: 0, tag: "none" } : sessionE1rmRaw(withoutRepTest(x.sets))));
  const reliable = timed ? [] : ex.map((x) => sessionE1rmRaw(x.sets)).filter((p) => !unreliable(p.tag)).map((p) => p.value);
  const flags = stallFatigue(series);
  const last = ex.length ? ex[ex.length - 1] : null;
  return {
    exposures: ex.length,
    last: last ? { date: last.date, sessionId: last.sessionId, sets: last.sets, display: fmtSets(last.sets, measure) } : null,
    bestE1rm: reliable.length ? r1(Math.max(...reliable)) : null,
    trend: ex.map((x, i) => ({ date: x.date, e1rm: series[i].tag === "none" ? null : r1(series[i].value), reliability: series[i].tag })),
    flag: flags.includes("fatigue") ? "fatigue" : flags.includes("stall") ? "stall" : null,
    flags,
  };
}

// ================================================================== load estimates (CONTRACT-v4 Agent F)
// "Never 'I don't know the weight'": a start load and a range for every loaded exercise, even on day one.
// Order: own history → own profile baseline (knownLifts) → a related lift (ratio table, src/load-ratios.js) →
// the bodyweight / sex / level standard of the related anchor lift. Sources: docs/research/16-load-estimation.md.

const LOAD_TOOLS_ORDER = ["barbell", "safety_squat_bar", "trap_bar", "ez_bar", "landmine", "dumbbells", "kettlebell", "sandbag", "sled", "plates"];
const PER_HAND = new Set(["dumbbells", "kettlebell"]);
const BAR_LIKE = new Set(["barbell", "safety_squat_bar", "trap_bar", "ez_bar", "machine", "cable", "plates", "landmine"]);
/** Range around the point estimate, by how direct the evidence is. */
const EST_SPREAD = Object.freeze({ history: [0.95, 1.05], profile: [0.93, 1.07], related: [0.88, 1.12], inferred: [0.85, 1.15], standard: [0.75, 1.2] });
const ratioList = (id) => String(LOAD_RATIOS[id] || "").split(/\s+/).filter(Boolean)
  .map((t) => { const [a, r] = t.split(":"); return [a, Number(r)]; }).filter(([a, r]) => a && r > 0);

/** The load implement an exercise uses ({ impl, def }: here, and the one its ratio assumes). */
function implementOf(ex, equip) {
  const kind = (id) => (LOAD_TOOLS_ORDER.includes(id) ? id : id === "cable_machine" ? "cable"
    : ["medicine_ball", "wall_ball", "slam_ball"].includes(id) ? "ball" : id === "bands" ? "band"
      : EQUIPMENT[id]?.group === "machines" ? "machine" : null);
  const all = (ex.equipment?.all || []).map(kind).filter(Boolean);
  if (all.length) return { impl: all[0], def: all[0] };
  const anyIds = ex.equipment?.any || [];
  if (!anyIds.length) { // lunges, split squats: dumbbells in hand
    return { impl: equip.has("dumbbells") ? "dumbbells" : equip.has("kettlebell") ? "kettlebell" : "dumbbells", def: "dumbbells" };
  }
  const def = anyIds.map(kind).find(Boolean) ?? "dumbbells";
  const here = anyIds.find((id) => kind(id) && equip.has(id));
  return { impl: here ? kind(here) : def, def };
}

/**
 * The loading implement (dumbbell_pair / dumbbell_single / kettlebell_*) of a DB / KB exercise done with `impl`
 * ("dumbbells" | "kettlebell"): the first of that family in the exercise's implements (catalog.loadingOf), else a
 * pair unless load-ratios.js SINGLE_IMPLEMENT lists it.
 */
function handImplement(loading, impl, id) {
  const fam = impl === "kettlebell" ? "kettlebell_" : "dumbbell_";
  return loading.implements.find((x) => x.startsWith(fam)) ?? `${fam}${SINGLE_IMPLEMENT.has(id) ? "single" : "pair"}`;
}

/** Best recent 1RM-equivalent (a working load for carries / sleds / swings) of one exercise from the log, or null. */
function loggedStrength(sessions, id, day) {
  const ex = exposuresDetailed(sessions, id).filter((x) => !isIso(x.date) || x.date <= day);
  const working = LOAD_WORKING.has(id) || ["time", "distance"].includes(measureOf(id));
  let best = null;
  for (const x of ex.slice(-3)) {
    const loaded = x.sets.filter((s) => !s.bodyweight && num(s.loadKg) > 0);
    if (!loaded.length) continue;
    const top = loaded.reduce((a, s) => (num(s.loadKg) > num(a.loadKg) ? s : a));
    const value = working ? num(top.loadKg) : sessionE1rmRaw(withoutRepTest(x.sets)).value || sessionE1rmRaw(x.sets).value;
    const amt = top.durationSec ? `${top.durationSec}s` : top.distanceM ? `${top.distanceM}m` : top.reps ?? "?";
    if (value > 0 && (!best || value > best.value)) best = { value, label: `${id} ${fmtN(top.loadKg)}×${amt} (logged ${x.date})`, src: "history" };
  }
  return best;
}

/** Every exercise with data: logged history first, then profile.experience.knownLifts (Map id → {value, label, src}). */
function strengthData(sessions, profile, day) {
  const map = new Map();
  const ids = new Set();
  for (const s of activeSessions(sessions)) for (const e of s.strength || []) { const id = entryId(e); if (id) ids.add(id); }
  for (const id of ids) { const v = loggedStrength(sessions, id, day); if (v) map.set(id, v); }
  for (const l of Array.isArray(profile?.experience?.knownLifts) ? profile.experience.knownLifts : []) {
    const ex = l && typeof l === "object" ? getExercise(l.exerciseId) || findExercise(l.exerciseId || l.name) : null;
    const load = num(l?.loadKg);
    if (!ex || !(load > 0) || map.has(ex.id)) continue;
    const working = LOAD_WORKING.has(ex.id) || ["time", "distance"].includes(measureOf(ex));
    // a reported working set rarely goes to failure: an unknown RIR counts as 1
    const value = working ? load : e1rm(load, num(l.reps) || 1, num(l.rir) ?? 1);
    if (value > 0) map.set(ex.id, { value, label: `${ex.id} ${fmtN(load)}×${num(l.reps) ?? "?"} (profile)`, src: "profile" });
  }
  return map;
}

/** An anchor lift's 1RM from the data: its own, else the median implied by lifts that list it, else a cross-ratio. */
function anchorFromData(anchor, data) {
  if (data.has(anchor)) return data.get(anchor);
  const implied = (a) => {
    const hits = [];
    for (const [x, d] of data) for (const [b, r] of ratioList(x)) if (b === a) hits.push({ value: d.value / r, label: d.label, src: d.src });
    if (!hits.length) return null;
    const pool = hits.some((h) => h.src === "history") ? hits.filter((h) => h.src === "history") : hits;
    pool.sort((p, q) => p.value - q.value);
    return pool[Math.floor((pool.length - 1) / 2)];
  };
  const own = implied(anchor);
  if (own) return own;
  for (const [b, r] of LOAD_ANCHOR_CROSS[anchor] || []) {
    const v = data.get(b) || implied(b);
    if (v) return { value: v.value * r, label: v.label };
  }
  return null;
}

function profileBasics(profile) {
  const s = String(profile?.sex ?? "").trim().toLowerCase();
  const sex = /^(m|male|man)$/.test(s) ? "male" : /^(f|female|woman)$/.test(s) ? "female" : "unknown";
  const bw = num(profile?.weightKg) > 25 ? num(profile.weightKg) : DEFAULT_BODYWEIGHT[sex];
  const lv = String(profile?.experience?.level ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  const level = LOAD_LEVELS.includes(lv) ? lv : num(profile?.experience?.trainingAgeYears) >= 2 ? "intermediate" : "novice";
  return { sex, bw, level };
}
function standardOf(anchor, { sex, bw, level }) {
  const i = LOAD_LEVELS.indexOf(level);
  const mult = sex === "unknown" ? (STANDARDS.male[anchor][i] + STANDARDS.female[anchor][i]) / 2 : STANDARDS[sex][anchor][i];
  return mult * bw;
}

/**
 * A start load and range for an exercise; never null for a loaded one, so the coach always has a number.
 * Order: the exercise's own logged sets (best recent e1RM) → its own profile baseline (knownLifts) → a related lift
 * from the ratio table (src/load-ratios.js; e.g. hang power clean ≈ 0.65 × back squat 1RM, DB thruster per hand ≈
 * 0.4 × press): the closest related lift with data, else an anchor lift implied by any logged or known lift → the
 * related anchor lift's bodyweight standard for the owner's sex and level (unknown sex: the average; no weight:
 * 70-78 kg; no level: novice, or intermediate with ≥ 2 training years). The 1RM becomes a load for `reps` at `rir`
 * (inverse Epley, as e1rm), rounded to the implement (bar 2.5 kg from 20 kg, DBs 2.5 kg, KBs to the location's
 * bells, machines 5 kg) and capped by the location's heaviest dumbbell. Dumbbell / kettlebell loads are per hand.
 * Carries, sleds and swings give a working load directly. Balls (wall ball…) give the standard ball.
 * Bodyweight exercises (and optional-load ones like split squats without loaded history) return loadKg null with
 * basis "bodyweight"; band-only setups "band"; unknown ids "unknown".
 * @param {string} exerciseId catalog id (a name is resolved with findExercise)
 * @param {{ sessions?: object[], profile?: object|null, reps?: number|string|null, rir?: number|string|null,
 *   today?: string, locationId?: string }} [opts] reps: "8-12" uses the bottom (default 8); rir default 2;
 *   locationId: the profile location whose equipment applies (default location when omitted)
 * @returns {{ loadKg: number|null, lo: number|null, hi: number|null,
 *   basis: "history"|"profile"|"related_lift"|"bodyweight_standard"|"bodyweight"|"band"|"unknown",
 *   from: string|null, note: string, implement?: string, perHand?: boolean }} from: the evidence in words ("back_squat 100×5 (profile)",
 *   "standard: intermediate male 70 kg"); note: one line with the start load, the range and how to pick within it
 */
export function estimateLoad(exerciseId, { sessions = [], profile = null, reps = null, rir = null, today, locationId } = {}) {
  const ex = getExercise(exerciseId) || findExercise(exerciseId);
  const none = (basis, note) => ({ loadKg: null, lo: null, hi: null, basis, from: null, note });
  if (!ex) return none("unknown", "Unknown exercise: pick a load that leaves ~2-3 reps in reserve on the first set.");
  const id = ex.id;
  const day = isIso(today) ? today : todayISO();
  const equip = availableEquipment(profile, locationId);
  const locs = Array.isArray(profile?.equipment?.locations) ? profile.equipment.locations : [];
  const loc = locs.find((l) => l?.id === (locationId || profile?.equipment?.defaultLocationId)) || (!locationId ? locs[0] : null) || null;
  const { impl, def } = implementOf(ex, equip);
  const measure = measureOf(ex);
  const working = LOAD_WORKING.has(id) || measure === "time" || measure === "distance";
  const total = Math.min((parseRange(reps)?.lo ?? 8) + (rir == null || rir === "" ? 2 : parseTargetRir(rir)), 30);
  const atReps = (orm) => (working || total <= 1 ? orm : orm / (1 + total / 30));
  const basics = profileBasics(profile);
  const loaded = usesExternalLoad(ex) && ex.unit !== "reps";
  const loading = loadingOf(ex);
  if (loading.load === "none") return none("bodyweight", "No external load: this exercise is done with bodyweight only.");
  const own = loggedStrength(sessions, id, day);

  let point = null, spread = null, basis = null, from = null;
  if (own) { point = atReps(own.value); spread = EST_SPREAD.history; basis = "history"; from = own.label; }
  else if (!loaded) return none("bodyweight", "Bodyweight: no external load; add a dumbbell or vest only once the top of the rep range is easy.");
  else if (impl === "band") return none("band", "Band: pick the band that leaves ~2 reps in reserve at the target reps.");
  else if (FIXED_IMPLEMENTS[id]) {
    const [l0, l1, l2] = basics.sex === "female" ? FIXED_IMPLEMENTS[id].female : FIXED_IMPLEMENTS[id].male;
    return { loadKg: l0, lo: l1, hi: l2, basis: "bodyweight_standard", from: `standard ball for ${basics.sex === "female" ? "women" : "men"}`,
      note: `Start with the ${fmtN(l0)} kg ball (range ${fmtN(l1)}-${fmtN(l2)} kg); go lighter if the first round slows down.` };
  } else if (id === "assisted_pull_up") {
    const a = roundTo(basics.bw * { novice: 0.45, late_novice: 0.35, intermediate: 0.2, advanced: 0.1 }[basics.level], 5);
    const aLo = Math.max(0, a - 10), aHi = a + 10;
    return { loadKg: a, lo: aLo, hi: aHi, basis: "bodyweight_standard", from: `standard: ${basics.level.replace("_", " ")} ${fmtN(basics.bw)} kg`,
      note: `Start with ~${fmtN(a)} kg of assistance (range ${fmtN(aLo)}-${fmtN(aHi)} kg); less assistance = harder.` };
  }
  if (point == null) {
    const data = strengthData(sessions, profile, day);
    const list = ratioList(id);
    const anchorsOf = [...(LOAD_ANCHORS.includes(id) ? [[id, 1]] : []), ...list.filter(([a]) => LOAD_ANCHORS.includes(a))];
    if (data.has(id)) { const d = data.get(id); point = atReps(d.value); spread = EST_SPREAD.profile; basis = "profile"; from = d.label; }
    if (point == null) for (const [a, r] of list) {
      if (data.has(a)) { const d = data.get(a); point = atReps(d.value * r); spread = EST_SPREAD.related; basis = "related_lift"; from = d.label; break; }
    }
    if (point == null) {
      outer: for (const [x, d] of data) for (const [b, r] of ratioList(x)) {
        if (b === id) { point = atReps(d.value / r); spread = EST_SPREAD.related; basis = "related_lift"; from = d.label; break outer; }
      }
    }
    if (point == null) for (const [a, r] of anchorsOf) {
      const v = anchorFromData(a, data);
      if (v) { point = atReps(v.value * r); spread = EST_SPREAD.inferred; basis = "related_lift"; from = v.label; break; }
    }
    if (point == null) {
      const [a, r] = anchorsOf[0] || ["back_squat", 0.3];
      point = atReps(standardOf(a, basics) * r);
      spread = EST_SPREAD.standard; basis = "bodyweight_standard";
      from = `standard: ${basics.level.replace("_", " ")} ${basics.sex === "unknown" ? "" : `${basics.sex} `}${fmtN(basics.bw)} kg`;
    }
    // ratios assume the exercise's default implement: a barbell lift done with dumbbells is ~0.42 per hand, and back
    if (PER_HAND.has(impl) && BAR_LIKE.has(def)) point *= LOAD_PER_HAND;
    else if (BAR_LIKE.has(impl) && PER_HAND.has(def)) point /= LOAD_PER_HAND;
  }

  // round to the implement, then cap by the location's equipment
  let loadKg, lo, hi, capNote = "";
  if (impl === "kettlebell") {
    const listed = (Array.isArray(loc?.kettlebellsKg) ? loc.kettlebellsKg : []).map(num).filter((x) => x > 0);
    const bells = (listed.length ? listed : [...KETTLEBELL_SIZES]).sort((a, b) => a - b);
    loadKg = bells.reduce((a, b) => (Math.abs(b - point) < Math.abs(a - point) ? b : a));
    lo = Math.min(loadKg, [...bells].reverse().find((b) => b <= point * spread[0]) ?? bells[0]);
    hi = Math.max(loadKg, bells.find((b) => b >= point * spread[1]) ?? bells[bells.length - 1]);
    if (bells.length === 1) capNote = ` Your only kettlebell is ${fmtN(bells[0])} kg: adjust reps or pace, not the load.`;
    else if (point > bells[bells.length - 1] * 1.1) capNote = ` Capped at your heaviest kettlebell (${fmtN(bells[bells.length - 1])} kg): add reps or slow the tempo.`;
  } else {
    const { step, min } = LOAD_IMPLEMENTS_STEP[impl] || LOAD_IMPLEMENTS_STEP.machine;
    const r = (x) => Math.max(min, roundTo(x, step));
    loadKg = r(point);
    lo = r(point * spread[0]);
    hi = r(point * spread[1]);
    if (hi <= loadKg) hi = clean(loadKg + step);
    if (lo >= loadKg && loadKg - step >= min) lo = clean(loadKg - step);
    lo = Math.min(lo, loadKg);
    const max = impl === "dumbbells" ? num(loc?.dumbbellMaxKg) : null;
    if (max > 0 && hi > max) {
      if (loadKg > max) capNote = ` Capped at your heaviest dumbbell (${fmtN(max)} kg): add reps, pause or slow the tempo.`;
      loadKg = Math.min(loadKg, max); hi = max; lo = Math.min(lo, max);
      if (lo >= hi && hi - step >= min) lo = clean(hi - step);
    }
  }
  // CONTRACT-v5: a DB / KB load is per hand when the exercise uses a pair (catalog.loadingOf), else one implement
  const pair = PER_HAND.has(impl) && implementCount(handImplement(loading, impl, id)) === 2;
  const per = !PER_HAND.has(impl) ? "" : !pair ? ` (one ${impl === "kettlebell" ? "kettlebell" : "dumbbell"})` : " per hand";
  const how = basis === "history" ? "from your log" : `est. from ${from}`;
  const range = lo < hi ? `range ${fmtN(lo)}-${fmtN(hi)} kg` : "no other size here";
  return {
    loadKg: clean(loadKg), lo: clean(lo), hi: clean(hi), basis, from, implement: impl, perHand: pair,
    note: `Start at ${fmtN(loadKg)} kg${per}, ${range} (${how}): first set easy (RIR ≥ 4) → go up a step, grindy (RIR ≤ 1) → go down.${capNote}`,
  };
}

const NON_CONTINUOUS = new Set(["intervals", "strides", "hills", "fartlek"]);

/**
 * PRs set by a session versus prior sessions: strength e1RM (reliable estimates only, never on a first
 * exposure, as trainer.py `log`), reps-at-load (when no e1RM PR for that lift; bodyweight sets count by
 * added load), run distance, and run pace (continuous runs vs prior runs of 90-115 % of the distance).
 * Time / distance exercises (carries, holds, sleds) never give e1RM or reps PRs; instead "time_at_load" /
 * "distance_at_load" (more seconds / metres than ever at the same load; value in s / m, loadKg set).
 * @param {object} session Session
 * @param {object[]} priorSessions Session[] (the session itself is skipped by id)
 * @returns {Array<{exerciseId: string|null, kind: "e1rm"|"reps_at_load"|"time_at_load"|"distance_at_load"|"distance"|"pace", value: number, previous: number, loadKg?: number}>}
 */
export function detectPrs(session, priorSessions) {
  if (!session || session.status === "missed") return [];
  const prior = activeSessions(priorSessions).filter((s) => !(session.id && s.id === session.id));
  const prs = [];
  const byEx = new Map();
  for (const entry of session.strength || []) {
    const id = entryId(entry);
    if (!id) continue;
    tagSets(entry);
    byEx.set(id, [...(byEx.get(id) || []), ...(entry.sets || []).filter((s) => !isWarmup(s))]);
  }
  for (const [id, sets] of byEx) {
    const hist = exposuresDetailed(prior, id);
    const measure = measureOf(id);
    if (measure === "time" || measure === "distance") {
      const key = (s) => `${s.bodyweight ? "bw" : ""}${num(s.loadKg) ?? 0}`;
      const best = new Map();
      for (const x of hist) for (const s of x.sets) { const v = timedValue(s, measure); if (v > 0) best.set(key(s), Math.max(best.get(key(s)) ?? 0, v)); }
      let cand = null;
      for (const s of sets) {
        const prev = best.get(key(s)), v = timedValue(s, measure);
        if (prev && v > prev && (!cand || (num(s.loadKg) ?? 0) > cand.loadKg)) cand = { exerciseId: id, kind: measure === "time" ? "time_at_load" : "distance_at_load", value: v, previous: prev, loadKg: num(s.loadKg) ?? 0 };
      }
      if (cand) prs.push(cand);
      continue;
    }
    const cur = sessionE1rmRaw(sets);
    let hadE1rmPr = false;
    if (!unreliable(cur.tag)) {
      const prev = Math.max(0, ...hist.map((x) => sessionE1rmRaw(x.sets)).filter((p) => !unreliable(p.tag)).map((p) => p.value));
      if (prev && cur.value > prev) { prs.push({ exerciseId: id, kind: "e1rm", value: r1(cur.value), previous: r1(prev) }); hadE1rmPr = true; }
    }
    if (hadE1rmPr) continue;
    const key = (s) => `${s.bodyweight ? "bw" : ""}${num(s.loadKg) ?? 0}`;
    const best = new Map();
    for (const x of hist) for (const s of x.sets) best.set(key(s), Math.max(best.get(key(s)) ?? 0, num(s.reps) || 0));
    let cand = null;
    for (const s of sets) {
      const prev = best.get(key(s));
      const reps = num(s.reps) || 0;
      if (prev && reps > prev && (!cand || (num(s.loadKg) ?? 0) > cand.loadKg)) cand = { exerciseId: id, kind: "reps_at_load", value: reps, previous: prev, loadKg: num(s.loadKg) ?? 0 };
    }
    if (cand) prs.push(cand);
  }
  const run = session.run;
  const km = num(run?.distanceKm);
  if (km > 0) {
    const runs = prior.map((s) => s.run).filter((r) => num(r?.distanceKm) > 0);
    if (runs.length) {
      const longest = Math.max(...runs.map((r) => num(r.distanceKm)));
      if (km > longest) prs.push({ exerciseId: null, kind: "distance", value: r2(km), previous: r2(longest) });
    }
    const pace = num(run.avgPaceSecPerKm) ?? paceSecPerKm(km, run.durationSec);
    if (pace && km >= 1 && !NON_CONTINUOUS.has(run.runType)) {
      const comparable = runs.filter((r) => !NON_CONTINUOUS.has(r.runType) && num(r.distanceKm) >= 0.9 * km && num(r.distanceKm) <= 1.15 * km)
        .map((r) => num(r.avgPaceSecPerKm) ?? paceSecPerKm(r.distanceKm, r.durationSec)).filter(Boolean);
      if (comparable.length && pace < Math.min(...comparable)) prs.push({ exerciseId: null, kind: "pace", value: pace, previous: Math.min(...comparable) });
    }
  }
  return prs;
}

// ================================================================== aggregates
function addMuscles(tally, ex, n) {
  for (const m of ex.primary) tally[m] = (tally[m] || 0) + n;
  for (const m of ex.secondary) tally[m] = (tally[m] || 0) + 0.5 * n;
}
const inRange = (d, from, to) => (!from || d >= from) && (!to || d <= to);

/**
 * Hard work sets per muscle over [from, to] (inclusive; open when omitted): primary muscle 1, secondary 0.5;
 * a hard set is a work set whose effective RIR (effectiveRir: logged, else the aim nudged by Easy / Hard) is ≤ 4.
 * @param {object[]} sessions
 * @param {{ from?: string, to?: string }} [range]
 * @returns {Record<string, number>}
 */
export function weeklySetsPerMuscle(sessions, { from, to } = {}) {
  const tally = {};
  for (const s of activeSessions(sessions)) {
    if (!inRange(s.date, from, to)) continue;
    for (const entry of s.strength || []) {
      const ex = getExercise(entryId(entry));
      if (!ex) continue;
      const hard = (entry.sets || []).filter((x) => !isWarmup(x) && !(effectiveRir(x, entry) > 4)).length;
      if (hard) addMuscles(tally, ex, hard);
    }
  }
  return tally;
}

/**
 * Planned weekly sets per muscle from a Plan's strength blocks (primary 1, secondary 0.5).
 * @param {object} plan
 * @returns {Record<string, number>}
 */
export function plannedSetsPerMuscle(plan) {
  const tally = {};
  for (const w of plan?.workouts || []) {
    for (const b of w?.blocks || []) {
      if (b?.kind !== "strength") continue;
      for (const it of b.items || []) {
        const ex = getExercise(it?.exerciseId) || findExercise(it?.name, { modality: "strength" });
        const n = num(it?.sets) || 0;
        if (ex && n > 0) addMuscles(tally, ex, n);
      }
    }
  }
  return tally;
}

/**
 * Weekly running totals for the `weeks` Sunday-start weeks ending with today's week.
 * @param {object[]} sessions
 * @param {{ weeks?: number, today?: string }} [opts]
 * @returns {Array<{weekStart: string, km: number, longestKm: number, runs: number, minutes: number}>} oldest → newest
 */
export function runningLoad(sessions, { weeks = 6, today } = {}) {
  const thisWeek = weekStartOf(today || todayISO());
  const rows = [];
  for (let i = weeks - 1; i >= 0; i--) rows.push({ weekStart: addDays(thisWeek, -7 * i), km: 0, longestKm: 0, runs: 0, minutes: 0 });
  const byWeek = new Map(rows.map((r) => [r.weekStart, r]));
  for (const s of activeSessions(sessions)) {
    const km = num(s.run?.distanceKm);
    if (!(km > 0)) continue;
    const row = byWeek.get(weekStartOf(s.date));
    if (!row) continue;
    row.km += km;
    row.longestKm = Math.max(row.longestKm, km);
    row.runs += 1;
    row.minutes += num(s.run.durationSec) ? num(s.run.durationSec) / 60 : num(s.durationMin) || 0;
  }
  for (const r of rows) { r.km = r1(r.km); r.longestKm = r1(r.longestKm); r.minutes = Math.round(r.minutes); }
  return rows;
}

/**
 * Adherence over the last `weeks` × 7 days: distinct training days done (done/partial) vs
 * daysPerWeek × weeks, prorated to the weeks since the first logged session.
 * @param {object[]} sessions
 * @param {object} profile
 * @param {{ weeks?: number, today?: string }} [opts]
 * @returns {{ done: number, expected: number, pct: number|null, missedByReason: Record<string, number> }}
 */
export function adherence(sessions, profile, { weeks = 4, today } = {}) {
  const day = today || todayISO();
  const start = addDays(day, -7 * weeks + 1);
  const all = (sessions || []).filter(Boolean);
  const first = all.map((s) => s.date).filter(isIso).sort()[0];
  const effStart = first && first > start ? first : start;
  const activeWeeks = first ? Math.min(weeks, Math.max(1, Math.ceil(((daysBetween(effStart, day) ?? 0) + 1) / 7))) : weeks;
  const win = all.filter((s) => inRange(s.date, start, day));
  const done = new Set(win.filter((s) => s.status !== "missed").map((s) => s.date)).size;
  const missedByReason = {};
  for (const s of win) if (s.status === "missed") { const k = s.missedReason || "unspecified"; missedByReason[k] = (missedByReason[k] || 0) + 1; }
  const perWeek = num(profile?.schedule?.daysPerWeek) || 0;
  const expected = perWeek * activeWeeks;
  return { done, expected, pct: expected ? Math.round((100 * done) / expected) : null, missedByReason };
}

const avg = (xs) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/**
 * Compact history digest for prompts (JSON stays well under 4 KB for a realistic 4-week history).
 * Keys: asOf, weeks, last {date, daysAgo, type, title}, adherence {done, expected, pct, missed},
 * byType {type: n}, lifts [{id, n, last, e1rm, first, best, flag?}] (≤ 8, most-trained first),
 * run {kmByWeek, longestKm, runs, avgPace?}, conditioning {n, recent [..]}, pain [{date, area, score}] (14 days),
 * readiness / srpe averages, setsPerMuscleWk (average per week), prs (count in window).
 * @param {object[]} sessions
 * @param {object} profile
 * @param {{ weeks?: number, today?: string }} [opts]
 * @returns {object}
 */
export function trainingSummary(sessions, profile, { weeks = 4, today } = {}) {
  const day = today || todayISO();
  const start = addDays(day, -7 * weeks + 1);
  const sorted = sortSessions(sessions);
  const win = sorted.filter((s) => inRange(s.date, start, day));
  const done = win.filter((s) => s.status !== "missed");
  const lastS = [...sorted].reverse().find((s) => s.status !== "missed" && s.date <= day);
  const ad = adherence(sessions, profile, { weeks, today: day });
  const byType = {};
  for (const s of done) byType[s.type || "other"] = (byType[s.type || "other"] || 0) + 1;

  const liftCount = new Map();
  for (const s of done) for (const e of s.strength || []) { const id = entryId(e); if (id && (e.sets || []).some((x) => !isWarmup(x))) liftCount.set(id, (liftCount.get(id) || 0) + 1); }
  const lifts = [...liftCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => {
    const st = exerciseStats(sorted.filter((s) => s.date <= day), id);
    const inWin = st.trend.filter((t) => t.date >= start && t.e1rm != null);
    const o = { id, n, last: st.last?.display ?? null };
    if (inWin.length) { o.e1rm = inWin[inWin.length - 1].e1rm; o.first = inWin[0].e1rm; }
    if (st.bestE1rm != null) o.best = st.bestE1rm;
    if (st.flag) o.flag = st.flag;
    return o;
  });

  const rl = runningLoad(sessions, { weeks, today: day });
  const runs = done.filter((s) => num(s.run?.distanceKm) > 0);
  const easyPaces = runs.filter((s) => ["easy", "long", "recovery"].includes(s.run.runType)).map((s) => num(s.run.avgPaceSecPerKm) ?? paceSecPerKm(s.run.distanceKm, s.run.durationSec)).filter(Boolean);
  const run = { kmByWeek: rl.map((w) => w.km), longestKm: Math.max(0, ...rl.map((w) => w.longestKm)), runs: runs.length };
  if (easyPaces.length) run.easyPace = formatPace(Math.round(easyPaces.reduce((a, b) => a + b, 0) / easyPaces.length));

  const condSessions = done.filter((s) => (s.conditioning || []).length);
  const recent = condSessions.slice(-3).map((s) => {
    const c = s.conditioning[0];
    const r = c.result || {};
    const res = r.timeSec ? formatDuration(r.timeSec) : r.rounds != null ? `${r.rounds}r${r.reps ? `+${r.reps}` : ""}` : r.calories ? `${r.calories}cal` : "";
    return `${s.date} ${c.format || ""} ${String(c.description || "").slice(0, 40)}${res ? ` = ${res}` : ""}${c.scaled ? " (scaled)" : ""}`.replace(/\s+/g, " ").trim();
  });

  const painFrom = addDays(day, -13);
  const pain = [];
  for (const s of sorted) if (inRange(s.date, painFrom, day)) for (const p of s.pain || []) if (num(p?.score) > 0) pain.push({ date: s.date, area: p.area, score: num(p.score) });

  const spm = weeklySetsPerMuscle(sessions, { from: start, to: day });
  const setsPerMuscleWk = {};
  // Average over the weeks that have history (like adherence), so a new owner's first week is not divided by 4.
  const firstDate = sorted.map((s) => s.date).filter(isIso)[0];
  const spmStart = firstDate && firstDate > start ? firstDate : start;
  const spmWeeks = firstDate ? Math.min(weeks, Math.max(1, Math.ceil(((daysBetween(spmStart, day) ?? 0) + 1) / 7))) : weeks;
  for (const [m, v] of Object.entries(spm)) setsPerMuscleWk[m] = Math.round((v / spmWeeks) * 2) / 2;

  return {
    asOf: day, weeks,
    last: lastS ? { date: lastS.date, daysAgo: daysBetween(lastS.date, day), type: lastS.type, title: String(lastS.title || "").slice(0, 40) } : null,
    adherence: { done: ad.done, expected: ad.expected, pct: ad.pct, missed: ad.missedByReason },
    byType,
    lifts,
    run,
    conditioning: { n: condSessions.length, recent },
    pain: pain.slice(-6),
    readiness: avg(done.map((s) => num(s.readiness)).filter((x) => x != null)),
    srpe: avg(done.map((s) => num(s.sessionRpe)).filter((x) => x != null)),
    setsPerMuscleWk,
    prs: done.reduce((n, s) => n + (s.prs || []).length, 0),
  };
}

// ================================================================== equipment & plans
const toEquipSet = (e) => expandEquipment(e instanceof Set ? e : Array.isArray(e) ? e : []);

/**
 * Equipment at a location (default location when omitted), with implied items (e.g. adjustable bench → bench).
 * @param {object} profile
 * @param {string} [locationId]
 * @returns {Set<string>}
 */
export function availableEquipment(profile, locationId) {
  const eq = profile?.equipment;
  const locs = Array.isArray(eq?.locations) ? eq.locations : [];
  const loc = locs.find((l) => l?.id === (locationId || eq?.defaultLocationId)) || (!locationId ? locs[0] : null);
  return expandEquipment(loc?.items || []);
}

/**
 * Can this exercise be done with this equipment? Bodyweight exercises are always ok.
 * @param {string} exerciseId
 * @param {Set<string>|string[]} equipmentSet
 * @returns {{ ok: boolean, missing: string[], anyOf: string[], unknown?: true }} missing lists required ids
 *   that are absent plus the "one of" group when none of it is there (anyOf repeats that group)
 */
export function exerciseAllowed(exerciseId, equipmentSet) {
  const ex = getExercise(exerciseId);
  if (!ex) return { ok: false, missing: [], anyOf: [], unknown: true };
  return equipmentCheck(ex, toEquipSet(equipmentSet));
}

/**
 * Injury area words → catalog jointStress tags (shared with swap.js, which ranks options with it).
 * @type {ReadonlyArray<[RegExp, string[]]>}
 */
export const INJURY_STRESS_MAP = Object.freeze([
  [/knee|patell|menisc|acl|mcl|quad tendon/, ["knee_flexion_deep", "impact"]],
  [/back|lumbar|spine|spinal|disc|sciatic/, ["spinal_axial", "spinal_flexion", "hinge_loaded"]],
  [/shoulder|rotator|labrum|\bac\b/, ["overhead", "shoulder_extension", "kipping"]],
  [/elbow|tennis|golfer/, ["elbow", "grip"]],
  [/wrist|hand|carpal|thumb/, ["wrist_extension", "grip"]],
  [/hip|groin/, ["hip_flexion_deep"]],
  [/ankle|achilles|calf|calves|shin|foot|feet|plantar|heel/, ["impact", "ankle_dorsiflexion"]],
  [/neck|cervical/, ["spinal_axial", "overhead"]],
]);
const INJURY_MAP = INJURY_STRESS_MAP;
/**
 * Current injuries of a profile with the jointStress tags they map to (past injuries and unmapped areas are skipped).
 * @param {object} profile
 * @returns {Array<{ area: string, tags: Set<string> }>}
 */
export function injuryTags(profile) {
  const out = [];
  for (const inj of profile?.injuries || []) {
    if (inj?.status && inj.status !== "current") continue;
    const area = String(inj?.area || "").toLowerCase();
    const tags = new Set();
    for (const [re, t] of INJURY_MAP) if (re.test(area)) t.forEach((x) => tags.add(x));
    if (tags.size) out.push({ area: inj.area, tags });
  }
  return out;
}
function dislikedIds(profile) {
  const ids = new Set(), texts = [];
  for (const d of profile?.preferences?.dislikes || []) {
    if (typeof d !== "string" || !d.trim()) continue;
    const ex = getExercise(d) || findExercise(d);
    if (ex) ids.add(ex.id);
    else texts.push(d.trim().toLowerCase());
  }
  return { ids, texts, has: (ex) => ids.has(ex.id) || texts.some((t) => ex.name.toLowerCase().includes(t)) };
}

/**
 * Substitutes doable with the given equipment: listed alternatives first, then same pattern and
 * overlapping primary muscles, similar skill; never disliked, current-injury conflicts ranked last.
 * @param {string} exerciseId
 * @param {Set<string>|string[]} equipmentSet
 * @param {object} [profile]
 * @param {{ limit?: number }} [opts]
 * @returns {string[]} exercise ids
 */
export function findSubstitutes(exerciseId, equipmentSet, profile, { limit = 3 } = {}) {
  const base = getExercise(exerciseId) || findExercise(exerciseId);
  if (!base) return [];
  const eq = toEquipSet(equipmentSet);
  const dis = dislikedIds(profile);
  const likes = new Set((profile?.preferences?.likes || []).map((l) => (getExercise(l) || findExercise(l))?.id).filter(Boolean));
  const inj = injuryTags(profile);
  const scored = [];
  for (const ex of EXERCISES) {
    if (ex.id === base.id || dis.has(ex) || !equipmentCheck(ex, eq).ok) continue;
    const altIdx = base.alternatives.indexOf(ex.id);
    const samePattern = ex.pattern === base.pattern;
    const shared = ex.primary.filter((m) => base.primary.includes(m)).length;
    if (altIdx < 0 && !(samePattern && shared) && shared < Math.max(1, base.primary.length)) continue;
    let s = 0;
    if (altIdx >= 0) s += 40 - altIdx;
    if (samePattern) s += 30;
    s += (25 * shared) / new Set([...ex.primary, ...base.primary]).size;
    s += 5 * ex.secondary.filter((m) => base.secondary.includes(m)).length / Math.max(1, base.secondary.length);
    if (ex.modality.some((m) => base.modality.includes(m))) s += 5;
    s -= 3 * Math.abs(ex.skill - base.skill);
    if (likes.has(ex.id)) s += 10;
    if (inj.some((i) => ex.jointStress.some((t) => i.tags.has(t)))) s -= 40;
    scored.push({ id: ex.id, s });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.id);
}

const COMPOUND_PATTERNS = new Set(["squat", "hinge", "lunge", "h_push", "v_push", "h_pull", "v_pull", "carry", "olympic", "gymnastics", "plyo"]);
const DEFAULT_PACE = 360; // s/km when a run has no target pace and the profile gives none

function runBlockKm(b, easyPace) {
  const total = num(b?.totalKm);
  if (total > 0) return total;
  let km = 0;
  for (const seg of b?.segments || []) {
    const reps = num(seg?.reps) || 1;
    const pace = paceMid(seg) || easyPace;
    km += reps * ((num(seg?.distanceM) || 0) / 1000 || (num(seg?.durationSec) || 0) / pace);
  }
  return km;
}
function paceMid(seg) {
  const p = seg?.target?.paceSecPerKm;
  if (Array.isArray(p) && p.length) { const v = p.map(num).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }
  return num(p);
}
function runBlockMinutes(b, easyPace) {
  const warm = (num(b.warmupMin) || 0) + (num(b.cooldownMin) || 0);
  let segSec = 0, segKm = 0;
  for (const seg of b.segments || []) {
    const reps = num(seg?.reps) || 1;
    const pace = paceMid(seg) || easyPace;
    const dist = (num(seg?.distanceM) || 0) / 1000;
    const dur = num(seg?.durationSec) || dist * pace;
    segSec += reps * (dur + (num(seg?.recoverySec) || 0));
    segKm += reps * (dist || dur / pace);
  }
  const total = num(b.totalKm) || 0;
  const restKm = Math.max(0, total - segKm - (warm * 60) / easyPace);
  return warm + (segSec + restKm * easyPace) / 60;
}
function condItemSec(it) {
  const dist = num(it?.distanceM) || 0;
  return (num(it?.durationSec) || 0) + (num(it?.reps) || 0) * 3 + (num(it?.calories) || 0) * 4 + (dist / 1000) * 300;
}
function condBlockMinutes(b) {
  if (b.wod && !(num(b.minutes) > 0)) return metconMinutes(b) ?? 15; // CONTRACT-v6: a library workout's own estimate, not its cap
  if (num(b.minutes) > 0) return num(b.minutes);
  if (num(b.timeCapMin) > 0) return num(b.timeCapMin);
  const rounds = num(b.rounds) || (b.format === "TABATA" ? 8 : 1);
  if (num(b.workSec) > 0) return (rounds * (num(b.workSec) + (num(b.restSec) || 0))) / 60;
  const roundSec = (b.items || []).reduce((a, it) => a + condItemSec(it), 0);
  return roundSec ? (rounds * roundSec) / 60 : 15;
}

/**
 * Estimated workout minutes: warm-up / cooldown / mobility minutes (defaults 8 / 5 / 10 when missing),
 * strength 2.75 min per compound set and 1.75 per isolation/core set (2.0 unknown; superset items ×0.7),
 * run blocks from segment durations or distance × target pace (else easy pace) plus warm-up/cool-down,
 * conditioning from minutes / timeCapMin / rounds × (work + rest) / an item-based round estimate.
 * @param {object} workout
 * @param {{ easyPaceSecPerKm?: number }} [opts]
 * @returns {number} whole minutes
 */
export function estimateWorkoutMinutes(workout, { easyPaceSecPerKm } = {}) {
  const easy = num(easyPaceSecPerKm) || DEFAULT_PACE;
  let total = 0;
  for (const b of workout?.blocks || []) {
    if (!b) continue;
    if (b.kind === "warmup" || b.kind === "cooldown" || b.kind === "mobility") {
      total += num(b.minutes) ?? { warmup: 8, cooldown: 5, mobility: 10 }[b.kind];
    } else if (b.kind === "strength") {
      const groups = {};
      for (const it of b.items || []) if (it?.supersetGroup) groups[it.supersetGroup] = (groups[it.supersetGroup] || 0) + 1;
      for (const it of b.items || []) {
        const ex = getExercise(it?.exerciseId) || findExercise(it?.name);
        const compound = !ex || COMPOUND_PATTERNS.has(ex.pattern);
        const every = num(it?.everySec), rest = num(it?.restSec);
        let per;
        if (every > 0) per = every / 60;
        else if (rest != null && rest >= 0) per = (rest + (compound ? 40 : 30)) / 60;
        else per = (!ex ? 2 : compound ? 2.75 : 1.75) * (it?.supersetGroup && groups[it.supersetGroup] > 1 ? 0.7 : 1);
        total += (num(it?.sets) || 0) * per + (it?.heavy === true ? 3 : 0);
      }
    } else if (b.kind === "run") {
      total += runBlockMinutes(b, easy);
    } else if (b.kind === "conditioning") {
      total += condBlockMinutes(b);
    }
  }
  return Math.round(total);
}

const WORKOUT_TYPES = ["strength", "run", "conditioning", "hybrid", "mobility"];
const BLOCK_KINDS = ["warmup", "cooldown", "mobility", "strength", "conditioning", "run"];
const COND_FORMATS = ["AMRAP", "EMOM", "FOR_TIME", "RFT", "INTERVALS", "TABATA", "CHIPPER"];
const RUN_TYPES = ["easy", "long", "tempo", "threshold", "intervals", "hills", "fartlek", "recovery", "strides", "race"];
const PROGRESSIONS = ["linear", "double", "rpe", "none"];
const EASY_RUNS = new Set(["easy", "long", "recovery", "strides"]);
const QUALITY_RUNS = new Set(["tempo", "threshold", "intervals", "hills", "race", "fartlek", "long"]);
const MAJOR_MUSCLES = ["chest", "upper_back", "lats", "quads", "hamstrings", "glutes"];
const RUN_SURFACES = ["outdoor_route", "track", "treadmill"];
const NON_EXERCISE = /^(rest|transition|recover|recovery|walk rest)\b/i;

// CrossFit modal elements for metcon balance: M monostructural (cyclical cardio), G gymnastics/bodyweight
// (boxes, bars and rings don't count as load), W weightlifting/loaded implements.
const LOAD_EQUIPMENT = new Set(["barbell", "plates", "dumbbells", "kettlebell", "trap_bar", "sandbag", "medicine_ball", "wall_ball", "slam_ball", "sled", "landmine"]);
function modalElement(ex) {
  if (!ex) return null;
  if (ex.pattern === "cardio") return "M";
  const eq = [...ex.equipment.all, ...ex.equipment.any];
  return eq.some((e) => LOAD_EQUIPMENT.has(e)) && !/burpee/.test(ex.id) ? "W" : "G";
}
/** The block's single most frequent modal element ("M" | "G" | "W"), or null on a tie or no known items. */
function dominantElement(block) {
  const n = { M: 0, G: 0, W: 0 };
  for (const it of Array.isArray(block?.items) ? block.items : []) {
    const m = modalElement(it?.exerciseId ? getExercise(it.exerciseId) : findExercise(it?.name));
    if (m) n[m] += 1;
  }
  const max = Math.max(n.M, n.G, n.W);
  const top = Object.keys(n).filter((k) => n[k] === max);
  return max > 0 && top.length === 1 ? top[0] : null;
}
function metconMoves(b, all = false) {
  const out = new Set();
  for (const it of Array.isArray(b?.items) ? b.items : []) {
    const ex = it?.exerciseId ? getExercise(it.exerciseId) : findExercise(it?.name);
    const id = ex?.id ?? it?.exerciseId ?? null;
    if (id && (all || modalElement(ex) !== "M")) out.add(id);
  }
  return out;
}
function metconSig(b) {
  return `${b?.format}|${[...metconMoves(b, true)].sort().join(",")}`;
}
/**
 * Metcon time domain: "sprint" ≤ 5 min, "short" ≤ 10, "medium" ≤ 20, "long" > 20, or null when unknown.
 * INTERVALS classify by the work bout (each effort's length), TABATA is sprint, other formats by total time
 * (time cap for FOR_TIME / RFT / CHIPPER).
 */
function condTimeDomain(b) {
  let min = null;
  if (b.wod && ["FOR_TIME", "RFT", "CHIPPER"].includes(b.format)) min = metconMinutes(b);
  else if (b.format === "TABATA") min = 4;
  else if (b.format === "INTERVALS") min = num(b.workSec) > 0 ? num(b.workSec) / 60 : num(b.minutes);
  else if (["FOR_TIME", "RFT", "CHIPPER"].includes(b.format)) min = num(b.timeCapMin) ?? num(b.minutes);
  else min = num(b.minutes);
  if (!(min > 0)) return null;
  return min <= 5 ? "sprint" : min <= 10 ? "short" : min <= 20 ? "medium" : "long";
}

/**
 * Brevity limits for generated plan text (mirrored in knowledge PLAN_RULES and the Plan JSON spec).
 * validatePlan reports a TOO_VERBOSE warning when a field goes over.
 * @type {Readonly<{ focusChars: number, rationaleChars: number, rationaleSentences: number, intentChars: number,
 *   itemNoteWords: number, prepNameChars: number, prepDetailWords: number, scalingChars: number, blockNoteChars: number, planNoteChars: number, planNotes: number }>}
 */
export const PLAN_TEXT_LIMITS = Object.freeze({
  focusChars: 50,
  rationaleChars: 160,
  rationaleSentences: 2,
  intentChars: 70,
  itemNoteWords: 6,
  prepNameChars: 40,
  prepDetailWords: 5,
  scalingChars: 80,
  blockNoteChars: 80,
  planNoteChars: 80,
  planNotes: 3,
});
const textOf = (x) => (typeof x === "string" ? x.trim() : "");
const wordCount = (x) => (textOf(x) ? textOf(x).split(/\s+/).length : 0);
const sentenceCount = (x) => (textOf(x) ? (textOf(x).match(/[.!?]+(?=\s+\S|$)/g) || []).length || 1 : 0);

/** TOO_VERBOSE findings for one workout: [{ path, label }] (label is short, for the aggregated message). */
function verboseWorkout(w, wp) {
  const L = PLAN_TEXT_LIMITS;
  const out = [];
  const intent = textOf(w.intent);
  if (intent.length > L.intentChars) out.push({ path: `${wp}.intent`, label: `intent ${intent.length}/${L.intentChars} chars` });
  let notes = 0, notesPath = null, prep = 0, prepPath = null;
  (Array.isArray(w.blocks) ? w.blocks : []).forEach((b, bi) => {
    const bp = `${wp}.blocks[${bi}]`;
    if (!b || typeof b !== "object") return;
    const items = Array.isArray(b.items) ? b.items : [];
    if (b.kind === "warmup" || b.kind === "cooldown" || b.kind === "mobility") {
      items.forEach((it, ii) => {
        if (textOf(it?.name).length > L.prepNameChars || wordCount(it?.detail) > L.prepDetailWords) { prep++; prepPath ??= `${bp}.items[${ii}]`; }
      });
      return;
    }
    items.forEach((it, ii) => {
      if (wordCount(it?.notes) > L.itemNoteWords) { notes++; notesPath ??= `${bp}.items[${ii}].notes`; }
    });
    if (b.kind === "conditioning") {
      const sc = textOf(b.scaling);
      if (sc.length > L.scalingChars || /\n/.test(sc)) out.push({ path: `${bp}.scaling`, label: `scaling ${sc.length}/${L.scalingChars} chars` });
    }
    if ((b.kind === "conditioning" || b.kind === "run") && textOf(b.notes).length > L.blockNoteChars) {
      out.push({ path: `${bp}.notes`, label: `${b.kind} notes ${textOf(b.notes).length}/${L.blockNoteChars} chars` });
    }
  });
  if (notes) out.push({ path: notesPath, label: `${notes} item note${notes > 1 ? "s" : ""} over ${L.itemNoteWords} words` });
  if (prep) out.push({ path: prepPath, label: `${prep} warm-up/cool-down item${prep > 1 ? "s" : ""} too long (detail ≤ ${L.prepDetailWords} words)` });
  return out;
}

/** TOO_VERBOSE findings for the plan-level text (focus, rationale, notes). */
function verbosePlan(plan) {
  const L = PLAN_TEXT_LIMITS;
  const out = [];
  const focus = textOf(plan.focus);
  if (focus.length > L.focusChars) out.push({ path: "focus", label: `focus ${focus.length}/${L.focusChars} chars` });
  const rat = textOf(plan.rationale);
  if (rat.length > L.rationaleChars || sentenceCount(rat) > L.rationaleSentences) {
    out.push({ path: "rationale", label: `rationale ${rat.length}/${L.rationaleChars} chars, ${sentenceCount(rat)}/${L.rationaleSentences} sentences` });
  }
  const notes = Array.isArray(plan.notes) ? plan.notes : [];
  const long = notes.map((n, i) => [i, textOf(n)]).filter(([, n]) => n.length > L.planNoteChars);
  if (long.length) out.push({ path: `notes[${long[0][0]}]`, label: `${long.length} plan note${long.length > 1 ? "s" : ""} over ${L.planNoteChars} chars` });
  if (notes.length > L.planNotes) out.push({ path: `notes[${L.planNotes}]`, label: `${notes.length}/${L.planNotes} plan notes` });
  return out;
}

/**
 * Recent running baseline before a reference week: 4-week average km (trimmed to weeks since the first log),
 * the most recent week's km (max of the last two weekly rows), and the longest run of the 30 days before the week (Frandsen et al. 2025).
 * Falls back to profile.experience.running when no runs are logged.
 */
function runBaseline(sessions, profile, refWeekStart) {
  const rl = runningLoad(sessions, { weeks: 4, today: addDays(refWeekStart, -1) });
  const first = (sessions || []).map((s) => s?.date).filter(isIso).sort()[0];
  const weeks = first ? rl.filter((w) => w.weekStart >= weekStartOf(first)) : [];
  const profKm = num(profile?.experience?.running?.currentWeeklyKm);
  const profLong = num(profile?.experience?.running?.longestRecentRunKm);
  const anyRun = weeks.some((w) => w.runs);
  if (!weeks.length || !anyRun) {
    if (profKm == null && profLong == null && !weeks.length) return null;
    return { avgKm: profKm ?? 0, lastWeekKm: profKm ?? 0, longestKm: profLong }; // longestKm null = unknown: no single-run check
  }
  const from30 = addDays(refWeekStart, -30);
  const longest30 = Math.max(0, ...activeSessions(sessions)
    .filter((s) => isIso(s.date) && s.date >= from30 && s.date < refWeekStart)
    .map((s) => num(s.run?.distanceKm) || 0));
  const avgKm = weeks.reduce((a, w) => a + w.km, 0) / weeks.length;
  const short = weeks.length < 2;
  return {
    avgKm: short && profKm != null ? Math.max(avgKm, profKm) : avgKm,
    lastWeekKm: Math.max(...weeks.slice(-2).map((w) => w.km)), // the latest full week (or the current one when planning ahead)
    longestKm: short && profLong != null ? Math.max(longest30, profLong) : longest30,
  };
}

/** Running-load limits shared by validatePlan and the plan prompt (weekly ≈ +10 %, single run vs the 30-day longest). */
export const RUN_LIMITS = Object.freeze({
  weeklyRampPct: 0.10,   // planned weekly km ≤ base × 1.1 …
  weeklyRampMinKm: 3,    // … or base + 3 km at low volume (base = max(4-week average, last week))
  weeklyStartKm: 8,      // … and never below a beginner's first week (3 short run/walk sessions) when the base is ~0
  longRunWarnPct: 0.10,  // warn: any run > 30-day longest × 1.1 …
  longRunWarnMinKm: 1,   // … ignoring steps ≤ 1 km
  longRunErrorPct: 0.30, // error: > 30-day longest × 1.3 and > +3 km
  longRunErrorMinKm: 3,
});

// ---- Gym and CrossFit checks (knowledge/plan.js §3.2, §3.3, §5.1) ----
/** Patterns a heavy lift may use: stable, loadable compounds. */
const HEAVY_PATTERNS = new Set(["squat", "hinge", "h_push", "v_push", "h_pull", "v_pull"]);
const LOWER_PATTERNS = new Set(["squat", "hinge", "lunge"]);
/** A strength block labelled like this is Part A of a CrossFit workout, not a gym block. */
const PART_A_LABEL = /power|skill|gymnast/i;
const TRICEPS_COMPOUND = new Set(["close_grip_bench_press", "dip", "ring_dip", "bench_dip", "diamond_push_up"]);
/** "biceps" / "triceps" when the exercise trains that muscle directly (a curl, an extension, a narrow press), else null. */
export function directArm(id) {
  const ex = getExercise(id);
  if (!ex) return null;
  if (TRICEPS_COMPOUND.has(ex.id)) return "triceps";
  if (ex.pattern !== "isolation") return null;
  return ex.primary.includes("biceps") ? "biceps" : ex.primary.includes("triceps") ? "triceps" : null;
}
const HAM = "hamstrings", LOW_BACK = "lower back", OVERHEAD = "shoulders (overhead)", ELBOW = "triceps/elbows";
/** High-damage moves: two that share a tag in one workout = MUSCLE_STACK. */
export const STRESS_TAGS = Object.freeze({
  deadlift: [HAM, LOW_BACK],
  romanian_deadlift: [HAM, LOW_BACK],
  stiff_leg_deadlift: [HAM, LOW_BACK],
  good_morning: [HAM, LOW_BACK],
  dumbbell_romanian_deadlift: [HAM],
  single_leg_rdl: [HAM],
  nordic_curl: [HAM],
  glute_ham_raise: [HAM],
  sumo_deadlift: [LOW_BACK],
  trap_bar_deadlift: [LOW_BACK],
  rack_pull: [LOW_BACK],
  overhead_press: [OVERHEAD],
  push_press: [OVERHEAD],
  push_jerk: [OVERHEAD],
  split_jerk: [OVERHEAD],
  handstand_push_up: [OVERHEAD],
  dip: [ELBOW],
  ring_dip: [ELBOW],
  close_grip_bench_press: [ELBOW],
  skull_crusher: [ELBOW],
});
/** Per workout, per main target muscle (its first primary muscle). */
export const MUSCLE_SESSION_MAX = Object.freeze({ exercises: 2, sets: 8 });
/** Part A of a CrossFit workout: 10-20 min, so one heavy lift with full rest fits (one minute of rounding slack). */
const PART_A_MAX_MIN = 21;
const muscleLabel = (m) => String(m).replace(/_/g, " ");

/**
 * RIR_SCHEME warnings (2026-12, docs/research/18-20; at most one per kind, never errors):
 * - build or test week ≥ 2 (block.phase "build" | "test"): every rep-dosed item at the same RIR ≥ 3 ("RIR 3 everywhere"), else any
 *   isolation item at RIR ≥ 3 (isolation ends at 1-2 from Wk 2, the last set 0-1);
 * - a hold, carry or sled with a targetRir (dosed by time or distance, ending 3-5 s before form breaks);
 * - a deadlift-family or heavy hinge below RIR 2, or written as AMRAP (never a rep test).
 * @param {object} plan
 * @param {Array<{ it: object, ex: object|null, path: string, wid: string }>} items every strength item
 * @param {(code: string, workoutId: string|null, path: string, message: string) => void} warn
 */
function checkRirScheme(plan, items, warn) {
  const name = (g) => g.ex?.name || g.it.name || g.it.exerciseId || "item";
  const rirOf = (g) => (g.it.targetRir == null || g.it.targetRir === "" ? null : parseTargetRir(g.it.targetRir));
  const timed = items.filter((g) => rirCategory(g.it) === "timed" && rirOf(g) != null);
  if (timed.length) warn("RIR_SCHEME", timed[0].wid, `${timed[0].path}.targetRir`, `${timed.slice(0, 3).map(name).join(", ")}: dosed by time or distance, not RIR; drop targetRir (end 3-5 s before form breaks).`);
  const hinge = items.filter((g) => g.ex?.pattern === "hinge" && (g.it.heavy === true || /deadlift|good_morning|rack_pull/.test(g.ex.id))
    && ((rirOf(g) != null && rirOf(g) < RIR_FLOOR_HINGE_LUNGE) || /amrap|max/i.test(String(g.it.reps ?? ""))));
  if (hinge.length) warn("RIR_SCHEME", hinge[0].wid, `${hinge[0].path}.targetRir`, `${name(hinge[0])}: deadlifts and heavy hinges stay at RIR ≥ 2, never a rep test.`);
  const week = num(plan?.block?.week);
  if (!["build", "test"].includes(String(plan?.block?.phase ?? "").toLowerCase()) || !(week >= 2)) return;
  const reps = items.filter((g) => !["timed", "power"].includes(rirCategory(g.it)) && rirOf(g) != null);
  const rirs = reps.map(rirOf);
  const aims = rirAims({ week, phase: "build" });
  if (reps.length >= 4 && rirs.every((r) => r === rirs[0]) && rirs[0] >= 3) {
    warn("RIR_SCHEME", null, "workouts", `Every lift at RIR ${rirs[0]} in Wk ${week}: the aim falls across the block (now heavy lifts ${aims.main}, other compounds ${aims.compound}, isolation ${aims.isolation}).`);
    return;
  }
  const iso = reps.filter((g) => rirCategory(g.it) === "isolation" && rirOf(g) >= 3);
  if (iso.length) warn("RIR_SCHEME", iso[0].wid, `${iso[0].path}.targetRir`, `${iso.slice(0, 3).map(name).join(", ")} at RIR ≥ 3 in Wk ${week}: isolation aims ${aims.isolation} (last set 0-1).`);
}

/**
 * Validate a Plan against the schema, catalog, owner profile and recent history.
 * errors: SCHEMA (incl. a time / distance strength item without durationSec / distanceM), UNKNOWN_EXERCISE,
 *   EQUIPMENT_MISSING, DISLIKED_EXERCISE, WORKOUT_COUNT, TOO_LONG,
 *   RUN_RAMP (planned km > max(base × 1.1, base + 3), base = max(4-week average, last week's km)),
 *   LONG_RUN_SPIKE as an error for gross spikes (a run > 30-day longest × 1.3 and > +3 km).
 * warnings: MEASURE (a time / distance item that also has reps), LOAD_NOT_ALLOWED (a loadKg on an exercise whose
 *   loadability is "none", e.g. dead bug; CONTRACT-v5), LONG_RUN_SPIKE (a run > 30-day longest × 1.1 and > +1 km), VOLUME_LOW (< 6 sets, major muscles), VOLUME_HIGH (> 22), INJURY_CONFLICT,
 *   HARD_DAYS_ADJACENT (also last → first of a rotation of ≥ 4 workouts, unless the last one is the long run: 3-day
 *   rotations run on non-consecutive days), PATTERN_FREQUENCY (with ≥ 2 strength workouts, a main pattern group
 *   (legs = squat/lunge/hinge, push, pull; with ≥ 4 also squat and hinge apart) in only one of them; skipped when
 *   strength is not a goal), DELOAD_NOT_REDUCED (block.phase "deload" but strength sets > 75 % of `previousPlan`'s),
 *   RIR_SCHEME (checkRirScheme: a flat RIR ≥ 3 or isolation at RIR ≥ 3 in a build week ≥ 2, a hold / carry with a
 *   targetRir, a deadlift or heavy hinge below RIR 2 or as AMRAP; docs/research/20),
 *   NO_REST_RUN_EASY (< 70 % easy km), MISSING_ALTERNATIVES, COND_NO_STIMULUS (conditioning block without a
 *   stimulus note), COND_REPEAT (consecutive conditioning blocks with the same format and the same dominant modal
 *   element M/G/W; ties count as mixed), COND_TIME_DOMAIN (≥ 2 conditioning blocks, all in one time domain), TOO_VERBOSE (text over PLAN_TEXT_LIMITS: at most one
 *   issue for the plan-level text and one per workout, listed last).
 * Equipment checks need profile.equipment.locations; run baselines come from sessions in the 4 weeks before
 * plan.weekStart (falling back to profile.experience.running); both run checks are skipped when nothing is known.
 * @param {object} plan
 * @param {{ profile?: object, sessions?: object[], today?: string, previousPlan?: object }} [opts]
 * @returns {{ ok: boolean, errors: object[], warnings: object[], stats: { setsPerMuscle: object,
 *   minutesByWorkout: Record<string, number>, runKm: number, longestRunKm: number, conditioningCount: number } }}
 *   Issue = { code, workoutId, path, message }
 */
export function validatePlan(plan, { profile = null, sessions = [], today, previousPlan = null, strictCrossfit = false } = {}) {
  const errors = [], warnings = [];
  const err = (code, workoutId, path, message) => errors.push({ code, workoutId: workoutId ?? null, path, message });
  const warn = (code, workoutId, path, message) => warnings.push({ code, workoutId: workoutId ?? null, path, message });
  const stats = { setsPerMuscle: {}, minutesByWorkout: {}, runKm: 0, longestRunKm: 0, conditioningCount: 0 };
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    err("SCHEMA", null, "", "Plan must be an object.");
    return { ok: false, errors, warnings, stats };
  }
  if (!isIso(plan.weekStart)) err("SCHEMA", null, "weekStart", "weekStart must be a YYYY-MM-DD date.");
  else if (weekStartOf(plan.weekStart) !== plan.weekStart) err("SCHEMA", null, "weekStart", `weekStart ${plan.weekStart} is not a Sunday.`);
  if (plan.status != null && !["draft", "agreed", "archived"].includes(plan.status)) err("SCHEMA", null, "status", `Invalid status "${plan.status}".`);
  const workouts = Array.isArray(plan.workouts) ? plan.workouts : null;
  if (!workouts || !workouts.length) {
    err("SCHEMA", null, "workouts", "Plan needs a non-empty workouts array.");
    return { ok: false, errors, warnings, stats };
  }

  const hasEquip = Array.isArray(profile?.equipment?.locations) && profile.equipment.locations.length > 0;
  const anySurface = hasEquip && profile.equipment.locations.some((l) => (l?.items || []).some((i) => i === "outdoor_route" || i === "track"));
  const dis = dislikedIds(profile);
  const inj = injuryTags(profile);
  const easyPace = num(profile?.experience?.running?.easyPaceSecPerKm) || DEFAULT_PACE;
  const seen = new Set();
  let easyKm = 0, totalRunKm = 0;
  const hardness = [];
  const metcons = [];
  const rirItems = []; // every strength item, for the RIR_SCHEME checks
  const phase = String(plan.block?.phase ?? "").toLowerCase();
  const lightWeek = ["deload", "return"].includes(phase);
  const crossfit = crossfitPrefs(profile), cfRegular = isRegularCrossfitter(profile), cfLight = lightWeek || ["taper", "race"].includes(phase);
  const age = num(profile?.age);
  const noHeavy = profile?.screening?.outcome === "needs_clearance" || profile?.screening?.pregnant === true || age != null && age < 18;
  const strengthGoal = profile?.goals?.modalities?.strength !== false;
  const exOf = (it) => it?.exerciseId ? getExercise(it.exerciseId) : findExercise(it?.name);
  const nameOfItem = (it, ex) => ex?.name || it?.name || it?.exerciseId || "item";
  const checkGym = (w, wp, items) => {
    const heavy = items.filter((g) => g.it.heavy === true);
    if (noHeavy && heavy.length) warn("HEAVY_SETUP", w.id, heavy[0].path, "No heavy lifts before medical clearance, in pregnancy or under 18: use RIR 3-4.");
    if (!heavy.length && items.length >= 3 && strengthGoal && !noHeavy) warn("HEAVY_MISSING", w.id, wp, `${w.title || w.id}: mark 1-2 main compounds heavy (3-5 × 3-6, rest 3-5 min).`);
    if (heavy.length > 2) warn("HEAVY_TOO_MANY", w.id, heavy[2].path, `${w.title || w.id} has ${heavy.length} heavy lifts: keep 1-2.`);
    const lower = heavy.filter((g) => g.ex && LOWER_PATTERNS.has(g.ex.pattern));
    if (lower.length >= 2) warn("HEAVY_SETUP", w.id, lower[1].path, `${lower.map((g) => nameOfItem(g.it, g.ex)).join(" + ")} are both heavy lower-body lifts: pair one lower with one upper.`);
    const order = items.filter((g) => !(g.ex && ["plyo", "olympic"].includes(g.ex.pattern)));
    for (const g of heavy) {
      const issues = [];
      const r = parseRange(g.it.reps);
      if (g.ex && !HEAVY_PATTERNS.has(g.ex.pattern)) issues.push("not a loadable compound");
      if (r && r.hi > 6) issues.push(`${g.it.reps} reps (3-6)`);
      if (!lightWeek && (num(g.it.sets) || 0) < 3) issues.push(`${g.it.sets ?? 0} sets (3-5)`);
      const rest = num(g.it.restSec);
      if (!(num(g.it.everySec) > 0) && rest != null && rest < 180) issues.push(`${rest} s rest (180-300)`);
      if (g.it.supersetGroup) issues.push("in a superset");
      if (order.indexOf(g) >= heavy.length) issues.push("not first");
      if (issues.length) warn("HEAVY_SETUP", w.id, g.path, `${nameOfItem(g.it, g.ex)} (heavy): ${issues.join(", ")}.`);
    }
    const byMain = {};
    for (const g of items) {
      const m = g.ex?.primary?.[0];
      if (m) (byMain[m] ??= []).push(g);
    }
    for (const [m, list] of Object.entries(byMain)) {
      const sets = list.reduce((a, g) => a + (num(g.it.sets) || 0), 0);
      if (list.length > MUSCLE_SESSION_MAX.exercises || sets > MUSCLE_SESSION_MAX.sets) {
        warn("MUSCLE_STACK", w.id, list[list.length - 1].path, `${muscleLabel(m)}: ${list.length} exercises, ${sets} sets in ${w.id} (max ${MUSCLE_SESSION_MAX.exercises} and ${MUSCLE_SESSION_MAX.sets}): move one to another day.`);
      }
    }
    const tagged = items.map((g) => ({ g, tags: STRESS_TAGS[g.ex?.id] || [] })).filter((x) => x.tags.length);
    const seenPair = new Set();
    for (let i = 0; i < tagged.length; i++) for (let j = i + 1; j < tagged.length; j++) {
      const shared = tagged[i].tags.find((x) => tagged[j].tags.includes(x));
      const key = `${tagged[i].g.ex.id}|${tagged[j].g.ex.id}`;
      if (!shared || seenPair.has(key) || tagged[i].g.ex.id === tagged[j].g.ex.id) continue;
      seenPair.add(key);
      warn("MUSCLE_STACK", w.id, tagged[j].g.path, `${tagged[i].g.ex.name} + ${tagged[j].g.ex.name} both hit the ${shared} hard: keep one, move the other to another day.`);
    }
  };
  const checkPartA = (w, wp, condIdx) => {
    const partA = w.blocks.map((b, bi) => ({ b, bi })).filter((x) => x.bi < condIdx && x.b?.kind === "strength" && Array.isArray(x.b.items) && x.b.items.length);
    if (!partA.length) {
      warn("CF_PART_A", w.id, wp, `${w.title || w.id}: start with 10-20 min of strength, power or gymnastics (a labelled strength block) before the metcon.`);
      return;
    }
    const aMin = estimateWorkoutMinutes({ blocks: partA.map((x) => x.b) });
    const moves = partA.reduce((a, x) => a + x.b.items.length, 0);
    const issues = [];
    if (aMin > PART_A_MAX_MIN) issues.push(`~${aMin} min (10-20)`);
    if (moves > 2) issues.push(`${moves} movements (1-2)`);
    if (issues.length) warn("CF_PART_A", w.id, `${wp}.blocks[${partA[0].bi}]`, `Part A: ${issues.join(", ")}. One lift or skill, then the metcon.`);
  };

  const checkExercise = (w, path, id, name, eq, kind) => {
    let ex = id ? getExercise(id) : null;
    if (!ex && !id && name && NON_EXERCISE.test(name)) return null;
    if (!ex && !id) ex = findExercise(name);
    if (!ex) { err("UNKNOWN_EXERCISE", w.id, path, `Unknown exercise "${id || name || "?"}" (use a catalog id).`); return null; }
    if (eq) {
      const chk = equipmentCheck(ex, eq);
      if (!chk.ok) err("EQUIPMENT_MISSING", w.id, path, `${ex.name} needs ${chk.missing.join(chk.anyOf.length ? " / " : ", ")} at ${w.locationId || "this location"}.`);
    }
    if (dis.has(ex)) err("DISLIKED_EXERCISE", w.id, path, `${ex.name} is on the owner's dislike list.`);
    for (const i of inj) {
      const hit = ex.jointStress.filter((t) => i.tags.has(t));
      if (hit.length) warn("INJURY_CONFLICT", w.id, path, `${ex.name} (${hit.join(", ")}) may aggravate the ${i.area} injury.`);
    }
    return ex;
  };

  workouts.forEach((w, wi) => {
    const wp = `workouts[${wi}]`;
    if (!w || typeof w !== "object") { err("SCHEMA", null, wp, "Workout must be an object."); hardness.push({}); return; }
    if (typeof w.id !== "string" || !w.id) err("SCHEMA", null, `${wp}.id`, "Workout id is required.");
    else if (seen.has(w.id)) err("SCHEMA", w.id, `${wp}.id`, `Duplicate workout id ${w.id}.`);
    else seen.add(w.id);
    if (typeof w.title !== "string" || !w.title.trim()) err("SCHEMA", w.id, `${wp}.title`, "Workout title is required.");
    if (!WORKOUT_TYPES.includes(w.type)) err("SCHEMA", w.id, `${wp}.type`, `Invalid workout type "${w.type}".`);
    if (!Array.isArray(w.blocks) || !w.blocks.length) { err("SCHEMA", w.id, `${wp}.blocks`, "Workout needs a non-empty blocks array."); hardness.push({}); return; }
    const eq = hasEquip ? availableEquipment(profile, w.locationId) : null;
    if (hasEquip && w.locationId && !profile.equipment.locations.some((l) => l?.id === w.locationId)) err("SCHEMA", w.id, `${wp}.locationId`, `Unknown location "${w.locationId}".`);
    const h = { quality: false, legs: 0, patterns: new Set(), strength: false, longRun: false };
    w.blocks.forEach((b, bi) => {
      const bp = `${wp}.blocks[${bi}]`;
      if (!b || !BLOCK_KINDS.includes(b.kind)) { err("SCHEMA", w.id, `${bp}.kind`, `Invalid block kind "${b?.kind}".`); return; }
      if (b.kind === "strength") {
        if (!Array.isArray(b.items) || !b.items.length) { err("SCHEMA", w.id, `${bp}.items`, "Strength block needs items."); return; }
        b.items.forEach((it, ii) => {
          const ip = `${bp}.items[${ii}]`;
          if (!it || typeof it !== "object") { err("SCHEMA", w.id, ip, "Item must be an object."); return; }
          if (!it.exerciseId && !it.name) err("SCHEMA", w.id, `${ip}.exerciseId`, "exerciseId is required.");
          if (!Number.isInteger(num(it.sets)) || num(it.sets) < 1) err("SCHEMA", w.id, `${ip}.sets`, "sets must be a positive integer.");
          const measure = itemMeasure(it);
          if (measure === "time" || measure === "distance") {
            // carries, holds, sleds: seconds or metres per set, never reps (CONTRACT-v3)
            const field = measure === "time" ? "durationSec" : "distanceM";
            if (!(num(it[field]) > 0)) err("SCHEMA", w.id, `${ip}.${field}`, `${getExercise(it.exerciseId)?.name || it.name || "This exercise"} is counted in ${measure === "time" ? "seconds" : "metres"}: set ${field} per set (not reps).`);
            else if (it.reps != null && String(it.reps).trim() !== "") warn("MEASURE", w.id, `${ip}.reps`, `${getExercise(it.exerciseId)?.name || it.name || "This exercise"} is counted in ${measure === "time" ? "seconds" : "metres"}: drop reps.`);
          } else if (it.reps == null || String(it.reps).trim() === "") err("SCHEMA", w.id, `${ip}.reps`, "reps is required (e.g. \"8-12\", \"5\", \"AMRAP\").");
          if (it.targetRir != null && num(it.targetRir) == null && typeof it.targetRir !== "string") err("SCHEMA", w.id, `${ip}.targetRir`, "targetRir must be a number.");
          if (it.loadKg != null && num(it.loadKg) == null) err("SCHEMA", w.id, `${ip}.loadKg`, "loadKg must be a number or null.");
          // CONTRACT-v5: an exercise that is never loaded (dead bug, bird dog) takes no kg; the app drops it (applyPlanLoading)
          else if (num(it.loadKg) > 0 && (it.exerciseId || it.name) && loadingOf(it.exerciseId || it.name).load === "none") warn("LOAD_NOT_ALLOWED", w.id, `${ip}.loadKg`, `${getExercise(it.exerciseId)?.name || it.name || "This exercise"} takes no external load: omit loadKg.`);
          if (it.progression != null && !PROGRESSIONS.includes(it.progression)) err("SCHEMA", w.id, `${ip}.progression`, `Invalid progression "${it.progression}".`);
          const ex = (it.exerciseId || it.name) ? checkExercise(w, `${ip}.exerciseId`, it.exerciseId, it.name, eq, "strength") : null;
          rirItems.push({ it, ex, path: ip, wid: w.id });
          if (ex && ["squat", "hinge", "lunge", "olympic"].includes(ex.pattern)) h.legs += num(it.sets) || 0;
          if (ex) h.patterns.add(ex.pattern);
          h.strength = true;
          const alts = Array.isArray(it.alternatives) ? it.alternatives : [];
          let usable = 0;
          alts.forEach((a, ai) => {
            const ax = getExercise(a);
            if (!ax) err("UNKNOWN_EXERCISE", w.id, `${ip}.alternatives[${ai}]`, `Unknown alternative "${a}".`);
            else if (!eq || equipmentCheck(ax, eq).ok) usable++;
          });
          if (!usable) warn("MISSING_ALTERNATIVES", w.id, `${ip}.alternatives`, `${ex?.name || it.name || "Item"} has no usable alternatives.`);
        });
      } else if (b.kind === "conditioning") {
        h.quality = true;
        if (!COND_FORMATS.includes(b.format)) err("SCHEMA", w.id, `${bp}.format`, `Invalid conditioning format "${b.format}".`);
        if (!Array.isArray(b.items) || !b.items.length) { err("SCHEMA", w.id, `${bp}.items`, "Conditioning block needs items."); return; }
        b.items.forEach((it, ii) => {
          const ip = `${bp}.items[${ii}]`;
          if (!it || (!it.exerciseId && !it.name)) { err("SCHEMA", w.id, ip, "Conditioning item needs exerciseId."); return; }
          checkExercise(w, `${ip}.exerciseId`, it.exerciseId, it.name, eq, "conditioning");
        });
        if (!textOf(b.notes)) warn("COND_NO_STIMULUS", w.id, `${bp}.notes`, "Conditioning block has no stimulus note (the intended feel or pace, e.g. \"fast, unbroken: sub-8 min\").");
        // CONTRACT-v6: a metcon worth doing for a regular CrossFitter (docs/research/21), not in a light week
        if (cfRegular) {
          const why = metconIssues(b, { light: cfLight, main: w.type === "conditioning", avoid: crossfit.avoid });
          if (why.length) warn("METCON_WEAK", w.id, bp, `${b.name || "Metcon"}: ${why.slice(0, 2).join("; ")}.`);
        }
        metcons.push({ id: w.id, path: bp, format: b.format, element: dominantElement(b), domain: condTimeDomain(b), benchmark: /benchmark/i.test(textOf(b.notes)), moves: metconMoves(b), sig: metconSig(b) });
      } else if (b.kind === "run") {
        if (!RUN_TYPES.includes(b.runType)) err("SCHEMA", w.id, `${bp}.runType`, `Invalid runType "${b.runType}".`);
        if (b.segments != null && !Array.isArray(b.segments)) err("SCHEMA", w.id, `${bp}.segments`, "segments must be an array.");
        const km = runBlockKm(b, easyPace);
        if (!(km > 0) && !(b.segments || []).length) err("SCHEMA", w.id, `${bp}.totalKm`, "Run block needs totalKm or segments.");
        if (eq && !RUN_SURFACES.some((s) => eq.has(s)) && !anySurface) err("EQUIPMENT_MISSING", w.id, bp, `No running surface (outdoor_route, track or treadmill) at ${w.locationId || "this location"}.`);
        stats.runKm += km;
        stats.longestRunKm = Math.max(stats.longestRunKm, km);
        totalRunKm += km;
        if (EASY_RUNS.has(b.runType)) easyKm += km;
        else {
          const segKm = (b.segments || []).reduce((a, s) => a + (num(s?.reps) || 1) * ((num(s?.distanceM) || 0) / 1000), 0);
          const wcKm = (((num(b.warmupMin) || 0) + (num(b.cooldownMin) || 0)) * 60) / easyPace;
          easyKm += num(b.totalKm) > 0 ? Math.max(0, Math.min(km, wcKm, km - segKm)) : 0;
        }
        if (QUALITY_RUNS.has(b.runType)) h.quality = true;
        if (b.runType === "long") h.longRun = true;
      }
    });
    if (w.blocks.some((b) => b?.kind === "conditioning")) stats.conditioningCount += 1;
    const condIdx = w.blocks.findIndex((b) => b?.kind === "conditioning");
    const isCF = w.type === "conditioning" && condIdx >= 0;
    const gymItems = [];
    w.blocks.forEach((b, bi) => {
      if (b?.kind !== "strength" || !Array.isArray(b.items)) return;
      if (isCF && bi < condIdx || PART_A_LABEL.test(textOf(b.label))) return;
      b.items.forEach((it, ii) => {
        if (it && typeof it === "object") gymItems.push({ it, ex: exOf(it), path: `${wp}.blocks[${bi}].items[${ii}]` });
      });
    });
    if (gymItems.length) checkGym(w, wp, gymItems);
    if (isCF && profile?.screening?.outcome !== "needs_clearance") checkPartA(w, wp, condIdx);
    const minutes = estimateWorkoutMinutes(w, { easyPaceSecPerKm: easyPace });
    if (w.id) stats.minutesByWorkout[w.id] = minutes;
    const cap = num(profile?.schedule?.minutesPerSession);
    if (cap && minutes > cap + 15) err("TOO_LONG", w.id, wp, `Estimated ${minutes} min exceeds the ${cap} min session (+15 allowed).`);
    hardness.push(h);
  });

  // CONTRACT-v6: the owner's CrossFit days (an error, so the repair call fixes it, only when nothing else was asked for)
  const cfDays = workouts.filter((w) => w?.type === "conditioning" && (w.blocks || []).some((b) => b?.kind === "conditioning")).length;
  if (num(crossfit.daysPerWeek) > 0 && !cfLight && cfDays < Math.min(num(crossfit.daysPerWeek), workouts.length)) {
    (strictCrossfit ? err : warn)("CF_DAYS", null, "workouts", `${cfDays} CrossFit workout${cfDays === 1 ? "" : "s"} (type "conditioning": Part A + a metcon), but the owner wants ${num(crossfit.daysPerWeek)} a week.`);
  }

  const perWeek = num(profile?.schedule?.daysPerWeek);
  if (perWeek && workouts.length !== perWeek) err("WORKOUT_COUNT", null, "workouts", `Plan has ${workouts.length} workouts but the owner trains ${perWeek} days/week.`);

  stats.runKm = r1(stats.runKm);
  stats.longestRunKm = r1(stats.longestRunKm);
  if (totalRunKm > 0) {
    const ref = isIso(plan.weekStart) ? weekStartOf(plan.weekStart) : weekStartOf(today || todayISO());
    const base = runBaseline(sessions, profile, ref);
    if (base) {
      const L = RUN_LIMITS;
      const kmBase = Math.max(base.avgKm, base.lastWeekKm ?? 0);
      const cap = Math.max(kmBase * (1 + L.weeklyRampPct), kmBase + L.weeklyRampMinKm, L.weeklyStartKm);
      if (totalRunKm > cap + 0.05) err("RUN_RAMP", null, "workouts", `Planned ${r1(totalRunKm)} km/week vs recent ~${r1(kmBase)} km/week (max ${r1(cap)}: +10%, or +3 km at low volume; ${L.weeklyStartKm} km for a first running week).`);
      const lg = base.longestKm, run = stats.longestRunKm;
      if (lg == null) { /* no single-run baseline */ } else if (run > lg * (1 + L.longRunErrorPct) && run > lg + L.longRunErrorMinKm) {
        err("LONG_RUN_SPIKE", null, "workouts", `Longest planned run ${run} km vs ${r1(lg)} km longest in the last 30 days (hard max ${r1(Math.max(lg * (1 + L.longRunErrorPct), lg + L.longRunErrorMinKm))}; aim ≤ ${r1(lg * (1 + L.longRunWarnPct))}).`);
      } else if (run > lg * (1 + L.longRunWarnPct) + 0.05 && run > lg + L.longRunWarnMinKm) {
        warn("LONG_RUN_SPIKE", null, "workouts", `Longest planned run ${run} km is more than 10% over the ${r1(lg)} km longest run of the last 30 days (aim ≤ ${r1(lg * (1 + L.longRunWarnPct))}).`);
      }
    }
    if (easyKm / totalRunKm < 0.7) warn("NO_REST_RUN_EASY", null, "workouts", `Only ${Math.round((100 * easyKm) / totalRunKm)}% of planned running is easy (aim ≥ 70%).`);
  }

  stats.setsPerMuscle = plannedSetsPerMuscle(plan);
  const hasStrength = workouts.some((w) => (w?.blocks || []).some((b) => b?.kind === "strength"));
  if (hasStrength) {
    if (profile?.goals?.modalities?.strength !== false) {
      for (const m of MAJOR_MUSCLES) {
        const v = stats.setsPerMuscle[m] || 0;
        if (v < 6) warn("VOLUME_LOW", null, `stats.setsPerMuscle.${m}`, `${m}: ${v} sets/week (< 6).`);
      }
    }
    checkArms();
    checkChangeUp();
    for (const [m, v] of Object.entries(stats.setsPerMuscle)) if (v > 22) warn("VOLUME_HIGH", null, `stats.setsPerMuscle.${m}`, `${m}: ${v} sets/week (> 22).`);
  }

  /** Direct arm work (docs/research/28): rows and presses alone leave the curls and extensions out for months. */
  function checkArms() {
    const strengthWs = workouts.filter((w) => (w?.blocks || []).some((b) => b?.kind === "strength" && (b.items || []).some((it) => it?.heavy === true)));
    if (strengthWs.length < 2 || profile?.goals?.modalities?.strength === false || profile?.screening?.outcome === "needs_clearance") return;
    stats.directArmSets = { biceps: 0, triceps: 0 };
    for (const it of workouts.flatMap(workItems)) { const m = directArm(it.exerciseId); if (m) stats.directArmSets[m] += num(it.sets) || 0; }
    const least = plan.block?.phase === "deload" ? 2 : 4;
    const low = Object.entries(stats.directArmSets).filter(([, v]) => v < least);
    if (low.length) warn("ARMS_LOW", null, "stats.directArmSets", `Direct arm work: ${low.map(([m, v]) => `${m} ${v}`).join(", ")} sets this week (aim ≥ ${least} each): add a curl + triceps superset to two strength days.`);
  }
  /** Something different now and then (docs/research/27): a mobility block or a gymnastics skill, at least every other week. */
  function checkChangeUp() {
    if (workouts.length < 3 || ["deload", "taper", "race"].includes(plan.block?.phase)) return;
    const has = (p) => (p?.workouts || []).some((w) => (w?.blocks || []).some((b) => (b?.kind === "mobility" && (num(b.minutes) ?? 10) >= 5) || (b?.kind === "strength" && /skill|gymnast/i.test(textOf(b.label)))));
    if (previousPlan && !has(plan) && !has(previousPlan)) warn("NO_CHANGE_UP", null, "workouts", "Two weeks without a mobility block or a gymnastics skill block: add one 8-12 min piece where it fits.");
  }

  const hardPair = (a, b) => (a.quality && b.quality) || (a.quality && b.legs >= 4) || (a.legs >= 4 && b.quality);
  for (let i = 0; i + 1 < hardness.length; i++) {
    if (hardPair(hardness[i], hardness[i + 1])) {
      warn("HARD_DAYS_ADJACENT", workouts[i + 1]?.id, `workouts[${i + 1}]`,
        `${workouts[i]?.id} and ${workouts[i + 1]?.id} are back-to-back hard sessions (intense run/conditioning or heavy legs).`);
    }
  }
  // The rotation wraps into next week. 3-day rotations run on non-consecutive days; a long run last is the
  // templates' accepted boundary (a rest day follows it).
  const lastH = hardness[hardness.length - 1];
  // a CrossFit owner's week (two hard metcons + two strength days) can't avoid it: the rest day goes there
  const restAfterLast = num(crossfit.daysPerWeek) >= 2 && hardness.length <= 5;
  if (hardness.length >= 4 && !restAfterLast && !lastH?.longRun && hardPair(lastH, hardness[0])) {
    warn("HARD_DAYS_ADJACENT", workouts[0]?.id, "workouts[0]",
      `${workouts[workouts.length - 1]?.id} and ${workouts[0]?.id} are back-to-back hard sessions when the rotation starts again.`);
  }

  // Each main pattern ≥ 2×/week once there are ≥ 2 strength workouts (PLAN_RULES §3.1; the second exposure may be a variant).
  const strengthDays = hardness.filter((x) => x.strength);
  if (strengthDays.length >= 2 && profile?.goals?.modalities?.strength !== false) {
    const groups = [["legs (squat/hinge)", ["squat", "lunge", "hinge"]], ["push", ["h_push", "v_push"]], ["pull", ["h_pull", "v_pull"]]];
    if (strengthDays.length >= 4) groups.push(["squat", ["squat", "lunge"]], ["hinge", ["hinge"]]);
    for (const [label, pats] of groups) {
      const days = strengthDays.filter((x) => pats.some((pt) => x.patterns.has(pt))).length;
      if (days === 1) warn("PATTERN_FREQUENCY", null, "workouts", `${label} is trained in 1 of ${strengthDays.length} strength workouts: aim for ≥ 2×/week (a variant or lighter second exposure is fine).`);
    }
  }

  // A deload week (block.phase) keeps the exercises but about half the sets (PLAN_RULES §3.8).
  if (String(plan.block?.phase ?? "").toLowerCase() === "deload" && previousPlan && typeof previousPlan === "object") {
    const setsOf = (p) => (Array.isArray(p?.workouts) ? p.workouts : []).reduce((a, w) => a + (w?.blocks || [])
      .filter((b) => b?.kind === "strength").reduce((x, b) => x + (b.items || []).reduce((y, it) => y + (num(it?.sets) || 0), 0), 0), 0);
    const cur = setsOf(plan), prev = setsOf(previousPlan);
    if (prev > 0 && cur > prev * 0.75) warn("DELOAD_NOT_REDUCED", null, "block", `Deload week but ${cur} strength sets vs ${prev} in the previous plan: aim for about half.`);
  }

  checkRirScheme(plan, rirItems, warn);

  const ELEMENT = { M: "cardio", G: "bodyweight", W: "loaded" };
  for (let i = 0; i + 1 < metcons.length; i++) {
    const a = metcons[i], b = metcons[i + 1];
    if (a.format === b.format && a.element && a.element === b.element) {
      warn("COND_REPEAT", b.id, b.path, `${a.id} and ${b.id} are both ${ELEMENT[a.element]}-dominant ${a.format}s: vary the format or modality.`);
    }
  }
  if (metcons.length >= 2) {
    const count = new Map();
    for (const m of metcons) for (const id of m.moves) count.set(id, (count.get(id) || 0) + 1);
    const over = [...count.entries()].filter(([, c]) => c >= 2 && c > metcons.length / 2).map(([id]) => getExercise(id)?.name || id);
    if (over.length) warn("COND_MOVE_REPEAT", null, "workouts", `${over.slice(0, 3).join(", ")} in ${metcons.length > 2 ? "most" : "both"} metcons: vary the movements.`);
  }
  if (previousPlan && typeof previousPlan === "object") {
    const before = new Set((Array.isArray(previousPlan.workouts) ? previousPlan.workouts : []).flatMap((w) => (w?.blocks || []).filter((b) => b?.kind === "conditioning")).map(metconSig));
    for (const m of metcons) {
      if (!m.benchmark && before.has(m.sig)) warn("COND_SAME_AS_LAST", m.id, m.path, `${m.id}'s metcon repeats last week's: change the format, time or movements (or call it a benchmark).`);
    }
  }
  const domains = metcons.map((m) => m.domain).filter(Boolean);
  if (domains.length >= 2 && domains.length === metcons.length && domains.every((d) => d === domains[0])) {
    warn("COND_TIME_DOMAIN", null, "workouts", `All ${domains.length} conditioning blocks are ${domains[0]} (≤5 sprint, ≤10 short, ≤20 medium, >20 long min): vary the time domain.`);
  }

  const planVerbose = verbosePlan(plan);
  if (planVerbose.length) warn("TOO_VERBOSE", null, planVerbose[0].path, `Plan text too long: ${planVerbose.map((v) => v.label).join("; ")}.`);
  workouts.forEach((w, wi) => {
    if (!w || typeof w !== "object") return;
    const found = verboseWorkout(w, `workouts[${wi}]`);
    if (found.length) warn("TOO_VERBOSE", w.id, found[0].path, `Text too long: ${found.map((v) => v.label).join("; ")}.`);
  });
  return { ok: errors.length === 0, errors, warnings, stats };
}

// ================================================================== loadability (CONTRACT-v5, Agent I)
/**
 * A plan with each strength / conditioning item's loadability applied (CONTRACT-v5): an `implement` the exercise
 * doesn't allow becomes null (= its default), and an exercise that is never loaded (catalog.loadingOf load "none",
 * e.g. dead bug) gets `loadKg: null` and no implement. Run it after validatePlan (which warns LOAD_NOT_ALLOWED for
 * a model-written kg). Returns a new plan; the input is kept.
 * @param {object} plan
 * @returns {object}
 */
export function applyPlanLoading(plan) {
  if (!plan || typeof plan !== "object" || !Array.isArray(plan.workouts)) return plan;
  const fix = (it) => {
    if (!it || typeof it !== "object" || (!it.exerciseId && !it.name)) return it;
    const L = loadingOf(it.exerciseId || it.name);
    const out = { ...it };
    if (L.load === "none") {
      if (out.loadKg != null) out.loadKg = null;
      if (out.implement != null) out.implement = null;
    } else if (out.implement != null) {
      const want = parseImplement(out.implement);
      out.implement = want && (!L.implements.length || L.implements.includes(want)) ? want : null;
    }
    return out;
  };
  return {
    ...plan,
    workouts: plan.workouts.map((w) => (w && Array.isArray(w.blocks) ? {
      ...w,
      blocks: w.blocks.map((b) => (b && (b.kind === "strength" || b.kind === "conditioning") && Array.isArray(b.items) ? { ...b, items: b.items.map(fix) } : b)),
    } : w)),
  };
}

// ================================================================== session normalization
const SET_TOKEN = /^(bw(?:[+-]\d+(?:\.\d+)?)?|\d+(?:\.\d+)?)\s*[x×]\s*(\d+)(?:\s*@\s*(\d+(?:\.\d+)?))?(?:\s*\*\s*(\d+))?$/i;
/** Time / distance set token: "24x40s", "bwx60s", "60s", "100x20m", "32x1:30", "45s@2*3" (s/sec seconds, min minutes, m metres). */
const TIMED_TOKEN = /^(?:(bw(?:[+-]\d+(?:\.\d+)?)?|\d+(?:\.\d+)?)\s*[x×]\s*)?(\d+(?::\d{2})?(?:\.\d+)?)\s*(s|sec|secs|min|m)?(?:\s*@\s*(\d+(?:\.\d+)?))?(?:\s*\*\s*(\d+))?$/i;
const MISSED_REASONS = ["travel", "time", "sick", "pain", "motivation", "other"];
const SESSION_TYPES = [...WORKOUT_TYPES, "other"];
const clamp = (x, lo, hi) => (x == null ? null : Math.min(hi, Math.max(lo, x)));
/** Seconds of one set: a number or a numeric string is seconds ("40", "40s"), "1:30" is m:ss, "2 min" minutes. */
function setSec(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  const t = String(v).trim().toLowerCase();
  const m = /^(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?)?$/.exec(t);
  if (m) return Number(m[1]) > 0 ? Math.round(Number(m[1])) : null;
  const sec = parseDuration(t);
  return sec > 0 ? sec : null;
}
function tokenLoad(raw) {
  const load = raw.toLowerCase();
  const bw = load.startsWith("bw");
  return { loadKg: bw ? (load.length > 2 ? Number(load.slice(2)) : null) : Number(load), bodyweight: bw };
}

/**
 * One logged set (several for "…*3") from a string token or a loose object. `measure` is the exercise's default
 * (catalog.measureOf): a time / distance exercise keeps sets as { reps: null, durationSec, distanceM } (an object set
 * with only a load still counts; "24x1" on a carry is not read as reps); a reps exercise needs reps, or keeps
 * durationSec / distanceM when that is all it has.
 */
function normSet(s, defaults = {}, measure = "reps") {
  const timed = measure === "time" || measure === "distance";
  if (typeof s === "string") {
    const m = SET_TOKEN.exec(s.trim());
    const t = !m || timed ? TIMED_TOKEN.exec(s.trim()) : null;
    if (t && (t[3] || timed)) {
      const unit = (t[3] || (measure === "distance" ? "m" : "s")).toLowerCase();
      let amount = unit === "m" ? Math.round(Number(t[2])) : unit === "min" ? Math.round(Number(t[2]) * 60) : setSec(t[2]);
      if (!t[3] && !(amount >= 5)) amount = null; // "22.5x1" on a carry: a load, not 1 second
      const one = { type: defaults.type || "work", ...(t[1] ? tokenLoad(t[1]) : { loadKg: null, bodyweight: Boolean(defaults.bodyweight) }), reps: null,
        durationSec: unit === "m" ? null : amount, distanceM: unit === "m" ? amount : null, rir: t[4] != null ? Number(t[4]) : null };
      return Array.from({ length: Number(t[5] || 1) }, () => ({ ...one }));
    }
    if (!m) return [];
    const one = { type: defaults.type || "work", ...tokenLoad(m[1]), reps: Number(m[2]), rir: m[3] != null ? Number(m[3]) : null };
    return Array.from({ length: Number(m[4] || 1) }, () => ({ ...one }));
  }
  if (!s || typeof s !== "object") return [];
  const loadRaw = s.loadKg ?? s.load ?? s.weight ?? s.kg ?? defaults.loadKg ?? null;
  const bwLoad = typeof loadRaw === "string" && /^bw/i.test(loadRaw.trim());
  let rir = num(s.rir ?? defaults.rir);
  if (rir == null && num(s.rpe) != null) rir = Math.max(0, 10 - num(s.rpe));
  const reps = num(s.reps ?? defaults.reps);
  const durationSec = setSec(s.durationSec ?? s.duration ?? s.timeSec ?? s.seconds ?? defaults.durationSec);
  const dm = num(s.distanceM ?? s.meters ?? s.metres ?? defaults.distanceM);
  const distanceM = dm != null && dm > 0 ? Math.round(dm) : null;
  const base = {
    type: isWarmup(s) ? "warmup" : "work",
    loadKg: bwLoad ? num(loadRaw.trim().slice(2)) : num(loadRaw),
    bodyweight: Boolean(s.bodyweight ?? defaults.bodyweight) || bwLoad,
  };
  if (timed) {
    if (durationSec == null && distanceM == null && base.loadKg == null && !base.bodyweight && reps == null) return [];
    return [{ ...base, reps: null, durationSec, distanceM, rir }];
  }
  if (reps == null) return durationSec != null || distanceM != null ? [{ ...base, reps: null, durationSec, distanceM, rir }] : [];
  return [{ ...base, reps: Math.round(reps), rir }];
}
function normStrength(entry) {
  if (!entry || typeof entry !== "object") return null;
  const ex = (entry.exerciseId && getExercise(entry.exerciseId)) || findExercise(entry.exerciseId || entry.name, { modality: "strength" });
  const measure = measureOf(ex);
  let sets = [];
  // an RIR given per exercise (e.g. the review fixing "squat felt like RIR 0" from the notes) fills sets without one
  const exRir = num(entry.rir);
  if (Array.isArray(entry.sets)) sets = entry.sets.flatMap((s) => normSet(s, {}, measure));
  else if (typeof entry.sets === "string") sets = entry.sets.split(/[\s,]+/).flatMap((t) => normSet(t, { bodyweight: Boolean(ex) && !usesExternalLoad(ex) }, measure));
  else {
    // per-set lists: reps [8, 8, 7], durationSec [40, 40, 35] or distanceM [20, 20]; else `sets` copies of the entry
    const key = ["reps", "durationSec", "distanceM"].find((k) => Array.isArray(entry[k]));
    const list = key ? entry[key] : null;
    const count = num(entry.sets) || 1;
    const defaults = Object.fromEntries(Object.entries(entry).filter(([k, v]) => !Array.isArray(v) && k !== "sets"));
    sets = Array.from({ length: list ? list.length : count }, (_, i) => (list ? { [key]: list[i] } : { reps: entry.reps }))
      .flatMap((one) => normSet(one, defaults, measure));
  }
  // CONTRACT-v5: the implement used (stored only when known; absent = the exercise's default); a never-loaded
  // exercise keeps no kg (a 0 kg dead bug set becomes null) and no implement; a band set has no kg either
  const L = loadingOf(ex || entry.exerciseId || entry.name);
  const implement = L.load === "none" ? null : parseImplement(entry.implement);
  const used = L.load === "none" ? null : implement ?? L.defaultImplement;
  if (L.load === "none" || used === "band") sets = sets.map((st) => ({ ...st, loadKg: null, bodyweight: true })); // band tension has no kg
  if (exRir != null) sets = sets.map((st) => (st.rir == null && st.type !== "warmup" ? { ...st, rir: exRir } : st));
  // RIR-free logging (2026-12): the coach's aim for this exercise (stored only when known, like implement)
  const aim = entry.targetRir == null || entry.targetRir === "" ? null : parseTargetRir(entry.targetRir);
  const targetRir = aim != null && Number.isFinite(aim) ? clamp(aim, 0, 10) : null;
  return { exerciseId: ex?.id ?? (entry.exerciseId || null), name: String(entry.name || ex?.name || entry.exerciseId || ""), ...(implement ? { implement } : {}), ...(targetRir != null ? { targetRir } : {}), sets, feedback: normalizeFeedback(entry.feedback) };
}
function normDurationSec(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : null;
  return parseDuration(v);
}

/**
 * Fill Session defaults (CONTRACT §4) and clean a loosely-shaped input: maps exercise names to catalog ids
 * (catalog.findExercise), accepts set strings ("100x5@2", "100x5@2*3", "bw+10x6"), rpe → rir, duration
 * strings, computes run pace (or duration from pace), infers type and a default title.
 * Does not assign an id when missing (id stays null).
 * @param {object} input
 * @param {{ today?: string, now?: Date }} [opts]
 * @returns {object} Session
 */
export function normalizeSession(input, { today, now } = {}) {
  const i = input && typeof input === "object" ? input : {};
  const strength = (Array.isArray(i.strength) ? i.strength : []).map(normStrength).filter((e) => e && (e.sets.length || e.exerciseId));
  const conditioning = (Array.isArray(i.conditioning) ? i.conditioning : []).filter((c) => c && typeof c === "object").map((c) => {
    const r = c.result && typeof c.result === "object" ? c.result : {};
    const fmt = String(c.format || "").toUpperCase().replace(/[\s-]+/g, "_");
    return {
      format: COND_FORMATS.includes(fmt) ? fmt : fmt || null,
      description: String(c.description || ""),
      result: { rounds: num(r.rounds), reps: num(r.reps), timeSec: normDurationSec(r.timeSec ?? r.time), calories: num(r.calories), completed: r.completed == null ? true : Boolean(r.completed) },
      scaled: Boolean(c.scaled), rpe: clamp(num(c.rpe), 1, 10), notes: String(c.notes || ""),
      feedback: normalizeFeedback(c.feedback),
      items: normalizeCondItems(c.items), // CONTRACT-v4: per-movement loads actually used
      ...(getWod(c.wod) ? { wod: getWod(c.wod).id } : {}), // CONTRACT-v6: which library workout it was (no repeats, benchmarks)
    };
  });
  let run = null;
  if (i.run && typeof i.run === "object") {
    const r = i.run;
    const distanceKm = num(r.distanceKm) ?? (num(r.distanceM) != null ? num(r.distanceM) / 1000 : num(r.distance));
    let durationSec = normDurationSec(r.durationSec ?? r.duration);
    if (durationSec == null && num(r.durationMin) != null) durationSec = Math.round(num(r.durationMin) * 60);
    let pace = typeof r.avgPaceSecPerKm === "string" ? parseDuration(r.avgPaceSecPerKm.replace(/\/km$/, "")) : num(r.avgPaceSecPerKm ?? r.paceSecPerKm);
    if (pace == null && typeof r.pace === "string") pace = parseDuration(r.pace.replace(/\/km$/, ""));
    if (pace == null) pace = paceSecPerKm(distanceKm, durationSec);
    if (durationSec == null && pace && distanceKm) durationSec = Math.round(pace * distanceKm);
    // CONTRACT-v3: a run logged in parts keeps its totals top-level (sum of the parts; pace derived; avgHr time-weighted).
    const parts = normalizeRunParts(r.parts);
    const tot = parts.length ? runPartsTotals(parts, { distanceKm, durationSec, avgHr: num(r.avgHr) }) : null;
    run = {
      runType: RUN_TYPES.includes(r.runType) ? r.runType : "easy",
      distanceKm: tot ? tot.distanceKm : distanceKm == null ? null : r2(distanceKm),
      durationSec: tot ? tot.durationSec : durationSec,
      avgPaceSecPerKm: tot ? tot.avgPaceSecPerKm : pace ? Math.round(pace) : null,
      avgHr: tot ? tot.avgHr : num(r.avgHr), elevationM: num(r.elevationM), rpe: clamp(num(r.rpe), 1, 10),
      splits: (Array.isArray(r.splits) ? r.splits : []).map((x) => (typeof x === "string" ? parseDuration(x) : num(x))).filter((x) => x != null),
      parts,
    };
  }
  let type = SESSION_TYPES.includes(i.type) ? i.type : null;
  if (!type) {
    const kinds = [strength.length && "strength", run && "run", conditioning.length && "conditioning"].filter(Boolean);
    type = kinds.length > 1 ? "hybrid" : kinds[0] || "other";
  }
  const status = ["done", "partial", "missed"].includes(i.status) ? i.status : "done";
  const durSec = typeof i.durationMin === "string" ? parseDuration(i.durationMin) : null;
  let durationMin = typeof i.durationMin === "string" ? (durSec == null ? null : durSec / 60) : num(i.durationMin);
  if (durationMin == null && run?.durationSec) durationMin = run.durationSec / 60;
  const title = String(i.title || "").trim() || (
    type === "run" ? `${run.runType[0].toUpperCase()}${run.runType.slice(1)} run${run.distanceKm ? ` ${run.distanceKm} km` : ""}`
    : type === "conditioning" ? `${conditioning[0]?.format || "Conditioning"}`.replace("_", " ")
    : type === "strength" ? strength.slice(0, 2).map((e) => e.name).join(" + ") || "Strength"
    : type === "hybrid" ? "Hybrid session" : status === "missed" ? "Missed session" : "Session");
  const stamp = (now instanceof Date ? now : new Date()).toISOString();
  return {
    id: i.id ?? null,
    date: isIso(i.date) ? i.date : today || todayISO(),
    planId: i.planId ?? null,
    workoutId: i.workoutId ?? null,
    title,
    type,
    status,
    missedReason: status === "done" ? null : MISSED_REASONS.includes(i.missedReason) ? i.missedReason : status === "missed" ? "other" : null,
    durationMin: durationMin == null ? null : Math.round(durationMin),
    readiness: num(i.readiness) == null ? null : clamp(Math.round(num(i.readiness)), 1, 5),
    sessionRpe: clamp(num(i.sessionRpe ?? i.rpe), 1, 10),
    notes: String(i.notes || ""),
    pain: (Array.isArray(i.pain) ? i.pain : []).filter((p) => p && p.area).map((p) => ({
      area: String(p.area), score: clamp(num(p.score) ?? 0, 0, 10), when: ["during", "after", "next_morning"].includes(p.when) ? p.when : "during",
    })),
    strength,
    conditioning,
    run,
    prs: Array.isArray(i.prs) ? i.prs : [],
    coachComment: String(i.coachComment || ""),
    reviewedAt: typeof i.reviewedAt === "string" && i.reviewedAt ? i.reviewedAt : null,
    createdBy: i.createdBy === "manual" ? "manual" : "chat",
    createdAt: i.createdAt || stamp,
    updatedAt: i.updatedAt || i.createdAt || stamp,
  };
}

// ================================================================== editing a logged session (CONTRACT-v4, Agent G)
/**
 * Clean a logged metcon's per-movement list (Session.conditioning[].items, CONTRACT-v4):
 * `{ exerciseId, name, reps, calories, distanceM, durationSec, loadKg, notes }` (unused fields null; a DB/KB load is
 * per hand). Names map to catalog ids; entries with neither id nor name are dropped.
 * @param {unknown} list
 * @returns {{ exerciseId: string|null, name: string, reps: number|null, calories: number|null, distanceM: number|null, durationSec: number|null, loadKg: number|null, notes: string }[]}
 */
export function normalizeCondItems(list) {
  return (Array.isArray(list) ? list : []).filter((x) => x && typeof x === "object").map((it) => {
    const ex = getExercise(it.exerciseId) || (it.name ? findExercise(String(it.name)) : null) || (typeof it.exerciseId === "string" && it.exerciseId ? findExercise(it.exerciseId) : null);
    return {
      exerciseId: ex?.id ?? (it.exerciseId || null),
      name: String(it.name || ex?.name || it.exerciseId || ""),
      reps: num(it.reps), calories: num(it.calories), distanceM: num(it.distanceM), durationSec: normDurationSec(it.durationSec),
      loadKg: num(it.loadKg ?? it.kg), notes: String(it.notes || ""),
      ...(it.scheme ? { scheme: String(it.scheme).slice(0, 40) } : {}),
    };
  }).filter((it) => it.exerciseId || it.name);
}

const FORMAT_WORDS = [
  [/\bamrap\b|as many rounds/i, "AMRAP"], [/\bemom\b|every minute/i, "EMOM"], [/\btabata\b/i, "TABATA"], [/\bchipper\b/i, "CHIPPER"],
  [/\brounds? for time\b|\brft\b/i, "RFT"], [/\bfor time\b/i, "FOR_TIME"], [/\bintervals?\b/i, "INTERVALS"],
];
/**
 * The conditioning format a text names ("16 min AMRAP: …" → "AMRAP", "Handstand + power EMOM" → "EMOM"), the first
 * match in the order AMRAP, EMOM, TABATA, CHIPPER, RFT, FOR_TIME, INTERVALS; null when none. Used for sessions whose
 * `format` is missing (shown from the description) and to rename a title that names the old format.
 * @param {unknown} text
 * @returns {string|null}
 */
export function inferCondFormat(text) {
  const t = String(text ?? "");
  return FORMAT_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
}

/** A metcon description with a new shape ("12 min EMOM: 3 Hang power clean…" → "16 min AMRAP: 3 Hang power clean…"). */
function reshapeDescription(desc, { format, minutes, timeCapMin, items }) {
  const d = String(desc || "").trim();
  const colon = d.indexOf(":");
  const head = colon >= 0 ? d.slice(0, colon) : d;
  const isShape = head.length > 0 && head.length <= 60 && (Boolean(inferCondFormat(head)) || /^\s*\d+\s*-?\s*min\b/i.test(head));
  const old = isShape ? head : "";
  const shape = condShape({
    format,
    minutes: num(minutes) ?? num(/(\d+)\s*-?\s*min/i.exec(old.replace(/cap\s*\d+\s*min/i, ""))?.[1]),
    timeCapMin: num(timeCapMin) ?? num(/cap\s*(\d+)/i.exec(old)?.[1]),
    rounds: num(/(\d+)\s*rounds/i.exec(old)?.[1]),
  });
  const body = isShape ? (colon >= 0 ? d.slice(colon + 1).trim() : "") : d;
  if (body) return `${shape}: ${body}`;
  return Array.isArray(items) && items.length ? condDescription({ format, minutes: num(minutes), timeCapMin: num(timeCapMin), items }) : shape;
}

/**
 * Apply a partial edit to a logged Session (the update_session tool) with patch semantics: only the fields sent
 * change. Top-level fields replace, except `run` (merged field by field) and `conditioning` (merged into the logged
 * metcons by position: each sent field replaces, `result` merges field by field, `items` replaces that metcon's
 * movements; `[]` removes the metcons). Metcon entries may carry `minutes` / `timeCapMin` (not stored): when the
 * format, minutes or cap change and no new description is sent, the description's shape follows ("12 min EMOM: …" →
 * "16 min AMRAP: …"); when the format is set and no title is sent, a title naming another format is renamed with it
 * ("Handstand + power EMOM" → "Handstand + power AMRAP"). The result is not normalized (run normalizeSession next).
 * @param {object} existing the stored Session
 * @param {object} patch Session-named fields (tool aliases already mapped)
 * @returns {{ session: object, changes: string[] }} the merged session and plain-words notes on derived changes
 */
export function mergeSessionPatch(existing, patch) {
  const base = existing && typeof existing === "object" ? existing : {};
  const p = patch && typeof patch === "object" ? patch : {};
  const out = { ...base };
  const changes = [];
  for (const [k, v] of Object.entries(p)) if (v !== undefined && k !== "run" && k !== "conditioning") out[k] = v;
  if (p.run !== undefined) out.run = p.run && typeof p.run === "object" && base.run && typeof base.run === "object" ? { ...base.run, ...p.run } : p.run ?? null;
  // CONTRACT-v5: a resent strength list keeps each exercise's logged implement unless the patch names one;
  // 2026-12: likewise its aim (targetRir) and its Easy / Fine / Hard tag when the patch leaves them out
  if (Array.isArray(p.strength) && Array.isArray(base.strength)) {
    out.strength = p.strength.map((e) => {
      if (!e || typeof e !== "object") return e;
      const was = base.strength.find((b) => b && e.exerciseId && b.exerciseId === e.exerciseId);
      if (!was) return e;
      const keep = {};
      if (e.implement == null && was.implement) keep.implement = was.implement;
      if (e.targetRir == null && was.targetRir != null) keep.targetRir = was.targetRir;
      if (e.feedback === undefined && was.feedback) keep.feedback = was.feedback;
      return Object.keys(keep).length ? { ...e, ...keep } : e;
    });
  }
  const fmtOf = (f) => { const x = String(f || "").trim().toUpperCase().replace(/[\s-]+/g, "_"); return x || null; };
  let setFormat = null;
  if (p.conditioning !== undefined) {
    const list = Array.isArray(p.conditioning) ? p.conditioning : [];
    const old = Array.isArray(base.conditioning) ? base.conditioning : [];
    const merged = list.length ? old.map((c) => (c && typeof c === "object" ? { ...c } : c)) : [];
    list.forEach((c, i) => {
      if (!c || typeof c !== "object") return;
      const prev = old[i] && typeof old[i] === "object" ? old[i] : {};
      const { result, items, minutes, timeCapMin, ...rest } = c;
      const entry = { ...prev };
      for (const [k, v] of Object.entries(rest)) if (v !== undefined) entry[k] = v;
      entry.result = { ...(prev.result && typeof prev.result === "object" ? prev.result : {}), ...(result && typeof result === "object" ? result : {}) };
      if (items !== undefined) entry.items = items;
      const oldFmt = fmtOf(prev.format) || inferCondFormat(prev.description);
      const newFmt = rest.format !== undefined ? fmtOf(rest.format) : oldFmt;
      if (rest.format !== undefined) {
        entry.format = newFmt;
        if (newFmt !== oldFmt) delete entry.wod; // it was another workout than the planned library one
        if (newFmt && !setFormat) setFormat = newFmt;
      }
      const reshaped = (rest.format !== undefined && newFmt !== oldFmt) || num(minutes) != null || num(timeCapMin) != null;
      if (rest.description === undefined && reshaped) {
        entry.description = reshapeDescription(prev.description, { format: newFmt, minutes, timeCapMin, items: normalizeCondItems(entry.items) });
        changes.push(`metcon ${i + 1} description → "${entry.description.slice(0, 80)}"`);
      }
      const kept = ["rounds", "reps", "timeSec", "calories"].filter((k) => entry.result[k] != null && !(result && k in result));
      if (rest.format !== undefined && newFmt !== oldFmt && kept.length) {
        changes.push(`metcon ${i + 1} result kept (${kept.map((k) => `${k} ${entry.result[k]}`).join(", ")}): send rounds/reps/timeSec if that is not the ${newFmt} score`);
      }
      merged[i] = entry;
    });
    out.conditioning = merged.filter((c) => c && typeof c === "object");
  }
  const title = String(base.title || "");
  const titleFmt = inferCondFormat(title);
  if (p.title === undefined && setFormat && titleFmt && titleFmt !== setFormat) {
    const word = FORMAT_WORDS.find(([, f]) => f === titleFmt)[0];
    const label = setFormat === "AMRAP" || setFormat === "EMOM" ? setFormat : COND_LABEL[setFormat] || setFormat;
    out.title = title.replace(word, label);
    changes.push(`title "${title}" → "${out.title}"`);
  }
  return { session: out, changes };
}

// ================================================================== logging a planned workout
/**
 * True when an exercise needs no external load (pull-up, push-up, dip, plank, split squat, dead bug…): its
 * loadability (catalog.loadingOf, CONTRACT-v5) is "optional" or "none", not "required".
 */
function isBodyweightExercise(ex, implement = null) {
  if (!ex) return false;
  return !needsKg(ex, implement); // CONTRACT-v5: "optional" (BW + vest / DBs), "none" (dead bug) and band moves log without kg
}
/** Per-set rep prefill from a target ("9/9/8", "8", "8-12" → bottom, "AMRAP" → null). */
function repsPerSet(targetReps, prescribed, n) {
  const pick = (x) => parseRange(x)?.lo ?? null;
  const parts = String(targetReps ?? "").split("/").map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1) return Array.from({ length: n }, (_, i) => pick(parts[Math.min(i, parts.length - 1)]));
  const v = pick(parts[0] ?? prescribed) ?? pick(prescribed);
  return Array.from({ length: n }, () => v);
}
/** Whole planned distance of a run block: totalKm, else segments + warm-up / cool-down / jog recoveries at easy pace. */
function plannedRunKm(b, easy) {
  if (num(b?.totalKm) > 0) return num(b.totalKm);
  let km = runBlockKm(b, easy) + (((num(b?.warmupMin) || 0) + (num(b?.cooldownMin) || 0)) * 60) / easy;
  for (const seg of b?.segments || []) {
    if ((seg?.recoveryType ?? "jog") === "jog") km += ((num(seg?.reps) || 1) * (num(seg?.recoverySec) || 0)) / easy;
  }
  return km;
}
const COND_LABEL = { AMRAP: "AMRAP", EMOM: "EMOM", FOR_TIME: "For time", RFT: "Rounds for time", INTERVALS: "Intervals", TABATA: "Tabata", CHIPPER: "Chipper" };
/** The shape part of a conditioning description: "12 min AMRAP", "3 rounds for time (cap 15 min)". */
function condShape(b) {
  const label = COND_LABEL[b.format] || String(b.format || "Conditioning");
  const minutes = num(b.minutes), rounds = num(b.rounds), cap = num(b.timeCapMin), work = num(b.workSec), rest = num(b.restSec);
  let shape = label;
  if (b.format === "AMRAP" || b.format === "EMOM") shape = minutes ? `${minutes} min ${label}` : label;
  else if (b.format === "RFT" || b.format === "FOR_TIME") shape = `${rounds && rounds > 1 ? `${rounds} rounds ` : ""}${b.format === "RFT" ? "for time" : label.toLowerCase()}`;
  else if (work) shape = `${label} ${rounds ? `${rounds} × ` : ""}${work} s on / ${rest || 0} s off`;
  else if (minutes) shape = `${minutes} min ${label}`;
  if (cap) shape += ` (cap ${cap} min)`;
  return shape[0].toUpperCase() + shape.slice(1);
}
/**
 * One-line description of a planned conditioning block: "12 min AMRAP: 10 Wall Ball Shot, 15 cal Row"; a planned
 * item load shows per hand for pairs ("8 Dumbbell Thruster @ 2×17.5 kg"; `loads` = condItemLoads results, for the
 * count). The loads the sheet logs live in conditioning[].items (CONTRACT-v4).
 */
function condDescription(b, loads = null) {
  const shape = condShape(b);
  const items = (b.items || []).map((it, i) => {
    if (!it) return "";
    const name = it.name || getExercise(it.exerciseId)?.name || it.exerciseId || "";
    const amt = condAmountText(it);
    const kg = num(it.loadKg) ? `@ ${kgText(num(it.loadKg), loads?.[i]?.count ?? 1, true)}` : null;
    return [amt, name, kg].filter(Boolean).join(" ");
  }).filter(Boolean);
  const head = b.name ? `${b.name}, ${shape}` : shape;
  return items.length ? `${head}: ${items.join(", ")}` : head;
}

/**
 * Prefilled Session draft for logging a planned Workout (the Plan tab's "Mark as done").
 * Strength items become exercises with `sets` work sets at the nextTarget load (else the planned loadKg) and
 * reps (per set for "9/9/8", the bottom of a range, null for AMRAP), sets with `rir: null` and the plan's aim on the
 * entry (`targetRir`, RIR-free logging 2026-12); time / distance items (carries,
 * holds, sleds) get `reps: null` and `durationSec` / `distanceM` per set instead, and `target.measure`; run blocks become one `run`
 * (summed distance incl. warm-up / cool-down / jog recoveries at easy pace, estimated duration, the main block's
 * runType and target rpe); conditioning blocks become
 * entries with a generated description, an empty result and rpe = targetRpe. Warm-up / cool-down / mobility
 * blocks are not logged. Each strength / run / conditioning entry also carries a `target` object describing the
 * plan (normalizeSession drops it). The result is normalizeSession-ready: id and timestamps are left null.
 * @param {object} workout Workout
 * @param {{ sessions?: object[], today?: string, planId?: string|null, profile?: object }} [opts]
 * @returns {object} Session draft (status "done", createdBy "manual")
 */
export function sessionFromWorkout(workout, { sessions = [], today, planId = null, profile = null, phase = null } = {}) {
  const w = workout && typeof workout === "object" ? workout : {};
  const day = isIso(today) ? today : todayISO();
  const blocks = (Array.isArray(w.blocks) ? w.blocks : []).filter((b) => b && typeof b === "object");
  const easy = num(profile?.experience?.running?.easyPaceSecPerKm) || DEFAULT_PACE;

  const strength = [];
  const targets = workoutTargets(sessions, w, { today: day, profile, phase });
  for (const b of blocks.filter((x) => x.kind === "strength")) {
    for (const it of Array.isArray(b.items) ? b.items : []) {
      if (!it || (!it.exerciseId && !it.name)) continue;
      const ex = getExercise(it.exerciseId) || findExercise(it.name);
      const t = targets.get(it) ?? nextTarget(sessions, it, { today: day, profile, locationId: w.locationId });
      const n = Math.max(1, Math.trunc(num(it.sets) || 1));
      // CONTRACT-v5: a never-loaded exercise (dead bug) gets no kg; the implement is the plan's, else the default
      const implement = ex ? resolveImplement(ex, it.implement) : parseImplement(it.implement);
      const noLoad = loadingOf(ex || it.exerciseId || it.name).load === "none" || implement === "band";
      const loadKg = noLoad ? null : num(t?.loadKg) ?? num(it.loadKg);
      // RIR-free logging (2026-12): the aim rides on the entry (targetRir); the owner logs load × reps, so sets carry no RIR
      const rir = it.targetRir == null || it.targetRir === "" ? null : parseTargetRir(it.targetRir);
      const bodyweight = noLoad || isBodyweightExercise(ex, implement);
      const measure = itemMeasure(it, ex || undefined);
      if (measure === "time" || measure === "distance") {
        // seconds / metres per set (carries, holds, sled work), never reps; the target's amount, else the plan's
        const durationSec = measure === "time" ? num(t?.durationSec) ?? num(it.durationSec) : null;
        const distanceM = measure === "distance" ? num(t?.distanceM) ?? num(it.distanceM) : null;
        strength.push({
          exerciseId: ex?.id ?? it.exerciseId ?? null,
          name: String(it.name || ex?.name || it.exerciseId || ""),
          implement, targetRir: rir,
          sets: Array.from({ length: n }, () => ({ type: "work", loadKg, bodyweight, reps: null, durationSec, distanceM, rir: null })),
          target: { sets: n, reps: "", measure, durationSec, distanceM, targetRir: rir, loadKg, implement, nextReps: null, note: t?.note || "", reason: t?.reason || null, restSec: num(it.restSec), everySec: num(it.everySec), heavy: it.heavy === true },
        });
        continue;
      }
      strength.push({
        exerciseId: ex?.id ?? it.exerciseId ?? null,
        name: String(it.name || ex?.name || it.exerciseId || ""),
        implement, targetRir: rir,
        sets: repsPerSet(t?.reps, it.reps, n).map((reps) => ({ type: "work", loadKg, bodyweight, reps, rir: null })),
        target: { sets: n, reps: String(it.reps ?? ""), targetRir: rir, loadKg, implement, nextReps: t?.reps ?? null, note: t?.note || "", reason: t?.reason || null, restSec: num(it.restSec), everySec: num(it.everySec), heavy: it.heavy === true },
      });
    }
  }

  let run = null;
  const runs = blocks.filter((x) => x.kind === "run");
  if (runs.length) {
    const main = runs.find((b) => !EASY_RUNS.has(b.runType)) || runs[0];
    const km = runs.reduce((a, b) => a + plannedRunKm(b, easy), 0);
    const sec = Math.round(runs.reduce((a, b) => a + runBlockMinutes(b, easy) * 60, 0));
    const segs = Array.isArray(main.segments) ? main.segments : [];
    const rpe = segs.map((x) => num(x?.target?.rpe)).find((x) => x != null) ?? null;
    const pace = segs.map((x) => x?.target?.paceSecPerKm).find((x) => Array.isArray(x) && x.length) ?? null;
    // CONTRACT-v3: prefill the parts (warm-up / segments / strides / cool-down) when the plan has more than one.
    const planned = runs.flatMap((b) => plannedRunParts(b, { easyPaceSecPerKm: easy, profile }));
    const parts = planned.length > 1 ? planned : [];
    const tot = parts.length ? runPartsTotals(parts) : null;
    const dKm = tot?.distanceKm ?? (km > 0 ? r2(km) : null);
    const dSec = tot?.durationSec ?? (sec > 0 ? sec : null);
    run = {
      runType: RUN_TYPES.includes(main.runType) ? main.runType : "easy",
      distanceKm: dKm,
      durationSec: dSec,
      avgPaceSecPerKm: dKm > 0 && dSec > 0 ? Math.round(dSec / dKm) : null,
      avgHr: null, elevationM: null, rpe: clamp(rpe, 1, 10), splits: [], parts,
      target: { distanceKm: dKm, durationSec: dSec, paceSecPerKm: pace, rpe, segments: segs.length, hrZone: segs.map((x) => parseHrZone(x?.target?.hrZone)).find((z) => typeof z === "number") ?? null },
    };
  }

  const conditioning = blocks.filter((x) => x.kind === "conditioning").map((b) => {
    // CONTRACT-v4 (Agent E): per-movement loads (the plan's loadKg, else the owner's load from history, else Rx);
    // each item carries a `target` { rxKg, advKg, count, rxNote, tier } for the live sheet (normalizeSession drops it)
    const its = (Array.isArray(b.items) ? b.items : []).filter(Boolean);
    const loads = its.map((it) => condItemLoads(it, { workout: w, block: b, profile, sessions, today: day }));
    return {
      format: COND_FORMATS.includes(b.format) ? b.format : null,
      ...(b.wod ? { wod: b.wod } : {}),
      description: condDescription({ ...b, items: its }, loads),
      result: { rounds: null, reps: null, timeSec: null, calories: null, completed: true },
      scaled: false,
      rpe: clamp(num(b.targetRpe), 1, 10),
      notes: "",
      items: its.map((it, i) => {
        const ex = getExercise(it.exerciseId);
        const l = loads[i];
        return {
          exerciseId: ex?.id ?? it.exerciseId ?? null, name: String(it.name || ex?.name || it.exerciseId || ""),
          reps: num(it.reps), calories: num(it.calories), distanceM: num(it.distanceM), durationSec: num(it.durationSec),
          loadKg: l.loadKg ?? null, notes: "", ...(it.scheme ? { scheme: String(it.scheme) } : {}),
          target: {
            rxKg: it.rxKg !== undefined ? num(it.rxKg) : l.rxKg, advKg: it.advKg !== undefined ? num(it.advKg) : l.advKg,
            count: l.count, rxNote: it.rxNote || l.rxNote || null, tier: it.tier || l.tier || null,
          },
        };
      }),
      target: { minutes: num(b.minutes), rounds: num(b.rounds), timeCapMin: num(b.timeCapMin), targetRpe: num(b.targetRpe), scaling: textOf(b.scaling), ...(b.goal ? { goal: String(b.goal) } : {}) },
    };
  });

  const kinds = [strength.length && "strength", run && "run", conditioning.length && "conditioning"].filter(Boolean);
  const type = SESSION_TYPES.includes(w.type) ? w.type : kinds.length > 1 ? "hybrid" : kinds[0] || "other";
  const est = num(w.estMinutes) ?? estimateWorkoutMinutes(w, { easyPaceSecPerKm: easy });
  return {
    id: null,
    date: day,
    planId: planId ?? null,
    workoutId: w.id ?? null,
    title: String(w.title || "").trim() || "Planned workout",
    type,
    status: "done",
    missedReason: null,
    durationMin: est > 0 ? Math.round(est) : null,
    readiness: null,
    sessionRpe: null,
    notes: "",
    pain: [],
    strength,
    conditioning,
    run,
    prs: [],
    coachComment: "",
    createdBy: "manual",
    createdAt: null,
    updatedAt: null,
  };
}

// ================================================================== rotation
/**
 * Up-next workout: the first workout (rotation order) not yet done. Only for the agreed plan; a rotation
 * belonging to another plan counts as nothing done.
 * @param {object} plan
 * @param {object} state AppState
 * @returns {object|null} Workout, or null when the plan is not agreed or the week is complete
 */
export function nextWorkout(plan, state) {
  if (!plan || plan.status !== "agreed" || !Array.isArray(plan.workouts)) return null;
  const rot = state?.rotation;
  const done = rot && rot.planId === plan.id && Array.isArray(rot.done) ? rot.done : [];
  return plan.workouts.find((w) => w && !done.includes(w.id)) || null;
}

/**
 * Rotation after completing a workout (no duplicates; resets when the rotation belonged to another plan;
 * unknown workout ids leave it unchanged).
 * @param {object} state AppState
 * @param {object} plan
 * @param {string} workoutId
 * @returns {{ planId: string, done: string[] }}
 */
export function markWorkoutDone(state, plan, workoutId) {
  const rot = state?.rotation;
  const same = rot && rot.planId === plan?.id && Array.isArray(rot.done);
  const done = same ? [...rot.done] : [];
  if ((plan?.workouts || []).some((w) => w?.id === workoutId) && !done.includes(workoutId)) done.push(workoutId);
  return { planId: plan?.id ?? null, done };
}

/**
 * Rotation after taking a workout back out (undo of a log or skip, or a deleted session). The inverse of
 * markWorkoutDone: it removes the id from the CURRENT rotation instead of restoring an old snapshot, so workouts
 * logged in between stay done. A rotation that belongs to another plan is returned unchanged.
 * @param {object} state AppState
 * @param {object} plan
 * @param {string} workoutId
 * @returns {{ planId: string|null, done: string[] }}
 */
export function unmarkWorkoutDone(state, plan, workoutId) {
  const rot = state?.rotation;
  const done = Array.isArray(rot?.done) ? [...rot.done] : [];
  if (!rot || rot.planId !== plan?.id) return { planId: rot?.planId ?? null, done };
  return { planId: rot.planId, done: done.filter((id) => id !== workoutId) };
}

// ================================================================== live (in-progress) workout
/**
 * Step a number field (load, reps, RIR, RPE) by `delta`, clamped to [min, max] and rounded to 2 decimals.
 * An empty value steps from `min` (so "+2.5" on a bodyweight set gives 2.5 kg added load).
 * @param {number|string|null} value
 * @param {number} delta
 * @param {{ min?: number, max?: number }} [opts]
 * @returns {number}
 */
export function stepValue(value, delta, { min = 0, max = Infinity } = {}) {
  const base = num(value) ?? min;
  return Math.min(max, Math.max(min, r2(base + (num(delta) || 0))));
}

/**
 * Progress of a live workout draft: done units over total, where a unit is a strength set, the run, or a
 * conditioning block.
 * @param {object} live { strength: [{ sets: [{ done }] }], run: { done } | null, conditioning: [{ done }] }
 * @returns {{ done: number, total: number, sets: number, setsDone: number }}
 */
export function liveProgress(live) {
  const ex = Array.isArray(live?.strength) ? live.strength : [];
  const sets = ex.reduce((a, e) => a + (Array.isArray(e?.sets) ? e.sets.length : 0), 0);
  const setsDone = ex.reduce((a, e) => a + (Array.isArray(e?.sets) ? e.sets.filter((s) => s?.done).length : 0), 0);
  const blocks = [live?.run, ...(Array.isArray(live?.conditioning) ? live.conditioning : [])].filter((b) => b && typeof b === "object");
  return { done: setsDone + blocks.filter((b) => b.done).length, total: sets + blocks.length, sets, setsDone };
}

/**
 * Session input (normalizeSession shape) from a live workout draft. Only ticked work is logged: done sets (with reps,
 * or durationSec / distanceM for a live exercise whose `measure` is "time" / "distance": then reps is null),
 * and the run / conditioning blocks marked done. Status is "done" when everything was ticked, else "partial".
 * Duration: the explicit `durationMin`, else the elapsed time since `startedAt` (when 5-300 min), else the
 * planned estimate.
 * @param {object} live
 * @param {{ now?: number }} [opts] now in ms (defaults to Date.now())
 * @returns {object}
 */
export function liveSessionInput(live, { now } = {}) {
  const l = live && typeof live === "object" ? live : {};
  const p = liveProgress(l);
  const elapsedMin = num(l.startedAt) != null ? Math.round(((num(now) ?? Date.now()) - num(l.startedAt)) / 60000) : null;
  const durationMin = num(l.durationMin) ?? (elapsedMin != null && elapsedMin >= 5 && elapsedMin <= 300 ? elapsedMin : num(l.plannedMin));
  const strength = (Array.isArray(l.strength) ? l.strength : []).map((e) => ({
    exerciseId: e?.exerciseId ?? null,
    name: String(e?.name || ""),
    implement: e?.implement ?? null, // CONTRACT-v5: the implement picked on the sheet (null = the default)
    targetRir: num(e?.targetRir ?? e?.target?.targetRir), // 2026-12: the coach's aim; the sheet logs no RIR per set
    sets: (Array.isArray(e?.sets) ? e.sets : []).filter((s) => s?.done && (num(s.reps) != null || num(s.durationSec) != null || num(s.distanceM) != null)).map((s) => {
      const loadKg = num(s.loadKg);
      const base = { type: "work", loadKg, bodyweight: loadKg == null || Boolean(s.bodyweight) };
      // time / distance sets (carries, holds, sleds): seconds or metres, reps null
      if (num(s.reps) == null || ["time", "distance"].includes(e?.measure)) {
        return { ...base, reps: null, durationSec: num(s.durationSec), distanceM: num(s.distanceM), rir: num(s.rir) };
      }
      return { ...base, reps: Math.trunc(num(s.reps)), rir: num(s.rir) };
    }),
    feedback: normalizeFeedback(e?.feedback),
  })).filter((e) => e.sets.length);
  const r = l.run && l.run.done ? l.run : null;
  // CONTRACT-v3: a run logged in 2+ parts takes its totals from them.
  const runParts = r && Array.isArray(r.parts) && r.parts.length > 1 ? normalizeRunParts(r.parts) : [];
  const runTot = runParts.length ? runPartsTotals(runParts, { avgHr: num(r.avgHr) }) : null;
  const run = r ? {
    runType: r.runType || "easy",
    distanceKm: runTot ? runTot.distanceKm : num(r.distanceKm),
    durationSec: runTot ? runTot.durationSec : num(r.durationSec),
    avgPaceSecPerKm: runTot ? runTot.avgPaceSecPerKm : num(r.distanceKm) && num(r.durationSec) ? paceSecPerKm(num(r.distanceKm), num(r.durationSec)) : null,
    avgHr: runTot ? runTot.avgHr : num(r.avgHr),
    elevationM: null,
    rpe: num(r.rpe),
    splits: [],
    parts: runParts,
  } : null;
  const conditioning = (Array.isArray(l.conditioning) ? l.conditioning : []).filter((c) => c?.done).map((c) => ({
    format: c.format ?? null,
    description: String(c.description || ""),
    result: {
      rounds: num(c.result?.rounds), reps: num(c.result?.reps), timeSec: num(c.result?.timeSec),
      calories: num(c.result?.calories), completed: c.result?.completed !== false,
    },
    scaled: Boolean(c.scaled),
    rpe: num(c.rpe),
    notes: String(c.notes || ""),
    feedback: normalizeFeedback(c.feedback),
    items: normalizeCondItems(c.items), // CONTRACT-v4: the loads used, from the sheet's per-movement steppers
    ...(c.wod ? { wod: c.wod } : {}),
  }));
  return {
    date: l.date,
    planId: l.planId ?? null,
    workoutId: l.workoutId ?? null,
    title: String(l.title || "").trim() || "Workout",
    type: l.type,
    status: p.total > 0 && p.done >= p.total ? "done" : "partial",
    durationMin: durationMin != null && durationMin > 0 ? durationMin : null,
    readiness: num(l.readiness),
    sessionRpe: num(l.sessionRpe),
    notes: String(l.notes || "").trim(),
    pain: (Array.isArray(l.pain) ? l.pain : []).filter((x) => String(x?.area || "").trim())
      .map((x) => ({ area: String(x.area).trim().toLowerCase(), score: num(x.score) ?? 0, when: x.when || "during" })),
    strength,
    run,
    conditioning,
    createdBy: "manual",
  };
}

// ================================================================== run parts & heart rate (CONTRACT-v3, Agent C)
/** RunPart.kind values (CONTRACT-v3). */
export const RUN_PART_KINDS = Object.freeze(["warmup", "run", "strides", "interval", "recovery", "cooldown", "other"]);
/** Default label per RunPart.kind. */
export const RUN_PART_LABELS = Object.freeze({ warmup: "Warm-up", run: "Run", strides: "Strides", interval: "Intervals", recovery: "Recovery", cooldown: "Cool-down", other: "Other" });
const PART_KIND_SYNONYMS = [
  [/^warm/i, "warmup"], [/^cool/i, "cooldown"], [/^stride/i, "strides"], [/^(interval|rep|repeat|hill|surge|sprint)/i, "interval"],
  [/^(recover|rest|walk|jog|float)/i, "recovery"], [/^(run|easy|main|steady|tempo|threshold|long|continuous)/i, "run"],
];

function partKind(v) {
  const s = String(v ?? "").trim();
  if (RUN_PART_KINDS.includes(s)) return s;
  return PART_KIND_SYNONYMS.find(([re]) => re.test(s))?.[1] ?? (s ? "other" : "run");
}

/**
 * Clean a list of run parts (CONTRACT-v3 RunPart): kind synonyms ("warm-up", "stride", "easy") → RUN_PART_KINDS,
 * default labels, distance from distanceKm / distanceM, duration from seconds or "19:52", pace (given or derived),
 * avgHr. Parts with nothing in them are dropped.
 * @param {unknown} parts
 * @returns {Array<{label: string, kind: string, reps: number|null, distanceKm: number|null, durationSec: number|null,
 *   avgPaceSecPerKm: number|null, avgHr: number|null, notes: string}>}
 */
export function normalizeRunParts(parts) {
  if (!Array.isArray(parts)) return [];
  return parts.filter((p) => p && typeof p === "object").map((p) => {
    const kind = partKind(p.kind ?? p.label);
    const distanceKm = num(p.distanceKm) ?? (num(p.distanceM) != null ? num(p.distanceM) / 1000 : null);
    const durationSec = normDurationSec(p.durationSec ?? p.duration ?? p.time);
    let pace = typeof p.avgPaceSecPerKm === "string" ? parseDuration(p.avgPaceSecPerKm.replace(/\/km$/, "")) : num(p.avgPaceSecPerKm);
    if (pace == null) pace = paceSecPerKm(distanceKm, durationSec);
    const reps = num(p.reps);
    const hr = num(p.avgHr);
    return {
      label: String(p.label || "").trim().slice(0, 40) || RUN_PART_LABELS[kind],
      kind,
      reps: reps != null && reps >= 1 ? Math.round(reps) : null,
      distanceKm: distanceKm != null && distanceKm > 0 ? r2(distanceKm) : null,
      durationSec: durationSec != null && durationSec > 0 ? durationSec : null,
      avgPaceSecPerKm: pace > 0 ? Math.round(pace) : null,
      avgHr: hr != null && hr > 0 ? Math.round(hr) : null,
      notes: String(p.notes || "").trim().slice(0, 200),
    };
  }).filter((p) => p.distanceKm != null || p.durationSec != null || p.reps != null || p.avgHr != null || p.notes);
}

/**
 * Whole-run totals from its parts (CONTRACT-v3): distance and time are the sum of the parts; when a part lacks one
 * (e.g. strides logged without a time) a larger top-level value (the watch total) is kept instead of the partial
 * sum. Pace is derived from the totals. avgHr is the time-weighted mean of the parts with HR and time; when some
 * timed parts have no HR, a given top-level avgHr wins over the partial mean.
 * @param {object[]} parts normalized RunParts
 * @param {{ distanceKm?: number|null, durationSec?: number|null, avgHr?: number|null }} [top] top-level values
 * @returns {{ distanceKm: number|null, durationSec: number|null, avgPaceSecPerKm: number|null, avgHr: number|null }}
 */
export function runPartsTotals(parts, top = {}) {
  const list = Array.isArray(parts) ? parts.filter(Boolean) : [];
  const sum = (key) => {
    const vals = list.map((p) => num(p[key])).filter((v) => v != null && v > 0);
    const s = vals.reduce((a, b) => a + b, 0);
    const topV = num(top?.[key]);
    if (!vals.length) return topV;
    if (vals.length < list.length && topV != null && topV > s) return topV;
    return s;
  };
  const km = sum("distanceKm");
  const sec = sum("durationSec");
  const timed = list.filter((p) => num(p.durationSec) > 0);
  const withHr = timed.filter((p) => num(p.avgHr) > 0);
  let hr = num(top?.avgHr);
  if (withHr.length && (withHr.length === timed.length || hr == null)) {
    hr = withHr.reduce((a, p) => a + num(p.avgHr) * num(p.durationSec), 0) / withHr.reduce((a, p) => a + num(p.durationSec), 0);
  } else if (!timed.length && hr == null) {
    const hrs = list.map((p) => num(p.avgHr)).filter((v) => v > 0);
    if (hrs.length) hr = hrs.reduce((a, b) => a + b, 0) / hrs.length;
  }
  const distanceKm = km > 0 ? r2(km) : null;
  const durationSec = sec > 0 ? Math.round(sec) : null;
  return { distanceKm, durationSec, avgPaceSecPerKm: paceSecPerKm(distanceKm, durationSec), avgHr: hr > 0 ? Math.round(hr) : null };
}

/**
 * Heart-rate zone table (CONTRACT-v3). The model sets target.hrZone (1-5, "R" for strides); the app turns it into
 * bpm. From LTHR: Friel's run zones as % of lactate-threshold HR (Z1 < 85 %, shown from 75 %; Z2 85-89; Z3 90-94;
 * Z4 = Friel 4 + 5a, 95-102, since threshold/tempo sits at LTHR; Z5 = Friel 5b, 103-106). From max HR: the %HRmax
 * column of knowledge/plan.js §4.1 (Z1 55-72, Z2 65-79, Z3 80-87, Z4 88-92, Z5 95-100).
 */
export const HR_ZONE_PCT = Object.freeze({
  lthr: Object.freeze({ 1: [0.75, 0.84], 2: [0.85, 0.89], 3: [0.9, 0.94], 4: [0.95, 1.02], 5: [1.03, 1.06] }),
  maxHr: Object.freeze({ 1: [0.55, 0.72], 2: [0.65, 0.79], 3: [0.8, 0.87], 4: [0.88, 0.92], 5: [0.95, 1.0] }),
});
/** Plausible bpm bounds for the profile HR fields; values outside are ignored. */
export const HR_BOUNDS = Object.freeze({ maxHr: Object.freeze([120, 230]), lthr: Object.freeze([100, 215]), restingHr: Object.freeze([30, 110]) });
const BETA_BLOCKER = /beta[\s-]?block/i;

/**
 * Parse a plan hrZone: 1-5 (numbers, "2", "Z2", "zone 2"; 5a/5b/5c → 5) or "R" (strides, sprints).
 * @param {unknown} z
 * @returns {1|2|3|4|5|"R"|null}
 */
export function parseHrZone(z) {
  if (z == null || z === "") return null;
  if (typeof z === "number") return Number.isInteger(z) && z >= 1 && z <= 5 ? z : null;
  const s = String(z).trim().toLowerCase().replace(/^(zone|z)\s*/, "");
  if (s === "r" || s === "rep" || s === "repetition") return "R";
  const m = /^([1-5])[abc]?$/.exec(s);
  return m ? Number(m[1]) : null;
}

/**
 * The owner's heart-rate basis from profile.experience.running: LTHR wins over max HR (values outside HR_BOUNDS
 * are ignored). None when the screening notes or medications mention beta-blockers (RPE only).
 * @param {object} profile
 * @returns {{ basis: "lthr"|"maxHr", bpm: number } | null}
 */
export function hrBasis(profile) {
  const run = profile?.experience?.running;
  const scr = profile?.screening;
  if (BETA_BLOCKER.test(`${scr?.notes ?? ""} ${typeof scr?.answers?.medications === "string" ? scr.answers.medications : ""}`)) return null;
  const ok = (k) => { const v = num(run?.[k]); return v != null && v >= HR_BOUNDS[k][0] && v <= HR_BOUNDS[k][1] ? Math.round(v) : null; };
  const lthr = ok("lthr");
  if (lthr) return { basis: "lthr", bpm: lthr };
  const max = ok("maxHr");
  return max ? { basis: "maxHr", bpm: max } : null;
}

/**
 * bpm range of a heart-rate zone for this owner (HR_ZONE_PCT): from LTHR when known, else from max HR, else null.
 * "R" (strides) and unknown zones give null: too short for HR, run them by feel.
 * @param {unknown} zone plan hrZone (see parseHrZone)
 * @param {object} profile
 * @returns {{ zone: number, lo: number, hi: number, basis: "lthr"|"maxHr" } | null}
 */
export function hrZoneBpm(zone, profile) {
  const z = parseHrZone(zone);
  const b = hrBasis(profile);
  if (typeof z !== "number" || !b) return null;
  const [plo, phi] = HR_ZONE_PCT[b.basis][z];
  return { zone: z, lo: Math.round(plo * b.bpm), hi: Math.round(phi * b.bpm), basis: b.basis };
}

/** A rep too short for heart rate to settle (strides, sprints: ≤ 400 m, or ≤ 60 s without a distance). */
function shortRep(seg) {
  const d = num(seg?.distanceM), t = num(seg?.durationSec);
  return (d != null && d > 0 && d <= 400) || (!(d > 0) && t != null && t > 0 && t <= 60);
}

/**
 * Heart-rate guidance for one planned run segment: bpm when the zone and the owner's HR basis are known; "by feel"
 * for strides and short reps (zone "R", ≤ 400 m, ≤ 60 s) whatever the zone.
 * @param {object} seg plan run Segment
 * @param {object} profile
 * @returns {{ zone: number|"R"|null, lo: number|null, hi: number|null, basis: string|null, byFeel: boolean, text: string } | null}
 *   text: "HR 128-142 bpm" | "by feel" | "" (a zone but no bpm basis); null when there is no zone and no short rep
 */
export function segmentHr(seg, profile) {
  const zone = parseHrZone(seg?.target?.hrZone);
  if (zone === "R" || shortRep(seg)) return { zone, lo: null, hi: null, basis: null, byFeel: true, text: "by feel" };
  if (zone == null) return null;
  const b = hrZoneBpm(zone, profile);
  return b ? { zone, lo: b.lo, hi: b.hi, basis: b.basis, byFeel: false, text: `HR ${b.lo}-${b.hi} bpm` } : { zone, lo: null, hi: null, basis: null, byFeel: false, text: "" };
}

/**
 * Zone-2 (easy) bpm for a run block's warm-up / cool-down, only when its segments carry zones (no zones = an
 * RPE-only plan, e.g. beta-blockers).
 * @param {object} b plan run Block
 * @param {object} profile
 * @returns {{ zone: number, lo: number, hi: number, basis: string } | null}
 */
export function easyHrBpm(b, profile) {
  const segs = Array.isArray(b?.segments) ? b.segments : [];
  const zoned = segs.some((s) => typeof parseHrZone(s?.target?.hrZone) === "number");
  return zoned ? hrZoneBpm(2, profile) : null;
}

/**
 * HR text for a run block's warm-up / cool-down (zone 2, easy): "HR 121-147 bpm", or "" when not available.
 * @param {object} block plan run Block
 * @param {object} profile
 * @returns {string}
 */
export function easyHrText(block, profile) {
  const b = easyHrBpm(block, profile);
  return b ? `HR ${b.lo}-${b.hi} bpm` : "";
}

/**
 * Whether the plan asks for heart-rate zones somewhere in a run block but the owner has no HR basis yet (the UI
 * then shows "Add your max HR in Settings to see bpm").
 * @param {object} block plan run Block
 * @param {object} profile
 * @returns {boolean}
 */
export function needsHrBasis(block, profile) {
  const segs = Array.isArray(block?.segments) ? block.segments : [];
  return !hrBasis(profile) && segs.some((s) => typeof parseHrZone(s?.target?.hrZone) === "number");
}

function prettyRunType(t) {
  const s = String(t || "run");
  return `${s[0].toUpperCase()}${s.slice(1)}`;
}

/**
 * The parts a planned run block is logged in, prefilled with the plan (CONTRACT-v3): warm-up, one part per
 * segment (a rep segment = one part with its reps, its recoveries included), cool-down. The block's totalKm
 * remainder (easy running the segments don't spell out) becomes an "Easy run" part when the block has only rep
 * segments, else goes to the warm-up / cool-down, else to the last rep part (its recoveries), else to the first
 * part. Durations are estimates (segment time, or distance × target pace, else easy pace). Each part carries a
 * `target` { hrZone, bpm, byFeel, paceSecPerKm, rpe, text } for display (normalizeRunParts drops it).
 * @param {object} block plan run Block
 * @param {{ easyPaceSecPerKm?: number, profile?: object }} [opts]
 * @returns {object[]} RunPart drafts (one part for a plain run)
 */
export function plannedRunParts(block, { easyPaceSecPerKm, profile = null } = {}) {
  const b = block && typeof block === "object" ? block : {};
  const easy = num(easyPaceSecPerKm) || num(profile?.experience?.running?.easyPaceSecPerKm) || DEFAULT_PACE;
  const easyHr = easyHrBpm(b, profile);
  const easyTarget = () => ({
    hrZone: easyHr ? 2 : null, bpm: easyHr ? [easyHr.lo, easyHr.hi] : null, byFeel: false, paceSecPerKm: null, rpe: null,
    text: easyHr ? `easy · HR ${easyHr.lo}-${easyHr.hi} bpm` : "easy",
  });
  const parts = [];
  const timed = (kind, min) => ({ label: RUN_PART_LABELS[kind], kind, reps: null, distanceKm: (min * 60) / easy, durationSec: min * 60, avgHr: null, notes: "", target: easyTarget() });
  if (num(b.warmupMin) > 0) parts.push(timed("warmup", num(b.warmupMin)));
  const segs = (Array.isArray(b.segments) ? b.segments : []).filter((s) => s && typeof s === "object" && (num(s.distanceM) > 0 || num(s.durationSec) > 0));
  const segParts = segs.map((s) => {
    const n = Math.max(1, Math.round(num(s.reps) || 1));
    const pace = paceMid(s) || easy;
    const dist = (num(s.distanceM) || 0) / 1000;
    const dur = num(s.durationSec) || dist * pace;
    const rec = num(s.recoverySec) || 0;
    const jog = (s.recoveryType ?? "jog") === "jog" ? (n * rec) / easy : 0;
    const hr = segmentHr(s, profile);
    const kind = n > 1 ? (b.runType === "strides" || hr?.byFeel ? "strides" : "interval") : "run";
    const label = kind !== "run" ? RUN_PART_LABELS[kind]
      : b.runType === "long" ? "Long run" : b.runType === "recovery" ? "Recovery run" : EASY_RUNS.has(b.runType) || !b.runType ? "Easy run" : prettyRunType(b.runType);
    const t = s.target || {};
    const pacePair = Array.isArray(t.paceSecPerKm) && t.paceSecPerKm.length ? t.paceSecPerKm.map(num).filter(Boolean) : null;
    const amount = num(s.distanceM) ? (n > 1 || num(s.distanceM) < 1000 ? `${num(s.distanceM)} m` : `${r2(dist)} km`) : formatDuration(num(s.durationSec));
    const text = [
      `${n > 1 ? `${n} × ` : ""}${amount}`,
      pacePair?.length ? `${pacePair.map((x) => formatPace(x).replace("/km", "")).join("-")}/km` : null,
      typeof hr?.zone === "number" ? `Z${hr.zone}` : null,
      hr?.text || null,
      num(t.rpe) ? `RPE ${num(t.rpe)}` : null,
    ].filter(Boolean).join(" · ");
    return {
      label, kind, reps: n > 1 ? n : null,
      distanceKm: n * (dist || dur / pace) + jog,
      durationSec: n * (dur + rec),
      avgHr: null, notes: "",
      target: { hrZone: hr?.zone ?? null, bpm: hr?.lo != null ? [hr.lo, hr.hi] : null, byFeel: Boolean(hr?.byFeel), paceSecPerKm: pacePair?.length ? pacePair : null, rpe: num(t.rpe), text },
    };
  });
  parts.push(...segParts);
  if (num(b.cooldownMin) > 0) parts.push(timed("cooldown", num(b.cooldownMin)));
  const total = num(b.totalKm);
  const have = parts.reduce((a, p) => a + p.distanceKm, 0);
  const rest = total > 0 ? total - have : 0;
  if (!parts.length && total > 0) {
    parts.push({ label: b.runType === "long" ? "Long run" : RUN_PART_LABELS.run, kind: "run", reps: null, distanceKm: total, durationSec: total * easy, avgHr: null, notes: "", target: easyTarget() });
  } else if (rest > 0.05) {
    const sec = rest * easy;
    const easyParts = parts.filter((p) => p.kind === "warmup" || p.kind === "cooldown");
    if (segParts.length && segParts.every((p) => p.reps)) {
      const at = parts.findIndex((p) => p.reps);
      parts.splice(at, 0, { label: "Easy run", kind: "run", reps: null, distanceKm: rest, durationSec: sec, avgHr: null, notes: "", target: easyTarget() });
    } else if (easyParts.length) {
      const w = easyParts.reduce((a, p) => a + p.durationSec, 0);
      for (const p of easyParts) { p.distanceKm += (rest * p.durationSec) / w; p.durationSec += (sec * p.durationSec) / w; }
    } else {
      const p = [...segParts].reverse().find((x) => x.reps) || parts[0];
      p.distanceKm += rest;
      p.durationSec += sec;
    }
  }
  return parts.map((p) => ({ ...p, distanceKm: p.distanceKm > 0 ? r2(p.distanceKm) : null, durationSec: p.durationSec > 0 ? Math.round(p.durationSec) : null }));
}
