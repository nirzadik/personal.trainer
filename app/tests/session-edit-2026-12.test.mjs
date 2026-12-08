// CONTRACT-v4, Agent G (owner request 4): "I talked with the chat about changing a workout I've done … fix the
// problem that it couldn't update the history at first try."
// Live evidence 2026-12-08, session 2026-12-08-ilqryu (plan W2 "Handstand + power EMOM", a 12 min EMOM): the owner
// did a 16 min AMRAP instead and said so in the notes; the coach's update_session call left the session with
// `format: null, description: ""` (version 3), the title still "EMOM", and the loads nowhere.
// These tests rebuild that session the way the live sheet does, show where the data was lost, and check the fixes.
// Real core, catalog, store (on the mock db) and brain, with a scripted `sample`.

import test from "node:test";
import assert from "node:assert/strict";

import * as core from "../src/core.js";
import * as catalog from "../src/catalog.js";
import * as knowledge from "../src/knowledge/index.js";
import { createStore } from "../src/store.js";
import { createMockDb } from "../src/store-mock.js";
import { createCoach, sessionPatchFromToolInput } from "../src/brain.js";
import { TOOL_SPECS, REVIEW_TOOL_ORDER, checkToolSpec, SCHEMA_LIMITS } from "../src/prompts/tools.js";
import { reviewGaps } from "../src/prompts/context.js";

const TODAY = "2026-12-08";
const NOW = () => new Date(2026, 11, 8, 19, 0, 0);
const NOTES = "Metcon: done 16min amrap and not emom. Weights:\nClean 60kg, thrusters 2X17.5, snatch 17.5\nLog it that way\nWarm-up done. Cool-down done.";

const PROFILE = {
  onboarded: true, name: "Owner", sex: "male", age: 28, weightKg: 70,
  goals: { primary: "CrossFit + strength", modalities: { strength: true, running: false, conditioning: true } },
  schedule: { daysPerWeek: 4, minutesPerSession: 60 },
  equipment: { defaultLocationId: "gym", locations: [{ id: "gym", name: "Gym", items: ["barbell", "plates", "squat_rack", "bench", "dumbbells", "kettlebells", "rower", "pullup_bar", "wall"] }] },
  experience: { level: "intermediate", conditioning: { experience: "regular" } },
  preferences: { likes: [], dislikes: [] }, injuries: [],
};
const cond = (exerciseId, extra) => ({ exerciseId, name: catalog.getExercise(exerciseId).name, reps: null, calories: null, distanceM: null, durationSec: null, loadKg: null, notes: "", ...extra });
/** Plan W2 as it was live: Part A handstand work, then a 12 min EMOM with no loads on the loaded movements. */
const W2 = {
  id: "W2", title: "Handstand + power EMOM", type: "conditioning", locationId: "gym", estMinutes: 45, intent: "skill + power",
  blocks: [
    { kind: "warmup", minutes: 8, items: [{ name: "Row + mobility", detail: "" }] },
    { kind: "strength", label: "Skill", items: [{ exerciseId: "handstand_hold", name: "Handstand Hold", sets: 4, reps: "1", durationSec: 30, targetRir: 2, loadKg: null, restSec: 60, progression: "none", incrementKg: 0, alternatives: [], supersetGroup: null }] },
    { kind: "conditioning", format: "EMOM", minutes: 12, rounds: null, timeCapMin: null, workSec: null, restSec: null, targetRpe: 8, scaling: "", notes: "",
      items: [cond("hang_power_clean", { reps: 3 }), cond("dumbbell_thruster", { reps: 8 }), cond("dumbbell_snatch", { reps: 8 }), cond("rower", { calories: 8 })] },
    { kind: "cooldown", minutes: 5, items: [{ name: "Stretch", detail: "" }] },
  ],
};
const PLAN = { weekStart: "2026-12-06", focus: "CrossFit", rationale: "r", notes: [], workouts: [{ ...W2, id: "W1", title: "Upper" , type: "strength", blocks: [{ kind: "strength", items: [{ exerciseId: "bench_press", name: "Bench Press", sets: 3, reps: "5", targetRir: 2, loadKg: 90, restSec: 180, progression: "double", incrementKg: 2.5, alternatives: [], supersetGroup: null }] }] }, W2] };

/**
 * The session as the live workout sheet stored it (version 2): sessionFromWorkout → the live draft (every block ticked,
 * 6 rounds typed in the EMOM's Rounds field, RPE 8) → liveSessionInput → normalizeSession.
 */
function liveSession(planId = "p1") {
  const draft = core.sessionFromWorkout(W2, { today: TODAY, planId });
  const live = {
    date: TODAY, planId, workoutId: "W2", title: draft.title, type: draft.type, startedAt: NOW().getTime() - 50 * 60000,
    notes: NOTES, pain: [],
    strength: draft.strength.map((e) => ({ ...e, measure: e.target?.measure, sets: e.sets.map((s) => ({ ...s, done: true })) })),
    run: null,
    conditioning: draft.conditioning.map((c) => ({ ...c, result: { ...c.result, rounds: 6 }, rpe: 8, done: true })),
  };
  return core.normalizeSession(core.liveSessionInput(live, { now: NOW().getTime() }), { today: TODAY });
}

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

async function setup({ sample, session = null, plan = PLAN } = {}) {
  const db = createMockDb();
  const store = createStore(db, "u1", { now: NOW });
  await store.profile.set(PROFILE);
  let agreed = null;
  if (plan) {
    const { plan: draft } = await store.plans.saveDraft(plan);
    agreed = (await store.plans.approve(draft.id)).plan;
  }
  const s = session ?? liveSession(agreed?.id ?? null);
  const res = await store.sessions.add({ ...s, planId: agreed?.id ?? null });
  const id = res.id ?? res.session.id;
  const coach = createCoach({ runtime: { sample, uid: "u1" }, store, core, catalog, knowledge, now: NOW });
  return { store, coach, id, agreed };
}

/** Run update_session once through a chat turn (as the coach would), returning the tool's output and the stored session. */
async function edit(input, opts = {}) {
  let out = null;
  const sample = scripted(async (msgs, options, n, runTool) => {
    out = await runTool("update_session", { sessionId: ctx.id, ...input });
    return { text: "ok" };
  });
  const ctx = await setup({ sample, ...opts });
  const res = await ctx.coach.send("The workout didn't log right - it still shows 12min emom - change it to 16min amrap");
  return { out, res, stored: await ctx.store.sessions.get(ctx.id), ...ctx };
}

// ---------------------------------------------------------------- the live session and where the data was lost

test("the live sheet stores W2 as the planned 12 min EMOM (the notes say otherwise)", () => {
  const s = liveSession();
  assert.equal(s.title, "Handstand + power EMOM");
  assert.equal(s.conditioning.length, 1);
  const c = s.conditioning[0];
  assert.equal(c.format, "EMOM");
  assert.equal(c.description, "12 min EMOM: 3 Hang Power Clean, 8 Dumbbell Thruster, 8 Dumbbell Snatch, 8 cal Rowing Machine");
  assert.equal(c.result.rounds, 6);
  // Agent E: the sheet now logs each movement with the planned load it pre-fills; the 60 kg etc. are only in the notes
  assert.deepEqual(c.items.map((it) => it.exerciseId), ["hang_power_clean", "dumbbell_thruster", "dumbbell_snatch", "rower"]);
  assert.ok(!c.items.some((it) => it.loadKg === 60 || it.loadKg === 17.5), "the loads actually used are not captured");
  assert.match(s.notes, /16min amrap/);
});

test("root cause: the old update_session replaced the whole metcon and normalizeSession dropped log_session's field names", () => {
  const v2 = liveSession();
  // The call the evidence points to: log_session's names (the only metcon schema the model is shown), RPE 8,
  // "fine", and the loads written into `summary`. The old code did normalizeSession({ ...existing, ...patch }).
  const sent = { conditioning: [{ metconFormat: "AMRAP", summary: "16 min AMRAP: hang power clean 60 kg, DB thrusters 2×17.5 kg, DB snatch 17.5 kg", rpe: 8, completed: true, feedback: "fine" }] };
  const old = core.normalizeSession({ ...v2, ...sent }, { today: TODAY });
  // …which is exactly the stored version 3:
  assert.deepEqual(
    { format: old.conditioning[0].format, description: old.conditioning[0].description, result: old.conditioning[0].result, rpe: old.conditioning[0].rpe, scaled: old.conditioning[0].scaled, notes: old.conditioning[0].notes, feedback: old.conditioning[0].feedback },
    { format: null, description: "", result: { rounds: null, reps: null, timeSec: null, calories: null, completed: true }, rpe: 8, scaled: false, notes: "", feedback: "fine" },
  );
  // A replace with the right names but only the changed fields also wiped the description and the 6 rounds,
  // and `minutes` had nowhere to go.
  const partial = core.normalizeSession({ ...v2, conditioning: [{ format: "AMRAP", minutes: 16 }] }, { today: TODAY });
  assert.equal(partial.conditioning[0].description, "");
  assert.equal(partial.conditioning[0].result.rounds, null);
  assert.equal("minutes" in partial.conditioning[0], false);
});

// ---------------------------------------------------------------- the pure pieces

test("sessionPatchFromToolInput maps every shape the model may send and never adds fields that weren't sent", () => {
  const flat = sessionPatchFromToolInput({ sessionId: "x", workoutTitle: "T", conditioning: [{ metconFormat: "AMRAP", summary: "S", rounds: 7, reps: 3, movements: [{ name: "Hang power clean", loadKg: 60 }], minutes: 16 }] });
  assert.deepEqual(flat, { title: "T", conditioning: [{ minutes: 16, format: "AMRAP", description: "S", result: { rounds: 7, reps: 3 }, items: [{ name: "Hang power clean", loadKg: 60 }] }] });
  assert.deepEqual(sessionPatchFromToolInput({ sessionId: "x", patch: { sessionRpe: 8 } }), { sessionRpe: 8 });
  assert.deepEqual(sessionPatchFromToolInput({ sessionId: "x", session: { title: "A", sessionType: "conditioning" } }), { title: "A", type: "conditioning" });
  assert.deepEqual(sessionPatchFromToolInput({ sessionId: "x", patch: { session: { notes: "n" } } }), { notes: "n" });
  assert.deepEqual(sessionPatchFromToolInput({ sessionId: "x", conditioning: [{ rpe: 9 }] }), { conditioning: [{ rpe: 9 }] }, "no format / description / result defaults");
  assert.equal(sessionPatchFromToolInput({ title: "plain", workoutTitle: "alias" }).title, "plain");
  assert.deepEqual(sessionPatchFromToolInput({ conditioning: [{ items: [{ name: "Row" }] }] }).conditioning[0].items, [{ name: "Row" }]);
});

test("mergeSessionPatch: a metcon edit merges, reshapes the description, renames the title and says what it kept", () => {
  const v2 = liveSession();
  const { session, changes } = core.mergeSessionPatch(v2, { conditioning: [{ format: "AMRAP", minutes: 16 }] });
  const c = session.conditioning[0];
  assert.equal(c.format, "AMRAP");
  assert.equal(c.description, "16 min AMRAP: 3 Hang Power Clean, 8 Dumbbell Thruster, 8 Dumbbell Snatch, 8 cal Rowing Machine");
  assert.equal(c.rpe, 8, "untouched fields stay");
  assert.equal(session.title, "Handstand + power AMRAP");
  assert.ok(changes.some((x) => /title "Handstand \+ power EMOM" → "Handstand \+ power AMRAP"/.test(x)), changes.join(" | "));
  assert.ok(changes.some((x) => /result kept \(rounds 6\)/.test(x)), "the EMOM's 6 rounds are kept but flagged");
  // an explicit title and description win; result merges field by field; [] removes
  const two = core.mergeSessionPatch(v2, { title: "Handstand + 16 min AMRAP", conditioning: [{ format: "AMRAP", description: "16 min AMRAP", result: { reps: 3 } }] }).session;
  assert.equal(two.title, "Handstand + 16 min AMRAP");
  assert.deepEqual([two.conditioning[0].description, two.conditioning[0].result.rounds, two.conditioning[0].result.reps], ["16 min AMRAP", 6, 3]);
  assert.deepEqual(core.mergeSessionPatch(v2, { conditioning: [] }).session.conditioning, []);
  // a run patch merges instead of wiping the distance
  const run = core.mergeSessionPatch({ run: { runType: "easy", distanceKm: 5, durationSec: 1500 } }, { run: { avgHr: 140 } }).session.run;
  assert.deepEqual(run, { runType: "easy", distanceKm: 5, durationSec: 1500, avgHr: 140 });
});

test("inferCondFormat reads a format from a description or title; normalizeSession keeps the movements with loads", () => {
  assert.equal(core.inferCondFormat("16 min AMRAP: 3 Hang Power Clean"), "AMRAP");
  assert.equal(core.inferCondFormat("Handstand + power EMOM"), "EMOM");
  assert.equal(core.inferCondFormat("3 rounds for time"), "RFT");
  assert.equal(core.inferCondFormat("Fran, for time"), "FOR_TIME");
  assert.equal(core.inferCondFormat("Moms and pops"), null);
  assert.equal(core.inferCondFormat(""), null);
  const s = core.normalizeSession({ type: "conditioning", conditioning: [{ format: "AMRAP", items: [{ name: "Hang power clean", loadKg: 60 }, { name: "DB thruster", reps: "8", loadKg: "17.5" }, { foo: 1 }] }] }, { today: TODAY });
  assert.deepEqual(s.conditioning[0].items.map((x) => [x.exerciseId, x.reps, x.loadKg]), [["hang_power_clean", null, 60], ["dumbbell_thruster", 8, 17.5]]);
});

test("the live sheet's Finish keeps the per-movement data it holds", () => {
  const input = core.liveSessionInput({
    date: TODAY, title: "W", conditioning: [{ format: "AMRAP", description: "d", done: true, result: { rounds: 6 },
      items: [{ exerciseId: "hang_power_clean", name: "Hang Power Clean", reps: 3, loadKg: 60 }, { exerciseId: "dumbbell_snatch", name: "Dumbbell Snatch", reps: 8, loadKg: 17.5 }] }],
  });
  assert.deepEqual(input.conditioning[0].items.map((x) => [x.exerciseId, x.loadKg]), [["hang_power_clean", 60], ["dumbbell_snatch", 17.5]]);
  const s = core.normalizeSession(input, { today: TODAY });
  assert.equal(s.conditioning[0].items[1].loadKg, 17.5);
});

// ---------------------------------------------------------------- the tool, end to end

test("update_session: the call the coach made on 2026-12-08 now sets the AMRAP, keeps the rest and renames the title", async () => {
  const { out, res, stored } = await edit({ conditioning: [{ metconFormat: "AMRAP", summary: "16 min AMRAP: 3 hang power clean, 8 DB thrusters, 8 DB snatch, 8 cal row", rpe: 8, completed: true, feedback: "fine" }] });
  assert.equal(res.error, null, res.errorDetail);
  const c = stored.conditioning[0];
  assert.equal(c.format, "AMRAP");
  assert.equal(c.description, "16 min AMRAP: 3 hang power clean, 8 DB thrusters, 8 DB snatch, 8 cal row");
  assert.equal(c.feedback, "fine");
  assert.equal(stored.title, "Handstand + power AMRAP");
  assert.equal(stored.notes, NOTES, "the notes stay");
  assert.equal(stored.strength.length, 1, "Part A stays");
  assert.match(out.session, /AMRAP: 16 min AMRAP/);
  assert.ok(out.updated.includes("title") && out.updated.includes("conditioning"));
  assert.ok(out.alsoChanged.some((x) => /title/.test(x)));
  assert.equal(res.actions[0].type, "updated_session");
  assert.match(res.actions[0].label, /^Updated · Handstand \+ power AMRAP/);
});

test("update_session: format + minutes + rounds + movements with loads in ONE call, the fix the owner asked for", async () => {
  const { out, stored } = await edit({
    workoutTitle: "Handstand + 16 min AMRAP",
    conditioning: [{ metconFormat: "AMRAP", minutes: 16, rounds: 7, reps: 3, movements: [
      { name: "Hang power clean", reps: 3, loadKg: 60 }, { name: "DB thruster", reps: 8, loadKg: 17.5, notes: "2 × 17.5 kg" },
      { name: "DB snatch", reps: 8, loadKg: 17.5 }, { name: "Row", calories: 8 },
    ] }],
  });
  const c = stored.conditioning[0];
  assert.equal(stored.title, "Handstand + 16 min AMRAP");
  assert.equal(c.format, "AMRAP");
  assert.match(c.description, /^16 min AMRAP: 3 Hang Power Clean/);
  assert.deepEqual([c.result.rounds, c.result.reps, c.rpe], [7, 3, 8]);
  assert.deepEqual(c.items.map((x) => [x.exerciseId, x.loadKg]), [["hang_power_clean", 60], ["dumbbell_thruster", 17.5], ["dumbbell_snatch", 17.5], ["rower", null]]);
  assert.equal(c.items[3].calories, 8);
  assert.ok(!out.ignored, "nothing is ignored");
});

test("update_session: the older { patch } and { session } shapes and plain Session names work too", async () => {
  const a = await edit({ patch: { conditioning: [{ format: "AMRAP", minutes: 16 }] } });
  assert.equal(a.stored.conditioning[0].description, "16 min AMRAP: 3 Hang Power Clean, 8 Dumbbell Thruster, 8 Dumbbell Snatch, 8 cal Rowing Machine");
  assert.equal(a.stored.conditioning[0].result.rounds, 6, "kept (and flagged in the result)");
  assert.ok(a.out.alsoChanged.some((x) => /result kept/.test(x)));
  const b = await edit({ session: { title: "Handstand + AMRAP", conditioning: [{ format: "amrap", description: "16 min AMRAP", result: { rounds: 7 } }] } });
  assert.deepEqual([b.stored.title, b.stored.conditioning[0].format, b.stored.conditioning[0].description, b.stored.conditioning[0].result.rounds], ["Handstand + AMRAP", "AMRAP", "16 min AMRAP", 7]);
  const c = await edit({ conditioning: [{ timeCapMin: 20 }] });
  assert.equal(c.stored.conditioning[0].description, "12 min EMOM (cap 20 min): 3 Hang Power Clean, 8 Dumbbell Thruster, 8 Dumbbell Snatch, 8 cal Rowing Machine");
  assert.equal(c.stored.title, "Handstand + power EMOM", "no format change, no rename");
});

test("update_session repairs the wiped version 3 in one call (format and description from the new values, title from EMOM)", async () => {
  const v3 = { ...liveSession(), conditioning: [{ format: null, description: "", result: { rounds: null, reps: null, timeSec: null, calories: null, completed: true }, rpe: 8, scaled: false, notes: "", feedback: "fine", items: [] }] };
  const { stored } = await edit({ conditioning: [{ metconFormat: "AMRAP", minutes: 16, movements: [{ name: "Hang power clean", reps: 3, loadKg: 60 }, { name: "DB thruster", reps: 8, loadKg: 17.5 }] }] }, { session: v3 });
  assert.equal(stored.conditioning[0].description, "16 min AMRAP: 3 Hang power clean @ 60 kg, 8 DB thruster @ 17.5 kg");
  assert.equal(stored.title, "Handstand + power AMRAP");
});

test("update_session: feedback-only and comment-only edits keep working; an empty edit says which fields exist", async () => {
  const fb = await edit({ patch: { feedback: [{ exerciseId: "metcon", feedback: "hard" }] } });
  assert.equal(fb.stored.conditioning[0].feedback, "hard");
  assert.equal(fb.stored.conditioning[0].format, "EMOM");
  const cm = await edit({ coachComment: "Nice switch to the AMRAP." });
  assert.equal(cm.stored.coachComment, "Nice switch to the AMRAP.");
  assert.match(cm.res.actions[0].label, /^Comment saved/);
  const none = await edit({ bogus: 1 });
  assert.match(String(none.out), /Nothing to update \(fields: workoutTitle, .*conditioning.*\); not editable: bogus/);
});

// ---------------------------------------------------------------- schema

test("update_session schema: valid, under the limits, flat with log_session's names; log_session untouched by this change", () => {
  const spec = TOOL_SPECS.update_session;
  assert.deepEqual(checkToolSpec(spec), []);
  const bytes = Buffer.byteLength(JSON.stringify(spec.inputSchema, null, 2));
  assert.ok(bytes <= SCHEMA_LIMITS.schemaBytes, `${bytes} B`);
  const p = spec.inputSchema.properties;
  for (const k of ["workoutTitle", "conditioning", "strength", "run", "feedback", "coachComment"]) assert.ok(p[k], k);
  const cp = p.conditioning.items.properties;
  for (const k of ["metconFormat", "minutes", "timeCapMin", "summary", "rounds", "reps", "timeSec", "movements"]) assert.ok(cp[k], k);
  assert.deepEqual(spec.inputSchema.required, ["sessionId"]);
  assert.match(spec.description, /Send only what changes/);
  assert.deepEqual(checkToolSpec(TOOL_SPECS.log_session), []);
});

// ---------------------------------------------------------------- the review can fix the reviewed session

test("review: the owner's notes say AMRAP, not EMOM → the review fixes THAT session (and only that one) in one call", async () => {
  let otherErr = null;
  const sample = scripted(async (input, options, n, runTool) => {
    const instr = input[0].content;
    const sid = /id (\d{4}-\d{2}-\d{2}-[a-z0-9]{6})/.exec(instr)?.[1];
    otherErr = await runTool("update_session", { sessionId: "2026-12-01-zzzzzz", notes: "x" });
    await runTool("update_session", { sessionId: sid, conditioning: [{ metconFormat: "AMRAP", minutes: 16, movements: [{ name: "Hang power clean", loadKg: 60 }, { name: "DB thruster", loadKg: 17.5 }, { name: "DB snatch", loadKg: 17.5 }] }] });
    return { text: "**Summary:** Logged as the 16 min AMRAP you did, with your loads." };
  });
  const { store, coach, id } = await setup({ sample });
  const res = await coach.reviewWorkout(id, { source: "workout" });
  assert.equal(res.error, null, res.errorDetail);
  const opts = sample.calls[0].options;
  assert.deepEqual(opts.tools.map((t) => t.name), REVIEW_TOOL_ORDER);
  assert.ok(REVIEW_TOOL_ORDER.includes("update_session"));
  const instr = sample.calls[0].input[0].content;
  assert.match(instr, /update_session fixes the workout just logged/);
  assert.match(instr, /metcon: the notes say AMRAP but it is logged as EMOM: fix the session with update_session/);
  assert.match(String(otherErr), /only fix the session just reviewed/);
  const s = await store.sessions.get(id);
  assert.equal(s.conditioning[0].format, "AMRAP");
  assert.match(s.conditioning[0].description, /^16 min AMRAP/);
  assert.equal(s.title, "Handstand + power AMRAP");
  assert.deepEqual(s.conditioning[0].items.map((x) => x.loadKg), [60, 17.5, 17.5]);
  const reply = (await store.chat.recent(10)).at(-1);
  assert.deepEqual(reply.actions.map((a) => a.type), ["updated_session", "reviewed_session"]);
});

test("review without an agreed plan still offers update_session (only)", async () => {
  const sample = scripted(async () => ({ text: "**Summary:** ok" }));
  const { coach, id } = await setup({ sample, plan: null, session: { ...liveSession(null), planId: null, workoutId: null } });
  await coach.reviewWorkout(id, { source: "history" });
  assert.deepEqual(sample.calls[0].options.tools.map((t) => t.name), ["update_session"]);
});

test("reviewGaps flags a format the notes contradict and loads only in the notes (first, so it survives the cap)", () => {
  const gaps = reviewGaps(liveSession());
  assert.equal(gaps[0], "metcon: the notes say AMRAP but it is logged as EMOM: fix the session with update_session (don't ask)");
  assert.ok(gaps.includes("metcon: the loads used are only in the notes: save them as movements with update_session"), gaps.join(" | "));
  const fixed = { ...liveSession(), conditioning: [{ format: "AMRAP", description: "16 min AMRAP", result: { rounds: 7 }, items: [{ name: "Hang power clean", loadKg: 60 }] }] };
  assert.deepEqual(reviewGaps(fixed).filter((g) => /metcon/.test(g)), []);
  assert.deepEqual(reviewGaps({ ...fixed, notes: "felt good" }).filter((g) => /metcon/.test(g)), []);
});

test("rules: REVIEW_RULES and CHAT_RULES tell the coach to fix in one call with only what changed; budgets hold", () => {
  const r = knowledge.REVIEW_RULES;
  assert.match(r, /fix this session first with one update_session call/);
  assert.match(r, /never ask what the notes already say/);
  assert.ok(Buffer.byteLength(r) <= 3 * 1024, `${Buffer.byteLength(r)} B`);
  const c = knowledge.CHAT_RULES;
  assert.match(c, /Send only what changed, in one call \(it merges; workoutTitle renames/);
  assert.match(c, /Never say a field can't be edited/);
  assert.ok(Buffer.byteLength(c) <= 14 * 1024);
});
