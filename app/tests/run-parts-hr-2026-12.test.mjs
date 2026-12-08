// CONTRACT-v3 (Agent C): runs logged in parts, heart-rate zones in bpm, and the Garmin Connect workout guide.

import test from "node:test";
import assert from "node:assert/strict";

import * as core from "../src/core.js";
import { GARMIN_NAME_CHARS, GARMIN_PATH, garminName, garminRunSteps, garminStepLines, garminText, garminWorkout } from "../src/garmin.js";
import { TOOL_SPECS, checkToolSchema } from "../src/prompts/tools.js";
import { formatSessionCompact } from "../src/prompts/util.js";
import { sessionFromToolInput } from "../src/brain.js";

const TODAY = "2026-12-05";
const OWNER = { experience: { running: { maxHr: 188, lthr: 172, easyPaceSecPerKm: 370 } } };
const MAX_ONLY = { experience: { running: { maxHr: 188 } } };
const NONE = { experience: { running: {} } };

// "10 min warm-up, 3.6 km easy Z2, 4 × 100 m strides walk-back, 5 min cool-down"
const STRIDES_BLOCK = {
  kind: "run", runType: "strides", warmupMin: 10, cooldownMin: 5, totalKm: null,
  segments: [
    { reps: 1, distanceM: 3600, target: { paceSecPerKm: [360, 390], hrZone: 2, rpe: 3 } },
    { reps: 4, distanceM: 100, target: { hrZone: "R", rpe: 8 }, recoverySec: null, recoveryType: "walk" },
  ],
};
const STRIDES_WORKOUT = { id: "W5", title: "Easy run + strides", type: "run", blocks: [STRIDES_BLOCK] };
const OWNER_PARTS = [
  { kind: "run", distanceKm: 3.6, durationSec: 1192, avgHr: 145 },
  { kind: "strides", reps: 4, distanceKm: 0.62, durationSec: 374 },
];

// ---- run parts: shape and totals -------------------------------------------------------------

test("normalizeRunParts cleans kinds, labels and numbers and drops empty parts", () => {
  const parts = core.normalizeRunParts([
    { kind: "Strides", reps: "4", distanceKm: "0.62", durationSec: 374 },
    { kind: "bogus", distanceKm: 2 },
    {},
    null,
    { kind: "run", distanceKm: -1, durationSec: 0 },
  ]);
  assert.equal(parts[0].kind, "strides");
  assert.equal(parts[0].label, "Strides");
  assert.equal(parts[0].reps, 4);
  assert.equal(parts[0].distanceKm, 0.62);
  assert.equal(parts[0].avgPaceSecPerKm, 603);
  assert.equal(parts[1].kind, "other");
  assert.ok(parts.every((p) => core.RUN_PART_KINDS.includes(p.kind)));
  assert.ok(parts.length <= 3);
  assert.deepEqual(core.normalizeRunParts("nope"), []);
});

test("the owner's run (3.6 km + 4 strides) sums to 4.22 km, 26:06, 6:11/km, avg HR 145", () => {
  const t = core.runPartsTotals(core.normalizeRunParts(OWNER_PARTS));
  assert.equal(t.distanceKm, 4.22);
  assert.equal(t.durationSec, 1566);
  assert.equal(t.avgPaceSecPerKm, 371);
  assert.equal(t.avgHr, 145, "parts without HR do not count");
});

test("runPartsTotals: avg HR is time-weighted; a larger top-level value wins when a part lacks one", () => {
  const weighted = core.runPartsTotals(core.normalizeRunParts([
    { kind: "run", distanceKm: 3, durationSec: 1200, avgHr: 140 },
    { kind: "interval", distanceKm: 1, durationSec: 400, avgHr: 172 },
  ]));
  assert.equal(weighted.avgHr, 148); // (140*1200 + 172*400) / 1600
  const partial = core.runPartsTotals(core.normalizeRunParts([
    { kind: "run", distanceKm: 3, durationSec: 1200 },
    { kind: "strides", reps: 4, durationSec: 80 },
  ]), { distanceKm: 3.4, durationSec: 1000, avgHr: 150 });
  assert.equal(partial.distanceKm, 3.4, "top-level distance covers the strides with no distance");
  assert.equal(partial.durationSec, 1280, "the parts' time is larger than the top-level one");
  assert.equal(partial.avgHr, 150);
});

test("normalizeSession keeps run.parts and derives the totals from them; a simple run gets parts []", () => {
  const s = core.normalizeSession({ date: TODAY, type: "run", run: { runType: "strides", distanceKm: 99, parts: OWNER_PARTS } }, { today: TODAY });
  assert.equal(s.run.parts.length, 2);
  assert.equal(s.run.distanceKm, 4.22);
  assert.equal(s.run.durationSec, 1566);
  assert.equal(s.run.avgPaceSecPerKm, 371);
  assert.equal(s.run.avgHr, 145);
  const simple = core.normalizeSession({ date: TODAY, type: "run", run: { runType: "easy", distanceKm: 5, durationSec: 1800 } }, { today: TODAY });
  assert.deepEqual(simple.run.parts, []);
  assert.equal(simple.run.distanceKm, 5);
});

test("log_session via the tool input carries run.parts through", () => {
  const input = sessionFromToolInput({ session: { date: TODAY, sessionType: "run", workoutTitle: "Easy + strides", run: { runType: "strides", parts: OWNER_PARTS } } });
  const s = core.normalizeSession(input, { today: TODAY });
  assert.equal(s.run.parts[1].kind, "strides");
  assert.equal(s.run.distanceKm, 4.22);
});

test("liveSessionInput uses parts when the live run has 2+, else the simple fields", () => {
  const base = { date: TODAY, title: "Easy + strides", type: "run", startedAt: 0, strength: [], conditioning: [] };
  const multi = core.liveSessionInput({ ...base, run: { done: true, runType: "strides", distanceKm: 9, parts: OWNER_PARTS } }, { now: 40 * 60000 });
  assert.equal(multi.run.distanceKm, 4.22);
  assert.equal(multi.run.avgHr, 145);
  assert.equal(multi.run.parts.length, 2);
  const one = core.liveSessionInput({ ...base, run: { done: true, runType: "easy", distanceKm: 5, durationSec: 1800, parts: [OWNER_PARTS[0]] } }, { now: 40 * 60000 });
  assert.equal(one.run.distanceKm, 5);
  assert.deepEqual(one.run.parts, []);
});

test("formatSessionCompact shows the parts on one short line", () => {
  const s = core.normalizeSession({ date: TODAY, type: "run", title: "Easy + strides", run: { runType: "strides", parts: OWNER_PARTS } }, { today: TODAY });
  const text = formatSessionCompact(s);
  assert.match(text, /parts: run 3\.6 km 19:52 HR 145 \+ 4× strides 0\.62 km 6:14/);
});

// ---- heart-rate zones ------------------------------------------------------------------------

test("parseHrZone reads 1-5, 'Z2', 'zone 4' and R; anything else is null", () => {
  assert.equal(core.parseHrZone(2), 2);
  assert.equal(core.parseHrZone("Z2"), 2);
  assert.equal(core.parseHrZone("zone 4"), 4);
  assert.equal(core.parseHrZone("R"), "R");
  assert.equal(core.parseHrZone(7), null);
  assert.equal(core.parseHrZone(null), null);
});

test("hrBasis: LTHR first, then max HR; out-of-range values and beta-blockers give none", () => {
  assert.deepEqual(core.hrBasis(OWNER), { basis: "lthr", bpm: 172 });
  assert.deepEqual(core.hrBasis(MAX_ONLY), { basis: "maxHr", bpm: 188 });
  assert.equal(core.hrBasis(NONE), null);
  assert.equal(core.hrBasis({ experience: { running: { maxHr: 300 } } }), null);
  assert.deepEqual(core.hrBasis({ experience: { running: { maxHr: 188, lthr: 60 } } }), { basis: "maxHr", bpm: 188 });
  assert.equal(core.hrBasis({ ...OWNER, screening: { notes: "takes a beta blocker for blood pressure" } }), null);
  assert.equal(core.hrBasis({ ...OWNER, screening: { answers: { medications: "bisoprolol (beta-blocker)" } } }), null);
});

test("hrZoneBpm: Friel %LTHR with LTHR 172, %HRmax with max HR 188", () => {
  const lthr = [1, 2, 3, 4, 5].map((z) => { const r = core.hrZoneBpm(z, OWNER); return [r.lo, r.hi, r.basis]; });
  assert.deepEqual(lthr, [[129, 144, "lthr"], [146, 153, "lthr"], [155, 162, "lthr"], [163, 175, "lthr"], [177, 182, "lthr"]]);
  const max = [1, 2, 3, 4, 5].map((z) => { const r = core.hrZoneBpm(z, MAX_ONLY); return [r.lo, r.hi]; });
  assert.deepEqual(max, [[103, 135], [122, 149], [150, 164], [165, 173], [179, 188]]);
  assert.equal(core.hrZoneBpm("R", OWNER), null);
  assert.equal(core.hrZoneBpm(2, NONE), null);
});

test("segmentHr: zones get bpm, strides and short reps are by feel, no basis gives no text", () => {
  assert.equal(core.segmentHr({ reps: 1, distanceM: 3600, target: { hrZone: 2 } }, OWNER).text, "HR 146-153 bpm");
  const strides = core.segmentHr({ reps: 4, distanceM: 100, target: { hrZone: "R" } }, OWNER);
  assert.equal(strides.byFeel, true);
  assert.equal(strides.text, "by feel");
  assert.equal(core.segmentHr({ reps: 6, distanceM: 200, target: { hrZone: 5 } }, OWNER).text, "by feel", "≤ 400 m reps are too short for HR");
  assert.equal(core.segmentHr({ reps: 1, distanceM: 3600, target: { hrZone: 2 } }, NONE)?.text ?? "", "");
  assert.equal(core.needsHrBasis(STRIDES_BLOCK, NONE), true);
  assert.equal(core.needsHrBasis(STRIDES_BLOCK, OWNER), false);
});

// ---- planned parts (logging pre-fill) ----------------------------------------------------------

test("plannedRunParts: warm-up, run, strides, cool-down with targets", () => {
  const parts = core.plannedRunParts(STRIDES_BLOCK, { profile: OWNER, easyPaceSecPerKm: 370 });
  assert.deepEqual(parts.map((p) => p.kind), ["warmup", "run", "strides", "cooldown"]);
  assert.equal(parts[0].durationSec, 600);
  assert.equal(parts[1].distanceKm, 3.6);
  assert.deepEqual(parts[1].target.bpm, [146, 153]);
  assert.equal(parts[2].reps, 4);
  assert.equal(parts[2].distanceKm, 0.4);
  assert.equal(parts[2].target.byFeel, true);
  assert.equal(parts[3].durationSec, 300);
});

test("plannedRunParts puts the rest of totalKm in an easy-run part when the segments are all reps", () => {
  const block = { kind: "run", runType: "strides", totalKm: 6, segments: [{ reps: 4, distanceM: 100, target: { hrZone: "R" }, recoveryType: "walk" }] };
  const parts = core.plannedRunParts(block, { profile: OWNER, easyPaceSecPerKm: 370 });
  const run = parts.find((p) => p.kind === "run");
  assert.ok(run, "an easy run part is inserted");
  const sum = parts.reduce((a, p) => a + (p.distanceKm || 0), 0);
  assert.ok(Math.abs(sum - 6) < 0.05, `parts sum ${sum} ≈ totalKm 6`);
});

test("sessionFromWorkout pre-fills parts for a multi-part run, and the totals match the parts", () => {
  const s = core.sessionFromWorkout(STRIDES_WORKOUT, { today: TODAY, profile: OWNER });
  assert.deepEqual(s.run.parts.map((p) => p.kind), ["warmup", "run", "strides", "cooldown"]);
  const t = core.runPartsTotals(core.normalizeRunParts(s.run.parts));
  assert.equal(s.run.distanceKm, t.distanceKm);
  assert.equal(s.run.durationSec, t.durationSec);
  const easy = core.sessionFromWorkout({ id: "W1", title: "Easy run", type: "run", blocks: [{ kind: "run", runType: "easy", totalKm: 5, segments: [{ reps: 1, distanceM: 5000, target: { hrZone: 2 } }] }] }, { today: TODAY, profile: OWNER });
  assert.deepEqual(easy.run.parts ?? [], [], "a one-part run stays simple");
});

// ---- Garmin guide ------------------------------------------------------------------------------

test("garminRunSteps: the strides workout becomes Warm Up, Run, Repeat 4 × (Run, Recover), Cool Down", () => {
  const steps = garminRunSteps(STRIDES_BLOCK, { profile: OWNER });
  assert.deepEqual(steps.map((s) => (s.kind === "repeat" ? `repeat ${s.times}` : s.type)), ["Warm Up", "Run", "repeat 4", "Cool Down"]);
  assert.equal(steps[0].duration.text, "Time 10:00");
  assert.equal(steps[0].target.text, "Heart Rate (Custom) 146-153 bpm");
  assert.equal(steps[1].duration.text, "Distance 3.60 km");
  assert.deepEqual([steps[1].target.lo, steps[1].target.hi], [146, 153]);
  const [rep, rec] = steps[2].steps;
  assert.equal(rep.duration.text, "Distance 100 m");
  assert.equal(rep.target.text, "No Target");
  assert.equal(rec.type, "Recover");
  assert.equal(rec.duration.text, "Lap Button Press");
  assert.match(rec.note, /walk back/);
  assert.equal(steps[3].duration.text, "Time 5:00");
});

test("garminRunSteps falls back to a pace target without HR values", () => {
  const steps = garminRunSteps(STRIDES_BLOCK, { profile: NONE });
  assert.equal(steps[1].target.type, "pace");
  assert.equal(steps[1].target.text, "Pace 6:00-6:30 /km");
});

test("garminText: path, name and numbered steps", () => {
  const text = garminText(garminWorkout(STRIDES_WORKOUT, { profile: OWNER }));
  assert.ok(text.startsWith(`Garmin Connect app: ${GARMIN_PATH.join(" → ")}`));
  assert.match(text, /Name: Easy \+ strides/);
  assert.match(text, /3\. Repeat 4 times:\n {3}a\. Run · Distance 100 m · No Target/);
  assert.equal(garminStepLines(garminRunSteps(STRIDES_BLOCK, { profile: OWNER })).length, 6);
});

test("garminName fits the watch and drops filler words", () => {
  assert.equal(garminName("Easy run + strides"), "Easy + strides");
  assert.ok(garminName("Threshold intervals with a very long title").length <= GARMIN_NAME_CHARS);
});

test("garminWorkout: hybrid workouts keep the run steps and count the skipped blocks; no run gives null", () => {
  const hybrid = { id: "W9", title: "Lift + tempo", type: "hybrid", blocks: [
    { kind: "strength", items: [{ exerciseId: "back_squat", sets: 3, reps: "5", restSec: 180 }] },
    { kind: "run", runType: "tempo", warmupMin: 10, cooldownMin: 10, segments: [{ reps: 1, durationSec: 1200, target: { hrZone: 4, rpe: 7 } }] },
  ] };
  const g = garminWorkout(hybrid, { profile: OWNER });
  assert.equal(g.skipped, 1);
  assert.deepEqual(g.steps.map((s) => s.type), ["Warm Up", "Run", "Cool Down"]);
  assert.equal(g.steps[1].target.text, "Heart Rate (Custom) 163-175 bpm");
  assert.equal(garminWorkout({ id: "S", title: "Upper", type: "strength", blocks: [hybrid.blocks[0]] }, { profile: OWNER }), null);
});

// ---- tool schemas ------------------------------------------------------------------------------

test("log_session schema accepts run.parts and stays inside the schema limits", () => {
  const spec = TOOL_SPECS.log_session;
  const findParts = (node) => {
    if (!node || typeof node !== "object") return null;
    if (node.properties?.parts && node.properties?.splits) return node.properties.parts;
    for (const v of Object.values(node)) { const f = findParts(v); if (f) return f; }
    return null;
  };
  const parts = findParts(spec.inputSchema);
  assert.equal(parts?.type, "array");
  assert.deepEqual(checkToolSchema(spec.inputSchema), []);
  assert.match(JSON.stringify(TOOL_SPECS.update_profile.inputSchema), /maxHr,lthr,restingHr/);
});
