// CrossFit workouts from the library (CONTRACT-v6, docs/research/21): data, picker, plan generation safety net, chat.
import { TEST_PROMPT_MARKER } from "../src/prompts/plan.js";
import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/core.js";
import * as catalog from "../src/catalog.js";
import * as knowledge from "../src/knowledge/index.js";
import { WODS, getWod, wodBlock, metconIssues, estimateMetcon, isLibraryBlock, condAmountText } from "../src/wods.js";
import { pickWods, strengthenMetcons, wodLine } from "../src/wod-picker.js";
import { fillWorkoutCondLoads } from "../src/metcon.js";
import { compactPlan, expandPlan } from "../src/prompts/plan.js";
import { createStore } from "../src/store.js";
import { createMockDb } from "../src/store-mock.js";
import { createCoach } from "../src/brain.js";
import { createMockSample } from "../src/sample-mock.js";
import { AGREED, PROFILE, STATE, TODAY } from "./fixtures/plan-owner-like.mjs";

const clone = (v) => JSON.parse(JSON.stringify(v));
const HOME = ["barbell", "plates", "squat_rack", "bench", "dumbbells", "kettlebell", "pullup_bar", "dip_bars", "parallettes", "rower", "bike", "wall_ball", "jump_rope", "outdoor_route"];
const OWNER = {
  ...clone(PROFILE), sex: "male", age: 35,
  screening: { outcome: "cleared" },
  goals: { ...clone(PROFILE.goals), modalities: { strength: true, running: true, conditioning: true } },
  schedule: { daysPerWeek: 5, minutesPerSession: 60 },
  equipment: { defaultLocationId: "home", locations: [{ id: "home", name: "Home", items: HOME, dumbbellMaxKg: 30, kettlebellsKg: [20] }] },
  experience: { level: "intermediate", conditioning: { experience: "regular" }, knownLifts: [{ exerciseId: "back_squat", loadKg: 110, reps: 5 }, { exerciseId: "power_clean", loadKg: 80, reps: 3 }, { exerciseId: "deadlift", loadKg: 135, reps: 5 }, { exerciseId: "overhead_press", loadKg: 57.5, reps: 5 }] },
  preferences: { likes: [], dislikes: [], crossfit: { daysPerWeek: 2, intensity: "hard", avoid: ["kipping", "double_under"] } },
};
const pick = (o = {}) => pickWods({ profile: OWNER, today: "2026-12-27", seed: "s", ...o });
const BAD = { kind: "conditioning", format: "AMRAP", minutes: 8, rounds: null, targetRpe: 7, items: [
  { exerciseId: "bike_cal", calories: 12 }, { exerciseId: "dumbbell_step_up", reps: 10, tier: "light" }, { exerciseId: "v_up", reps: 10 }], scaling: "s", notes: "Steady" };
const cfDay = (id, block, lift = "overhead_press") => ({ id, title: "CrossFit", type: "conditioning", locationId: "home", estMinutes: 45, intent: "", blocks: [
  { kind: "strength", label: "Strength", items: [{ exerciseId: lift, sets: 5, reps: "3", restSec: 150, targetRir: 2, alternatives: ["push_press"] }] }, block] });

test("library: every workout uses catalog movements, has a goal, and is itself a metcon worth doing", () => {
  assert.ok(WODS.length >= 80);
  assert.equal(new Set(WODS.map((w) => w.id)).size, WODS.length);
  for (const w of WODS) {
    for (const [id] of w.items) assert.ok(catalog.getExercise(id), `${w.id}: ${id}`);
    for (const id of w.a) assert.ok(catalog.getExercise(id), `${w.id}: ${id}`);
    const b = wodBlock(w.id);
    assert.ok(isLibraryBlock(b), w.id);
    assert.ok(b.goal, `${w.id} has no goal`);
    assert.ok(b.scaling.length <= 80 && b.notes.length <= 80, w.id);
    assert.deepEqual(metconIssues(b, { avoid: ["kipping", "double_under"] }), [], w.id);
    assert.ok(!b.goal.includes("NaN"), w.id);
  }
  // most have no machine and few count calories, as on CrossFit.com (77 % without an erg)
  const erg = WODS.filter((w) => w.items.some(([id]) => /row|bike|ski/.test(id)));
  assert.ok(erg.length / WODS.length <= 0.23, `${erg.length} of ${WODS.length} use an erg`);
  assert.ok(WODS.filter((w) => w.type === "power").length >= 20, "power metcons");
});

test("time model: the owner's own 16-min AMRAP (6 rounds done) is predicted within a round", () => {
  const b = { format: "AMRAP", minutes: 16, items: [{ exerciseId: "hang_power_clean", reps: 3, tier: "heavy" }, { exerciseId: "dumbbell_thruster", reps: 8 }, { exerciseId: "dumbbell_snatch", reps: 8 }, { exerciseId: "row_cal", calories: 8 }] };
  const rounds = (16 * 60) / estimateMetcon(b).roundSec;
  assert.ok(Math.abs(rounds - 6) < 1, `${rounds}`);
  assert.deepEqual(metconIssues({ ...b, targetRpe: 8 }), [], "a metcon the owner liked passes");
});

test("metconIssues flags the filler metcons, not light weeks", () => {
  assert.ok(metconIssues(BAD).length >= 1);
  assert.ok(metconIssues({ format: "EMOM", minutes: 14, targetRpe: 7, items: [{ exerciseId: "bike_cal", calories: 10 }, { exerciseId: "burpee", reps: 8 }] }).length >= 1);
  assert.deepEqual(metconIssues(BAD, { light: true }), []);
  assert.ok(metconIssues({ format: "RFT", rounds: 5, targetRpe: 8, items: [{ exerciseId: "double_under", reps: 50 }, { exerciseId: "power_clean", reps: 5, tier: "heavy" }] }, { avoid: ["double_under"] }).length === 1);
});

test("pickWods: possible at home, no banned moves, balanced, loads filled, stable, no recent repeat", () => {
  const eq = new Set(HOME);
  for (const seed of ["a", "b", "c", "d", "e", "f"]) {
    const list = pick({ seed });
    assert.equal(list.length, 8);
    assert.ok(list.filter((c) => /row|bike/.test(wodLine(c))).length <= 2, "at most a quarter with an erg");
    assert.ok(new Set(list.map((c) => c.type)).size >= 3);
    for (const c of list) for (const it of c.block.items) {
      assert.ok(catalog.equipmentCheck(catalog.getExercise(it.exerciseId), eq).ok, it.exerciseId);
      assert.ok(!["double_under", "kipping_pull_up"].includes(it.exerciseId));
      if (/clean|snatch|deadlift|squat$/.test(it.exerciseId) && !/pistol|air/.test(it.exerciseId)) assert.ok(it.loadKg > 0, `${c.id} ${it.exerciseId}`);
    }
  }
  assert.deepEqual(pick().map((c) => c.id), pick().map((c) => c.id));
  const first = pick()[0].id;
  assert.ok(!pick({ sessions: [{ id: "x", date: "2026-12-10", status: "done", conditioning: [{ wod: first, items: [] }] }] }).some((c) => c.id === first), "done 17 days ago");
  assert.ok(!pick({ limit: 200, profile: { ...OWNER, preferences: { ...OWNER.preferences, dislikes: ["thruster"] } } }).some((c) => c.block.items.some((it) => it.exerciseId === "thruster")));
  const light = pick({ light: true });
  assert.ok(light.length && light.every((c) => c.block.targetRpe <= 7 && c.type !== "power"));
  assert.ok(pick({ filter: { type: "power", erg: false } }).every((c) => c.type === "power"));
});

test("loads: a share of the owner's 1RM, never above Rx, one set of dumbbells per workout", () => {
  const w = fillWorkoutCondLoads({ locationId: "home", blocks: [wodBlock("dt")] }, { profile: OWNER, sessions: [], today: "2026-12-27" }, { force: true });
  const kg = w.blocks[0].items.map((it) => it.loadKg);
  assert.equal(new Set(kg).size, 1, "one bar for DT");
  assert.ok(kg[0] >= 40 && kg[0] <= 70);
  const db = fillWorkoutCondLoads({ locationId: "home", blocks: [wodBlock("db_dt")] }, { profile: OWNER, sessions: [], today: "2026-12-27" }, { force: true });
  assert.equal(new Set(db.blocks[0].items.map((it) => it.loadKg)).size, 1, "one pair of dumbbells");
});

test("plan JSON: {wod} expands to the full block and compacts back; an edited one is written out", () => {
  const p = expandPlan({ workouts: [{ title: "x", estMinutes: 45, blocks: [{ kind: "conditioning", wod: "diane" }] }] }, { nameOf: (id) => catalog.getExercise(id)?.name });
  const b = p.workouts[0].blocks[0];
  assert.equal(b.name, "Diane");
  assert.equal(b.items[0].scheme, "21-15-9");
  assert.equal(condAmountText(b.items[0]), "21-15-9");
  assert.deepEqual(compactPlan(p).workouts[0].blocks[0], { kind: "conditioning", wod: "diane", targetRpe: b.targetRpe });
  b.items[0].scheme = "15-12-9";
  assert.equal(compactPlan(p).workouts[0].blocks[0].wod, undefined);
  const deload = expandPlan({ block: { week: 6, phase: "deload" }, workouts: [{ title: "x", blocks: [{ kind: "conditioning", wod: "nancy", targetRpe: 9 }] }] });
  assert.equal(deload.workouts[0].blocks[0].targetRpe, 7);
});

test("safety net: weak, custom and repeated metcons become listed workouts that Part A doesn't pre-tire", () => {
  const cands = pick();
  const plan = { workouts: [cfDay("W1", BAD), cfDay("W2", wodBlock(cands[0].id)), cfDay("W3", wodBlock(cands[0].id), "front_squat")] };
  const r = strengthenMetcons(plan, cands, { profile: OWNER });
  assert.deepEqual(r.replaced.sort(), ["W1", "W3"]);
  const wods = r.plan.workouts.map((w) => w.blocks[1].wod);
  assert.equal(new Set(wods).size, 3);
  assert.ok(!r.plan.workouts[0].blocks[1].items.some((it) => it.exerciseId === "overhead_press"));
  assert.match(r.plan.workouts[0].title, /^CrossFit: /);
  assert.deepEqual(strengthenMetcons(plan, cands, { profile: OWNER, instruction: "make the CrossFit easier, I'm tired" }).replaced, []);
  assert.deepEqual(strengthenMetcons(plan, cands, { profile: OWNER, light: true }).replaced, []);
  const good = { kind: "conditioning", format: "RFT", rounds: 5, targetRpe: 8, items: [{ exerciseId: "power_clean", reps: 5, tier: "heavy" }, { exerciseId: "burpee", reps: 10 }] };
  assert.deepEqual(strengthenMetcons({ workouts: [cfDay("W1", good)] }, cands, { profile: OWNER, instruction: "5 rounds of 5 power cleans and 10 burpees on W1" }).replaced, [], "the owner's own metcon stays");
  const novice = { ...OWNER, experience: { ...OWNER.experience, conditioning: { experience: "none" } } };
  assert.deepEqual(strengthenMetcons(plan, cands, { profile: novice }).replaced, []);
});

test("validatePlan: weak metcons warn, missing CrossFit days warn (error when nothing else was asked)", () => {
  const plan = { weekStart: "2026-12-27", block: { week: 2, phase: "build" }, workouts: [cfDay("W1", BAD)] };
  const opts = { profile: { ...OWNER, schedule: { daysPerWeek: 1, minutesPerSession: 60 } }, today: "2026-12-27" };
  assert.ok(core.validatePlan(plan, opts).warnings.some((w) => w.code === "METCON_WEAK"));
  const none = { ...plan, workouts: [{ ...cfDay("W1", BAD), type: "strength", blocks: cfDay("W1", BAD).blocks.slice(0, 1) }] };
  assert.ok(core.validatePlan(none, opts).warnings.some((w) => w.code === "CF_DAYS"));
  assert.ok(core.validatePlan(none, { ...opts, strictCrossfit: true }).errors.some((w) => w.code === "CF_DAYS"));
});

test("logging: the library id and rep scheme survive the live session", () => {
  const s = core.normalizeSession(core.sessionFromWorkout(cfDay("W1", wodBlock("diane")), { profile: OWNER, today: "2026-12-27" }), { today: "2026-12-27" });
  assert.equal(s.conditioning[0].wod, "diane");
  assert.equal(s.conditioning[0].items[0].scheme, "21-15-9");
  assert.match(s.conditioning[0].description, /^Diane, For time.*21-15-9 /);
});

async function coachFor(agreed, sample) {
  const db = createMockDb();
  await db.doc("data/users/u1/profile").set(clone(OWNER));
  await db.doc("data/users/u1/state").set(clone(STATE));
  await db.doc(`data/users/u1/plans/weeks/${agreed.id}`).set(clone(agreed));
  const store = createStore(db, "u1");
  return { store, coach: createCoach({ runtime: { sample, uid: "u1" }, store, core: { ...core, todayISO: () => TODAY }, catalog, knowledge, now: () => new Date(`${TODAY}T18:00:00Z`) }) };
}

test("generatePlan: the prompt lists workouts, and a filler metcon from the model never reaches the draft", async () => {
  const mock = createMockSample({ delayMs: 0, chunkMs: 0 });
  const prompts = [];
  const sample = Object.assign((i, o) => mock(i, o), mock, { json: async (input) => {
    prompts.push(input);
    if (input.startsWith(TEST_PROMPT_MARKER)) return { score: 9, issues: [], accepted: [], good: "ok" };
    const S = (id, a, b) => ({ title: "Gym", locationId: "home", estMinutes: 45, intent: "i", blocks: [{ kind: "strength", items: [{ exerciseId: a, sets: 3, reps: "5", restSec: 180, heavy: true, alternatives: [b] }] }] });
    const cf = ({ id, ...w }) => w;
    return { focus: "f", rationale: "r", workouts: [S("W1", "back_squat", "front_squat"), { title: "Run", estMinutes: 30, intent: "i", blocks: [{ kind: "run", runType: "easy", totalKm: 3, segments: [{ distanceM: 3000, target: { hrZone: 2 } }] }] }, cf(cfDay("W3", BAD)), S("W4", "bench_press", "dip"), cf(cfDay("W5", BAD, "front_squat"))] };
  } });
  const { coach } = await coachFor(AGREED, sample);
  const { plan } = await coach.generatePlan();
  assert.match(prompts[0], /# CrossFit workouts to choose from/);
  const metcons = plan.workouts.flatMap((w) => w.blocks.filter((b) => b.kind === "conditioning"));
  assert.equal(metcons.length, 2);
  assert.ok(metcons.every((b) => b.wod && getWod(b.wod) && b.targetRpe >= 8 && b.items.some((it) => it.name)));
  assert.notEqual(metcons[0].wod, metcons[1].wod);
  assert.ok(!plan.validation.warnings.some((w) => w.code === "METCON_WEAK"));
  assert.equal(prompts.length, 2, "write and test: a plan that passes needs no improve step");
  assert.equal(plan.review.status, "passed");
});

test("chat: find_metcons lists options and update_plan_workout {metcon} swaps the whole metcon, undoable", async () => {
  const agreed = { ...clone(AGREED), workouts: [cfDay("W1", BAD), cfDay("W2", wodBlock("nancy"), "bench_press")] };
  const results = [];
  const sample = Object.assign(async (_turns, o) => {
    const call = async (name, input) => { const t = o.tools.find((x) => x.name === name); assert.ok(t, name); const r = await t.execute(input, {}); return typeof r === "string" ? JSON.parse(r) : r; };
    const found = await call("find_metcons", { feel: "power", erg: false });
    results.push(found, await call("update_plan_workout", { workoutId: "W1", reason: "better metcon", metcon: found.workouts[0].id }), await call("update_plan_workout", { workoutId: "W2", reason: "x", metcon: "nonsense" }).catch((e) => ({ error: String(e?.message ?? e) })));
    return { text: "Done." };
  }, { json: async () => ({}), limits: async () => ({ maxPromptBytes: 262144, tools: { maxCount: 16 }, modelTiers: ["default"] }) });
  const { coach, store } = await coachFor(agreed, sample);
  const res = await coach.send("The CrossFit workout is super bad, give me a better one");
  assert.equal(res.error, null, JSON.stringify(res));
  assert.ok(results[0].workouts.length >= 3);
  assert.equal(results[1].ok, true, JSON.stringify(results[1]));
  const w = (await store.plans.getAgreed()).workouts[0];
  assert.equal(w.blocks[1].wod, results[0].workouts[0].id);
  assert.equal(w.type, "conditioning");
  assert.equal(w.blocks.length, 2);
  assert.match(JSON.stringify(results[2]), /Unknown metcon/);
  await res.actions.find((a) => a.type === "plan_change").undo();
  assert.equal((await store.plans.getAgreed()).workouts[0].blocks[1].wod, undefined);
});

test("chat: changing the reps of a CrossFit workout changes the owner's version, not Rx", async () => {
  const agreed = { ...clone(AGREED), workouts: [cfDay("W1", wodBlock("diane"))] };
  const results = [];
  const sample = Object.assign(async (_turns, o) => {
    const call = async (input) => { const r = await o.tools.find((x) => x.name === "update_plan_workout").execute(input, {}); return typeof r === "string" ? JSON.parse(r) : r; };
    results.push(await call({ workoutId: "W1", reason: "shoulders tired", changes: [{ exerciseId: "handstand_push_up", reps: "8-6-4" }] }));
    return { text: "Done." };
  }, { json: async () => ({}), limits: async () => ({ maxPromptBytes: 262144, tools: { maxCount: 16 }, modelTiers: ["default"] }) });
  const { coach, store } = await coachFor(agreed, sample);
  await coach.send("Fewer handstand push-ups for me today");
  assert.equal(results[0].ok, true, JSON.stringify(results[0]));
  const b = (await store.plans.getAgreed()).workouts[0].blocks[1];
  assert.equal(b.items[1].scheme, "21-15-9");
  assert.equal(b.items[1].you, "8-6-4");
  assert.ok(isLibraryBlock(b), "still Diane");
});

test("skill reference: the workout list matches the app's library", async () => {
  const { readFileSync } = await import("node:fs");
  const { renderReference, REFERENCE_PATH } = await import("../tools/wod-reference.mjs");
  assert.equal(readFileSync(REFERENCE_PATH, "utf8"), renderReference(), "run: node tools/wod-reference.mjs");
});

test("picker: enough short and enough longer workouts to choose from", () => {
  for (const seed of ["a", "b", "c", "2027-01-03"]) {
    const mins = pick({ seed, limit: 8 }).map((c) => c.minutes);
    assert.equal(mins.length, 8);
    assert.ok(mins.filter((m) => m <= 10).length >= 3, `${seed}: ${mins}`);
    assert.ok(mins.filter((m) => m > 10).length >= 3, `${seed}: ${mins}`);
  }
});
