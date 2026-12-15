// RIR-free logging (2026-12, Agent J). Owner: "Remove the RIR from the exercises, just write down for each exercise
// what RIR the coach is aiming to and let me fill in the load and reps." Refinement: the plan's aim is the primary
// signal (load × reps without an RIR = trained at the aim); Easy / Fine / Hard nudges it; an RIR stated in the notes
// is saved by the post-workout review (update_session) and overrides the assumption.
// Real core, catalog, store (mock db) and brain with a scripted `sample`.

import test from "node:test";
import assert from "node:assert/strict";

import * as core from "../src/core.js";
import * as catalog from "../src/catalog.js";
import * as knowledge from "../src/knowledge/index.js";
import { createStore } from "../src/store.js";
import { createMockDb } from "../src/store-mock.js";
import { createCoach, fillTargetRir } from "../src/brain.js";
import { TOOL_SPECS } from "../src/prompts/tools.js";
import { reviewGaps } from "../src/prompts/context.js";
import { formatSessionCompact, entryTags } from "../src/prompts/util.js";
import { aimText, feelHint } from "../src/ui/quicklog.js";

const TODAY = "2026-12-11";
const NOW = () => new Date(2026, 11, 11, 19, 0, 0);
const set = (loadKg, reps, rir = null) => ({ type: "work", loadKg, bodyweight: false, reps, rir });
/** One logged exposure of an exercise as the app now stores it: no RIR per set, the aim on the entry. */
function logged(date, exerciseId, sets, { targetRir = 2, feedback = null, id } = {}) {
  return core.normalizeSession({
    id: id ?? `${date}-${exerciseId.slice(0, 6).padEnd(6, "x")}`, date, status: "done", type: "strength",
    strength: [{ exerciseId, targetRir, feedback, sets }],
  }, { today: TODAY });
}
const ITEM = { exerciseId: "bench_press", sets: 3, reps: "8-10", targetRir: 2, progression: "double", incrementKg: 2.5 };

// ---------------------------------------------------------------- effectiveRir
// 2026-12 (docs/research/20): Hard reads min(aim − 1, 1) and Easy max(aim + 2, 4) (was aim − 1 / aim + 2); see rir-sets-2026-12.test.mjs
test("effectiveRir: logged RIR wins; else the aim (default 2), Hard → min(aim − 1, 1), Easy → max(aim + 2, 4), Fine / untagged → aim", () => {
  assert.equal(core.effectiveRir({ rir: 0 }, { targetRir: 3, feedback: "easy" }), 0, "a stored RIR always wins");
  assert.equal(core.effectiveRir({ rir: null }, { targetRir: 3 }), 3);
  assert.equal(core.effectiveRir({ rir: null }, { targetRir: 3, feedback: "fine" }), 3);
  assert.equal(core.effectiveRir({ rir: null }, { targetRir: 3, feedback: "hard" }), 1, "Hard ≈ 0-1 RIR, not 2 (Fine)");
  assert.equal(core.effectiveRir({ rir: null }, { targetRir: 2, feedback: "easy" }), 4);
  assert.equal(core.effectiveRir({ rir: null }, { targetRir: 0, feedback: "hard" }), 0, "never below 0");
  assert.equal(core.effectiveRir({ rir: null }, {}), 2, "no aim anywhere: RIR 2");
  assert.equal(core.effectiveRir({ rir: null }, { feedback: "tough" }, 3), 1, "the plan item's aim as fallback; synonyms map");
  assert.equal(core.effectiveRir({ rir: "" }, { targetRir: "1-2" }), 1, "a range aim reads as its low end");
  assert.deepEqual(core.rirInfo({ rir: null }, { targetRir: 2, feedback: "hard" }), { rir: 1, source: "hard" });
  assert.deepEqual(core.rirInfo({ rir: 1 }, null), { rir: 1, source: "logged" });
  assert.equal(core.DEFAULT_TARGET_RIR, 2);
});

// ---------------------------------------------------------------- nextTarget with rir null
test("nextTarget: untagged / fine sets without RIR progress like 'on target' (double progression)", () => {
  const top = [logged("2026-12-08", "bench_press", [set(80, 10), set(80, 10), set(80, 10)])];
  const t = core.nextTarget(top, ITEM, { today: TODAY });
  assert.equal(t.reason, "add_load");
  assert.equal(t.loadKg, 82.5);
  assert.ok(!t.flags.includes("effort_overshoot"));
  const mid = [logged("2026-12-08", "bench_press", [set(80, 9), set(80, 8), set(80, 8)], { feedback: "fine" })];
  const m = core.nextTarget(mid, ITEM, { today: TODAY });
  assert.deepEqual([m.reason, m.loadKg, m.reps], ["add_reps", 80, "10/9/9"]);
});

test("nextTarget: Easy adds load early, Hard holds, Hard twice drops, all with rir null", () => {
  const easy = [logged("2026-12-08", "bench_press", [set(80, 9), set(80, 9), set(80, 9)], { feedback: "easy" })];
  assert.deepEqual(pick(core.nextTarget(easy, ITEM, { today: TODAY })), ["add_load", 82.5]);
  const hard = [logged("2026-12-08", "bench_press", [set(80, 10), set(80, 10), set(80, 10)], { feedback: "hard" })];
  const h = core.nextTarget(hard, ITEM, { today: TODAY });
  assert.deepEqual(pick(h), ["feedback_hold", 80]);
  assert.ok(!h.flags.includes("effort_overshoot"), "Hard = aim − 1: held by the tag, not flagged as an overshoot");
  const twice = [logged("2026-12-04", "bench_press", [set(80, 9), set(80, 9), set(80, 9)], { feedback: "hard", id: "2026-12-04-aaaaaa" }), ...hard];
  assert.equal(core.nextTarget(twice, ITEM, { today: TODAY }).reason, "feedback_reduce");
});

test("nextTarget (rpe model): only a real signal autoregulates; untagged falls back to double progression", () => {
  const rpe = { ...ITEM, progression: "rpe" };
  const plain = [logged("2026-12-08", "bench_press", [set(80, 10), set(80, 10), set(80, 10)])];
  assert.deepEqual(pick(core.nextTarget(plain, rpe, { today: TODAY })), ["add_load", 82.5], "not stuck on rpe_hold forever");
  const easy = [logged("2026-12-08", "bench_press", [set(80, 10), set(80, 10), set(80, 10)], { feedback: "easy" })];
  assert.equal(core.nextTarget(easy, rpe, { today: TODAY }).reason, "rpe_increase", "Easy = 2 RIR above the aim");
  const hard = [logged("2026-12-08", "bench_press", [set(80, 10), set(80, 10), set(80, 10)], { feedback: "hard" })];
  assert.notEqual(core.nextTarget(hard, rpe, { today: TODAY }).reason, "rpe_increase");
});

test("old data: a stored RIR still drives effort (overshoot) exactly as before", () => {
  const old = [core.normalizeSession({ id: "2026-11-20-oldold", date: "2026-11-20", strength: [{ exerciseId: "bench_press", sets: ["80x10@0", "80x10@0", "80x10@0"] }] }, { today: TODAY })];
  const t = core.nextTarget(old, ITEM, { today: "2026-11-25" });
  assert.ok(t.flags.includes("effort_overshoot"));
  assert.notEqual(t.reason, "add_load");
  assert.deepEqual(core.sessionE1rm(old[0].strength[0].sets), { value: 106.7, reliability: "ok" }, "80 × (1 + 10/30)");
});

// ---------------------------------------------------------------- e1RM, PRs, hard sets
test("e1RM: rir-null sets are read at the aim and tagged 'assumed' (never 'no_rir'); Hard / Easy shift the estimate", () => {
  const sets = [set(100, 5), set(100, 5)];
  assert.deepEqual(core.sessionE1rm(sets, { targetRir: 2 }), { value: 123.3, reliability: "assumed" });
  assert.deepEqual(core.sessionE1rm(sets, { targetRir: 2, feedback: "hard" }), { value: 120, reliability: "assumed" });
  assert.deepEqual(core.sessionE1rm(sets, { targetRir: 2, feedback: "easy" }), { value: 130, reliability: "assumed" });
  const sessions = [
    logged("2026-12-01", "bench_press", [set(80, 8), set(80, 8)], { id: "2026-12-01-aaaaaa" }),
    logged("2026-12-08", "bench_press", [set(82.5, 8), set(82.5, 8)], { id: "2026-12-08-bbbbbb" }),
  ];
  const st = core.exerciseStats(sessions, "bench_press");
  assert.deepEqual(st.trend.map((p) => p.reliability), ["assumed", "assumed"]);
  assert.equal(st.bestE1rm, 110, "82.5 × (1 + 10/30)");
  const prs = core.detectPrs(sessions[1], [sessions[0]]);
  assert.deepEqual(prs.map((p) => p.kind), ["e1rm"], "an assumed estimate still counts for PRs");
  // estimateLoad's history basis reads the same e1RM
  const est = core.estimateLoad("bench_press", { sessions, reps: 8, rir: 2, today: TODAY });
  assert.equal(est.basis, "history");
});

test("weeklySetsPerMuscle: a hard set is effective RIR ≤ 4 (Easy at an aim of 3 = RIR 5 is not hard)", () => {
  const fine = logged("2026-12-08", "bench_press", [set(80, 8), set(80, 8)], { targetRir: 3 });
  const easy = logged("2026-12-08", "bench_press", [set(80, 8), set(80, 8)], { targetRir: 3, feedback: "easy" });
  assert.equal(core.weeklySetsPerMuscle([fine]).chest, 2);
  assert.equal(core.weeklySetsPerMuscle([easy]).chest ?? 0, 0);
});

// ---------------------------------------------------------------- data shape: the sheet, quick-log, History
test("logging from the plan: sets carry rir null and the entry the plan's targetRir, through liveSessionInput and normalizeSession", () => {
  const w = { id: "W1", title: "Upper", type: "strength", blocks: [{ kind: "strength", items: [
    { ...ITEM, loadKg: 80 },
    { exerciseId: "bulgarian_split_squat", sets: 2, reps: "8-10", targetRir: 3, loadKg: 20, progression: "double", incrementKg: 2.5 },
  ] }] };
  const d = core.sessionFromWorkout(w, { today: TODAY });
  assert.deepEqual(d.strength.map((e) => e.targetRir), [2, 3]);
  assert.ok(d.strength.every((e) => e.sets.every((s) => s.rir === null)), "no RIR prefilled per set");
  // the live sheet: its sets have no rir field at all (no RIR stepper)
  const live = { date: TODAY, title: d.title, type: d.type, strength: d.strength.map((e) => ({
    exerciseId: e.exerciseId, name: e.name, target: e.target, measure: "reps",
    sets: e.sets.map(({ rir, ...s }) => ({ ...s, done: true })),
  })) };
  const input = core.liveSessionInput(live, { now: Date.now() });
  assert.deepEqual(input.strength.map((e) => e.targetRir), [2, 3], "the aim comes from the plan target");
  assert.ok(input.strength.every((e) => e.sets.every((s) => s.rir === null)));
  const saved = core.normalizeSession(input, { today: TODAY });
  assert.deepEqual(saved.strength.map((e) => e.targetRir), [2, 3]);
  // "Done as planned" (quick-log) saves the draft directly
  assert.deepEqual(core.normalizeSession(d, { today: TODAY }).strength.map((e) => e.targetRir), [2, 3]);
  // no aim known → the key is absent (old shape)
  assert.equal("targetRir" in core.normalizeSession({ strength: [{ exerciseId: "bench_press", sets: ["80x8"] }] }).strength[0], false);
});

test("edits keep the aim and the tag; an RIR per exercise fills its work sets (a stored RIR overrides the assumption)", () => {
  const s = logged("2026-12-08", "back_squat", [set(100, 5), set(100, 5), set(100, 4)], { targetRir: 2, feedback: "fine" });
  const { session } = core.mergeSessionPatch(s, { strength: [{ exerciseId: "back_squat", sets: s.strength[0].sets }] });
  assert.equal(session.strength[0].targetRir, 2);
  assert.equal(session.strength[0].feedback, "fine");
  const fixed = core.normalizeSession({ ...s, strength: [{ ...s.strength[0], rir: 0 }] }, { today: TODAY });
  assert.deepEqual(fixed.strength[0].sets.map((x) => x.rir), [0, 0, 0]);
  assert.equal(core.effectiveRir(fixed.strength[0].sets[0], fixed.strength[0]), 0);
});

test("log_session: fillTargetRir copies the aim from the planned workout, else the agreed plan", () => {
  const plan = { workouts: [
    { id: "W1", blocks: [{ kind: "strength", items: [{ exerciseId: "bench_press", targetRir: 1 }] }] },
    { id: "W2", blocks: [{ kind: "strength", items: [{ exerciseId: "back_squat", targetRir: "2-3" }] }] },
  ] };
  const s = { strength: [{ exerciseId: "bench_press", sets: [] }, { exerciseId: "back_squat", sets: [] }, { exerciseId: "deadlift", sets: [] }, { exerciseId: "bench_press", targetRir: 3, sets: [] }] };
  fillTargetRir(s, plan.workouts[0], plan);
  assert.deepEqual(s.strength.map((e) => e.targetRir), [1, 2, undefined, 3]);
});

// ---------------------------------------------------------------- prompts and rules
test("prompts show the aim and the feeling, not per-set RIR, for new logs; old logs keep their RIR", () => {
  const s = logged("2026-12-08", "back_squat", [set(100, 5), set(100, 5)], { targetRir: 2, feedback: "hard" });
  const line = formatSessionCompact(s);
  assert.match(line, /back_squat 100×5,5 \[aim RIR 2, felt hard\]/);
  assert.doesNotMatch(line, / RIR \d+\/|5 RIR/);
  assert.equal(entryTags({ sets: [{ rir: 1 }], targetRir: 2, feedback: null }), "", "a logged RIR is printed by fmtSets instead");
  const old = core.normalizeSession({ date: "2026-11-01", strength: [{ exerciseId: "back_squat", sets: ["100x5@1"] }] });
  assert.match(formatSessionCompact(old), /100×5 RIR 1/);
});

test("reviewGaps: no 'no RIR' gap; 'RIR differs?' only on a signal; an RIR in the notes is saved, not asked", () => {
  const planned = { blocks: [{ kind: "strength", items: [{ exerciseId: "back_squat", reps: "5", targetRir: 2 }, { exerciseId: "bench_press", reps: "8-10", targetRir: 2 }] }] };
  const base = { status: "done", notes: "", date: "2026-12-11", strength: [
    { exerciseId: "back_squat", name: "Back squat", targetRir: 2, sets: [set(100, 5), set(100, 5)] },
    { exerciseId: "bench_press", name: "Bench press", targetRir: 2, sets: [set(80, 8), set(80, 8)] },
  ] };
  assert.deepEqual(reviewGaps(base, { plannedWorkout: planned }), [], "on target: nothing to ask");
  const hard = { ...base, strength: [{ ...base.strength[0], feedback: "hard" }, { ...base.strength[1], sets: [set(80, 8), set(80, 6)] }] };
  const g = reviewGaps(hard, { plannedWorkout: planned }).find((x) => /RIR differs/.test(x));
  assert.match(g, /Back squat \(felt hard\); Bench press \(reps short of 8\)/);
  assert.match(g, /at most one short question/);
  const prev = { id: "p", date: "2026-12-04", status: "done", strength: [{ exerciseId: "back_squat", sets: [set(90, 5)] }] };
  assert.ok(reviewGaps(base, { plannedWorkout: planned, sessions: [prev] }).some((x) => /Back squat \(load ≥ 10% above last time\)/.test(x)));
  const grind = reviewGaps({ ...base, notes: "bench was a grind" }, { plannedWorkout: planned });
  assert.ok(grind.some((x) => /notes hint at a grind/.test(x)));
  const said = reviewGaps({ ...base, notes: "Squat last set RIR 0, bench fine" }, { plannedWorkout: planned });
  assert.match(said[0], /the notes state an RIR \("RIR 0"\): save it as rir on those sets with update_session \(don't ask\)/);
  assert.ok(!said.some((x) => /RIR differs/.test(x)));
  const stored = { ...base, strength: [{ ...base.strength[0], feedback: "hard", sets: [set(100, 5, 1)] }] };
  assert.ok(!reviewGaps(stored, { plannedWorkout: planned }).some((x) => /RIR differs/.test(x)), "a stored RIR needs no question");
});

test("rules: never ask for RIR in the chat; the review may ask once on a signal and saves RIRs from the notes; budgets hold", () => {
  const c = knowledge.CHAT_RULES, r = knowledge.REVIEW_RULES;
  assert.doesNotMatch(c, /Missing RIR/);
  assert.match(c, /Never ask for RIR/);
  assert.match(c, /sets without an RIR count as done at the plan's aim/);
  assert.match(r, /No RIR logged = done at the plan's aim/);
  assert.match(r, /At most one short RIR question, only on a "RIR differs" gap/);
  assert.doesNotMatch(r, /missing time or RIR/);
  assert.ok(Buffer.byteLength(c) <= 14 * 1024, `CHAT_RULES ${Buffer.byteLength(c)} B`);
  assert.ok(Buffer.byteLength(r) <= 3000, `REVIEW_RULES ${Buffer.byteLength(r)} B`);
  const log = TOOL_SPECS.log_session;
  assert.match(log.description, /rir only if they gave one/);
  assert.ok(Buffer.byteLength(log.description) <= 1024);
  assert.ok(Buffer.byteLength(JSON.stringify(log.inputSchema, null, 2)) <= 4096);
  assert.ok(TOOL_SPECS.update_session.inputSchema.properties.rir);
});

test("UI text: one aim line per exercise and a key for the Easy / Fine / Hard tag", () => {
  assert.equal(aimText(2), "Aim: RIR 2 · 2 reps left in the tank");
  assert.equal(aimText(1), "Aim: RIR 1 · 1 rep left in the tank");
  assert.equal(aimText(null), "");
  assert.equal(aimText(2, "time"), "Aim: end 3-5 s before form breaks", "2026-12: holds and carries have no RIR");
  assert.equal(feelHint(2), "Hard = fewer than 2 left · Easy = 4+ left");
  assert.equal(feelHint(null), feelHint(2));
});

// ---------------------------------------------------------------- the review saves an RIR from the notes
function scripted(script) {
  const calls = [];
  const runTool = (options) => async (name, input) => {
    const tool = (options.tools ?? []).find((t) => t.name === name);
    if (!tool) return `Error: tool ${name} not offered`;
    try { return await tool.execute(input, { signal: new AbortController().signal }); } catch (e) { return `Error: ${e.message}`; }
  };
  const fn = async (input, options = {}) => { calls.push({ input, options }); return script(input, options, calls.length, runTool(options)); };
  fn.limits = async () => ({ maxPromptBytes: 262144, tools: { maxCount: 16 }, modelTiers: ["default", "complex", "quick"] });
  fn.calls = calls;
  return fn;
}

test("review: notes 'squat last set RIR 0' → update_session rir on that set; the stored RIR overrides the aim", async () => {
  let out = null;
  const sample = scripted(async (input, options, n, runTool) => {
    const sid = /id (\d{4}-\d{2}-\d{2}-[a-z0-9]{6})/.exec(input[0].content)?.[1];
    out = await runTool("update_session", { sessionId: sid, rir: [{ exerciseId: "back_squat", rir: 0, set: "last" }] });
    return { text: "**Summary:** Saved RIR 0 on your last squat set." };
  });
  const db = createMockDb();
  const store = createStore(db, "u1", { now: NOW });
  await store.profile.set({ onboarded: true, name: "Owner", sex: "male", weightKg: 70, preferences: {}, injuries: [] });
  const s = logged(TODAY, "back_squat", [set(100, 5), set(100, 5), set(100, 5)], { targetRir: 2, feedback: "fine", id: null });
  const res = await store.sessions.add({ ...s, id: null, notes: "Squat last set RIR 0" });
  const id = res.id ?? res.session.id;
  const coach = createCoach({ runtime: { sample, uid: "u1" }, store, core, catalog, knowledge, now: NOW });
  const r = await coach.reviewWorkout(id, { source: "workout" });
  assert.equal(r.error, null, r.errorDetail);
  assert.match(sample.calls[0].input[0].content, /the notes state an RIR/);
  assert.doesNotMatch(String(out), /^Error/, String(out));
  const stored = await store.sessions.get(id);
  assert.deepEqual(stored.strength[0].sets.map((x) => x.rir), [null, null, 0]);
  assert.equal(stored.strength[0].targetRir, 2, "the aim is kept");
  assert.equal(stored.strength[0].feedback, "fine", "the tag is kept");
  const t = core.nextTarget([stored], { exerciseId: "back_squat", reps: "5", targetRir: 2, progression: "double", incrementKg: 2.5 }, { today: TODAY });
  assert.ok(t.flags.includes("effort_overshoot"), "RIR 0 vs an aim of 2: hold before adding");
});

function pick(t) { return [t.reason, t.loadKg]; }
