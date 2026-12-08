// Never "I don't know the weight" (CONTRACT-v4 Agent F): core.estimateLoad gives every loaded exercise a start load
// and a range (own log → own baseline → related lift → bodyweight standard), nextTarget / sessionFromWorkout use it
// for first exposures, the prompts never print "no load yet", get_exercise_info returns it, and the rules and the
// skill tell the coach to always give a number or a range.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as core from "../src/core.js";
import * as catalog from "../src/catalog.js";
import * as knowledge from "../src/knowledge/index.js";
import { RATIOS, ANCHORS } from "../src/load-ratios.js";
import { formatStrengthItem, buildReviewSnapshot } from "../src/prompts/context.js";
import { buildPlanPrompt } from "../src/prompts/plan.js";
import { createStore } from "../src/store.js";
import { createMockDb } from "../src/store-mock.js";
import { createCoach } from "../src/brain.js";

const TODAY = "2026-12-08";
const NOW = () => new Date(2026, 11, 8, 18, 0, 0);
const SKILL = new URL("../../.claude/skills/personal-trainer/", import.meta.url);

/** The owner (CONTRACT-v4): male, 28, 70 kg, intermediate CrossFitter; bench 90×5 and back squat 100×5 in the profile. */
const OWNER = {
  onboarded: true, name: "Owner", sex: "male", age: 28, heightCm: 173, weightKg: 70,
  goals: { primary: "strength + crossfit", modalities: { strength: true, running: true, conditioning: true } },
  schedule: { daysPerWeek: 4, minutesPerSession: 60 },
  equipment: { defaultLocationId: "home", locations: [
    { id: "home", name: "Home", items: ["dumbbells", "kettlebell", "bench", "adjustable_bench", "pullup_bar", "plyo_box"], dumbbellMaxKg: 30, kettlebellsKg: [20] },
    { id: "box", name: "CrossFit box", items: ["barbell", "plates", "squat_rack", "bench", "dumbbells", "kettlebell", "rower", "wall_ball", "pullup_bar", "rings", "plyo_box"], dumbbellMaxKg: 40, kettlebellsKg: [12, 16, 20, 24, 32] },
  ] },
  experience: { level: "intermediate", trainingAgeYears: 5, knownLifts: [
    { exerciseId: "bench_press", loadKg: 90, reps: 5, rir: null, date: "2026-11-01" },
    { exerciseId: "back_squat", loadKg: 100, reps: 5, rir: null, date: "2026-11-01" },
  ] },
  preferences: { likes: [], dislikes: [] }, injuries: [],
};
const set = (loadKg, reps, rir = 2) => ({ type: "work", loadKg, reps, rir });
/** The owner's recent logs: deadlift 100×5, OHP 55×5, DB row 30×8, BSS 19.5×8, DB bench 30×8. */
const LOGS = [
  { id: "2026-12-01-aaaaaa", date: "2026-12-01", status: "done", type: "strength", strength: [
    { exerciseId: "deadlift", name: "Deadlift", sets: [set(100, 5), set(100, 5), set(100, 5)] },
    { exerciseId: "overhead_press", name: "Overhead Press", sets: [set(55, 5), set(55, 5)] },
    { exerciseId: "dumbbell_row", name: "Dumbbell Row", sets: [set(30, 8), set(30, 8)] },
  ] },
  { id: "2026-12-03-bbbbbb", date: "2026-12-03", status: "done", type: "strength", strength: [
    { exerciseId: "bulgarian_split_squat", name: "Bulgarian Split Squat", sets: [set(19.5, 8), set(19.5, 8)] },
    { exerciseId: "dumbbell_bench_press", name: "Dumbbell Bench Press", sets: [set(30, 8), set(30, 8)] },
  ] },
];
const OPT = { sessions: LOGS, profile: OWNER, today: TODAY };
const inRange = (e, kg) => e.lo <= kg && kg <= e.hi;
const isLoaded = (ex) => catalog.usesExternalLoad(ex) && ex.unit !== "reps";

// ---------------------------------------------------------------- the owner's EMOM (2026-12-08)

test("owner: hang power clean, DB thruster and DB snatch get numbers from their lifts, and the ranges hold what they used", () => {
  const clean = core.estimateLoad("hang_power_clean", { ...OPT, reps: 3, rir: 3, locationId: "box" });
  assert.deepEqual([clean.loadKg, clean.lo, clean.hi, clean.basis], [65, 57.5, 72.5, "related_lift"]);
  assert.match(clean.from, /back_squat 100×5 \(profile\)/);
  assert.ok(inRange(clean, 60), "the owner did 60 kg");
  assert.ok(clean.lo > 50, "not the too-conservative 40-50 kg the coach gave");

  const thruster = core.estimateLoad("dumbbell_thruster", { ...OPT, reps: 8, rir: 3, locationId: "box" });
  assert.deepEqual([thruster.loadKg, thruster.lo, thruster.hi, thruster.perHand], [20, 17.5, 22.5, true]);
  assert.match(thruster.from, /overhead_press 55×5 \(logged 2026-12-01\)/);
  assert.ok(inRange(thruster, 17.5), "the owner did 2 × 17.5 kg");
  assert.match(thruster.note, /per hand/);

  const snatch = core.estimateLoad("dumbbell_snatch", { ...OPT, reps: 8, rir: 3, locationId: "box" });
  assert.deepEqual([snatch.loadKg, snatch.lo, snatch.hi, snatch.perHand], [20, 17.5, 22.5, false]);
  assert.ok(inRange(snatch, 17.5), "the owner did 17.5 kg");
  assert.match(snatch.note, /one dumbbell/);

  for (const e of [clean, thruster, snatch]) {
    assert.match(e.note, /^Start at [\d.]+ kg.*range [\d.]+-[\d.]+ kg.*go up a step.*go down/);
    assert.doesNotMatch(e.note, /don't know|can't|no history|unknown/i);
  }
});

test("a brand-new profile with only sex, weight and level still gets numbers (bodyweight standards, wider range)", () => {
  const fresh = { sex: "male", weightKg: 70, experience: { level: "intermediate" } };
  const out = Object.fromEntries(["hang_power_clean", "dumbbell_thruster", "dumbbell_snatch", "back_squat", "bench_press", "dumbbell_row"]
    .map((id) => [id, core.estimateLoad(id, { profile: fresh, reps: 8, rir: 2, today: TODAY })]));
  for (const [id, e] of Object.entries(out)) {
    assert.equal(e.basis, "bodyweight_standard", id);
    assert.ok(e.loadKg > 0 && e.lo < e.loadKg && e.loadKg < e.hi, `${id} ${JSON.stringify(e)}`);
    assert.match(e.from, /standard: intermediate male 70 kg/);
  }
  // back squat 1.5 × 70 = 105 kg 1RM → 8 reps @ RIR 2 ≈ 80 kg; bench 1.2 × 70 = 84 → 62.5 kg
  assert.equal(out.back_squat.loadKg, 80);
  assert.equal(out.bench_press.loadKg, 62.5);
  // a woman and a novice start lighter; no sex, weight or level at all is still a number
  const female = core.estimateLoad("back_squat", { profile: { sex: "female", weightKg: 70, experience: { level: "intermediate" } }, reps: 8, today: TODAY });
  const novice = core.estimateLoad("back_squat", { profile: { sex: "male", weightKg: 70, experience: { level: "novice" } }, reps: 8, today: TODAY });
  assert.ok(female.loadKg < out.back_squat.loadKg && novice.loadKg < out.back_squat.loadKg);
  const empty = core.estimateLoad("dumbbell_thruster", { profile: {}, today: TODAY });
  assert.ok(empty.loadKg >= 2.5 && empty.basis === "bodyweight_standard");
});

test("never null for a loaded catalog exercise; bodyweight ones return null with basis bodyweight", () => {
  const missing = [];
  for (const ex of catalog.EXERCISES) {
    const e = core.estimateLoad(ex.id, { profile: {}, today: TODAY });
    if (isLoaded(ex) && e.loadKg == null && e.basis !== "band") missing.push(ex.id);
    if (isLoaded(ex) && e.loadKg != null) assert.ok(e.lo <= e.loadKg && e.loadKg <= e.hi, ex.id);
  }
  assert.deepEqual(missing, []);
  for (const id of ["pull_up", "push_up", "plank", "bulgarian_split_squat"]) {
    if (!catalog.getExercise(id)) continue;
    const e = core.estimateLoad(id, { profile: OWNER, today: TODAY });
    assert.deepEqual([e.loadKg, e.basis], [null, "bodyweight"], id);
  }
  // every ratio entry names catalog exercises and reaches an anchor lift (so a standard always applies)
  for (const [id, spec] of Object.entries(RATIOS)) {
    assert.ok(catalog.getExercise(id), `ratio for unknown ${id}`);
    const refs = spec.split(/\s+/).map((t) => t.split(":")[0]);
    for (const r of refs) assert.ok(catalog.getExercise(r), `${id} → unknown ${r}`);
    assert.ok(ANCHORS.includes(id) || refs.some((r) => ANCHORS.includes(r)), `${id} has no anchor lift`);
  }
  assert.equal(core.estimateLoad("no_such_lift_xyz", { today: TODAY }).basis, "unknown");
});

test("source order: own log beats own baseline beats related lifts; an anchor is inferred from any related log", () => {
  const logged = [...LOGS, { id: "2026-12-05-cccccc", date: "2026-12-05", status: "done", strength: [{ exerciseId: "hang_power_clean", sets: [set(70, 3, 2), set(70, 3, 2)] }] }];
  const h = core.estimateLoad("hang_power_clean", { ...OPT, sessions: logged, reps: 3, rir: 2 });
  assert.equal(h.basis, "history");
  assert.equal(h.loadKg, 70);
  assert.match(h.note, /from your log/);

  const own = core.estimateLoad("bench_press", { ...OPT, reps: 5, rir: 2, locationId: "box" });
  assert.equal(own.basis, "profile");
  assert.equal(own.loadKg, 87.5); // 90×5 @ RIR 1 → e1RM 108 → 5 @ 2 ≈ 88.6

  // only a DB bench logged: bench is inferred from it, the incline barbell from that
  const dbOnly = [LOGS[1]];
  const incline = core.estimateLoad("incline_bench_press", { sessions: dbOnly, profile: { sex: "male", weightKg: 70 }, reps: 8, today: TODAY });
  assert.equal(incline.basis, "related_lift");
  assert.match(incline.from, /dumbbell_bench_press 30×8/);
});

test("equipment caps and implements: home DBs ≤ 30 kg, the one 20 kg kettlebell, barbell rounding", () => {
  const carry = core.estimateLoad("farmer_carry", { ...OPT, locationId: "home" });
  assert.equal(carry.loadKg, 30);
  assert.equal(carry.hi, 30);
  assert.match(carry.note, /heaviest dumbbell \(30 kg\)/);
  const swing = core.estimateLoad("kettlebell_swing", { ...OPT, reps: 15, locationId: "home" });
  assert.deepEqual([swing.loadKg, swing.lo, swing.hi], [20, 20, 20]);
  assert.match(swing.note, /only kettlebell is 20 kg/);
  const boxSwing = core.estimateLoad("kettlebell_swing", { ...OPT, reps: 15, locationId: "box" });
  assert.ok([12, 16, 20, 24, 32].includes(boxSwing.loadKg));
  const pc = core.estimateLoad("power_clean", { profile: { sex: "female", weightKg: 50, experience: { level: "novice" } }, reps: 5, today: TODAY });
  assert.ok(pc.loadKg >= 20 && pc.loadKg % 2.5 === 0, "a barbell lift starts at the empty bar at least");
  const wb = core.estimateLoad("wall_ball", { profile: OWNER, today: TODAY });
  assert.deepEqual([wb.loadKg, wb.lo, wb.hi], [9, 6, 9]);
});

// ---------------------------------------------------------------- first exposures in the app

test("nextTarget: a first exposure gets the estimate, its range and a 'first time' note instead of a null load", () => {
  const item = { exerciseId: "front_squat", sets: 4, reps: "5", targetRir: 2, loadKg: null, progression: "double", incrementKg: 2.5 };
  const t = core.nextTarget(LOGS, item, { today: TODAY, profile: OWNER, locationId: "box" });
  assert.equal(t.reason, "no_history");
  assert.deepEqual([t.loadKg, t.lo, t.hi, t.basis], [82.5, 72.5, 92.5, "related_lift"]);
  assert.match(t.note, /^First time: start at 82\.5 kg, range 72\.5-92\.5 kg; adjust by the first set's feel/);
  // a timed carry with no history: a start load too
  const carry = core.nextTarget(LOGS, { exerciseId: "farmer_carry", sets: 3, durationSec: 40, targetRir: 2, loadKg: null }, { today: TODAY, profile: OWNER, locationId: "home" });
  assert.deepEqual([carry.reason, carry.loadKg, carry.durationSec, carry.reps], ["no_history", 30, 40, null]);
  assert.match(carry.note, /^First time: start at 30 kg per hand.* for 40 s per set/);
  // bodyweight: unchanged (no load)
  const pull = core.nextTarget(LOGS, { exerciseId: "pull_up", sets: 3, reps: "5-8", targetRir: 2 }, { today: TODAY, profile: OWNER });
  assert.equal(pull.loadKg, null);
});

test("sessionFromWorkout (workout sheet prefill) fills first-time loads from the estimate at the workout's location", () => {
  const w = { id: "W2", title: "Power", locationId: "home", blocks: [{ kind: "strength", items: [
    { exerciseId: "dumbbell_thruster", sets: 3, reps: "8", targetRir: 3, loadKg: null },
    { exerciseId: "goblet_squat", sets: 3, reps: "10", targetRir: 2, loadKg: null },
  ] }] };
  const d = core.sessionFromWorkout(w, { sessions: LOGS, today: TODAY, profile: OWNER });
  assert.deepEqual(d.strength.map((e) => e.sets[0].loadKg), [20, 27.5]);
  assert.ok(d.strength.every((e) => e.sets.every((s) => s.loadKg != null && !s.bodyweight)));
  assert.match(d.strength[0].target.note, /First time: start at 20 kg per hand/);
});

test("prompts: targets print the estimate and range, never 'no load yet'", () => {
  const t = core.nextTarget(LOGS, { exerciseId: "hang_power_clean", sets: 5, reps: "3", targetRir: 3 }, { today: TODAY, profile: OWNER, locationId: "box" });
  const line = formatStrengthItem({ exerciseId: "hang_power_clean", sets: 5, reps: "3", targetRir: 3, target: t });
  assert.match(line, /target 65 kg \(range 57\.5-72\.5\) × 3/);
  assert.doesNotMatch(line, /no load/);
  const bw = formatStrengthItem({ exerciseId: "pull_up", sets: 3, reps: "5", target: { loadKg: null, reps: "5", note: "" } });
  assert.doesNotMatch(bw, /no load/);

  const snap = buildReviewSnapshot({ today: TODAY, profile: OWNER, session: LOGS[0], exercises: [{ exerciseId: "hang_power_clean", feedback: null, target: t }] });
  assert.match(snap, /- hang_power_clean: next 65 kg \(range 57\.5-72\.5\) × 3/);

  const prompt = buildPlanPrompt({ rules: "R", today: TODAY, weekStart: "2026-12-06", profile: OWNER, workoutCount: 3, minutesPerSession: 60,
    targets: [{ exerciseId: "hang_power_clean", loadKg: 65, reps: "3", lo: 57.5, hi: 72.5, note: t.note }, { exerciseId: "pull_up", loadKg: null, reps: "5" }] });
  const text = typeof prompt === "string" ? prompt : JSON.stringify(prompt);
  assert.match(text, /hang_power_clean: 65 kg × 3 \(first time: start load; range 57\.5-72\.5/);
  assert.match(text, /bodyweight \(no external load\): pull_up/);
  assert.doesNotMatch(text, /no load yet/);
});

test("get_exercise_info returns the app's startLoad for the owner's metcon movements", async () => {
  const calls = [];
  const sample = async (input, options = {}) => {
    calls.push(options);
    const tool = (options.tools ?? []).find((x) => x.name === "get_exercise_info");
    const r = await tool.execute({ query: "dumbbell thruster", reps: 8, rir: 3 }, { signal: new AbortController().signal });
    sample.result = r;
    return { text: "Start at 20 kg per hand." };
  };
  sample.limits = async () => ({ maxPromptBytes: 262144, tools: { maxCount: 16 }, modelTiers: ["default", "complex", "quick"] });
  const store = createStore(createMockDb(), "u1", { now: NOW });
  await store.profile.set(OWNER);
  for (const s of LOGS) await store.sessions.add(core.normalizeSession(s, { today: TODAY }));
  const coach = createCoach({ runtime: { sample, uid: "u1" }, store, core, catalog, knowledge, now: NOW });
  await coach.send("What weight for DB thrusters in the EMOM?");
  const r = typeof sample.result === "string" ? JSON.parse(sample.result) : sample.result;
  const res = r.result ?? r;
  assert.equal(res.startLoad.kg, 20);
  assert.deepEqual([res.startLoad.lo, res.startLoad.hi, res.startLoad.perHand], [17.5, 22.5, true]);
});

// ---------------------------------------------------------------- rules and skill text

test("rules: always a number or a range, never 'no history'; budgets kept", () => {
  assert.match(knowledge.CHAT_RULES, /A weight is always a number\.\*\* Never say you can't give one, don't know it, or have no history/);
  assert.match(knowledge.CHAT_RULES, /get_exercise_info with reps and rir/);
  assert.doesNotMatch(knowledge.CHAT_RULES, /Missing → say so/);
  assert.match(knowledge.REVIEW_RULES, /a weight is always a number or range, never "no data"/);
  assert.match(knowledge.PLAN_RULES, /no load is ever "unknown"/);
  assert.doesNotMatch(knowledge.PLAN_RULES, /a calibration note\./);
  assert.match(knowledge.COMMENT_RULES, /never say a weight is unknown/);
  assert.match(knowledge.ONBOARDING_RULES, /estimates every other start weight/);
  assert.ok(Buffer.byteLength(knowledge.CHAT_RULES) <= 14 * 1024);
  assert.ok(Buffer.byteLength(knowledge.REVIEW_RULES) <= 3 * 1024);
  assert.ok(Buffer.byteLength(knowledge.PLAN_RULES) <= 48 * 1024);
});

test("skill: SKILL.md, programming.md, coaching-and-checkins.md and exercise-library.md carry the rule and the ratio table", () => {
  const read = (p) => readFileSync(new URL(p, SKILL), "utf8");
  assert.match(read("SKILL.md"), /A weight is always a number\.\*\* Never say you can't give one/);
  assert.match(read("SKILL.md"), /`estimate 100 5/);
  const prog = read("references/programming.md");
  assert.match(prog, /### Starting loads without history: always give a number/);
  assert.match(prog, /Power clean · hang power clean · squat clean \| 0\.68 · 0\.65 · 0\.78 × back squat/);
  assert.match(read("references/coaching-and-checkins.md"), /Never "I can't give you weights" or "there's no history yet"/);
  assert.match(read("references/exercise-library.md"), /Never leave the load blank or "unknown"/);
});
