// CONTRACT-v5 Agent H: the per-exercise sides / loadability / implement data (src/exercise-loading.js) is complete,
// valid and consistent with the catalog (unit, equipment, names). Research: docs/research/17-exercise-loading.md.
import test from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, EQUIPMENT } from "../src/catalog.js";
import { EXERCISE_LOADING, IMPLEMENTS } from "../src/exercise-loading.js";

const SIDES = [null, "leg", "arm", "side"];
const LOADS = ["none", "optional", "required"];
const PAIRS = ["dumbbell_pair", "kettlebell_pair"];

/** Catalog equipment that is (or carries) the load → the implements it can stand for. Stations (bench, rack, box,
 * pull-up bar, rings…) are not loads. */
const EQUIP_TO_IMPL = {
  barbell: ["barbell"], safety_squat_bar: ["barbell"], plates: ["plate"], dumbbells: ["dumbbell_pair", "dumbbell_single"],
  kettlebell: ["kettlebell_pair", "kettlebell_single"], trap_bar: ["trap_bar"], landmine: ["landmine"], ez_bar: ["ez_bar"],
  smith_machine: ["smith"], cable_machine: ["cable"], lat_pulldown: ["machine", "cable"], seated_row: ["machine", "cable"],
  leg_press: ["machine"], leg_curl: ["machine"], leg_extension: ["machine"], hack_squat: ["machine"],
  chest_press_machine: ["machine"], shoulder_press_machine: ["machine"], pec_deck: ["machine"], calf_machine: ["machine"],
  hip_thrust_machine: ["machine"], belt_squat: ["machine"], assisted_pullup_machine: ["machine"], hip_ab_adductor: ["machine"],
  bands: ["band"], weight_vest: ["weight_vest"], sandbag: ["sandbag"], sled: ["sled"],
  medicine_ball: ["med_ball"], wall_ball: ["med_ball"], slam_ball: ["med_ball"],
};
/** Equipment an exercise uses as a fixture or an obstacle, not as its load (resolved in the data, not the catalog). */
const FIXTURES = {
  inverted_row: ["smith_machine"], // the Smith bar is the row bar
  bar_facing_burpee: ["barbell"], // jumped over
  lateral_burpee_over_dumbbell: ["dumbbells"], // jumped over
  band_assisted_pull_up: ["bands"], // assistance, not load
};
const loadTools = (ex, list) => list.filter((id) => EQUIP_TO_IMPL[id] && !(FIXTURES[ex.id] || []).includes(id));

test("every mapped equipment id exists in the catalog", () => {
  for (const id of Object.keys(EQUIP_TO_IMPL)) assert.ok(EQUIPMENT[id], id);
  for (const [exId, ids] of Object.entries(FIXTURES)) {
    const ex = EXERCISES.find((e) => e.id === exId);
    assert.ok(ex, exId);
    for (const id of ids) assert.ok([...ex.equipment.all, ...ex.equipment.any].includes(id), `${exId} ${id}`);
  }
});

test("every catalog exercise has a loading entry, and no entry is orphaned", () => {
  const ids = new Set(EXERCISES.map((e) => e.id));
  for (const id of ids) assert.ok(EXERCISE_LOADING[id], `missing loading entry: ${id}`);
  for (const id of Object.keys(EXERCISE_LOADING)) assert.ok(ids.has(id), `entry without a catalog exercise: ${id}`);
});

test("entries are valid: sides, load, implements, defaultImplement", () => {
  for (const [id, e] of Object.entries(EXERCISE_LOADING)) {
    assert.deepEqual(Object.keys(e).filter((k) => !["sides", "load", "implements", "defaultImplement", "note"].includes(k)), [], id);
    assert.ok(SIDES.includes(e.sides), `${id} sides ${e.sides}`);
    assert.ok(LOADS.includes(e.load), `${id} load ${e.load}`);
    assert.ok(Array.isArray(e.implements), id);
    for (const imp of e.implements) assert.ok(IMPLEMENTS.includes(imp), `${id} unknown implement ${imp}`);
    assert.equal(new Set(e.implements).size, e.implements.length, `${id} duplicate implement`);
    assert.equal(e.load === "none", e.implements.length === 0, `${id}: load none ⇔ no implements`);
    if (e.load === "none") assert.equal(e.defaultImplement, null, `${id}: none has no default implement`);
    else assert.ok(e.implements.includes(e.defaultImplement), `${id}: default ${e.defaultImplement} not in implements`);
    if (e.note !== undefined) assert.ok(typeof e.note === "string" && e.note.length > 0 && e.note.length <= 160, `${id} note`);
  }
});

test("owner anchors and seed entries keep their values", () => {
  assert.equal(EXERCISE_LOADING.dead_bug.load, "none");
  assert.equal(EXERCISE_LOADING.dead_bug.sides, "side");
  assert.deepEqual(EXERCISE_LOADING.dead_bug.implements, []);
  const bss = EXERCISE_LOADING.bulgarian_split_squat;
  assert.equal(bss.sides, "leg");
  assert.equal(bss.load, "optional");
  assert.equal(bss.defaultImplement, "dumbbell_pair");
  assert.deepEqual(EXERCISE_LOADING.dumbbell_bench_press.implements, ["dumbbell_pair"]);
  assert.equal(EXERCISE_LOADING.dumbbell_row.sides, "arm");
  assert.equal(EXERCISE_LOADING.suitcase_carry.sides, "side");
  assert.equal(EXERCISE_LOADING.farmer_carry.defaultImplement, "dumbbell_pair");
  assert.equal(EXERCISE_LOADING.push_up.load, "optional");
  assert.equal(EXERCISE_LOADING.back_squat.defaultImplement, "barbell");
  // the conditioning anchors from the research brief
  assert.equal(EXERCISE_LOADING.wall_ball.defaultImplement, "med_ball");
  assert.equal(EXERCISE_LOADING.burpee.load, "none");
  assert.equal(EXERCISE_LOADING.rower.load, "none");
  assert.equal(EXERCISE_LOADING.sled_push.defaultImplement, "sled");
  assert.deepEqual(EXERCISE_LOADING.pull_up.implements.slice(0, 2), ["dip_belt", "weight_vest"]);
});

test("consistent with catalog unit: loaded-rep exercises take load; cardio machines never do", () => {
  for (const ex of EXERCISES) {
    const e = EXERCISE_LOADING[ex.id];
    if (ex.unit === "load_reps") assert.notEqual(e.load, "none", `${ex.id} is load_reps but load none`);
    if (ex.unit === "calories") assert.equal(e.load, "none", `${ex.id} counts calories`);
    // bodyweight-rep exercises that still need an implement are band exercises (band tension has no kg)
    if (ex.unit === "reps" && e.load === "required") assert.deepEqual(e.implements, ["band"], `${ex.id}: reps unit but required load`);
  }
});

test("consistent with catalog equipment: required load tools are among the implements", () => {
  for (const ex of EXERCISES) {
    const e = EXERCISE_LOADING[ex.id];
    const all = loadTools(ex, ex.equipment.all);
    const any = loadTools(ex, ex.equipment.any);
    const anyIsAllLoad = ex.equipment.any.length > 0 && any.length === ex.equipment.any.filter((id) => !(FIXTURES[ex.id] || []).includes(id)).length && any.length > 0;
    if (e.load === "none") {
      assert.deepEqual(all, [], `${ex.id}: load none but the catalog requires ${all}`);
      assert.ok(!anyIsAllLoad, `${ex.id}: load none but every catalog option is a load tool`);
      continue;
    }
    for (const id of all) assert.ok(EQUIP_TO_IMPL[id].some((i) => e.implements.includes(i)), `${ex.id}: catalog requires ${id}, implements ${e.implements}`);
    if (any.length) assert.ok(any.some((id) => EQUIP_TO_IMPL[id].some((i) => e.implements.includes(i))), `${ex.id}: none of ${any} in implements ${e.implements}`);
    // the catalog only plans it with a load tool → the load is required, not optional
    if (all.length || anyIsAllLoad) assert.equal(e.load, "required", `${ex.id}: catalog needs a load tool but load ${e.load}`);
    // and a required load needs some load tool in the catalog (or the exercise can't be planned with its load)
    if (e.load === "required") assert.ok(all.length || any.length, `${ex.id}: required load but no load tool in the catalog`);
    // implements whose equipment the catalog names must agree with the default (the default is the catalog's tool)
    if (all.length) assert.ok(all.some((id) => EQUIP_TO_IMPL[id].includes(e.defaultImplement)), `${ex.id}: default ${e.defaultImplement} vs catalog ${all}`);
  }
});

test("sides follow the catalog's single-leg / single-arm names; pairs are not one-sided carries", () => {
  for (const ex of EXERCISES) {
    const e = EXERCISE_LOADING[ex.id];
    if (/single-leg/i.test(ex.name)) assert.equal(e.sides, "leg", ex.id);
    if (/single-arm|one-arm/i.test(ex.name)) assert.equal(e.sides, "arm", ex.id);
    if (["lunge"].includes(ex.pattern) && ex.modality.includes("strength")) assert.equal(e.sides, "leg", `${ex.id}: strength lunge pattern counts per leg`);
    if (ex.pattern === "olympic" && ex.equipment.all.includes("barbell")) assert.equal(e.sides, null, `${ex.id}: barbell lifts are bilateral`);
    if (ex.pattern === "carry" && e.sides !== null) assert.ok(!PAIRS.includes(e.defaultImplement), `${ex.id}: a one-side carry uses one implement`);
  }
});

test("counts: every load class and side class is populated", () => {
  const by = (k) => Object.values(EXERCISE_LOADING).reduce((m, e) => ((m[e[k]] = (m[e[k]] || 0) + 1), m), {});
  const loads = by("load");
  for (const l of LOADS) assert.ok(loads[l] > 0, l);
  const sides = by("sides");
  for (const s of SIDES) assert.ok(sides[s] > 0, String(s));
});
