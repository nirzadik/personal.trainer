// Measures (2026-12): carries / holds are counted in seconds, sleds / crawls in metres, never as reps.
import test from "node:test";
import assert from "node:assert/strict";

import * as core from "../src/core.js";
import * as catalog from "../src/catalog.js";
import { expandPlan, PLAN_EXAMPLE_FULL } from "../src/prompts/plan.js";
import { fmtSets, formatSessionCompact } from "../src/prompts/util.js";
import { formatStrengthItem } from "../src/prompts/context.js";
import { applySwap, swapMeasureFields } from "../src/swap.js";
import { sameSessionContent } from "../src/brain.js";

const TODAY = "2026-12-05";
const S = (date, entries, extra = {}) => core.normalizeSession({ id: `s-${date}-${Math.random().toString(36).slice(2, 6)}`, date, strength: entries, ...extra }, { today: TODAY });
const clone = (x) => JSON.parse(JSON.stringify(x));

// ------------------------------------------------------------------ catalog
test("catalog: carries and holds are time, sleds and crawls distance, lifts reps", () => {
  for (const id of ["farmer_carry", "suitcase_carry", "front_rack_carry", "overhead_carry", "sandbag_carry", "medicine_ball_carry", "plank", "side_plank", "dead_hang", "l_sit", "wall_sit", "hollow_hold", "superman_hold", "hill_sprint"]) {
    assert.equal(catalog.measureOf(id), "time", id);
  }
  for (const id of ["sled_push", "sled_drag", "bear_crawl", "handstand_walk", "rower", "run"]) assert.equal(catalog.measureOf(id), "distance", id);
  for (const id of ["back_squat", "bench_press", "pull_up", "box_jump", "wall_ball", "burpee"]) assert.equal(catalog.measureOf(id), "reps", id);
  assert.equal(catalog.measureOf("row_cal"), "calories");
  assert.equal(catalog.measureOf("no_such_exercise"), "reps");
  assert.deepEqual([...catalog.MEASURES].sort(), ["calories", "distance", "reps", "time"]);
});

test("catalog: every exercise has a known measure", () => {
  for (const ex of catalog.EXERCISES) assert.ok(catalog.MEASURES.includes(catalog.measureOf(ex.id)), ex.id);
});

test("catalog: itemMeasure honours whichever amount a plan item carries", () => {
  assert.equal(catalog.itemMeasure({ exerciseId: "farmer_carry", durationSec: 40 }), "time");
  assert.equal(catalog.itemMeasure({ exerciseId: "farmer_carry", distanceM: 30 }), "distance");
  assert.equal(catalog.itemMeasure({ exerciseId: "rower", durationSec: 300 }), "time");
  assert.equal(catalog.itemMeasure({ exerciseId: "sled_push", distanceM: 20 }), "distance");
  assert.equal(catalog.itemMeasure({ exerciseId: "bench_press", reps: "8-12" }), "reps");
  assert.equal(catalog.itemMeasure({ exerciseId: "bench_press", durationSec: 30 }), "time");
});

test("catalog: parseAmount / formatAmount / itemAmount", () => {
  assert.deepEqual(catalog.parseAmount("40s", "time"), { measure: "time", value: 40, hi: null });
  assert.deepEqual(catalog.parseAmount("30-45", "time"), { measure: "time", value: 30, hi: 45 });
  assert.deepEqual(catalog.parseAmount("1 min", "time"), { measure: "time", value: 60, hi: null });
  assert.deepEqual(catalog.parseAmount("20 m", "distance"), { measure: "distance", value: 20, hi: null });
  assert.equal(catalog.parseAmount("1", "time"), null, "an old reps: 1 on a carry is not 1 second");
  assert.equal(catalog.parseAmount("12", "reps"), null);

  assert.deepEqual(
    [[40, "time"], [90, "time"], [120, "time"], [20, "distance"], [1200, "distance"], [12, "calories"], [null, "time"]].map(([v, m]) => catalog.formatAmount(v, m)),
    ["40 s", "1:30 min", "2 min", "20 m", "1.2 km", "12 cal", "—"],
  );

  assert.deepEqual(catalog.itemAmount({ exerciseId: "farmer_carry", durationSec: 40 }), { measure: "time", value: 40, text: "40 s" });
  assert.deepEqual(catalog.itemAmount({ exerciseId: "sled_push", distanceM: 20 }), { measure: "distance", value: 20, text: "20 m" });
  assert.deepEqual(catalog.itemAmount({ exerciseId: "bench_press", reps: "8-12" }), { measure: "reps", value: "8-12", text: "8-12" });
  assert.deepEqual(catalog.itemAmount({ exerciseId: "farmer_carry", reps: "1" }), { measure: "time", value: null, text: "—" }, "old data shows a dash");
});

test("catalog: usesExternalLoad (free weights, machines, sleds) vs bodyweight", () => {
  const u = (id) => catalog.usesExternalLoad(catalog.getExercise(id));
  assert.deepEqual([u("farmer_carry"), u("sled_push"), u("back_squat"), u("plank"), u("pull_up")], [true, true, true, false, false]);
});

test("catalog: added entries, aliases and the muscle-up alias move", () => {
  const ids = { handstand_shoulder_tap: "reps", pull_to_stand: "reps", muscle_up_transition: "reps", inchworm: "reps", barbell_walking_lunge: "reps", superman_hold: "time", medicine_ball_carry: "time" };
  for (const [id, m] of Object.entries(ids)) {
    assert.ok(catalog.getExercise(id), id);
    assert.equal(catalog.measureOf(id), m, id);
  }
  const find = (q) => catalog.findExercise(q)?.id ?? null;
  assert.equal(find("press"), "overhead_press");
  assert.equal(find("800-meter run"), "run");
  assert.equal(find("muscle-ups"), "ring_muscle_up");
  assert.equal(find("muscle up"), "ring_muscle_up");
  assert.equal(find("superman"), "superman_hold");
  assert.equal(find("med ball carry"), "medicine_ball_carry");
  assert.equal(find("walking lunge with barbell"), "barbell_walking_lunge");
});

// ------------------------------------------------------------------ logged sets
test("normalizeSession: timed sets keep seconds / metres with reps null; old reps-only sets get no amount", () => {
  const s = S("2026-12-01", [
    { exerciseId: "farmer_carry", sets: ["24x40s", { loadKg: 24, durationSec: 40, rir: 2 }, "22.5x1"] },
    { exerciseId: "sled_push", sets: ["100x20m"] },
    { exerciseId: "plank", sets: [{ durationSec: 45 }] },
  ]);
  const [carry, sled, plank] = s.strength;
  assert.deepEqual(carry.sets.map((x) => [x.loadKg, x.reps, x.durationSec, x.distanceM]), [[24, null, 40, null], [24, null, 40, null], [22.5, null, null, null]]);
  assert.deepEqual(sled.sets.map((x) => [x.loadKg, x.reps, x.distanceM]), [[100, null, 20]]);
  assert.deepEqual([plank.sets[0].reps, plank.sets[0].durationSec, plank.sets[0].loadKg], [null, 45, null]);

  assert.equal(fmtSets(carry.sets, "time"), "24×40s,40s 22.5×?s RIR ?/2/?");
  assert.equal(fmtSets(sled.sets, "distance"), "100×20m");
  const compact = formatSessionCompact(s);
  assert.match(compact, /farmer_carry 2×24kg×40s,40s/); // CONTRACT-v5: a pair of implements reads "2×24kg"
  assert.match(compact, /sled_push 100×20m/);
  assert.match(compact, /plank BW×45s/);
});

test("sessionFromWorkout prefills seconds from the plan; liveSessionInput logs them", () => {
  const w = clone(PLAN_EXAMPLE_FULL.workouts[0]);
  const sess = core.sessionFromWorkout(w, { sessions: [], today: TODAY });
  const carry = sess.strength.find((e) => e.exerciseId === "farmer_carry");
  assert.ok(carry.sets.every((x) => x.reps === null && x.durationSec === 40));
  assert.equal(carry.target.measure, "time");
  assert.equal(carry.target.durationSec, 40);
  assert.equal(carry.target.reason, "no_history");

  const live = { strength: [
    { exerciseId: "farmer_carry", name: "Farmer Carry", measure: "time", sets: [{ done: true, loadKg: 24, reps: null, durationSec: 45 }, { done: false, loadKg: 24, durationSec: 40 }] },
    { exerciseId: "sled_push", name: "Sled Push", measure: "distance", sets: [{ done: true, loadKg: 100, distanceM: 20 }] },
  ] };
  const input = core.liveSessionInput(live, { now: Date.parse("2026-12-05T10:00:00Z") });
  assert.deepEqual(input.strength.map((e) => e.sets.map((x) => [x.loadKg, x.reps, x.durationSec, x.distanceM])), [[[24, null, 45, null]], [[100, null, null, 20]]]);
});

// ------------------------------------------------------------------ progression
test("nextTarget: carries progress time in steps, then load; sleds load only", () => {
  const item = { exerciseId: "farmer_carry", sets: 3, reps: null, durationSec: 40, loadKg: 24, targetRir: 2, incrementKg: 2, progression: "double" };
  const at = (sets, extra) => [S("2026-12-01", [{ exerciseId: "farmer_carry", sets, ...extra }])];

  const add = core.nextTarget(at(["24x40s", "24x40s", "24x40s"]), item, { today: TODAY });
  assert.deepEqual([add.reason, add.loadKg, add.reps, add.durationSec], ["add_time", 24, null, 50]);

  const capped = core.nextTarget(at(["24x60s", "24x60s"]), item, { today: TODAY });
  assert.deepEqual([capped.reason, capped.loadKg, capped.durationSec], ["add_load", 26, 40], "at 1.5 × the prescription: load up, back to 40 s");

  const old = core.nextTarget(at([{ loadKg: 24, reps: 1 }]), item, { today: TODAY });
  assert.deepEqual([old.reason, old.loadKg, old.durationSec], ["repeat", 24, 40]);
  assert.match(old.note, /weren't logged/);

  const layoff = core.nextTarget([S("2026-10-01", [{ exerciseId: "farmer_carry", sets: ["24x40s"] }])], item, { today: TODAY });
  assert.equal(layoff.reason, "layoff");
  assert.ok(layoff.loadKg < 24);

  const hard = core.nextTarget(at(["24x45s", "24x40s"], { feedback: "hard" }), item, { today: TODAY });
  assert.deepEqual([hard.reason, hard.durationSec], ["feedback_hold", 40]);

  const sled = core.nextTarget([S("2026-12-01", [{ exerciseId: "sled_push", sets: ["100x20m", "100x20m"] }])], { exerciseId: "sled_push", sets: 3, reps: null, distanceM: 20, loadKg: 100, progression: "double" }, { today: TODAY });
  assert.deepEqual([sled.reason, sled.loadKg, sled.distanceM, sled.durationSec], ["add_load", 102.5, 20, null]);

  const plank = core.nextTarget([S("2026-12-01", [{ exerciseId: "plank", sets: [{ durationSec: 45 }, { durationSec: 45 }] }])], { exerciseId: "plank", sets: 3, reps: null, durationSec: 45, progression: "double" }, { today: TODAY });
  assert.deepEqual([plank.reason, plank.loadKg, plank.durationSec], ["add_time", null, 55]);

  const fresh = core.nextTarget([], item, { today: TODAY });
  assert.deepEqual([fresh.reason, fresh.durationSec, fresh.reps], ["no_history", 40, null]);
});

test("stats and PRs: no e1RM for timed exercises; time-at-load PRs; still hard sets", () => {
  const prior = S("2026-12-01", [{ exerciseId: "farmer_carry", sets: ["24x40s", "24x40s", "24x40s"] }]);
  const legacy = S("2026-11-28", [{ exerciseId: "farmer_carry", sets: [{ loadKg: 24, reps: 1 }] }]);
  const st = core.exerciseStats([legacy, prior], "farmer_carry");
  assert.equal(st.bestE1rm, null);
  assert.ok(st.trend.every((t) => t.e1rm === null));

  const prs = core.detectPrs(S("2026-12-04", [{ exerciseId: "farmer_carry", sets: ["24x50s"] }]), [prior]);
  assert.deepEqual(prs, [{ exerciseId: "farmer_carry", kind: "time_at_load", value: 50, previous: 40, loadKg: 24 }]);
  assert.ok(!prs.some((p) => p.kind === "e1rm"));

  const sets = core.weeklySetsPerMuscle([prior], { from: "2026-11-29", to: "2026-12-05" });
  assert.equal(sets.forearms, 3);
});

// ------------------------------------------------------------------ plans
test("validatePlan: a timed item needs seconds / metres; reps on it is a MEASURE warning", () => {
  const base = { ...clone(PLAN_EXAMPLE_FULL), weekStart: "2026-12-06" };
  const idx = base.workouts[0].blocks[1].items.findIndex((i) => i.exerciseId === "farmer_carry");
  assert.ok(idx >= 0);

  const ok = core.validatePlan(base, { today: TODAY });
  assert.ok(!ok.errors.some((e) => /durationSec/.test(e.path || "")));
  assert.ok(!ok.warnings.some((w) => w.code === "MEASURE"));

  const missing = clone(base);
  missing.workouts[0].blocks[1].items[idx].durationSec = null;
  const v1 = core.validatePlan(missing, { today: TODAY });
  assert.ok(v1.errors.some((e) => e.code === "SCHEMA" && /durationSec$/.test(e.path) && /seconds/.test(e.message)));

  const withReps = clone(base);
  withReps.workouts[0].blocks[1].items[idx].reps = "10";
  const v2 = core.validatePlan(withReps, { today: TODAY });
  assert.ok(v2.warnings.some((w) => w.code === "MEASURE" && /reps$/.test(w.path)));
});

test("expandPlan: units on reps become seconds / metres; reps null for timed items", () => {
  const raw = { workouts: [{ blocks: [{ kind: "strength", items: [
    { exerciseId: "farmer_carry", sets: 3, reps: "40s" },
    { exerciseId: "plank", sets: 3, reps: "30-45" },
    { exerciseId: "suitcase_carry", sets: 3, reps: "1" },
    { exerciseId: "sled_push", sets: 4, reps: "20 m" },
    { exerciseId: "bench_press", sets: 3, reps: 8 },
  ] }] }] };
  const items = expandPlan(raw).workouts[0].blocks[0].items;
  assert.deepEqual(items.map((i) => [i.exerciseId, i.reps, i.durationSec, i.distanceM]), [
    ["farmer_carry", null, 40, null],
    ["plank", null, 30, null],
    ["suitcase_carry", null, null, null],
    ["sled_push", null, null, 20],
    ["bench_press", "8", null, null],
  ]);
});

test("prompt text: a timed plan item reads as seconds with its target", () => {
  const line = formatStrengthItem({ exerciseId: "farmer_carry", name: "Farmer Carry", sets: 3, reps: null, durationSec: 40, loadKg: 24, targetRir: 2, target: { loadKg: 24, durationSec: 50 } });
  assert.match(line, /3×40s/);
  assert.match(line, /24 kg × 50s/);
  assert.doesNotMatch(line, /×null|reps/);
});

test("swaps carry the right amount field across measures", () => {
  assert.deepEqual(swapMeasureFields({ exerciseId: "farmer_carry", reps: null, durationSec: 40 }, "bench_press", catalog), { reps: "8-12", durationSec: null, distanceM: null });
  assert.deepEqual(swapMeasureFields({ exerciseId: "bench_press", reps: "8-12" }, "farmer_carry", catalog), { reps: null, durationSec: 30, distanceM: null });
  assert.deepEqual(swapMeasureFields({ exerciseId: "bench_press", reps: "8-12" }, "sled_push", catalog), { reps: null, distanceM: 20, durationSec: null });
  assert.deepEqual(swapMeasureFields({ exerciseId: "farmer_carry", durationSec: 40 }, "suitcase_carry", catalog), {});

  const plan = clone(PLAN_EXAMPLE_FULL);
  const idx = plan.workouts[0].blocks[1].items.findIndex((i) => i.exerciseId === "farmer_carry");
  const swapped = applySwap(plan, plan.workouts[0].id, idx, "dumbbell_bench_press", { catalog }).workouts[0].blocks[1].items[idx];
  assert.deepEqual([swapped.exerciseId, swapped.reps, swapped.durationSec, swapped.swappedFrom], ["dumbbell_bench_press", "8-12", null, "farmer_carry"]);
});

test("sameSessionContent tells sessions apart by seconds", () => {
  const a = { date: "2026-12-01", strength: [{ exerciseId: "plank", sets: [{ reps: null, durationSec: 40 }] }] };
  const b = { date: "2026-12-01", strength: [{ exerciseId: "plank", sets: [{ reps: null, durationSec: 50 }] }] };
  assert.equal(sameSessionContent(a, a), true);
  assert.equal(sameSessionContent(a, b), false);
});
