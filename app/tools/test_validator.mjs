// Smoke test for the artifact's plan validator: node app/tools/test_validator.mjs
// Extracts the app bundle (everything before the UI modules) and checks the gym and CrossFit rules.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "personal-trainer.html"), "utf8");
const start = html.indexOf('<script type="module">') + '<script type="module">'.length;
const js = html.slice(start, html.indexOf("</script>", start));
const core = js.slice(0, js.indexOf("// src/ui/components.js"));
const file = join(mkdtempSync(join(tmpdir(), "pt-")), "core.mjs");
writeFileSync(file, `${core}\nexport { validatePlan, expandPlan, PLAN_EXAMPLE };\n`);
const { validatePlan, expandPlan, PLAN_EXAMPLE } = await import(file);

const items = ["barbell", "plates", "squat_rack", "bench", "dumbbells", "kettlebell", "pullup_bar", "plyo_box", "rower", "leg_curl", "outdoor_route"];
const profile = {
  age: 34, schedule: { daysPerWeek: 3, minutesPerSession: 60 }, screening: { outcome: "cleared" },
  goals: { modalities: { strength: true, conditioning: true } },
  equipment: { defaultLocationId: "gym", locations: [{ id: "gym", items }] },
};
const S = (exerciseId, sets, reps, restSec, extra = {}) => ({ exerciseId, sets, reps, restSec, targetRir: 2, alternatives: ["goblet_squat"], ...extra });
const codes = (plan, prev) => validatePlan({ weekStart: "2026-11-15", ...plan }, { profile, sessions: [], today: "2026-11-14", previousPlan: prev }).warnings.map((w) => w.code);

// The prompt's own example must be clean.
const example = expandPlan(JSON.parse(PLAN_EXAMPLE), { defaultLocationId: "gym" });
const ex = validatePlan({ ...example, weekStart: "2026-11-15" }, { profile, sessions: [], today: "2026-11-14" });
assert.deepEqual(ex.errors, []);
assert.ok(!ex.warnings.some((w) => /HEAVY|MUSCLE|CF_|COND_/.test(w.code)), JSON.stringify(ex.warnings));

// Gym: no heavy lift, RDL + Nordic, 3 quad exercises.
const gym = { workouts: [{ id: "W1", title: "Lower", type: "strength", blocks: [{ kind: "strength", items: [
  S("back_squat", 3, "8-10", 120), S("romanian_deadlift", 3, "8", 120), S("nordic_curl", 3, "5", 90), S("bulgarian_split_squat", 3, "10", 90), S("goblet_squat", 3, "12", 60),
] }] }] };
const g = codes(gym);
for (const c of ["HEAVY_MISSING", "MUSCLE_STACK"]) assert.ok(g.includes(c), `${c} in ${g}`);
assert.equal(g.filter((c) => c === "MUSCLE_STACK").length, 2);

// Heavy misuse: two heavy lower lifts, high reps, short rest.
const heavy = { workouts: [{ id: "W1", title: "Full", type: "strength", blocks: [{ kind: "strength", items: [
  S("back_squat", 2, "8", 120, { heavy: true }), S("deadlift", 4, "5", 240, { heavy: true }), S("bench_press", 3, "8-10", 120),
] }] }] };
assert.ok(codes(heavy).filter((c) => c === "HEAVY_SETUP").length >= 2);

// CrossFit: metcon without Part A, and a Part A longer than the metcon.
const cond = (blocks) => ({ workouts: [{ id: "W1", title: "WOD", type: "conditioning", blocks }] });
const amrap = { kind: "conditioning", format: "AMRAP", minutes: 14, items: [{ exerciseId: "burpee", reps: 10 }, { exerciseId: "kettlebell_swing", reps: 15 }], notes: "steady" };
assert.ok(codes(cond([amrap])).includes("CF_PART_A"));
const longA = { kind: "strength", label: "Power", items: [S("front_squat", 5, "5", 150), S("push_press", 5, "5", 150), S("pull_up", 4, "6", 90)] };
assert.ok(codes(cond([longA, amrap])).includes("CF_PART_A"));
const goodA = { kind: "strength", label: "Power", items: [S("power_clean", 10, "2", null, { everySec: 60, restSec: null })] };
assert.ok(!codes(cond([goodA, amrap])).includes("CF_PART_A"));

// Variety: the same metcon as last week is flagged unless it's a benchmark.
const week = cond([goodA, amrap]);
assert.ok(codes(week, week).includes("COND_SAME_AS_LAST"));
assert.ok(!codes(cond([goodA, { ...amrap, notes: "Benchmark: beat 6 rounds" }]), week).includes("COND_SAME_AS_LAST"));

console.log("validator OK");
