// RIR and sets per exercise (2026-12, Agent K). Owner questions: "Is it good to keep RIR 3 in each exercise?" and
// "Is 2 sets per exercise enough, or must each exercise get 3-4?" Answered by docs/research/18 and 19 and merged
// in docs/research/20: the RIR aim depends on the exercise category and falls across the block; holds are dosed by
// time; sets are allocated per muscle per week (2-3 per exercise gets most of the gain, heavy lifts 3-5).
// Covers core.RIR_SCHEME / rirAim / rirCategory, the Easy / Hard recalibration (rirInfo), nextTarget's hold on a
// tag-only overshoot, validatePlan's RIR_SCHEME warnings, digest.rirAim, the UI hints and the knowledge texts.

import test from "node:test";
import assert from "node:assert/strict";

import * as core from "../src/core.js";
import * as knowledge from "../src/knowledge/index.js";
import { progressionDigest } from "../src/progress.js";
import { PLAN_EXAMPLE, expandPlan, formatDigest } from "../src/prompts/plan.js";
import { aimText, feelHint } from "../src/ui/quicklog.js";

const TODAY = "2026-12-15";
const set = (loadKg, reps, rir = null) => ({ type: "work", loadKg, bodyweight: false, reps, rir });
function logged(date, exerciseId, sets, { targetRir = 2, feedback = null, id } = {}) {
  return core.normalizeSession({
    id: id ?? `${date}-${exerciseId.slice(0, 6).padEnd(6, "x")}`, date, status: "done", type: "strength",
    strength: [{ exerciseId, targetRir, feedback, sets }],
  }, { today: TODAY });
}

// ---------------------------------------------------------------- the scheme
test("RIR_SCHEME: heavy lifts 3 → 2, other compounds 3 → 1, isolation 2 → 1, power 3; deload 4 (isolation 3)", () => {
  const wk = (week, phase = "build") => core.rirAims({ week, phase });
  assert.deepEqual(wk(1), { main: 3, compound: 3, isolation: 2, power: 3 });
  assert.deepEqual(wk(2), { main: 3, compound: 2, isolation: 2, power: 3 });
  assert.deepEqual(wk(3), { main: 2, compound: 2, isolation: 1, power: 3 });
  assert.deepEqual(wk(4), wk(3));
  assert.deepEqual(wk(5), { main: 2, compound: 1, isolation: 1, power: 3 });
  assert.deepEqual(wk(9), wk(5), "a novice who keeps building stays at the Wk 5+ column");
  assert.deepEqual(wk(7, "deload"), { main: 4, compound: 4, isolation: 3, power: 4 });
  assert.deepEqual(wk(1, "return"), { main: 3, compound: 3, isolation: 3, power: 3 }, "return / calibration: 3 everywhere");
  assert.deepEqual(wk(1, "calibrate"), wk(1, "return"));
  assert.deepEqual(wk(4, "taper"), wk(1), "taper and race weeks: the Wk 1 column");
  assert.deepEqual(wk(3, "test"), wk(3), "a test week is a build week");
  // no single RIR for every category in any build week
  for (const w of [2, 3, 5]) assert.ok(new Set(Object.values(wk(w))).size > 1, `Wk ${w}`);
});

test("rirCategory and the hinge / lunge floor of 2", () => {
  assert.equal(core.rirCategory({ exerciseId: "plank" }), "timed");
  assert.equal(core.rirCategory({ exerciseId: "farmer_carry" }), "timed");
  assert.equal(core.rirCategory({ exerciseId: "power_clean" }), "power");
  assert.equal(core.rirCategory({ exerciseId: "box_jump" }), "power");
  assert.equal(core.rirCategory({ exerciseId: "back_squat", heavy: true }), "main");
  assert.equal(core.rirCategory({ exerciseId: "back_squat" }), "compound");
  assert.equal(core.rirCategory({ exerciseId: "lateral_raise" }), "isolation");
  assert.equal(core.rirCategory({ exerciseId: "cable_crunch" }), "compound", "rep-dosed core sits with the compounds");
  assert.equal(core.rirAim("timed", { week: 3 }), null);
  const wk5 = { week: 5, phase: "build" };
  assert.equal(core.rirAim("compound", wk5), 1);
  assert.equal(core.rirAim("compound", wk5, { pattern: "hinge" }), 2, "RDL never below 2");
  assert.equal(core.rirAim("compound", wk5, { pattern: "lunge" }), 2, "split squats never below 2");
  assert.equal(core.rirAim("main", wk5, { pattern: "hinge" }), 2);
});

// ---------------------------------------------------------------- Easy / Fine / Hard read as RIR bands
test("rirInfo: Hard ≈ 0-1 (min(aim − 1, 1)), Easy ≈ 4+ (max(aim + 2, 4)), Fine = the aim", () => {
  const hard = (aim) => core.effectiveRir({ rir: null }, { targetRir: aim, feedback: "hard" });
  const easy = (aim) => core.effectiveRir({ rir: null }, { targetRir: aim, feedback: "easy" });
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(hard), [0, 0, 1, 1, 1, 1]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(easy), [4, 4, 4, 5, 6, 7]);
  assert.deepEqual([0, 1, 2, 3, 4].map((aim) => core.effectiveRir({ rir: null }, { targetRir: aim, feedback: "fine" })), [0, 1, 2, 3, 4]);
  assert.equal(core.effectiveRir({ rir: 3 }, { targetRir: 3, feedback: "hard" }), 3, "a logged RIR still wins");
  assert.equal(feelHint(3), "Hard = fewer than 2 left · Easy = 5+ left");
  assert.equal(feelHint(2), "Hard = fewer than 2 left · Easy = 4+ left");
  assert.equal(feelHint(1), "Hard = no reps left · Easy = 4+ left");
  assert.equal(feelHint(0), "Hard = a grind or missed reps · Easy = 4+ left");
  assert.equal(aimText(2, "time"), "Aim: end 3-5 s before form breaks", "holds have no RIR");
  assert.equal(aimText(1), "Aim: RIR 1 · 1 rep left in the tank");
});

test("nextTarget: Hard at an aim of 3 holds (one hard never cuts), a logged RIR far below the aim still cuts", () => {
  const top = (opts) => [logged("2026-12-12", "bench_press", [set(80, 5), set(80, 5), set(80, 5)], { targetRir: 3, ...opts })];
  for (const progression of ["double", "linear", "rpe"]) {
    const item = { exerciseId: "bench_press", sets: 3, reps: progression === "double" ? "4-5" : "5", targetRir: 3, progression, incrementKg: 2.5 };
    const t = core.nextTarget(top({ feedback: "hard" }), item, { today: TODAY });
    assert.deepEqual([t.reason, t.loadKg], ["feedback_hold", 80], progression);
    assert.doesNotMatch(t.note, /Effort note/, `${progression}: the tag says it, no duplicate note`);
    assert.ok(t.flags.includes("effort_overshoot"), "still flagged for the digest's hold");
  }
  const rpe = { exerciseId: "bench_press", sets: 3, reps: "5", targetRir: 3, progression: "rpe", incrementKg: 2.5 };
  const loggedZero = [logged("2026-12-12", "bench_press", [set(80, 5, 0), set(80, 5, 0), set(80, 5, 0)], { targetRir: 3, feedback: "hard" })];
  assert.equal(core.nextTarget(loggedZero, rpe, { today: TODAY }).reason, "rpe_reduce");
  const twice = [logged("2026-12-08", "bench_press", [set(80, 5), set(80, 5), set(80, 5)], { targetRir: 3, feedback: "hard", id: "2026-12-08-aaaaaa" }), ...top({ feedback: "hard" })];
  assert.equal(core.nextTarget(twice, rpe, { today: TODAY }).reason, "feedback_reduce", "hard twice still drops 5-10 %");
  const easy = core.nextTarget(top({ feedback: "easy" }), rpe, { today: TODAY });
  assert.equal(easy.reason, "rpe_increase");
});

// ---------------------------------------------------------------- validatePlan: RIR_SCHEME
const items = ["barbell", "plates", "squat_rack", "bench", "dumbbells", "kettlebell", "pullup_bar", "cable_machine", "leg_curl"];
const profile = {
  age: 28, schedule: { daysPerWeek: 2, minutesPerSession: 75 }, screening: { outcome: "cleared" },
  goals: { modalities: { strength: true } }, equipment: { defaultLocationId: "gym", locations: [{ id: "gym", items }] },
};
const S = (exerciseId, sets, reps, targetRir, extra = {}) => ({ exerciseId, sets, reps, targetRir, restSec: extra.heavy ? 210 : 90, alternatives: ["goblet_squat"], ...extra });
function plan(block, a, b) {
  return {
    weekStart: "2026-12-20", ...(block ? { block } : {}),
    workouts: [
      { id: "W1", title: "Full A", type: "strength", locationId: "gym", blocks: [{ kind: "strength", items: a }] },
      { id: "W2", title: "Full B", type: "strength", locationId: "gym", blocks: [{ kind: "strength", items: b }] },
    ],
  };
}
const rirWarnings = (p) => core.validatePlan(p, { profile, sessions: [], today: "2026-12-19" }).warnings.filter((w) => w.code === "RIR_SCHEME");
const flatA = (r) => [S("back_squat", 4, "5", r, { heavy: true }), S("bench_press", 4, "5", r, { heavy: true }), S("barbell_row", 3, "8-10", r), S("lateral_raise", 2, "12-15", r)];
const flatB = (r) => [S("deadlift", 3, "5", r, { heavy: true }), S("overhead_press", 3, "5", r, { heavy: true }), S("lat_pulldown", 3, "8-12", r), S("barbell_curl", 2, "10-12", r)];

test("RIR_SCHEME: 'RIR 3 everywhere' from Wk 2 is flagged once, with this week's aims", () => {
  const w = rirWarnings(plan({ week: 3, phase: "build" }, flatA(3), flatB(3)));
  assert.equal(w.length, 1);
  assert.match(w[0].message, /^Every lift at RIR 3 in Wk 3: .*heavy lifts 2, other compounds 2, isolation 1/);
  assert.deepEqual(rirWarnings(plan({ week: 1, phase: "build" }, flatA(3), flatB(3))), [], "Wk 1: 3 is the aim");
  assert.deepEqual(rirWarnings(plan({ week: 7, phase: "deload" }, flatA(4), flatB(4))), [], "deload: high RIR is the point");
  assert.deepEqual(rirWarnings(plan(null, flatA(3), flatB(3))), [], "no block (older plans): not judged");
});

test("RIR_SCHEME: isolation at RIR ≥ 3 after Wk 1; a plan on the scheme passes", () => {
  const a = [S("back_squat", 4, "5", 2, { heavy: true }), S("bench_press", 4, "5", 2, { heavy: true }), S("barbell_row", 3, "8-10", 2), S("lateral_raise", 2, "12-15", 3)];
  const w = rirWarnings(plan({ week: 2, phase: "build" }, a, flatB(2)));
  assert.equal(w.length, 1);
  assert.match(w[0].message, /Dumbbell Lateral Raise at RIR ≥ 3 in Wk 2: isolation aims 2/);
  assert.equal(w[0].path, "workouts[0].blocks[0].items[3].targetRir");
  const good = plan({ week: 3, phase: "build" },
    [S("back_squat", 4, "5", 2, { heavy: true }), S("bench_press", 4, "5", 2, { heavy: true }), S("barbell_row", 3, "8-10", 2), S("lateral_raise", 3, "12-15", 1)],
    [S("deadlift", 3, "5", 2, { heavy: true }), S("overhead_press", 3, "5", 2, { heavy: true }), S("lat_pulldown", 3, "8-12", 2), S("barbell_curl", 2, "10-12", 1)]);
  assert.deepEqual(rirWarnings(good), []);
});

test("RIR_SCHEME: holds and carries carry no RIR; deadlifts stay ≥ 2 and are never a rep test", () => {
  const hold = [...flatA(2).slice(0, 3), { exerciseId: "plank", sets: 2, durationSec: 30, targetRir: 2, restSec: 60, alternatives: ["dead_bug"] }];
  const w = rirWarnings(plan({ week: 2, phase: "build" }, hold, [S("deadlift", 3, "5", 2, { heavy: true }), S("overhead_press", 3, "5", 2, { heavy: true }), S("lat_pulldown", 3, "8-12", 2)]));
  assert.equal(w.length, 1);
  assert.match(w[0].message, /^Plank: dosed by time or distance, not RIR; drop targetRir \(end 3-5 s before form breaks\)\.$/);
  const noRir = hold.map((it) => (it.exerciseId === "plank" ? { ...it, targetRir: null } : it));
  assert.deepEqual(rirWarnings(plan({ week: 2, phase: "build" }, noRir, flatB(2).slice(0, 3))), []);
  for (const dl of [S("deadlift", 3, "5", 1, { heavy: true }), S("deadlift", 1, "AMRAP", 1, { heavy: true })]) {
    const d = rirWarnings(plan({ week: 5, phase: "build" }, flatA(2).slice(0, 3), [dl, S("overhead_press", 3, "5", 2, { heavy: true })]));
    assert.ok(d.some((x) => /^Deadlift: deadlifts and heavy hinges stay at RIR ≥ 2, never a rep test\.$/.test(x.message)), JSON.stringify(d));
  }
  // warnings, never errors
  const v = core.validatePlan(plan({ week: 3, phase: "build" }, flatA(3), flatB(3)), { profile, sessions: [], today: "2026-12-19" });
  assert.ok(!v.errors.some((e) => e.code === "RIR_SCHEME"));
});

test("the prompt's example plan: the carry has no targetRir and raises no RIR_SCHEME warning", () => {
  const example = expandPlan(JSON.parse(PLAN_EXAMPLE), { defaultLocationId: "gym" });
  const carry = example.workouts.flatMap((w) => w.blocks).flatMap((b) => b.items ?? []).find((it) => it.exerciseId === "farmer_carry");
  assert.ok(carry && carry.targetRir == null);
  const v = core.validatePlan({ ...example, weekStart: "2026-11-08" }, {});
  assert.deepEqual(v.warnings.filter((w) => w.code === "RIR_SCHEME"), []);
});

// ---------------------------------------------------------------- digest.rirAim
test("progressionDigest: rirAim for the week being written (calibration 3; build by block week; deload)", () => {
  const prof = { goals: { modalities: { strength: true } }, schedule: { daysPerWeek: 1, minutesPerSession: 60 }, experience: { level: "intermediate" } };
  assert.deepEqual(progressionDigest({ profile: prof, today: TODAY }).rirAim, { main: 3, compound: 3, isolation: 3, power: 3 });
  const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const plans = (k, last = {}) => Array.from({ length: k }, (_, i) => {
    const ws = addDays("2026-12-13", -7 * (k - 1 - i));
    return { id: ws, status: i === k - 1 ? "agreed" : "archived", weekStart: ws, focus: "Build", notes: [], ...(i === k - 1 ? last : {}),
      workouts: [{ id: "W1", title: "Squat", type: "strength", locationId: "gym", blocks: [{ kind: "strength", items: [
        { exerciseId: "back_squat", sets: 3, reps: "5", targetRir: 2, loadKg: 100, progression: "double", incrementKg: 2.5, alternatives: [] }] }] }] };
  });
  const sessions = [logged("2026-12-14", "back_squat", [set(100, 5), set(100, 5), set(100, 5)], { targetRir: 2 })].map((s) => ({ ...s, planId: "2026-12-13", workoutId: "W1" }));
  const wk3 = progressionDigest({ sessions, plans: plans(2), profile: prof, today: TODAY });
  assert.equal(wk3.block.week, 3);
  assert.deepEqual(wk3.rirAim, { main: 2, compound: 2, isolation: 1, power: 3 });
  const deload = progressionDigest({ sessions, plans: plans(6), profile: prof, today: TODAY });
  assert.equal(deload.block.phase, "deload");
  assert.deepEqual(deload.rirAim, { main: 4, compound: 4, isolation: 3, power: 4 });
  assert.match(deload.adjustments[0].why, /RIR 4/);
  assert.doesNotMatch(JSON.stringify(deload.adjustments), /RIR 3-4/);
  assert.match(formatDigest(wk3), /"rirAim":\{"main":2,"compound":2,"isolation":1,"power":3\}/);
});

// ---------------------------------------------------------------- knowledge texts
test("knowledge: the RIR table, sets per exercise, holds by time and deloads; budgets hold", () => {
  const P = knowledge.PLAN_RULES;
  assert.match(P, /\*\*RIR aim\*\* \(targetRir; this week's in digest\.rirAim\), Wk 1 · 2 · 3-4 · 5\+ · deload: heavy lifts 3 · 3 · 2 · 2 · 4; other compounds 3 · 2 · 2 · 1 · 4; isolation 2 · 2 · 1 · 1 \(last set 0\) · 3/);
  assert.match(P, /Hinges, split squats, lunges ≥2\. Calibration, return, new exercises: 3\. Leg lifts right after a metcon or long run: \+1\./);
  assert.match(P, /\*\*Sets per exercise\*\* \(weekly sets per muscle are what count\): heavy lifts 3-5; other compounds 3 \(2-4\); isolation, core, carries 2-3\./);
  assert.match(P, /Single-leg RDL 2×3 is balance, not hamstring volume/);
  assert.match(P, /none gets a targetRir: they end 3-5 s before form breaks/);
  assert.match(P, /sets −30-50% \(1-2 per exercise is fine\), RIR per §3\.1 \(4, isolation 3\), never a week off/);
  assert.match(P, /"max reps, 1 in reserve" \(never a deadlift\)/);
  assert.match(P, /upper body 10-16/);
  assert.match(P, /RIR_SCHEME \(§3\.1\)/);
  assert.doesNotMatch(P, /most sets 1-3; heavy lifts ~2/, "the old one-line RIR rule is gone");
  assert.doesNotMatch(P, /RIR 3-4/, "deloads now aim at RIR 4 (isolation 3)");
  assert.match(knowledge.CHAT_RULES, /\*\*Sets and RIR questions:\*\* weekly hard sets per muscle matter/);
  assert.doesNotMatch(knowledge.CHAT_RULES, /leave 1-3 reps in reserve/);
  assert.ok(Buffer.byteLength(P) <= 48 * 1024, `PLAN_RULES ${Buffer.byteLength(P)} B`);
  assert.ok(Buffer.byteLength(knowledge.CHAT_RULES) <= 14 * 1024, `CHAT_RULES ${Buffer.byteLength(knowledge.CHAT_RULES)} B`);
  assert.ok(Buffer.byteLength(knowledge.REVIEW_RULES) <= 3000, `REVIEW_RULES ${Buffer.byteLength(knowledge.REVIEW_RULES)} B`);
});
