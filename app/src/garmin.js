// Garmin entry guide (CONTRACT-v3, Agent C). Pure: turns a planned run block (or the run blocks of a run / hybrid
// workout) into the steps the owner types into the Garmin Connect app's workout builder by hand. Generated in code
// from the plan, never by the model.
//
// Garmin Connect app names (checked 2026-12, see the Agent C report): More → Training & Planning → Workouts →
// Create a Workout → Running; step types Warm Up / Run / Recover / Rest / Cool Down, plus Repeat (a group of steps,
// up to 99 times); duration Time / Distance / Lap Button Press; intensity target No Target / Pace / Heart Rate
// (a zone, or a custom bpm range); Save, then Send to Device and sync the watch.

import { segmentHr, easyHrBpm, plannedRunParts, formatPace, formatDuration } from "./core.js";

/** Menu path in the Garmin Connect phone app. */
export const GARMIN_PATH = Object.freeze(["More", "Training & Planning", "Workouts", "Create a Workout", "Running"]);
/** What to do after the steps are in. */
export const GARMIN_FINISH = "Save the workout (name it), then open it and tap Send to Device; it lands on the watch at the next sync (Training → Workouts).";
/** Watches show about the first 15 characters of a workout name (Garmin support). */
export const GARMIN_NAME_CHARS = 15;

const num = (x) => (typeof x === "number" ? (Number.isFinite(x) ? x : null) : x == null || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);
const r2 = (x) => Math.round(x * 100) / 100;

/**
 * @typedef {{ type: "time"|"distance"|"lap", sec?: number, km?: number, text: string }} GarminDuration
 * @typedef {{ type: "hr"|"pace"|"none", lo?: number, hi?: number, text: string }} GarminTarget
 * @typedef {{ kind: "step", type: "Warm Up"|"Run"|"Recover"|"Rest"|"Cool Down", duration: GarminDuration, target: GarminTarget, note: string }} GarminStep
 * @typedef {{ kind: "repeat", times: number, steps: GarminStep[] }} GarminRepeat
 */

const lap = () => ({ type: "lap", text: "Lap Button Press" });
const timeDur = (sec) => ({ type: "time", sec: Math.round(sec), text: `Time ${formatDuration(Math.round(sec))}` });
const distDur = (km) => ({ type: "distance", km: r2(km), text: km < 1 ? `Distance ${Math.round(km * 1000)} m` : `Distance ${r2(km).toFixed(2)} km` });
const noTarget = () => ({ type: "none", text: "No Target" });
const hrTarget = (lo, hi) => ({ type: "hr", lo, hi, text: `Heart Rate (Custom) ${lo}-${hi} bpm` });
const paceTarget = (pair) => {
  const [a, b] = [Math.min(...pair), Math.max(...pair)];
  return { type: "pace", lo: a, hi: b, text: `Pace ${formatPace(a).replace("/km", "")}-${formatPace(b).replace("/km", "")} /km` };
};

/** Target for a segment: custom HR range when known, else the pace range, else none (strides: always none). */
function segTarget(seg, profile) {
  const hr = segmentHr(seg, profile);
  if (hr?.byFeel) return { target: noTarget(), hr };
  if (hr?.lo != null) return { target: hrTarget(hr.lo, hr.hi), hr };
  const p = Array.isArray(seg?.target?.paceSecPerKm) ? seg.target.paceSecPerKm.map(num).filter((x) => x > 0) : [];
  return { target: p.length ? paceTarget(p.length === 1 ? [p[0], p[0]] : p) : noTarget(), hr };
}

function segNote(seg, hr, block) {
  const t = seg?.target || {};
  const p = Array.isArray(t.paceSecPerKm) ? t.paceSecPerKm.map(num).filter((x) => x > 0) : [];
  const bits = [];
  if (hr?.byFeel) bits.push(block?.runType === "strides" || (num(seg?.reps) || 1) > 1 ? "relaxed fast, by feel" : "by feel");
  else if (typeof hr?.zone === "number") bits.push(`zone ${hr.zone}`);
  if (hr?.lo != null && p.length) bits.push(`pace guide ${p.map((x) => formatPace(x).replace("/km", "")).join("-")}/km`);
  if (num(t.rpe)) bits.push(`RPE ${num(t.rpe)}`);
  return bits.join(", ");
}

function segDuration(seg) {
  const d = num(seg?.distanceM);
  return d > 0 ? distDur(d / 1000) : timeDur(num(seg?.durationSec) || 0);
}

function recoverStep(seg) {
  const sec = num(seg?.recoverySec);
  const how = seg?.recoveryType || null;
  if (!(sec > 0) && !how) return null;
  const type = how === "stand" ? "Rest" : "Recover";
  const note = how === "walk" ? (sec > 0 ? "walk" : "walk back to the start") : how === "stand" ? "stand" : "easy jog";
  return { kind: "step", type, duration: sec > 0 ? timeDur(sec) : lap(), target: noTarget(), note };
}

/**
 * Garmin Connect workout-builder steps for one planned run block: Warm Up (time), a Run step per continuous
 * segment, a Repeat N times [Run, Recover] per rep segment (strides: No Target, "by feel"; recovery without a time:
 * Lap Button Press), the block's unspelled easy km as a Run step before the first Repeat, Cool Down (time).
 * Targets: Heart Rate custom bpm (core.segmentHr) when the owner's max HR / LTHR is known, else Pace, else No Target.
 * @param {object} block plan run Block
 * @param {{ profile?: object, easyPaceSecPerKm?: number }} [opts]
 * @returns {Array<GarminStep|GarminRepeat>}
 */
export function garminRunSteps(block, { profile = null, easyPaceSecPerKm } = {}) {
  const b = block && typeof block === "object" ? block : {};
  const easy = easyHrBpm(b, profile);
  const easyTarget = () => (easy ? hrTarget(easy.lo, easy.hi) : noTarget());
  const steps = [];
  if (num(b.warmupMin) > 0) steps.push({ kind: "step", type: "Warm Up", duration: timeDur(num(b.warmupMin) * 60), target: easyTarget(), note: "easy" });
  const segs = (Array.isArray(b.segments) ? b.segments : []).filter((s) => s && (num(s.distanceM) > 0 || num(s.durationSec) > 0));
  const reps = segs.filter((s) => (num(s.reps) || 1) > 1);
  // easy km the segments don't spell out (e.g. "5 km easy + 4 strides" written as totalKm + one stride segment)
  if (segs.length && reps.length === segs.length) {
    const fill = plannedRunParts(b, { profile, easyPaceSecPerKm }).find((p) => p.kind === "run" && !p.reps);
    if (fill?.distanceKm > 0.05) steps.push({ kind: "step", type: "Run", duration: distDur(fill.distanceKm), target: easyTarget(), note: "easy" });
  }
  if (!segs.length && num(b.totalKm) > 0) steps.push({ kind: "step", type: "Run", duration: distDur(num(b.totalKm)), target: noTarget(), note: b.runType ? `${b.runType}` : "" });
  for (const s of segs) {
    const n = Math.max(1, Math.round(num(s.reps) || 1));
    const { target, hr } = segTarget(s, profile);
    const run = { kind: "step", type: "Run", duration: segDuration(s), target, note: segNote(s, hr, b) };
    if (n === 1) {
      steps.push(run);
      const rec = recoverStep(s);
      if (rec && num(s.recoverySec) > 0) steps.push(rec);
      continue;
    }
    const rec = recoverStep(s) || (b.runType === "strides" || hr?.byFeel ? { kind: "step", type: "Recover", duration: lap(), target: noTarget(), note: "walk or jog back" } : null);
    steps.push({ kind: "repeat", times: n, steps: rec ? [run, rec] : [run] });
  }
  if (num(b.cooldownMin) > 0) steps.push({ kind: "step", type: "Cool Down", duration: timeDur(num(b.cooldownMin) * 60), target: easyTarget(), note: "easy" });
  return steps;
}

/**
 * The Garmin entry guide for a workout: the steps of all its run blocks (a hybrid workout's strength or metcon
 * part is not entered; `skipped` counts those blocks), a suggested name (≤ 15 characters) and the menu path.
 * @param {object} workout plan Workout
 * @param {{ profile?: object, easyPaceSecPerKm?: number }} [opts]
 * @returns {{ name: string, path: string[], steps: Array<GarminStep|GarminRepeat>, skipped: number, finish: string } | null}
 *   null when the workout has no run block
 */
export function garminWorkout(workout, opts = {}) {
  const blocks = Array.isArray(workout?.blocks) ? workout.blocks.filter((x) => x && typeof x === "object") : [];
  const runs = blocks.filter((x) => x.kind === "run");
  if (!runs.length) return null;
  const skipped = blocks.filter((x) => ["strength", "conditioning"].includes(x.kind)).length;
  return {
    name: garminName(workout?.title || "Run"),
    path: [...GARMIN_PATH],
    steps: runs.flatMap((b) => garminRunSteps(b, opts)),
    skipped,
    finish: GARMIN_FINISH,
  };
}

/**
 * A workout name that fits the watch (≤ 15 characters, whole words when possible).
 * @param {string} title
 * @returns {string}
 */
export function garminName(title) {
  let t = String(title || "Run").replace(/\s+/g, " ").trim();
  if (t.length <= GARMIN_NAME_CHARS) return t;
  // "Easy run + strides" → "Easy + strides": drop filler words before cutting
  const short = t.replace(/\b(run|workout|session)\b\s*(?=[+&,]|and\b)/gi, "").replace(/\s+/g, " ").trim();
  if (short.length <= GARMIN_NAME_CHARS) return short;
  t = short;
  const cut = t.slice(0, GARMIN_NAME_CHARS + 1);
  const sp = cut.lastIndexOf(" ");
  return (sp >= 6 ? cut.slice(0, sp) : t.slice(0, GARMIN_NAME_CHARS)).replace(/[\s+&,:·-]+$/, "");
}

/**
 * One line per step, numbered as in the app ("3. Repeat 4 times:", "   a. Run · Distance 100 m · No Target · …").
 * @param {Array<GarminStep|GarminRepeat>} steps
 * @returns {string[]}
 */
export function garminStepLines(steps) {
  const one = (s) => [s.type, s.duration.text, s.target.text, s.note || null].filter(Boolean).join(" · ");
  const out = [];
  (steps || []).forEach((s, i) => {
    if (s.kind === "repeat") {
      out.push(`${i + 1}. Repeat ${s.times} times:`);
      s.steps.forEach((x, k) => out.push(`   ${String.fromCharCode(97 + k)}. ${one(x)}`));
    } else out.push(`${i + 1}. ${one(s)}`);
  });
  return out;
}

/**
 * The whole guide as plain text (for copying): path, name, steps, finish.
 * @param {ReturnType<typeof garminWorkout>} guide
 * @returns {string}
 */
export function garminText(guide) {
  if (!guide) return "";
  return [
    `Garmin Connect app: ${guide.path.join(" → ")}`,
    `Name: ${guide.name}`,
    ...garminStepLines(guide.steps),
    guide.finish,
  ].join("\n");
}
