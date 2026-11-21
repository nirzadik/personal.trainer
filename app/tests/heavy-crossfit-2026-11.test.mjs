// Heavy lifts, muscle overlap and CrossFit Part A rules (knowledge/plan.js §3.2, §3.3, §5.1; core.validatePlan).
import test from "node:test";
import assert from "node:assert/strict";
import { validatePlan, estimateWorkoutMinutes } from "../src/core.js";
import { PLAN_EXAMPLE, expandPlan } from "../src/prompts/plan.js";
import { PLAN_RULES } from "../src/knowledge/plan.js";
import { CHAT_RULES } from "../src/knowledge/chat.js";

const items = ["barbell", "plates", "squat_rack", "bench", "dumbbells", "kettlebell", "pullup_bar", "plyo_box", "rower", "leg_curl", "outdoor_route"];
const profile = {
  age: 34, schedule: { daysPerWeek: 3, minutesPerSession: 60 }, screening: { outcome: "cleared" },
  goals: { modalities: { strength: true, conditioning: true } },
  equipment: { defaultLocationId: "gym", locations: [{ id: "gym", items }] },
};
const S = (exerciseId, sets, reps, restSec, extra = {}) => ({ exerciseId, sets, reps, restSec, targetRir: 2, alternatives: ["goblet_squat"], ...extra });
const check = (plan, prev, prof = profile) => validatePlan({ weekStart: "2026-11-15", ...plan }, { profile: prof, sessions: [], today: "2026-11-14", previousPlan: prev });
const codes = (plan, prev, prof) => check(plan, prev, prof).warnings.map((w) => w.code);
const NEW_CODES = /HEAVY|MUSCLE|CF_|COND_/;

test("the prompt's example plan passes the new checks", () => {
  const example = expandPlan(JSON.parse(PLAN_EXAMPLE), { defaultLocationId: "gym" });
  const v = check(example);
  assert.deepEqual(v.errors, []);
  assert.ok(!v.warnings.some((w) => NEW_CODES.test(w.code)), JSON.stringify(v.warnings));
  assert.ok(example.workouts[0].blocks[1].items[0].heavy === true, "example shows a heavy lift");
  assert.equal(example.workouts[2].blocks[1].label, "Power", "example shows a CrossFit Part A");
});

test("gym: missing heavy lift, RDL + Nordic, and three quad exercises are flagged", () => {
  const plan = { workouts: [{ id: "W1", title: "Lower", type: "strength", blocks: [{ kind: "strength", items: [
    S("back_squat", 3, "8-10", 120), S("romanian_deadlift", 3, "8", 120), S("nordic_curl", 3, "5", 90), S("bulgarian_split_squat", 3, "10", 90), S("goblet_squat", 3, "12", 60),
  ] }] }] };
  const w = check(plan).warnings;
  assert.ok(w.some((x) => x.code === "HEAVY_MISSING"));
  assert.ok(w.some((x) => x.code === "MUSCLE_STACK" && /Romanian Deadlift \+ Nordic/.test(x.message)));
  assert.ok(w.some((x) => x.code === "MUSCLE_STACK" && /^quads: 3 exercises/.test(x.message)));
});

test("gym: heavy lifts must be compounds, 3-6 reps, ≥3 sets, ≥180 s rest, first, one lower + one upper", () => {
  const plan = { workouts: [{ id: "W1", title: "Full", type: "strength", blocks: [{ kind: "strength", items: [
    S("back_squat", 2, "8", 120, { heavy: true }), S("deadlift", 4, "5", 240, { heavy: true }), S("bench_press", 3, "8-10", 120),
  ] }] }] };
  const msgs = check(plan).warnings.filter((x) => x.code === "HEAVY_SETUP").map((x) => x.message).join(" | ");
  assert.match(msgs, /both heavy lower-body/);
  assert.match(msgs, /8 reps \(3-6\), 2 sets \(3-5\), 120 s rest \(180-300\)/);
  const tooMany = { workouts: [{ id: "W1", title: "Full", type: "strength", blocks: [{ kind: "strength", items: [
    S("back_squat", 4, "5", 210, { heavy: true }), S("bench_press", 4, "5", 210, { heavy: true }), S("barbell_row", 4, "5", 210, { heavy: true }),
  ] }] }] };
  assert.ok(codes(tooMany).includes("HEAVY_TOO_MANY"));
});

test("gym: no heavy lifts before medical clearance", () => {
  const plan = { workouts: [{ id: "W1", title: "Full", type: "strength", blocks: [{ kind: "strength", items: [S("back_squat", 3, "5", 210, { heavy: true }), S("bench_press", 3, "8", 120), S("barbell_row", 3, "8", 120)] }] }] };
  const prof = { ...profile, screening: { outcome: "needs_clearance" } };
  assert.ok(codes(plan, null, prof).includes("HEAVY_SETUP"));
  const noFlag = { workouts: [{ ...plan.workouts[0], blocks: [{ kind: "strength", items: plan.workouts[0].blocks[0].items.map((it) => ({ ...it, heavy: false })) }] }] };
  assert.ok(!codes(noFlag, null, prof).includes("HEAVY_MISSING"));
});

const amrap = { kind: "conditioning", format: "AMRAP", minutes: 14, items: [{ exerciseId: "burpee", reps: 10 }, { exerciseId: "kettlebell_swing", reps: 15 }], notes: "steady" };
const cond = (blocks) => ({ workouts: [{ id: "W1", title: "WOD", type: "conditioning", blocks }] });
const goodA = { kind: "strength", label: "Power", items: [S("power_clean", 10, "2", null, { everySec: 60, restSec: null })] };

test("CrossFit: Part A is required, short, and shorter than the metcon", () => {
  assert.ok(codes(cond([amrap])).includes("CF_PART_A"));
  const longA = { kind: "strength", label: "Power", items: [S("front_squat", 5, "5", 150), S("push_press", 5, "5", 150), S("pull_up", 4, "6", 90)] };
  const msg = check(cond([longA, amrap])).warnings.find((w) => w.code === "CF_PART_A")?.message ?? "";
  assert.match(msg, /3 movements/);
  assert.ok(!codes(cond([goodA, amrap])).includes("CF_PART_A"));
  assert.ok(!codes(cond([goodA, amrap])).includes("HEAVY_MISSING"), "Part A is not a gym block");
});

test("CrossFit variety: a repeat of last week's metcon is flagged unless it's a benchmark", () => {
  const week = cond([goodA, amrap]);
  assert.ok(codes(week, week).includes("COND_SAME_AS_LAST"));
  assert.ok(!codes(cond([goodA, { ...amrap, notes: "Benchmark: beat 6 rounds" }]), week).includes("COND_SAME_AS_LAST"));
  const two = { workouts: [
    { id: "W1", title: "WOD A", type: "conditioning", blocks: [goodA, amrap] },
    { id: "W2", title: "WOD B", type: "conditioning", blocks: [goodA, { ...amrap, format: "FOR_TIME", minutes: null, timeCapMin: 8 }] },
  ] };
  assert.ok(codes(two).includes("COND_MOVE_REPEAT"));
});

test("time estimate uses rest per set, EMOM intervals and ramp sets for heavy lifts", () => {
  const w = { blocks: [{ kind: "strength", items: [S("back_squat", 4, "5", 210, { heavy: true })] }] };
  assert.equal(estimateWorkoutMinutes(w), Math.round(4 * (210 + 40) / 60 + 3));
  const emom = { blocks: [goodA] };
  assert.equal(estimateWorkoutMinutes(emom), 10);
});

test("knowledge texts carry the new rules and stay within the prompt budget", () => {
  assert.match(PLAN_RULES, /### 3\.2 Heavy lifts/);
  assert.match(PLAN_RULES, /### 3\.3 Don't overload one muscle/);
  assert.match(PLAN_RULES, /### 5\.1 Every conditioning workout = Part A \+ Part B/);
  assert.match(CHAT_RULES, /≤80 words/);
  assert.ok(new TextEncoder().encode(PLAN_RULES).length < 48 * 1024);
});
