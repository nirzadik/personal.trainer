// 2026-12: progress per workout, muscle coverage, something different, strict maxes, ask the coach (docs/research/26-28)
import { test } from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/core.js";
import { getExercise, equipmentCheck } from "../src/catalog.js";
import { withRepRange, progressionText, coverageText, buildTestPrompt } from "../src/prompts/plan.js";
import { strictMaxes, strictSetSize, withOwnerVersion, wodBlock, metconMinutes, rxShaped } from "../src/wods.js";
import { condLoadText } from "../src/metcon.js";
import { pickWods } from "../src/wod-picker.js";
import { checkMetcon, designToWod, designBrief } from "../src/metcon-design.js";
import { askCoachText } from "../src/ui/quicklog.js";

const TODAY = "2026-12-28";
const sets = (kg, reps, n = 3, extra = {}) => Array.from({ length: n }, () => ({ type: "work", loadKg: kg, reps, ...extra }));
const ses = (date, entries) => ({ id: date, date, status: "done", type: "strength", strength: entries.map(([exerciseId, s, feedback = "fine"]) => ({ exerciseId, sets: s, feedback, targetRir: 2 })) });
const item = (exerciseId, reps, o = {}) => ({ exerciseId, sets: 3, reps, targetRir: 2, progression: "double", incrementKg: 2.5, ...o });
const wk = (items, o = {}) => ({ id: "W1", title: "Full body", type: "strength", blocks: [{ kind: "strength", items }], ...o });
const IDS = ["back_squat", "bench_press", "barbell_row", "romanian_deadlift", "overhead_press", "front_squat"];
const allReady = [ses("2026-12-21", IDS.map((id) => [id, sets(60, 8)]))];
const profile = { sex: "male", weightKg: 80, experience: { level: "intermediate" } };
const upKinds = (map) => [...map.values()].map((t) => t.reason);

test("at most two loads go up in one workout, three for a novice, none in a deload week", () => {
  const w = wk(IDS.map((id) => item(id, "6-8")));
  const n = (opts) => upKinds(core.workoutTargets(allReady, w, { today: TODAY, profile, ...opts })).filter((r) => r === "add_load").length;
  assert.equal(upKinds(new Map(w.blocks[0].items.map((it) => [it, core.nextTarget(allReady, it, { today: TODAY })]))).filter((r) => r === "add_load").length, 6, "each alone is ready");
  assert.equal(n(), 2);
  assert.equal(n({ profile: { ...profile, experience: { level: "novice" } } }), 3);
  assert.equal(n({ phase: "deload" }), 0);
  const held = [...core.workoutTargets(allReady, w, { today: TODAY, profile }).values()].filter((t) => t.reason === "turn_hold");
  assert.equal(held.length, 4);
  assert.deepEqual([held[0].loadKg, held[0].reps, held[0].ready], [60, "8", 62.5]);
  assert.match(held[0].note, /Repeat 60 kg × 8/);
});

test("the turn rotates: what has waited longest goes first, heavy lifts get a head start", () => {
  const history = ["2026-12-07", "2026-12-11", "2026-12-14", "2026-12-18"].map((d, i) => ses(d, [["back_squat", sets(100 + i * 2.5, 5)], ["bench_press", sets(80 + i * 2.5, 5)], ["barbell_row", sets(50, 10)]]));
  const items = [item("back_squat", "5", { heavy: true }), item("bench_press", "5", { heavy: true }), item("barbell_row", "8-10")];
  const t = core.workoutTargets(history, wk(items), { today: TODAY, profile });
  assert.equal(t.get(items[2]).reason, "add_load", "four times the same load: its turn");
  assert.equal([...t.values()].filter((x) => x.reason === "add_load").length, 2);
});

test("a third of the known exercises repeats when only reps would go up", () => {
  const h = [ses("2026-12-21", IDS.map((id) => [id, sets(60, 6)]))];
  const t = upKinds(core.workoutTargets(h, wk(IDS.map((id) => item(id, "6-8"))), { today: TODAY, profile }));
  assert.equal(t.filter((r) => r === "add_reps").length, 4);
  assert.equal(t.filter((r) => r === "turn_hold").length, 2);
});

test("a big dumbbell step is earned with extra reps; added load on bodyweight moves counts the body", () => {
  const one = (id, kg, reps, range, extra = {}) => core.nextTarget([ses("2026-12-21", [[id, sets(kg, reps, 2, extra)]])], item(id, range), { today: TODAY, profile });
  const small = one("rear_delt_fly", 10, 15, "12-15");
  assert.deepEqual([small.reason, small.loadKg, small.reps], ["add_reps", 10, "16/16"]);
  assert.equal(one("rear_delt_fly", 10, 17, "12-15").loadKg, 12.5);
  assert.equal(one("dumbbell_row", 30, 12, "8-12").loadKg, 32.5);
  const row = core.nextTarget([ses("2026-12-21", [["barbell_row", sets(30, 10)]])], item("barbell_row", "8-10", { incrementKg: 5 }), { today: TODAY });
  assert.equal(row.loadKg, 32.5, "5 kg on 30 is too much: the smaller step");
  const pull = wk([item("pull_up", "4-5")]);
  const rep = core.progressionReport({ workouts: [pull] }, [ses("2026-12-21", [["pull_up", sets(20, 5, 3, { bodyweight: true })]])], { today: TODAY, profile });
  assert.equal(rep[0].rows[0].change, "load +2.5 kg (+2.5%)");
});

test("the saved plan never carries more load than the target the owner sees", () => {
  const plan = { block: { phase: "build" }, workouts: [wk(IDS.map((id) => item(id, "6-8", { loadKg: 62.5 })))] };
  const loads = core.capPlanLoads(plan, allReady, { today: TODAY, profile }).workouts[0].blocks[0].items.map((i) => i.loadKg);
  assert.equal(loads.filter((x) => x === 62.5).length, 2);
  assert.equal(loads.filter((x) => x === 60).length, 4);
});

test("live workout prefills the capped targets", () => {
  const s = core.sessionFromWorkout(wk(IDS.map((id) => item(id, "6-8"))), { sessions: allReady, today: TODAY, profile });
  assert.equal(s.strength.filter((e) => e.sets[0].loadKg === 62.5).length, 2);
});

test("a fixed number on a double-progression accessory becomes a range around where they are", () => {
  assert.equal(withRepRange(item("barbell_row", "10")).reps, "10-12");
  assert.equal(withRepRange(item("rear_delt_fly", "13")).reps, "12-15");
  assert.equal(withRepRange(item("dumbbell_bench_press", "10"), "", 9).reps, "8-10");
  for (const [it, label] of [[item("back_squat", "5", { heavy: true })], [item("back_squat", "5", { progression: "rpe" })], [item("barbell_row", "8-10")], [item("hang_power_clean", "2"), "Power"], [{ exerciseId: "plank", durationSec: 40 }], [item("dead_bug", "10")]]) {
    assert.equal(withRepRange(it, label).reps, it.reps);
  }
});

test("the tester gets the changes per workout", () => {
  const plan = { workouts: [wk(IDS.map((id) => item(id, "6-8")))] };
  const progression = core.progressionReport(plan, allReady, { today: TODAY, profile });
  const text = progressionText(progression);
  assert.match(text, /^W1 Full body: 2 loads up, 2 of 6 known exercises up/);
  assert.match(text, /waits its turn/);
  const prompt = buildTestPrompt({ today: TODAY, weekStart: "2026-12-27", workoutCount: 1, plan, progression, testRules: "rules", profile });
  assert.match(prompt, /Load and reps per workout: last time → this plan/);
});

test("plan check: something different; arms are never a rule", () => {
  const strengthDay = (id, extra = []) => wk([item("back_squat", "5", { heavy: true, sets: 4 }), item("bench_press", "5", { heavy: true, sets: 4 }), ...extra], { id });
  const plan = (extra, more = []) => ({ weekStart: "2026-12-27", block: { phase: "build", week: 2 }, workouts: [strengthDay("W1", extra), strengthDay("W2", extra), { id: "W3", title: "Run", type: "run", blocks: [{ kind: "run", segments: [] }, ...more] }] });
  const codes = (p, previousPlan = null) => core.validatePlan(p, { profile, today: TODAY, previousPlan }).warnings.map((x) => x.code);
  assert.ok(!codes(plan([])).some((c) => /ARM/.test(c)), "no curls, no warning: coverage is the tester's call");
  const arms = [item("incline_dumbbell_curl", "10-12", { sets: 2 }), item("overhead_triceps_extension", "10-12", { sets: 2 })];
  assert.ok(codes(plan(arms), plan(arms)).includes("NO_CHANGE_UP"));
  assert.ok(!codes(plan(arms)).includes("NO_CHANGE_UP"), "first plan: nothing to compare");
  assert.ok(!codes(plan(arms, [{ kind: "mobility", minutes: 10, items: [] }]), plan(arms)).includes("NO_CHANGE_UP"));
});

test("the tester sees which muscles the week trains, least first", () => {
  const plan = { workouts: [
    wk([item("bench_press", "5", { sets: 4 }), item("barbell_row", "8-10", { sets: 4 }), item("back_squat", "5", { sets: 4 })]),
    { id: "W2", title: "Metcon", type: "conditioning", blocks: [{ kind: "conditioning", format: "AMRAP", items: [{ exerciseId: "wall_ball", reps: 15 }] }] },
  ] };
  const rows = core.muscleCoverage(plan);
  const of = (m) => rows.find((r) => r.muscle === m);
  assert.deepEqual([of("chest").sets, of("chest").direct], [4, 4]);
  assert.deepEqual([of("triceps").sets, of("triceps").direct], [2, 0], "a helper muscle counts as half a set");
  assert.deepEqual([of("calves").sets, of("calves").direct], [0, 0]);
  assert.deepEqual(of("quads").metcons, ["W2"]);
  const text = coverageText(rows).split("\n");
  assert.match(text[0], /^\d+ of 13 muscles get 4\+ sets/);
  assert.match(text[1], /: 0 \(0 as the main muscle\)/);
  assert.equal(coverageText([]), "");
  const prompt = buildTestPrompt({ today: TODAY, weekStart: "2026-12-27", workoutCount: 2, plan, coverage: rows, testRules: "rules", profile });
  assert.match(prompt, /# Sets per muscle this week \(computed by the app\)\n\d+ of 13/);
});

test("new arm, gymnastics and mobility exercises fit a dumbbell + bar + dip-bar home gym", () => {
  const kit = new Set(["dumbbells", "barbell", "bench", "adjustable_bench", "pullup_bar", "dip_bars", "parallettes", "kettlebell"]);
  for (const id of ["concentration_curl", "spider_curl", "zottman_curl", "tate_press", "freestanding_handstand", "crow_stand", "support_hold", "tuck_front_lever_hold", "skin_the_cat", "jefferson_curl"]) {
    assert.ok(getExercise(id), id);
    assert.ok(equipmentCheck(getExercise(id), kit).ok, id);
  }
});

const crossfitter = {
  ...profile, experience: { level: "intermediate", conditioning: { experience: "regular" }, knownLifts: [{ exerciseId: "handstand_push_up", loadKg: null, reps: 5, rir: 0 }] },
  goals: { modalities: { conditioning: true, strength: true } }, preferences: { crossfit: { avoid: ["kipping", "double_under"], intensity: "hard" } },
};
test("a strict max sets the owner's version, never the Rx workout", () => {
  assert.deepEqual(strictMaxes(crossfitter), { handstand_push_up: 5 });
  assert.deepEqual(strictMaxes(profile, [ses("2026-12-01", [["handstand_push_up", sets(null, 7)]])]), {}, "logged sets alone aren't a max");
  assert.deepEqual(strictMaxes(crossfitter, [ses("2026-12-01", [["handstand_push_up", sets(null, 7)]])]), { handstand_push_up: 7 });
  assert.equal(strictSetSize(5).text, "2-3");
  const hspu = (b) => b.items.find((i) => i.exerciseId === "handstand_push_up");
  const own = (max) => withOwnerVersion(wodBlock("diane"), { maxes: { handstand_push_up: max }, avoid: ["kipping"] });
  for (const max of [2, 5, 25]) assert.equal(hspu(own(max)).scheme, "21-15-9", "Rx stays as CrossFit wrote it");
  assert.equal(hspu(own(5)).you, "10-7-4");
  assert.equal(hspu(own(5)).youNote, "sets of 2-3");
  assert.equal(hspu(own(2)).you, "5-3-2");
  assert.equal(hspu(own(25)).you, undefined, "a big max does it Rx");
  assert.ok(metconMinutes(own(5)) > metconMinutes(wodBlock("diane")));
  const ids = new Set(Array.from({ length: 25 }, (_, i) => pickWods({ profile: crossfitter, today: TODAY, seed: `s${i}` })).flat().map((c) => c.id));
  assert.ok(["run_hspu", "diane", "snatch_hspu", "jt", "clean_hspu_10_2"].some((id) => ids.has(id)), "a low max no longer hides the real workouts");
});

test("a new metcon is judged at Rx, and the owner's version comes beside it", () => {
  const { entry } = designToWod({ name: "Wall Queue", type: "classic", format: "RFT", rounds: 5, items: [{ exerciseId: "handstand_push_up", amount: "8" }, { exerciseId: "power_clean", amount: "6", rxKg: 84 }, { exerciseId: "toes_to_bar", amount: "12" }], stimulus: "Steady and strong", partA: ["pull_up"] });
  assert.ok(entry);
  assert.equal(entry.items[1][2].rx, 84);
  assert.deepEqual(checkMetcon(entry, { profile: crossfitter }).issues.filter((x) => /max of/.test(x.text)), []);
  assert.ok(checkMetcon(entry, { profile: crossfitter }).ok);
  const mine = withOwnerVersion(wodBlock(entry), { maxes: { handstand_push_up: 5 }, avoid: ["kipping"], entry });
  assert.deepEqual(mine.items.map((i) => [i.reps, i.you ?? null]), [[8, "4"], [6, null], [12, "6"]]);
  assert.deepEqual(withOwnerVersion(wodBlock(entry), { avoid: [], entry }).items.map((i) => i.you ?? null), [null, null, null], "someone who kips does it as written");
  assert.ok(!/strict max|1RM estimates/.test(designBrief({ profile: crossfitter })));
});

test("a plan saved before the change shows today's Rx with its old reps as the owner's", () => {
  const old = wodBlock("diane");
  Object.assign(old.items[1], { scheme: "10-7-4", notes: "sets of 2-3" });
  delete old.items[1].you;
  const now = rxShaped(old);
  assert.equal(now.items[1].scheme, "21-15-9");
  assert.equal(now.items[1].you, "10-7-4");
  assert.equal(now.items[1].youNote, "sets of 2-3");
  old.items[1].scheme = "8-6-4";
  assert.equal(rxShaped(old), old, "an owner's own change stays");
});

test("the log of a scaled metcon holds the reps the owner does", () => {
  const w = { id: "W1", title: "CrossFit", type: "conditioning", blocks: [withOwnerVersion(wodBlock("diane"), { maxes: { handstand_push_up: 5 }, avoid: ["kipping"] })] };
  const c = core.sessionFromWorkout(w, { sessions: [], today: TODAY, profile: crossfitter }).conditioning[0];
  assert.equal(c.items[1].scheme, "10-7-4");
  assert.match(c.description, /10-7-4 Handstand/);
  assert.equal(condLoadText({ ...w.blocks[0].items[1] }), "Rx 21-15-9 · You 10-7-4, sets of 2-3");
});

test("ask the coach: a ready start of the question", () => {
  assert.equal(askCoachText({ name: "Back Squat", where: "Full body A", facts: ["4 × 5 · aim RIR 2", null, "target 102.5 kg × 5"] }), "About Back Squat (Full body A, 4 × 5 · aim RIR 2, target 102.5 kg × 5): ");
  assert.equal(askCoachText({ name: "Plank" }), "About Plank: ");
});
