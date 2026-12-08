// CONTRACT-v4, Agent E (owner request): "For the CrossFit/hiit workouts … write rx weights and adv weights - the rx
// is the best option like in the CrossFit.com workouts and benchmarks and the adv is scaled option due to my
// history. You also need to show me the weights during the workout like in other exercises."
// Rx = CrossFit's standard for the movement's tier or the named benchmark (src/metcon.js, sources in
// docs/research/15-crossfit-loads.md); adv ("You") = the owner's load from history (metcon logs, else
// core.estimateLoad), capped at Rx and by the location's kit. The app writes every number; the model writes the
// movement and the tier.

import test from "node:test";
import assert from "node:assert/strict";

import * as core from "../src/core.js";
import * as catalog from "../src/catalog.js";
import {
  RX_FAMILIES, BENCHMARKS, METCON_MOVES, rxLoad, rxNote, inferTier, benchmarkOf, advLoad, condItemLoads, fillCondItem,
  fillWorkoutCondLoads, fillPlanCondLoads, kgText, condLoadText, condLoadParts, condLoadPromptText, condItemsPromptText,
  isLoadedMove, lastMetconLoad,
} from "../src/metcon.js";
import { compactPlan, expandPlan, PLAN_JSON_SPEC } from "../src/prompts/plan.js";
import { formatBlock } from "../src/prompts/context.js";
import { formatSessionCompact } from "../src/prompts/util.js";
import { TOOL_SPECS, checkToolSpec, SCHEMA_LIMITS } from "../src/prompts/tools.js";
import { sessionFromToolInput } from "../src/brain.js";

const TODAY = "2026-12-08";
/** The owner: male, 70 kg, experienced CrossFitter; a home with DBs up to 30 kg and one 20 kg kettlebell. */
const OWNER = {
  sex: "male", weightKg: 70,
  experience: { level: "intermediate", conditioning: { experience: "regular" }, knownLifts: [
    { exerciseId: "back_squat", loadKg: 100, reps: 5 }, { exerciseId: "bench_press", loadKg: 90, reps: 5 }] },
  equipment: { defaultLocationId: "home", locations: [
    { id: "home", name: "Home", items: ["barbell", "plates", "squat_rack", "dumbbells", "kettlebell", "rower", "pullup_bar", "box"], dumbbellMaxKg: 30, kettlebellsKg: [20] },
    { id: "gym", name: "Gym", items: ["barbell", "plates", "squat_rack", "dumbbells", "kettlebell", "rower", "medicine_ball", "box"] }] },
};
const STRENGTH_LOG = [{ date: "2026-12-01", status: "done", strength: [
  { exerciseId: "deadlift", sets: [{ type: "work", loadKg: 100, reps: 5, rir: null }] },
  { exerciseId: "overhead_press", sets: [{ type: "work", loadKg: 55, reps: 5, rir: null }] }] }];
/** The metcon the owner logged (16 min AMRAP), with the loads used per movement. */
const METCON_LOG = { date: "2026-12-05", status: "done", conditioning: [{ format: "AMRAP", description: "16 min AMRAP", result: { rounds: 6 },
  items: [{ exerciseId: "hang_power_clean", reps: 3, loadKg: 60 }, { exerciseId: "dumbbell_thruster", reps: 8, loadKg: 17.5 }, { exerciseId: "dumbbell_snatch", reps: 8, loadKg: 17.5 }] }] };

const cond = (exerciseId, extra = {}) => ({ exerciseId, name: catalog.getExercise(exerciseId).name, reps: null, calories: null, distanceM: null, durationSec: null, loadKg: null, notes: "", ...extra });
/** The owner's W2 EMOM: hang power clean 3, DB thruster 8, DB snatch 8, row 8 cal. */
const W2 = {
  id: "W2", title: "Handstand + power EMOM", type: "conditioning", locationId: "home", estMinutes: 40,
  blocks: [{ kind: "conditioning", format: "EMOM", minutes: 12, targetRpe: 8, scaling: "", notes: "",
    items: [cond("hang_power_clean", { reps: 3, tier: "heavy" }), cond("dumbbell_thruster", { reps: 8, tier: "moderate" }), cond("dumbbell_snatch", { reps: 8, tier: "moderate" }), cond("row_cal", { calories: 8 })] }],
};

// ---------------------------------------------------------------- Rx table and benchmarks

test("Rx table: CrossFit standards in kg per tier and sex (95/65 lb = 43/29, 135/95 = 61/43, DB 50/35 = 22.5/15, KB 53/35 = 24/16)", () => {
  assert.deepEqual(RX_FAMILIES.barbell.light, [43, 29]);
  assert.deepEqual(RX_FAMILIES.barbell.moderate, [61, 43]);
  assert.deepEqual(RX_FAMILIES.dumbbell.moderate, [22.5, 15]);
  assert.deepEqual(RX_FAMILIES.dumbbell.light, [15, 10]);
  assert.deepEqual(RX_FAMILIES.kettlebell.moderate, [24, 16]);
  assert.deepEqual(RX_FAMILIES.kettlebell.heavy, [32, 24]);
  assert.equal(rxLoad("thruster", { sex: "male", tier: "light" }), 43);
  assert.equal(rxLoad("thruster", { sex: "female", tier: "light" }), 29);
  assert.equal(rxLoad("kettlebell_swing", { sex: "female" }), 16);
  assert.equal(rxLoad("wall_ball", { sex: "male" }), 9);
  assert.equal(rxNote("wall_ball", { sex: "male" }), "to 3.05 m");
  assert.equal(rxNote("box_jump", { sex: "female" }), "51 cm box");
  assert.equal(rxLoad("pull_up", { sex: "male" }), null, "bodyweight moves have no Rx load");
  for (const id of Object.keys(METCON_MOVES)) assert.ok(catalog.getExercise(id), `${id} is a catalog id`);
});

test("benchmarks: the named workout's load wins over the tier (Fran 43/29, Grace 61/43, Isabel, DT 70/47.5, Diane 102/70, Elizabeth, Karen 9/6)", () => {
  const rx = (name, id, sex = "male") => rxLoad(id, { sex, benchmark: benchmarkOf(name), tier: "heavy" });
  assert.equal(rx("Fran", "thruster"), 43);
  assert.equal(rx("Fran", "thruster", "female"), 29);
  assert.equal(rx("Grace", "clean_and_jerk"), 61);
  assert.equal(rx("Grace", "clean_and_jerk", "female"), 43);
  assert.equal(rx("Isabel", "squat_snatch"), 61);
  assert.equal(rx("DT", "deadlift"), 70);
  assert.equal(rx("DT", "deadlift", "female"), 47.5);
  assert.equal(rx("Diane", "deadlift"), 102);
  assert.equal(rx("Diane", "deadlift", "female"), 70);
  assert.equal(rx("Elizabeth", "squat_clean"), 61);
  assert.equal(rx("Karen", "wall_ball"), 9);
  assert.equal(rx("Karen", "wall_ball", "female"), 6);
  assert.ok(BENCHMARKS.Fran && BENCHMARKS.Diane);
  assert.equal(benchmarkOf("Benchmark: Fran"), "Fran");
  assert.equal(benchmarkOf("franchise day"), null, "names match as words, case-sensitively");
});

test("tiers: the item's tier, else the move's default, else barbell reps (≥ 15 light, ≤ 5 heavy)", () => {
  assert.equal(inferTier({ exerciseId: "thruster", tier: "heavy", reps: 21 }), "heavy");
  assert.equal(inferTier({ exerciseId: "thruster", reps: 21 }), "light");
  assert.equal(inferTier({ exerciseId: "power_clean", reps: 3 }), "heavy");
  assert.equal(inferTier({ exerciseId: "power_clean", reps: 10 }), "moderate");
  assert.equal(inferTier({ exerciseId: "dumbbell_snatch", reps: 30 }), "moderate");
  assert.equal(inferTier({ exerciseId: "farmer_carry" }), "heavy");
});

// ---------------------------------------------------------------- the owner's own load

test("adv: the owner's W2 EMOM (hang power clean 3, DB thruster 8, DB snatch 8, row 8 cal) from strength history", () => {
  const w = fillWorkoutCondLoads(W2, { profile: OWNER, sessions: STRENGTH_LOG, today: TODAY }, { force: true });
  const [hpc, thr, sn, row] = w.blocks[0].items;
  assert.deepEqual([hpc.tier, hpc.rxKg, hpc.advKg, hpc.loadKg], ["heavy", 84, 62.5, 62.5]);
  assert.deepEqual([thr.rxKg, thr.advKg], [22.5, 20], "per hand; DBs ≤ 30 kg at home");
  assert.deepEqual([sn.rxKg, sn.advKg], [22.5, 20]);
  assert.deepEqual([row.rxKg, row.advKg, row.loadKg], [null, null, null], "an erg has no load");
  assert.equal(condLoadText({ ...hpc, count: 1 }), "Rx 84 kg · You 62.5 kg");
  assert.equal(condLoadText({ ...thr, count: 2 }), "Rx 2×22.5 · You 2×20 kg");
  const L = condItemLoads(W2.blocks[0].items[0], { workout: W2, profile: OWNER, sessions: STRENGTH_LOG, today: TODAY });
  assert.equal(L.basis, "related_lift");
  assert.match(L.from, /back_squat 100×5/);
});

test("adv: the movement's last logged metcon load wins (60 kg hang power clean, 2×17.5 DB thrusters)", () => {
  const sessions = [...STRENGTH_LOG, METCON_LOG];
  assert.deepEqual(lastMetconLoad(sessions, "hang_power_clean", TODAY), { loadKg: 60, date: "2026-12-05" });
  const w = fillWorkoutCondLoads(W2, { profile: OWNER, sessions, today: TODAY }, { force: true });
  const [hpc, thr, sn] = w.blocks[0].items;
  assert.deepEqual([hpc.advKg, thr.advKg, sn.advKg], [60, 17.5, 17.5]);
  assert.equal(condItemLoads(W2.blocks[0].items[1], { workout: W2, profile: OWNER, sessions, today: TODAY }).basis, "metcon_history");
  assert.equal(lastMetconLoad(sessions, "hang_power_clean", "2026-12-04"), null, "a later session is not history yet");
});

test("adv: never null for a loaded move, capped at Rx and by the kit (one 20 kg KB at home, DBs ≤ 30 kg)", () => {
  for (const id of Object.keys(METCON_MOVES)) {
    for (const profile of [OWNER, null, { sex: "female" }]) {
      const a = advLoad(id, { tier: "moderate", profile, sessions: [], rxKg: rxLoad(id, { sex: profile?.sex }), today: TODAY });
      assert.ok(a && a.loadKg > 0, `${id} has a load (${JSON.stringify(a)})`);
      const rx = rxLoad(id, { sex: profile?.sex });
      if (rx != null) assert.ok(a.loadKg <= rx, `${id}: ${a.loadKg} ≤ Rx ${rx}`);
    }
  }
  const kb = advLoad("kettlebell_swing", { tier: "heavy", profile: OWNER, sessions: STRENGTH_LOG, rxKg: 32, locationId: "home", today: TODAY });
  assert.equal(kb.loadKg, 20, "the only bell at home");
  const db = advLoad("dumbbell_snatch", { tier: "heavy", profile: OWNER, sessions: [{ date: "2026-12-01", conditioning: [{ items: [{ exerciseId: "dumbbell_snatch", loadKg: 35 }] }] }], rxKg: 32, locationId: "home", today: TODAY });
  assert.equal(db.loadKg, 30, "the heaviest dumbbell at home");
  assert.equal(advLoad("pull_up", { profile: OWNER }), null);
  assert.equal(isLoadedMove("row_cal"), false);
  assert.equal(isLoadedMove("thruster"), true);
});

test("adv without any history: Rx scaled by experience, rounded to the implement (bar from 20 kg, 2.5 kg steps)", () => {
  const a = advLoad("thruster", { tier: "light", profile: { sex: "male" }, sessions: [], rxKg: 43, today: TODAY });
  assert.ok(a.loadKg >= 20 && a.loadKg <= 43 && a.loadKg % 2.5 === 0, JSON.stringify(a));
});

// ---------------------------------------------------------------- filling plans: code wins

test("fillCondItem: force recomputes every number (the model's loadKg is dropped); fill keeps an owner's edit", () => {
  const ctx = { workout: W2, profile: OWNER, sessions: STRENGTH_LOG, today: TODAY };
  const modelWrote = { ...W2.blocks[0].items[0], loadKg: 100, rxKg: 999 };
  const forced = fillCondItem(modelWrote, ctx, { force: true });
  assert.deepEqual([forced.rxKg, forced.advKg, forced.loadKg], [84, 62.5, 62.5]);
  const edited = fillCondItem({ ...W2.blocks[0].items[0], loadKg: 55 }, ctx);
  assert.deepEqual([edited.rxKg, edited.advKg, edited.loadKg], [84, 62.5, 55], "the owner's 55 kg stays");
  const old = fillCondItem({ exerciseId: "wall_ball", reps: 20 }, ctx);
  assert.equal(old.rxNote, "to 3.05 m");
  const plan = fillPlanCondLoads({ workouts: [W2] }, { profile: OWNER, sessions: STRENGTH_LOG, today: TODAY });
  assert.equal(plan.workouts[0].blocks[0].items[1].advKg, 20);
});

test("plan prompt: the model writes the tier, never loads; compactPlan strips the app's loads, expandPlan keeps the tier", () => {
  assert.match(PLAN_JSON_SPEC, /"tier": "light"\|"moderate"\|"heavy"/);
  assert.match(PLAN_JSON_SPEC, /NO loadKg on CondItems/);
  const filled = fillPlanCondLoads({ weekStart: "2026-12-06", workouts: [W2] }, { profile: OWNER, sessions: STRENGTH_LOG, today: TODAY }, { force: true });
  const compact = compactPlan(filled, { defaultLocationId: "home" });
  const it = compact.workouts[0].blocks[0].items[0];
  assert.equal(it.tier, "heavy");
  for (const k of ["rxKg", "advKg", "loadKg", "rxNote"]) assert.equal(it[k], undefined, k);
  const back = expandPlan(compact, { nameOf: (id) => catalog.getExercise(id)?.name, defaultLocationId: "home" });
  assert.equal(back.workouts[0].blocks[0].items[0].tier, "heavy");
  assert.equal(back.workouts[0].blocks[0].items[3].tier, null, "no tier on an erg");
});

test("context: a planned metcon shows the tier, Rx and your load per movement", () => {
  const w = fillWorkoutCondLoads(W2, { profile: OWNER, sessions: STRENGTH_LOG, today: TODAY }, { force: true });
  const line = formatBlock(w.blocks[0]);
  assert.match(line, /\[heavy\] Rx 84 \/ you 62\.5 kg/);
  assert.match(line, /Rx 2×22\.5 \/ you 2×20 kg/);
  assert.equal(condLoadPromptText({ exerciseId: "box_jump", rxNote: "61 cm box", rxKg: null, advKg: null }), "Rx 61 cm box");
});

// ---------------------------------------------------------------- logging the loads used

test("sessionFromWorkout → live sheet → liveSessionInput → normalizeSession keeps the movements with their loads", () => {
  const w = fillWorkoutCondLoads(W2, { profile: OWNER, sessions: STRENGTH_LOG, today: TODAY }, { force: true });
  const draft = core.sessionFromWorkout(w, { today: TODAY, profile: OWNER, sessions: STRENGTH_LOG });
  const c = draft.conditioning[0];
  assert.deepEqual(c.items.map((it) => [it.exerciseId, it.loadKg]), [["hang_power_clean", 62.5], ["dumbbell_thruster", 20], ["dumbbell_snatch", 20], ["row_cal", null]]);
  assert.deepEqual(c.items[1].target, { rxKg: 22.5, advKg: 20, count: 2, rxNote: null, tier: "moderate" });
  assert.match(c.description, /8 Dumbbell Thruster @ 2×20 kg/);
  // the owner moves the steppers to what they used
  const live = { date: TODAY, title: draft.title, type: draft.type, startedAt: Date.now() - 40 * 60000, notes: "", pain: [], strength: [], run: null,
    conditioning: [{ ...c, done: true, result: { ...c.result, rounds: 12 }, items: c.items.map((it, i) => ({ ...it, loadKg: [60, 17.5, 17.5, null][i] })) }] };
  const s = core.normalizeSession(core.liveSessionInput(live, { now: Date.now() }), { today: TODAY });
  assert.deepEqual(s.conditioning[0].items.map((it) => it.loadKg), [60, 17.5, 17.5, null]);
  assert.ok(s.conditioning[0].items.every((it) => it.target === undefined), "the plan's targets are not stored");
  assert.equal(condItemsPromptText(s.conditioning[0].items), "hang_power_clean 60, dumbbell_thruster 2×17.5, dumbbell_snatch 17.5 kg");
  assert.match(formatSessionCompact({ ...s, id: "s1" }), /\n {4}loads: hang_power_clean 60, dumbbell_thruster 2×17\.5, dumbbell_snatch 17\.5 kg/);
});

test("log_session: `movements` (also moves / loads) become conditioning[].items; the schema stays within 4,096 bytes", () => {
  const spec = TOOL_SPECS.log_session;
  const props = spec.inputSchema.properties.conditioning.items.properties;
  assert.ok(props.movements, "the field is named movements, like update_session");
  assert.ok(!props.items && !props.moves);
  assert.deepEqual(checkToolSpec(spec), []);
  assert.ok(Buffer.byteLength(JSON.stringify(spec.inputSchema, null, 2)) <= SCHEMA_LIMITS.schemaBytes);
  assert.match(spec.description, /movements = each loaded movement with the kg used/);
  for (const key of ["movements", "moves", "loads"]) {
    const s = sessionFromToolInput({ date: TODAY, status: "done", conditioning: [{ metconFormat: "AMRAP", summary: "16 min AMRAP", rounds: 6,
      [key]: [{ name: "Hang power clean", reps: 3, loadKg: 60 }, { name: "DB thrusters", reps: 8, loadKg: 17.5 }] }] });
    const n = core.normalizeSession(s, { today: TODAY });
    assert.deepEqual(n.conditioning[0].items.map((it) => [it.exerciseId, it.loadKg]), [["hang_power_clean", 60], ["dumbbell_thruster", 17.5]], key);
  }
});

test("display text: Rx and You halves, DB pairs per hand, standards appended", () => {
  assert.deepEqual(condLoadParts({ rxKg: 43, advKg: 40, count: 1 }), { rx: "Rx 43 kg", you: "You 40 kg" });
  assert.deepEqual(condLoadParts({ rxKg: 22.5, loadKg: 17.5, count: 2 }), { rx: "Rx 2×22.5", you: "You 2×17.5 kg" });
  assert.equal(condLoadText({ rxKg: 9, advKg: 9, rxNote: "to 3.05 m" }), "Rx 9 kg to 3.05 m · You 9 kg");
  assert.equal(condLoadText({ rxKg: null, advKg: null, rxNote: "61 cm box" }), "Rx 61 cm box");
  assert.equal(condLoadText({}), "");
  assert.equal(kgText(17.5, 2, true), "2×17.5 kg");
  assert.equal(kgText(60), "60");
});
