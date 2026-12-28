// CONTRACT-v7: the coach's own metcons (design, checks, storage, chat tool, skill files) and the plan tester.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "../src/core.js";
import * as catalog from "../src/catalog.js";
import * as knowledge from "../src/knowledge/index.js";
import { BLUEPRINTS, REP_BUDGET } from "../src/knowledge/metcon-design.js";
import { WODS, allWods, getWod, setCustomWods, wodBlock, wodGoal } from "../src/wods.js";
import { pickWods } from "../src/wod-picker.js";
import { checkMetcon, designBrief, designToWod, ladderReach, metconFromDoc, metconToDoc, parseAmount } from "../src/metcon-design.js";
import { IMPROVE_PROMPT_MARKER, PLAN_PROMPT_MARKER, REPAIR_PROMPT_MARKER, TEST_PROMPT_MARKER, mergeImproved, normalizeReview } from "../src/prompts/plan.js";
import { createStore } from "../src/store.js";
import { createMockDb } from "../src/store-mock.js";
import { createCoach } from "../src/brain.js";
import { createMockSample } from "../src/sample-mock.js";
import { SCRIPT_PATH, TEST_REFERENCE_PATH, bundleSkillScript, renderPlanTest } from "../tools/build-skill.mjs";
import { AGREED, PROFILE, STATE, TODAY } from "./fixtures/plan-owner-like.mjs";

const clone = (v) => JSON.parse(JSON.stringify(v));
const HOME = ["barbell", "plates", "squat_rack", "bench", "dumbbells", "pullup_bar", "dip_bars", "rower", "outdoor_route"];
const OWNER = {
  ...clone(PROFILE), sex: "male", age: 35, screening: { outcome: "cleared" },
  goals: { ...clone(PROFILE.goals), modalities: { strength: true, running: true, conditioning: true } },
  schedule: { daysPerWeek: 5, minutesPerSession: 60 },
  equipment: { defaultLocationId: "home", locations: [{ id: "home", name: "Home", items: HOME, dumbbellMaxKg: 30 }] },
  experience: { level: "intermediate", conditioning: { experience: "regular" }, knownLifts: [{ exerciseId: "deadlift", loadKg: 135, reps: 5 }, { exerciseId: "power_clean", loadKg: 80, reps: 3 }] },
  preferences: { likes: [], dislikes: [], crossfit: { daysPerWeek: 2, intensity: "hard", avoid: ["kipping", "double_under"] } },
};
const GATE = {
  name: "Toll Gate", type: "intervals", format: "INTERVALS", rounds: 5, minutes: 20, stimulus: "Pay the toll fast, then rest what is left", why: "w", partA: ["front_squat"], goal: "every round done by 2:45",
  items: [{ exerciseId: "running", amount: "200 m" }, { exerciseId: "deadlift", amount: "6", rxKg: 125 }, { exerciseId: "dip", amount: "8" }],
};
const fixes = (d, ctx = { profile: OWNER }) => { const { entry, problems } = designToWod(d); return entry ? checkMetcon(entry, ctx).issues.filter((x) => x.level === "fix").map((x) => x.text) : problems; };

// ---------- design ----------

test("design data: blueprints point at real workouts, budgets at real movements", () => {
  for (const b of BLUEPRINTS) for (const e of b.examples) assert.ok(WODS.some((w) => w.id === e), `${b.id}: ${e}`);
  for (const id of Object.keys(REP_BUDGET)) assert.equal(catalog.getExercise(id)?.id, id);
});

test("the checker accepts the real workouts and names what is wrong with a filler", () => {
  const ok = WODS.filter((w) => checkMetcon(w).ok).length;
  assert.ok(ok / WODS.length >= 0.95, `${ok} of ${WODS.length}`);
  const bad = fixes({ name: "Filler", type: "classic", format: "AMRAP", minutes: 10, stimulus: "steady", items: [{ exerciseId: "row_cal", amount: "12 cal" }, { exerciseId: "dumbbell_step_up", amount: "10" }, { exerciseId: "v_up", amount: "10" }] });
  assert.ok(bad.length >= 3, bad.join(" | "));
});

test("designs: a good one passes; wrong kit, clock, load, plates, reps and copies are refused", () => {
  assert.deepEqual(fixes(GATE), []);
  const lift = (items, o = {}) => ({ name: "X", type: "power", format: "RFT", rounds: 5, stimulus: "one long clear sentence", partA: ["bench_press"], items, ...o });
  const has = (list, re) => assert.ok(list.some((x) => re.test(x)), `${re} in ${JSON.stringify(list)}`);
  has(fixes({ ...GATE, type: "sprint" }), /outside a sprint/);
  has(fixes(lift([{ exerciseId: "wall_ball", amount: "20" }, { exerciseId: "deadlift", amount: "5", rxKg: 125 }])), /kit at Home/);
  has(fixes(lift([{ exerciseId: "deadlift", amount: "10", rxKg: 170 }, { exerciseId: "burpee", amount: "5" }])), /sets of 10 at 88%/);
  has(fixes(lift([{ exerciseId: "deadlift", amount: "5" }, { exerciseId: "burpee", amount: "5" }])), /rxKg is missing/);
  has(fixes(lift([{ exerciseId: "deadlift", amount: "5", percent: 60 }, { exerciseId: "burpee", amount: "5" }])), /not a share of someone's 1RM/);
  has(fixes(lift([{ exerciseId: "power_snatch", amount: "5", rxKg: 102 }, { exerciseId: "burpee", amount: "5" }])), /isn't a metcon load/);
  has(fixes(lift([{ exerciseId: "power_clean", amount: "5", rxKg: 70 }, { exerciseId: "push_press", amount: "5", rxKg: 61 }])), /one bar, one load/);
  has(fixes(lift([{ exerciseId: "deadlift", amount: "5", rxKg: 102 }, { exerciseId: "pull_up", amount: "35" }])), /CrossFit.com stays near/);
  has(fixes({ ...GATE, items: [{ exerciseId: "running", amount: "800 m" }, ...GATE.items.slice(1)] }), /no rest left/);
  has(fixes(GATE, { profile: { ...OWNER, preferences: { ...OWNER.preferences, dislikes: ["Deadlift"] } } }), /dislikes/);
  has(fixes({ name: "My Diane", type: "classic", format: "FOR_TIME", stimulus: "hinge heavy, press tired", items: [{ exerciseId: "deadlift", amount: "21-15-9", rxKg: 102 }, { exerciseId: "handstand_push_up", amount: getWod("diane").items[1][1] }] }), /this is "Diane"/);
  has(fixes({ name: "Y", type: "power", format: "RFT", items: [{ exerciseId: "zercher_moonwalk", amount: "5" }] }), /rounds|unknown movement/);
});

test("amounts and open ladders are worked out by code", () => {
  assert.deepEqual(["12", "15 cal", "400 m", "0:30", "21-15-9", "4x8", "1-2-3-...", "max reps", "lots"].map((x) => parseAmount(x, "burpee")), ["12", "15c", "400m", "30s", "21-15-9", "4 × 8", "1-2-3-…", "max", null]);
  const { entry } = designToWod({ name: "Climb", type: "power", format: "AMRAP", minutes: 12, stimulus: "it catches you late", goal: "finish the round of 30", items: [{ exerciseId: "hang_power_clean", amount: "1-2-3-…", rxKg: 70 }, { exerciseId: "burpee", amount: "5" }] });
  const r = ladderReach(entry);
  assert.ok(r.rounds >= 6 && r.rounds <= 16, `${r.rounds}`);
  assert.equal(entry.items[0][2].total, (r.rounds * (r.rounds + 1)) / 2);
  assert.match(wodGoal(wodBlock(entry), entry).goal, new RegExp(`round of ${r.rounds}$`), "not the round of 30 the model wrote");
});

test("brief: only movements this owner can do, none they avoid", () => {
  const b = designBrief({ profile: OWNER, type: "power" });
  assert.match(b, /Small heavy sets/);
  assert.match(b, /deadlift 20-100/);
  assert.ok(!/wall_ball \d|toes_to_bar_kipping/.test(b));
  assert.ok(Buffer.byteLength(b) <= 11000, `${Buffer.byteLength(b)} B fits a 12 KB tool result`);
});

// ---------- storage + chat ----------

async function setup(sample, { agreed = null, profile = OWNER } = {}) {
  const db = createMockDb();
  await db.doc("data/users/u/profile").set(clone(profile));
  await db.doc("data/users/u/state").set(clone(STATE));
  if (agreed) await db.doc(`data/users/u/plans/weeks/${agreed.id}`).set(clone(agreed));
  const store = createStore(db, "u");
  const coach = createCoach({ runtime: { sample, uid: "u" }, store, core: { ...core, todayISO: () => TODAY }, catalog, knowledge, now: () => new Date(`${TODAY}T18:00:00Z`) });
  return { store, coach };
}

test("store.metcons: no nested arrays, free ids, undo, backup and restore", async () => {
  const { store } = await setup(createMockSample({ delayMs: 0, chunkMs: 0 }));
  const { entry } = designToWod(GATE);
  assert.deepEqual(metconFromDoc(clone(metconToDoc(entry))), clone(entry));
  assert.ok(!metconToDoc(entry).items.some(Array.isArray));
  const a = await store.metcons.add(entry), b = await store.metcons.add(entry);
  assert.deepEqual([a.metcon.id, b.metcon.id], ["my_toll_gate", "my_toll_gate_2"]);
  await b.undo();
  const backup = await store.exportAll();
  assert.equal(backup.data.metcons.length, 1);
  await store.metcons.remove("my_toll_gate");
  assert.equal((await store.metcons.list()).length, 0);
  await store.importAll(JSON.stringify(backup));
  assert.equal((await store.metcons.list())[0].name, "Toll Gate");
  const old = clone(backup);
  delete old.data.metcons;
  await store.importAll(old);
  assert.equal((await store.metcons.list()).length, 1, "an old backup leaves them alone");
});

test("chat: create_metcon briefs, refuses, saves, and the metcon can go into the plan", async () => {
  const out = [];
  const sample = Object.assign(async (_t, o) => {
    const call = async (name, input) => { const r = await o.tools.find((x) => x.name === name).execute(input, {}); return typeof r === "string" && /^[{[]/.test(r) ? JSON.parse(r) : r; };
    const { type, format, items, ...rest } = GATE;
    const design = { ...rest, feel: type, metconFormat: format, movements: items };
    out.push(await call("create_metcon", { feel: "power" }), await call("create_metcon", { ...design, movements: [{ exerciseId: "deadlift", amount: "6", rxKg: 180 }] }), await call("create_metcon", design));
    out.push(await call("find_metcons", { own: true }), await call("update_plan_workout", { workoutId: "W1", reason: "new one", metcon: out[2].id }));
    out.push(await call("create_metcon", design), await call("create_metcon", { remove: out[2].id }));
    return { text: "Done." };
  }, { json: async () => ({}), limits: async () => ({ maxPromptBytes: 262144, tools: { maxCount: 16 }, modelTiers: ["default"] }) });
  const agreed = clone(AGREED);
  agreed.workouts[0].blocks = [agreed.workouts[0].blocks[0], wodBlock("nancy")];
  const { store, coach } = await setup(sample, { agreed });
  const res = await coach.send("Create a new metcon for me");
  assert.equal(res.error, null, JSON.stringify(res));
  assert.match(out[0].brief, /How to build a new metcon/);
  assert.equal(out[1].ok, false);
  assert.ok(out[1].fix.length);
  assert.equal(out[2].ok, true, JSON.stringify(out[2]));
  assert.match(out[2].line, /Toll Gate.*deadlift/);
  assert.match(out[2].line, /deadlift Rx 125 \/ you \d+(\.\d)? kg/, "Rx first, then the owner's load");
  assert.ok(!/1RM|strict max/i.test(out[0].brief.replace(/no loads from their 1RM/, "")), "the brief holds no owner numbers");
  assert.equal(out[3].workouts.length, 1);
  assert.equal(out[4].ok, true, JSON.stringify(out[4]));
  const w1 = (await store.plans.getAgreed()).workouts[0];
  assert.equal(w1.blocks.find((b) => b.kind === "conditioning").wod, "my_toll_gate");
  assert.equal(out[5].ok, false, "the same design again is a copy");
  assert.equal(out[6].ok, true);
  assert.equal((await store.metcons.list()).length, 0);
  const chat = JSON.stringify(await store.exportAll());
  assert.match(chat, /created_metcon/);
});

test("own metcons join the pool plans pick from", () => {
  const { entry } = designToWod(GATE);
  try {
    setCustomWods([entry, { id: "not_mine", items: [["burpee", "5"]] }]);
    assert.equal(allWods().length, WODS.length + 1);
    assert.equal(getWod("Toll Gate").custom, true);
    const seeds = ["a", "b", "c", "d", "e", "f", "g", "h"];
    assert.ok(seeds.filter((seed) => pickWods({ profile: OWNER, today: TODAY, seed }).some((c) => c.id === "my_toll_gate")).length >= 3);
  } finally { setCustomWods([]); }
});

// ---------- plan tester ----------

const ISSUE = { workout: "W2", severity: "high", problem: "Opens with the legs trained yesterday", fix: "Swap W1 and W2" };
/** Runs generatePlan with the mock writer; `on(marker, input, n)` may answer the test / improve calls. */
async function run(on, { profile = PROFILE } = {}) {
  const mock = createMockSample({ delayMs: 0, chunkMs: 0 });
  const seen = [];
  const sample = Object.assign((i, o) => mock(i, o), mock, { json: async (input, o) => {
    const kind = [[TEST_PROMPT_MARKER, "test"], [IMPROVE_PROMPT_MARKER, "improve"], [REPAIR_PROMPT_MARKER, "repair"], [PLAN_PROMPT_MARKER, "plan"]].find(([m]) => input.startsWith(m))[1];
    seen.push(kind);
    const r = await on(kind, input, seen.filter((k) => k === kind).length);
    if (r?.fail) throw r.fail;
    return r ?? mock.json(input, o);
  } });
  const phases = [];
  const { store, coach } = await setup(sample, { agreed: clone(AGREED), profile });
  const res = await coach.generatePlan({ onProgress: (p) => phases.push(p.phase) }).catch((error) => ({ error }));
  return { ...res, seen, phases: phases.filter((p, i) => p !== phases[i - 1]), store };
}

test("plan: write → test → improve → test again → save, with the review on the draft", async () => {
  let prompts = [];
  const r = await run((kind, input, n) => {
    prompts.push(input);
    if (kind === "test" && n === 1) return { score: 6, issues: [ISSUE, { severity: "low", problem: "polish", fix: "x" }], accepted: [], good: "good" };
    if (kind === "test") return { score: 8.5, issues: [], accepted: [{ code: "HARD_DAYS_ADJACENT", why: "rest day follows" }], good: "better", solved: [1] };
    if (kind === "improve") return { workouts: [], order: ["W2", "W1", "W3", "W4", "W5"], changes: ["Swapped the first two days"] };
    return null;
  });
  assert.deepEqual(r.seen, ["plan", "test", "improve", "test"]);
  assert.deepEqual(r.phases, ["preparing", "generating", "validating", "testing", "improving", "retesting", "saving", "done"]);
  const [, t1, imp, t2] = prompts;
  assert.match(t1, /What they asked for/);
  assert.match(t1, /# The plan to test\n/);
  assert.ok(!t1.includes("# Coaching rules"), "the tester judges the plan, not the writer's brief");
  assert.match(imp, /Opens with the legs trained yesterday/);
  assert.match(t2, /# Earlier issues\n1\. \[high\] W2: Opens with/);
  const saved = await r.store.plans.getDraft();
  assert.deepEqual(saved.review, r.plan.review);
  assert.equal(saved.review.status, "improved");
  assert.deepEqual([saved.review.scoreBefore, saved.review.score], [6, 8.5]);
  assert.deepEqual(saved.review.issues.map((x) => [x.workout, x.solved]), [["W1", true], [null, false]], "the issue follows its workout to the new place");
  assert.deepEqual(saved.review.changed, ["W1", "W2"]);
  assert.deepEqual(saved.workouts.map((w) => w.id), ["W1", "W2", "W3", "W4", "W5"]);
});

test("plan: a plan that passes isn't rewritten; a worse 'improvement' is thrown away", async () => {
  const pass = await run((kind) => (kind === "test" ? { score: 9, issues: [{ severity: "low", problem: "p", fix: "f" }], good: "g" } : null));
  assert.deepEqual(pass.seen, ["plan", "test"]);
  assert.equal(pass.plan.review.status, "passed");
  const worse = await run((kind, _i, n) => (kind === "test" ? { score: n === 1 ? 7 : 5, issues: [ISSUE], solved: [] } : kind === "improve" ? { workouts: [], focus: "WORSE" } : null));
  assert.notEqual(worse.plan.focus, "WORSE");
  assert.equal(worse.plan.review.status, "tested");
  assert.equal(worse.plan.review.score, 7);
});

test("plan: tester or improve failures never cost the plan; Stop still stops", async () => {
  const boom = { fail: { code: "upstream_error", message: "x" } };
  const a = await run((kind) => (kind === "test" ? boom : null));
  assert.equal(a.plan.review.status, "skipped");
  assert.equal(a.plan.workouts.length, 5);
  assert.equal((await a.store.state.get()).lastPlanError ?? null, null);
  const nonsense = await run((kind) => (kind === "test" ? { hello: 1 } : null));
  assert.equal(nonsense.plan.review.status, "skipped");
  const b = await run((kind) => (kind === "test" ? { score: 6, issues: [ISSUE] } : kind === "improve" ? boom : null));
  assert.equal(b.plan.review.status, "tested");
  const c = await run((kind, _i, n) => (kind === "test" ? (n === 1 ? { score: 6, issues: [ISSUE] } : boom) : kind === "improve" ? { workouts: [], focus: "New focus" } : null));
  assert.equal(c.plan.focus, "New focus");
  assert.equal(c.plan.review.issues[0].solved, null, "changed, but nobody confirmed it");
  const stop = await run((kind) => (kind === "improve" ? { fail: { code: "cancelled", message: "Stopped" } } : kind === "test" ? { score: 6, issues: [ISSUE] } : null));
  assert.equal(stop.error.code, "cancelled");
  assert.equal(await stop.store.plans.getDraft(), null);
});

test("plan: hard-rule errors left after the improve step are repaired before the second test", async () => {
  // this owner wants two CrossFit days, which the mock writer doesn't plan (CF_DAYS error)
  const r = await run((kind, _i, n) => (kind === "test" ? { score: n === 1 ? 5 : 6, issues: [ISSUE], solved: [] } : kind === "improve" ? { workouts: [], focus: "Improved" } : null), { profile: OWNER });
  assert.ok(r.plan.validation.errors.length, "the fixture has an error");
  assert.deepEqual(r.seen, ["plan", "test", "improve", "repair", "test"], "the last look is at the plan that is saved");
});

test("plan: a disliked exercise is not offered as a swap", async () => {
  const S = (a) => ({ title: "Gym", locationId: "home", estMinutes: 45, intent: "i", blocks: [{ kind: "strength", items: [{ exerciseId: a, sets: 3, reps: "5", restSec: 180, heavy: true, alternatives: ["chest_supported_row", "barbell_row"] }] }] });
  const profile = { ...clone(PROFILE), preferences: { ...PROFILE.preferences, dislikes: ["Chest-Supported Dumbbell Row"] } };
  const r = await run((kind) => (kind === "plan" ? { focus: "f", workouts: ["back_squat", "bench_press", "deadlift", "front_squat", "overhead_press"].map(S) } : kind === "test" ? { score: 9, issues: [] } : null), { profile });
  assert.deepEqual(r.plan.workouts[0].blocks[0].items[0].alternatives, ["barbell_row"]);
});

test("improve replies: changed workouts by id, bad orders and unknown ids ignored", () => {
  const plan = { focus: "f", rationale: "r", notes: [], workouts: ["A", "B", "C"].map((t, i) => ({ id: `W${i + 1}`, title: t, type: "mobility", estMinutes: 10, blocks: [{ kind: "mobility", minutes: 10, items: [] }] })) };
  const w = (id, title) => ({ id, title, blocks: [{ kind: "mobility", minutes: 5, items: [] }] });
  const m = mergeImproved(plan, { workouts: [w("W3", "C2"), w("W9", "ghost"), { id: "W1", title: "empty" }], order: ["W3", "W1"] });
  assert.deepEqual(m.raw.workouts.map((x) => [x.id, x.title]), [["W1", "A"], ["W2", "B"], ["W3", "C2"]]);
  assert.equal(mergeImproved(plan, { workouts: [] }), null);
  assert.equal(mergeImproved(plan, "no"), null);
  const r = normalizeReview({ score: "11", issues: [{ severity: "low", problem: "b" }, { workout: "w2", severity: "high", problem: "a" }, { problem: "" }] }, plan);
  assert.equal(r.score, 10);
  assert.deepEqual(r.issues.map((x) => [x.workout, x.severity]), [["W2", "high"], [null, "low"]]);
});

// ---------- skill files ----------

test("skill: the bundled script and the tester checklist are up to date, and the script works", async () => {
  assert.equal(readFileSync(SCRIPT_PATH, "utf8"), await bundleSkillScript(), "run: npm run build:skill");
  assert.equal(readFileSync(TEST_REFERENCE_PATH, "utf8"), renderPlanTest(), "run: npm run build:skill");
  const dir = mkdtempSync(join(tmpdir(), "metcon-"));
  writeFileSync(join(dir, "d.json"), JSON.stringify(GATE));
  const cli = (...a) => { try { return execFileSync(process.execPath, [SCRIPT_PATH, "--home", dir, ...a], { encoding: "utf8" }); } catch (e) { return `exit ${e.status} ${e.stdout}`; } };
  assert.match(cli("save", join(dir, "d.json")), /Logged as my_toll_gate/);
  assert.match(cli("list", "--own"), /^my_toll_gate · Toll Gate/);
  assert.match(cli("save", join(dir, "d.json")), /^exit 2 [\s\S]*Not saved/);
});
