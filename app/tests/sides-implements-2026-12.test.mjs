// CONTRACT-v5 (Agent I, 2026-12-11): sides ("9 each leg"), implement count ("2×22.5 kg") and loadability (no load
// ever for a dead bug), read from catalog.loadingOf (src/exercise-loading.js, catalog fallback) everywhere.
import test from "node:test";
import assert from "node:assert/strict";

import * as core from "../src/core.js";
import * as cat from "../src/catalog.js";
import { metconMove, condItemCount } from "../src/metcon.js";
import { expandPlan, compactPlan } from "../src/prompts/plan.js";
import { fmtSets, formatSessionCompact } from "../src/prompts/util.js";
import { formatStrengthItem } from "../src/prompts/context.js";
import { CHAT_RULES } from "../src/knowledge/chat.js";
import { PLAN_RULES } from "../src/knowledge/plan.js";

const TODAY = "2026-12-11";
const nameOf = (id) => cat.getExercise(id)?.name ?? null;
const norm = (strength) => core.normalizeSession({ id: "s1", date: "2026-12-10", strength }, { today: TODAY });

// ------------------------------------------------------------------ loadingOf
test("loadingOf: researched data wins; shape is { sides, load, implements, defaultImplement, source }", () => {
  const bss = cat.loadingOf("bulgarian_split_squat");
  assert.deepEqual([bss.sides, bss.load, bss.defaultImplement, bss.source], ["leg", "optional", "dumbbell_pair", "data"]);
  assert.ok(bss.implements.includes("dumbbell_single"));
  const dead = cat.loadingOf("dead_bug");
  assert.deepEqual([dead.sides, dead.load, dead.implements, dead.defaultImplement], ["side", "none", [], null]);
  assert.equal(cat.loadingOf("side_plank").sides, "side");
  assert.equal(cat.loadingOf("suitcase_carry").sides, "side");
  assert.equal(cat.loadingOf("dumbbell_row").sides, "arm");
  assert.equal(cat.loadingOf("dumbbell_row").defaultImplement, "dumbbell_single");
  assert.equal(cat.loadingOf({ id: "dead_bug" }).load, "none", "accepts an exercise object");
  assert.equal(cat.loadingOf({ exerciseId: "dead_bug" }).load, "none", "and an item");
  // intentionally unsided: CrossFit counts every rep / step (the integrator's list)
  for (const id of ["dumbbell_snatch", "kettlebell_snatch", "dumbbell_box_step_over", "jumping_lunge", "mountain_climber", "handstand_shoulder_taps"]) {
    if (cat.getExercise(id)) assert.equal(cat.loadingOf(id).sides, null, id);
  }
  for (const id of ["walk", "incline_walk"]) if (cat.getExercise(id)) assert.equal(cat.loadingOf(id).load, "none", id);
});

test("loadingOf: fixtures through { table }, and a sanitized entry", () => {
  const table = {
    back_squat: { sides: "leg", load: "required", implements: ["barbell", "nonsense"], defaultImplement: "nonsense" },
    push_up: { sides: null, load: "none", implements: ["weight_vest"], defaultImplement: "weight_vest" },
  };
  const sq = cat.loadingOf("back_squat", { table });
  assert.deepEqual([sq.sides, sq.load, sq.implements, sq.defaultImplement, sq.source], ["leg", "required", ["barbell"], "barbell", "data"]);
  const pu = cat.loadingOf("push_up", { table });
  assert.deepEqual([pu.load, pu.implements, pu.defaultImplement], ["none", [], null], "load none never lists implements");
});

test("loadingOf: conservative fallback from catalog fields when the data has no entry", () => {
  const empty = {};
  const bench = cat.loadingOf("bench_press", { table: empty });
  assert.deepEqual([bench.load, bench.defaultImplement, bench.source], ["required", "barbell", "catalog"]);
  const db = cat.loadingOf("dumbbell_bench_press", { table: empty });
  assert.equal(db.defaultImplement, "dumbbell_pair", "dumbbells → a pair unless load-ratios lists one");
  const bss = cat.loadingOf("bulgarian_split_squat", { table: empty });
  assert.deepEqual([bss.sides, bss.load], ["leg", "optional"], "sides from the name, bodyweight leg move optional");
  assert.equal(cat.loadingOf("side_plank", { table: empty }).sides, "side");
  assert.equal(cat.loadingOf("pull_up", { table: empty }).defaultImplement, "dip_belt");
  assert.equal(cat.loadingOf("row_cal", { table: empty }).load, "none", "calorie cardio takes no load");
  const unknown = cat.loadingOf("no_such_move");
  assert.deepEqual([unknown.load, unknown.implements, unknown.source], ["optional", [], "unknown"], "unknown id: optional, no implements");
  assert.equal(cat.loadingOf("Single-arm thing").sides, "arm", "free text: sides from the words");
});

// ------------------------------------------------------------------ small helpers
test("sidesLabel / withSides / implementCount / canLoad / needsKg", () => {
  assert.equal(cat.sidesLabel("bulgarian_split_squat"), "each leg");
  assert.equal(cat.sidesLabel("dumbbell_row"), "each arm");
  assert.equal(cat.sidesLabel("back_squat"), "");
  assert.equal(cat.withSides("9", "bulgarian_split_squat"), "9 each leg");
  assert.equal(cat.withSides("30 s", "side_plank"), "30 s each side");
  assert.equal(cat.withSides("—", "side_plank"), "—");
  assert.equal(cat.implementCount("dumbbell_pair"), 2);
  assert.equal(cat.implementCount("kettlebell_pair"), 2);
  assert.equal(cat.implementCount("dumbbell_single"), 1);
  assert.equal(cat.implementCount(null), 1);
  assert.equal(cat.canLoad("dead_bug"), false);
  assert.equal(cat.canLoad("push_up"), true);
  assert.equal(cat.needsKg("back_squat"), true);
  assert.equal(cat.needsKg("push_up"), false, "optional load logs without kg");
  assert.equal(cat.needsKg("band_pull_apart"), false, "a band has no kg");
  assert.equal(cat.needsKg("dead_bug"), false);
});

test("formatLoad and parseImplement", () => {
  assert.equal(cat.formatLoad(22.5, "dumbbell_pair"), "2×22.5 kg");
  assert.equal(cat.formatLoad(24, "kettlebell_single"), "24 kg");
  assert.equal(cat.formatLoad(100, "barbell"), "100 kg");
  assert.equal(cat.formatLoad(10, "weight_vest"), "+10 kg");
  assert.equal(cat.formatLoad(20, "dip_belt"), "+20 kg");
  assert.equal(cat.formatLoad(null, "dumbbell_pair"), "BW");
  assert.equal(cat.formatLoad(0, "barbell"), "BW");
  assert.equal(cat.formatLoad(15, "band"), "band");
  for (const [txt, id] of [["dumbbell_pair", "dumbbell_pair"], ["2 DBs", "dumbbell_pair"], ["two dumbbells", "dumbbell_pair"], ["1 db", "dumbbell_single"],
    ["single kb", "kettlebell_single"], ["kb pair", "kettlebell_pair"], ["bb", "barbell"], ["vest", "weight_vest"], ["Dip belt", "dip_belt"], ["band", "band"]]) {
    assert.equal(cat.parseImplement(txt), id, txt);
  }
  assert.equal(cat.parseImplement("spoon"), null);
  assert.equal(cat.parseImplement(null), null);
});

test("resolveImplement: allowed implement kept, others fall back to the default, none → null", () => {
  assert.equal(cat.resolveImplement("bulgarian_split_squat", "1 db"), "dumbbell_single");
  assert.equal(cat.resolveImplement("bulgarian_split_squat", null), "dumbbell_pair", "old sessions: the default implement");
  assert.equal(cat.resolveImplement("back_squat", "dumbbell_pair"), "barbell", "strict: not allowed → default");
  assert.equal(cat.resolveImplement("back_squat", "dumbbell_pair", { strict: false }), "dumbbell_pair", "logs keep what was really used");
  assert.equal(cat.resolveImplement("dead_bug", "dumbbell_single"), null);
});

// ------------------------------------------------------------------ the owner's examples
test("strengthItemText: the owner's forms", () => {
  const T = (it, o) => cat.strengthItemText(it, o);
  assert.equal(T({ exerciseId: "bulgarian_split_squat", sets: 3, reps: "9", loadKg: 22.5 }), "3 × 9 each leg · 2×22.5 kg");
  assert.equal(T({ exerciseId: "bulgarian_split_squat", sets: 3, reps: "9", loadKg: 22.5, implement: "dumbbell_single" }), "3 × 9 each leg · 22.5 kg");
  assert.equal(T({ exerciseId: "side_plank", sets: 3, durationSec: 30 }), "3 × 30 s each side");
  assert.equal(T({ exerciseId: "suitcase_carry", sets: 3, durationSec: 40, loadKg: 24 }), "3 × 40 s each side · 24 kg");
  assert.equal(T({ exerciseId: "dumbbell_row", sets: 3, reps: "10", loadKg: 30 }), "3 × 10 each arm · 30 kg");
  assert.equal(T({ exerciseId: "dead_bug", sets: 3, reps: "10" }), "3 × 10 each side");
  assert.equal(T({ exerciseId: "dead_bug", sets: 3, reps: "10", loadKg: 5 }), "3 × 10 each side", "a dead bug never shows a load");
  assert.equal(T({ exerciseId: "push_up", sets: 3, reps: "12" }), "3 × 12 · BW");
  assert.equal(T({ exerciseId: "push_up", sets: 3, reps: "12", loadKg: 10 }), "3 × 12 · +10 kg", "default implement: weight vest");
  assert.equal(T({ exerciseId: "push_up", sets: 3, reps: "12" }, { bw: false }), "3 × 12");
  assert.equal(T({ exerciseId: "farmer_carry", sets: 3, durationSec: 40, loadKg: 24 }), "3 × 40 s · 2×24 kg");
});

test("exerciseLoadText: bands, assisted pull-up, sled, required without kg", () => {
  assert.equal(cat.exerciseLoadText("band_pull_apart", 0), "band");
  assert.equal(cat.exerciseLoadText("band_pull_apart", 12), "band", "never kg for a band");
  assert.equal(cat.exerciseLoadText("assisted_pull_up", 20), "20 kg assist");
  assert.equal(cat.exerciseLoadText("sled_push", 60), "60 kg");
  assert.equal(cat.exerciseLoadText("back_squat", null), "");
  assert.equal(cat.exerciseLoadText("pull_up", null), "BW");
  assert.equal(cat.exerciseLoadText("dead_bug", 10), "");
});

// ------------------------------------------------------------------ logging
test("normalizeSession: a 0 kg dead bug is stored null; implement kept only when known", () => {
  const s = norm([
    { exerciseId: "dead_bug", sets: [{ reps: 10, loadKg: 0 }, { reps: 10, loadKg: 5 }] },
    { exerciseId: "bulgarian_split_squat", implement: "2 dbs", sets: [{ reps: 9, loadKg: 22.5 }] },
    { exerciseId: "back_squat", implement: "spoon", sets: [{ reps: 5, loadKg: 100 }] },
  ]);
  const [dead, bss, sq] = s.strength;
  assert.ok(dead.sets.every((st) => st.loadKg === null && st.bodyweight === true));
  assert.equal("implement" in dead, false);
  assert.equal(bss.implement, "dumbbell_pair");
  assert.equal(bss.sets[0].loadKg, 22.5);
  assert.equal("implement" in sq, false, "unknown implement words are dropped");
});

test("normalizeSession: a band implement logs no kg", () => {
  const s = norm([{ exerciseId: "band_pull_apart", implement: "band", sets: [{ reps: 15, loadKg: 10 }] }]);
  assert.equal(s.strength[0].sets[0].loadKg, null);
});

test("mergeSessionPatch keeps the implement when a resent strength list omits it", () => {
  const base = norm([{ exerciseId: "bulgarian_split_squat", implement: "dumbbell_single", sets: [{ reps: 9, loadKg: 22.5 }] }]);
  const { session } = core.mergeSessionPatch(base, { strength: [{ exerciseId: "bulgarian_split_squat", sets: [{ reps: 10, loadKg: 22.5 }] }] });
  assert.equal(session.strength[0].implement, "dumbbell_single");
  assert.equal(session.strength[0].sets[0].reps, 10);
});

test("liveSessionInput carries the implement picked on the sheet", () => {
  const live = { date: TODAY, title: "Legs", strength: [{ exerciseId: "bulgarian_split_squat", name: "Bulgarian Split Squat", implement: "kettlebell_pair", sets: [{ done: true, reps: 9, loadKg: 20 }] }] };
  const out = core.liveSessionInput(live, { now: Date.now() });
  assert.equal(out.strength[0].implement, "kettlebell_pair");
  assert.equal(core.normalizeSession(out, { today: TODAY }).strength[0].implement, "kettlebell_pair");
});

test("sessionFromWorkout: implement resolved, no load prefilled for a dead bug", () => {
  const w = { id: "W1", title: "Core", type: "strength", blocks: [{ kind: "strength", items: [
    { exerciseId: "bulgarian_split_squat", sets: 3, reps: "9", targetRir: 2, loadKg: 22.5 },
    { exerciseId: "dead_bug", sets: 3, reps: "10", targetRir: 2, loadKg: 5 },
    { exerciseId: "dumbbell_row", sets: 3, reps: "10", targetRir: 2, loadKg: 30, implement: "kettlebell_single" },
  ] }] };
  const d = core.sessionFromWorkout(w, { sessions: [], today: TODAY });
  const [bss, dead, row] = d.strength;
  assert.equal(bss.implement, "dumbbell_pair");
  assert.equal(bss.sets[0].loadKg, 22.5);
  assert.equal(dead.implement ?? null, null);
  assert.ok(dead.sets.every((st) => st.loadKg === null && st.bodyweight), "dead bug: no load");
  assert.equal(row.implement, "kettlebell_single");
});

// ------------------------------------------------------------------ plans
test("validatePlan warns LOAD_NOT_ALLOWED and applyPlanLoading drops the kg / bad implements", () => {
  const plan = {
    workouts: [{ id: "W1", title: "Core", type: "strength", estMinutes: 30, blocks: [{ kind: "strength", items: [
      { exerciseId: "dead_bug", name: "Dead Bug", sets: 3, reps: "10", targetRir: 2, loadKg: 5, implement: "dumbbell_single", alternatives: ["bird_dog"] },
      { exerciseId: "back_squat", name: "Back Squat", sets: 3, reps: "5", targetRir: 2, loadKg: 100, implement: "dumbbell_pair", alternatives: ["goblet_squat"] },
      { exerciseId: "bulgarian_split_squat", name: "Bulgarian Split Squat", sets: 3, reps: "9", targetRir: 2, loadKg: 22.5, implement: "1 DB", alternatives: ["reverse_lunge"] },
    ] }] }],
  };
  const v = core.validatePlan(plan, { today: TODAY });
  const w = v.warnings.filter((x) => x.code === "LOAD_NOT_ALLOWED");
  assert.equal(w.length, 1);
  assert.match(w[0].path ?? w[0].field ?? JSON.stringify(w[0]), /items\[0\]\.loadKg|loadKg/);
  const fixed = core.applyPlanLoading(plan);
  const [dead, sq, bss] = fixed.workouts[0].blocks[0].items;
  assert.deepEqual([dead.loadKg, dead.implement], [null, null]);
  assert.deepEqual([sq.loadKg, sq.implement], [100, null], "not allowed → null = default");
  assert.equal(bss.implement, "dumbbell_single");
  assert.equal(plan.workouts[0].blocks[0].items[0].loadKg, 5, "input kept");
});

test("expandPlan / compactPlan: implement only when it changes the default", () => {
  const raw = { workouts: [{ title: "Legs", blocks: [{ kind: "strength", items: [
    { exerciseId: "bulgarian_split_squat", sets: 3, reps: 9, loadKg: 22.5, implement: "dumbbell_single" },
    { exerciseId: "bulgarian_split_squat", sets: 3, reps: 9, loadKg: 22.5, implement: "dumbbell_pair" },
    { exerciseId: "back_squat", sets: 3, reps: 5, loadKg: 100, implement: "spoon" },
  ] }] }] };
  const full = expandPlan(raw, { nameOf });
  const items = full.workouts[0].blocks[0].items;
  assert.equal(items[0].implement, "dumbbell_single");
  assert.equal(items[2].implement ?? null, null, "unknown implement → default");
  const back = compactPlan(full, { nameOf }).workouts[0].blocks[0].items;
  assert.equal(back[0].implement, "dumbbell_single");
  assert.equal("implement" in back[1], false, "the default is implied");
  assert.equal("implement" in back[2], false);
});

// ------------------------------------------------------------------ load estimates and metcons
test("estimateLoad reads loadingOf: one-arm row is one dumbbell, dead bug never loaded", () => {
  const profile = { sex: "male", bodyweightKg: 80, trainingAge: "intermediate" };
  const row = core.estimateLoad("dumbbell_row", { today: TODAY, profile });
  assert.equal(row.perHand, false);
  assert.match(row.note, /one dumbbell/);
  const dead = core.estimateLoad("dead_bug", { today: TODAY, profile });
  assert.deepEqual([dead.loadKg, dead.basis], [null, "bodyweight"]);
  const press = core.estimateLoad("kettlebell_press", { today: TODAY, profile });
  if (press?.perHand != null) assert.equal(press.perHand, false, "the classic KB press is one bell");
});

test("nextTarget without history: a no-load exercise gets reps, never a kg", () => {
  const t = core.nextTarget([], { exerciseId: "dead_bug", sets: 3, reps: "10", targetRir: 2, loadKg: 5 }, { today: TODAY });
  assert.equal(t.loadKg ?? null, null);
  assert.doesNotMatch(t.note ?? "", /\bkg\b/);
});

test("metcon: the data decides one or two bells; the item's implement wins", () => {
  assert.equal(metconMove("kettlebell_thruster")?.count, 2, "kettlebell_thruster is a pair per data");
  assert.equal(condItemCount({ exerciseId: "kettlebell_thruster" }), 2);
  assert.equal(condItemCount({ exerciseId: "kettlebell_thruster", implement: "kettlebell_single" }), 1);
  assert.equal(condItemCount({ exerciseId: "dumbbell_box_step_over" }), 1, "one DB per data");
});

// ------------------------------------------------------------------ prompts
test("prompt forms: fmtSets, formatStrengthItem, formatSessionCompact", () => {
  assert.equal(fmtSets([{ reps: 9, loadKg: 22.5 }, { reps: 9, loadKg: 22.5 }], "reps", { exercise: "bulgarian_split_squat" }), "2×22.5kg×9,9 each leg");
  assert.equal(fmtSets([{ reps: 10, loadKg: 0 }, { reps: 10 }], "reps", { exercise: "dead_bug" }), "10,10 each side");
  assert.equal(fmtSets([{ reps: 9, loadKg: 22.5 }], "reps", { exercise: "bulgarian_split_squat", implement: "dumbbell_single" }), "22.5×9 each leg", "one implement: the usual kg×reps");
  assert.match(formatStrengthItem({ exerciseId: "bulgarian_split_squat", name: "Bulgarian Split Squat", sets: 3, reps: "9", loadKg: 22.5, rir: 2 }), /3×9 each leg 2×22\.5 kg/);
  assert.match(formatStrengthItem({ exerciseId: "dead_bug", name: "Dead Bug", sets: 3, reps: "10", rir: 2 }), /3×10 each side no load/);
  const s = norm([{ exerciseId: "dead_bug", sets: [{ reps: 10 }] }, { exerciseId: "bulgarian_split_squat", sets: [{ reps: 9, loadKg: 22.5 }] }]);
  const line = formatSessionCompact(s);
  assert.match(line, /dead_bug 10 each side/);
  assert.match(line, /2×22\.5kg×9 each leg/);
});

test("CHAT_RULES and PLAN_RULES carry one short line on sides and implements", () => {
  assert.match(CHAT_RULES, /Sides and implements/);
  assert.match(CHAT_RULES, /2×22\.5 kg/);
  assert.match(PLAN_RULES, /Sides and implements/);
  assert.match(PLAN_RULES, /dead bug/);
});
