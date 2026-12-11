// Post-workout summary in the chat (CONTRACT-v3, Agent B): every finishing save reviews the workout, failures are
// stored with "Review now", the Coach tab offers a card for an un-reviewed latest session, and REVIEW_RULES ask for a
// summary, logging questions for real gaps and insights for the next workout. Real core, catalog, store (on the mock
// db) and brain, with a scripted `sample`.

import test from "node:test";
import assert from "node:assert/strict";

import * as core from "../src/core.js";
import * as catalog from "../src/catalog.js";
import * as knowledge from "../src/knowledge/index.js";
import { createStore } from "../src/store.js";
import { createMockDb } from "../src/store-mock.js";
import { createCoach, REVIEW_ACTION_TYPES, reviewEventText } from "../src/brain.js";
import { createMockSample } from "../src/sample-mock.js";
import { buildReviewSnapshot, reviewGaps } from "../src/prompts/context.js";
import { REVIEW_START_TURN, historyToTurns } from "../src/prompts/chat.js";
import { CHAT_TOOL_ORDER } from "../src/prompts/tools.js";
import { shouldReview, unreviewedSession } from "../src/ui/quicklog.js";

const TODAY = "2026-12-04"; // a Friday; the week started on Sunday 2026-11-29
const NOW = () => new Date(2026, 11, 4, 18, 0, 0);

const PROFILE = {
  onboarded: true, name: "Sam",
  goals: { primary: "strength + 10k", modalities: { strength: true, running: true, conditioning: false } },
  schedule: { daysPerWeek: 3, minutesPerSession: 60 },
  equipment: { defaultLocationId: "gym", locations: [{ id: "gym", name: "Gym", items: ["barbell", "plates", "squat_rack", "bench", "adjustable_bench", "dumbbells", "pullup_bar", "outdoor_route"] }] },
  experience: { level: "intermediate", running: { currentWeeklyKm: 15, longestRecentRunKm: 8 } },
  preferences: { likes: [], dislikes: [] }, injuries: [],
};
const item = (exerciseId, reps = "5", sets = 3) => ({ exerciseId, name: catalog.getExercise(exerciseId).name, sets, reps, targetRir: 2, loadKg: null, restSec: 150, progression: "double", incrementKg: 2.5, alternatives: [], supersetGroup: null });
const PLAN = {
  weekStart: "2026-11-29", focus: "Base", rationale: "r", notes: [],
  workouts: [
    { id: "W1", title: "Easy run + strides", type: "run", locationId: "gym", estMinutes: 35, intent: "aerobic", blocks: [{ kind: "run", runType: "easy", totalKm: 4, warmupMin: 0, cooldownMin: 0, segments: [], notes: "4 strides at the end" }] },
    { id: "W2", title: "Lower", type: "strength", locationId: "gym", estMinutes: 45, intent: "squat", blocks: [{ kind: "strength", items: [item("back_squat")] }] },
    { id: "W3", title: "Upper", type: "strength", locationId: "gym", estMinutes: 45, intent: "press", blocks: [{ kind: "strength", items: [item("bench_press", "8-10")] }] },
  ],
};

/** The owner's 2026-12-04 session: 3.6 km easy + 4 strides logged as one strides run, the 3.6 km only in the notes. */
const RUN_SESSION = {
  date: TODAY, title: "Easy run + strides", type: "run", status: "done", createdBy: "manual",
  run: { runType: "strides", distanceKm: 4.22, durationSec: 1620, avgPaceSecPerKm: null, avgHr: null, rpe: null, splits: [] },
  notes: "3.6 km easy + 4 strides",
};

/** A sample stub whose script may run the offered tools: script(input, options, n, runTool). */
function scripted(script) {
  const calls = [];
  const runTool = (options) => async (name, input) => {
    const tool = (options.tools ?? []).find((t) => t.name === name);
    assert.ok(tool, `tool ${name} offered`);
    try { return await tool.execute(input, { signal: new AbortController().signal }); } catch (e) { return `Error: ${e.message}`; }
  };
  const fn = async (input, options = {}) => { calls.push({ input, options }); return script(input, options, calls.length, runTool(options)); };
  fn.limits = async () => ({ maxPromptBytes: 262144, tools: { maxCount: 16 }, modelTiers: ["default", "complex", "quick"] });
  fn.calls = calls;
  return fn;
}

async function setup({ sample, sessions = [RUN_SESSION], plan = PLAN } = {}) {
  const db = createMockDb();
  const store = createStore(db, "u1", { now: NOW });
  await store.profile.set(PROFILE);
  let agreed = null;
  if (plan) {
    const { plan: draft } = await store.plans.saveDraft(plan);
    agreed = (await store.plans.approve(draft.id)).plan;
  }
  const ids = [];
  for (const s of sessions) {
    const res = await store.sessions.add(core.normalizeSession({ ...s, ...(s.workoutId && agreed ? { planId: agreed.id } : {}) }, { today: TODAY }));
    ids.push(res.id ?? res.session.id);
  }
  const coach = createCoach({ runtime: { sample, uid: "u1" }, store, core, catalog, knowledge, now: NOW });
  return { db, store, coach, agreed, ids };
}

const chatOf = async (store) => store.chat.recent(50);

// ---------------------------------------------------------------- what the review may ask about

test("reviewGaps: the owner's strides run with the 3.6 km only in the notes, no effort measure", () => {
  const gaps = reviewGaps(core.normalizeSession(RUN_SESSION, { today: TODAY }));
  assert.ok(gaps.some((g) => /notes mention "3\.6 km"/.test(g) && /part of the run/.test(g)), gaps.join(" | "));
  assert.ok(gaps.some((g) => /no effort measure/.test(g)));
  // logged as parts (Agent C's run.parts): the notes are no longer a gap
  const parted = { ...RUN_SESSION, run: { ...RUN_SESSION.run, rpe: 3, parts: [{ label: "Easy", kind: "run", distanceKm: 3.6 }, { label: "Strides", kind: "strides", reps: 4 }] } };
  assert.deepEqual(reviewGaps(parted), []);
  assert.ok(reviewGaps({ ...parted, run: { ...parted.run, durationSec: null } }).some((g) => /no time/.test(g)));
  assert.ok(reviewGaps({ ...parted, run: { ...parted.run, distanceKm: null } }).some((g) => /no distance/.test(g)));
});

test("reviewGaps: strength without a load, a metcon without result, a partial without notes; skips are never asked about", () => {
  const planned = PLAN.workouts[1];
  const s = {
    status: "partial", notes: "",
    strength: [
      { exerciseId: "back_squat", name: "Back squat", sets: [{ type: "warmup", loadKg: 60, reps: 5, rir: null }, { type: "work", loadKg: 100, reps: 5, rir: null }] },
      { exerciseId: "bench_press", name: "Bench press", sets: [{ type: "work", loadKg: null, bodyweight: false, reps: 8, rir: 2 }] },
      { exerciseId: "push_up", name: "Push-up", sets: [{ type: "work", loadKg: null, bodyweight: true, reps: 15, rir: 2 }] },
      { exerciseId: "farmers_carry", name: "Farmer's carry", sets: [{ type: "work", loadKg: 24, reps: null, durationSec: 40, rir: null }] },
    ],
    conditioning: [{ format: "amrap", description: "x", result: { rounds: null, reps: null, timeSec: null, calories: null, completed: false } }],
  };
  const gaps = reviewGaps(s, { plannedWorkout: planned });
  // RIR-free logging (2026-12): an untagged set without RIR was done at the aim, so it is no longer a gap
  assert.ok(!gaps.some((g) => /RIR/.test(g)), gaps.join(" | "));
  assert.ok(gaps.includes("no load on Bench press"), "a bodyweight push-up or a timed carry is not missing a load");
  assert.ok(gaps.some((g) => /metcon \(amrap\): no result/.test(g)));
  assert.ok(gaps.some((g) => /partial/.test(g)));
  assert.ok(gaps.length <= 5);
  assert.deepEqual(reviewGaps({ ...s, status: "missed" }), []);
  assert.deepEqual(reviewGaps(null), []);
});

test("buildReviewSnapshot: a logging-gaps section and the up-next order of the remaining workouts", () => {
  const snap = buildReviewSnapshot({ today: TODAY, session: core.normalizeSession(RUN_SESSION, { today: TODAY }), plan: { id: "p" }, remaining: [PLAN.workouts[1]] });
  assert.match(snap, /## Possible logging gaps[^\n]*at most 2[^\n]*\n- run: no effort measure/);
  assert.match(snap, /notes mention "3\.6 km"/);
  assert.match(snap, /## Remaining workouts of plan p[^\n]*the first is up next\)\nW2 · Lower/);
  const none = buildReviewSnapshot({ today: TODAY, session: { status: "done", notes: "" }, gaps: [] });
  assert.match(none, /## Possible logging gaps[^\n]*\nNone found\./);
});

// ---------------------------------------------------------------- rules

test("REVIEW_RULES: summary, 0-2 questions for real gaps, 1-3 insights from the app's targets, rest-of-week logic; ≤ 3 KB", () => {
  const r = knowledge.REVIEW_RULES;
  assert.ok(Buffer.byteLength(r) <= 3 * 1024, `${Buffer.byteLength(r)} B`);
  assert.match(r, /\*\*Summary:\*\* 1-2 lines/);
  assert.match(r, /\*\*To log it better:\*\* 0-2 numbered questions, only for real gaps/);
  assert.match(r, /Possible logging gaps/);
  assert.match(r, /\*\*Next time:\*\* 1-3 short bullets/);
  assert.match(r, /app's next targets/);
  assert.match(r, /\*\*This week:\*\*/);
  assert.match(r, /update_plan_workout/);
  assert.match(r, /Never invent numbers or do math/);
  assert.match(r, /At most 2 questions in all/);
  assert.doesNotMatch(REVIEW_START_TURN, /Plan tab/, "the review runs after every finishing save, not only the Plan tab");
  // an answer in the chat fixes the reviewed session
  assert.match(knowledge.CHAT_RULES, /answers to a post-workout summary's questions: update the session it reviewed \(its id is the reviewed_session ref\)/);
  assert.ok(CHAT_TOOL_ORDER.includes("update_session") && CHAT_TOOL_ORDER.includes("log_session"));
  assert.ok(Buffer.byteLength(knowledge.CHAT_RULES) <= 14 * 1024);
});

test("reviewEventText names where the workout was saved", () => {
  const s = { title: "Lower", date: "2026-12-03" };
  assert.equal(reviewEventText(s, "plan", [], TODAY), "Logged Lower (Dec 3) from the Plan tab; the coach reviews it.");
  assert.equal(reviewEventText({ ...s, date: TODAY }, "workout", ["Back squat hard"], TODAY), "Finished Lower (felt: Back squat hard); the coach reviews it.");
  assert.equal(reviewEventText(s, "history", [], TODAY), "Added Lower (Dec 3) in History; the coach reviews it.");
  assert.equal(reviewEventText(s, "retry", [], TODAY), "Review of Lower (Dec 3) requested; the coach reviews it.");
});

// ---------------------------------------------------------------- reviewWorkout

test("reviewWorkout reviews a session without a plan workout (History add): gaps in the prompt, reply + reviewed_session stored, reviewedAt set", async () => {
  const sample = scripted(async () => ({ text: "**Summary:** 4.2 km done.\n\n**To log it better:**\n1. Was the 3.6 km a separate easy part? Its time?" }));
  const { store, coach, ids } = await setup({ sample });
  const res = await coach.reviewWorkout(ids[0], { source: "history" });
  assert.equal(res.error, null, res.errorDetail);
  assert.equal(sample.calls.length, 1, "exactly one call");
  const instr = sample.calls[0].input[0].content;
  assert.match(instr, /Mode: post-workout review/);
  assert.match(instr, /# POST-WORKOUT SUMMARY/);
  assert.match(instr, /## Possible logging gaps[^\n]*\n- [^\n]*\n?[^\n]*notes mention "3\.6 km"/);
  assert.match(instr, /3\.6 km easy \+ 4 strides/, "the notes are in the logged workout");
  assert.equal(sample.calls[0].input.at(-1).content, REVIEW_START_TURN);
  const msgs = await chatOf(store);
  const [ev, reply] = msgs.slice(-2);
  assert.deepEqual([ev.role, ev.text], ["event", "Added Easy run + strides in History; the coach reviews it."]);
  assert.equal(reply.role, "assistant");
  assert.equal(reply.error, null);
  assert.deepEqual(reply.actions, [{ type: REVIEW_ACTION_TYPES.reviewed, label: "Reviewed · Easy run + strides", ref: ids[0] }]);
  assert.ok((await store.sessions.get(ids[0])).reviewedAt);
  // the chat coach sees which session the review was about (and update_session is a chat tool)
  const turns = historyToTurns(msgs);
  assert.ok(turns.some((t) => t.role === "assistant" && t.content.includes(`reviewed_session "Reviewed · Easy run + strides" ref=${ids[0]}`)));
});

test("reviewWorkout failure (call cut off) is stored with the partial text and a Review now action; a retry then succeeds", async () => {
  let fail = true;
  const sample = scripted(async (input, options) => {
    if (fail) {
      options.onText?.({ text: "**Summary:** 4.2 km", delta: "**Summary:** 4.2 km" });
      throw { code: "upstream_error", message: "connection lost (page in background)", text: "**Summary:** 4.2 km" };
    }
    return { text: "**Summary:** done." };
  });
  const { store, coach, ids } = await setup({ sample });
  const res = await coach.reviewWorkout(ids[0], { source: "plan" });
  assert.equal(res.error, "upstream_error");
  let msgs = await chatOf(store);
  const failed = msgs.at(-1);
  assert.equal(failed.role, "assistant");
  assert.equal(failed.error, "upstream_error");
  assert.equal(failed.text, "**Summary:** 4.2 km");
  assert.match(failed.errorDetail, /connection lost/);
  assert.deepEqual(failed.actions, [{ type: "review_retry", label: "Review now · Easy run + strides", ref: ids[0] }]);
  assert.equal((await store.sessions.get(ids[0])).reviewedAt, null, "still un-reviewed: the Coach tab can offer it again");
  // the failed review is not replayed to the chat coach, and "Review now" is not presented as something saved
  assert.ok(!historyToTurns(msgs).some((t) => /review_retry|4\.2 km/.test(t.content)));

  fail = false;
  const again = await coach.reviewWorkout(ids[0], { source: "retry" });
  assert.equal(again.error, null);
  msgs = await chatOf(store);
  assert.equal(msgs.at(-2).text, "Review of Easy run + strides requested; the coach reviews it.");
  assert.equal(msgs.at(-1).actions[0].type, "reviewed_session");
  assert.ok((await store.sessions.get(ids[0])).reviewedAt);
});

test("reviewWorkout: Stop, an empty reply and a refusal are stored with Review now; plan changes made before the failure keep their Undo", async () => {
  const lower = { date: TODAY, title: "Lower", type: "strength", status: "done", workoutId: "W2", createdBy: "manual",
    strength: [{ exerciseId: "back_squat", name: "Back squat", feedback: "hard", sets: [5, 5, 4].map((reps) => ({ type: "work", loadKg: 100, reps, rir: 1 })) }] };
  let mode = "cancel";
  const sample = scripted(async (input, options, n, runTool) => {
    if (mode === "cancel") {
      await runTool("update_plan_workout", { workoutId: "W3", reason: "squat felt hard", changes: [{ exerciseId: "bench_press", sets: 2 }] });
      throw { code: "cancelled", message: "stopped" };
    }
    if (mode === "empty") return { text: "   " };
    throw { code: "refused", message: "no", text: "partial that must not stay" };
  });
  const { store, coach, ids } = await setup({ sample, sessions: [lower] });
  const res = await coach.reviewWorkout(ids[0], { signal: new AbortController().signal, source: "workout" });
  assert.equal(res.error, "cancelled");
  assert.equal(res.actions[0].type, "plan_change");
  let last = (await chatOf(store)).at(-1);
  assert.deepEqual(last.actions.map((a) => a.type), ["plan_change", "review_retry"]);
  assert.equal(last.error, "cancelled");
  assert.match((await chatOf(store)).at(-2).text, /^Finished Lower \(felt: Back squat hard\)/);
  await res.actions[0].undo();

  mode = "empty";
  assert.equal((await coach.reviewWorkout(ids[0])).error, "empty_completion");
  last = (await chatOf(store)).at(-1);
  assert.deepEqual([last.error, last.actions.map((a) => a.type)], ["empty_completion", ["review_retry"]]);

  mode = "refused";
  const r = await coach.reviewWorkout(ids[0]);
  assert.equal(r.error, "refused");
  last = (await chatOf(store)).at(-1);
  assert.deepEqual([last.error, last.text], ["refused", ""]);
  assert.equal((await store.sessions.get(ids[0])).reviewedAt, null);
});

test("reviewWorkout: a reply that cannot be stored is a failure (not marked reviewed), so Review now stays available", async () => {
  const sample = scripted(async () => ({ text: "**Summary:** done." }));
  const { store, coach, ids } = await setup({ sample });
  const append = store.chat.append;
  store.chat.append = async (m) => {
    if (m.role === "assistant" && !m.error) throw { code: "unavailable", message: "db down" };
    return append(m);
  };
  const res = await coach.reviewWorkout(ids[0]);
  assert.equal(res.error, "store_error");
  assert.equal(res.text, "**Summary:** done.");
  assert.equal((await store.sessions.get(ids[0])).reviewedAt, null);
  const last = (await chatOf(store)).at(-1);
  assert.deepEqual([last.error, last.actions.map((a) => a.type)], ["store_error", ["review_retry"]]);
});

test("reviewWorkout: an unknown session or no Claude stores nothing", async () => {
  const sample = scripted(async () => ({ text: "x" }));
  const { store, coach } = await setup({ sample });
  const before = (await chatOf(store)).length;
  assert.equal((await coach.reviewWorkout("nope")).error, "not_found");
  assert.equal((await chatOf(store)).length, before);
  assert.equal(sample.calls.length, 0);
});

test("chat: the owner answers a review question and the chat coach fixes the reviewed session with update_session", async () => {
  let step = "review";
  let chatInput = null;
  const sample = scripted(async (input, options, n, runTool) => {
    if (step === "review") return { text: "**Summary:** done.\n\n**To log it better:**\n1. The 3.6 km: its time?" };
    chatInput = input;
    const ref = input.map((t) => t.content).join("\n").match(/reviewed_session "[^"]*" ref=(\S+?)\]/)?.[1];
    const out = await runTool("update_session", { sessionId: ref, patch: { notes: "3.6 km easy in 21:30 + 4 strides", sessionRpe: 3 } });
    return { text: `Updated: ${typeof out === "string" ? out : "ok"}` };
  });
  const { store, coach, ids } = await setup({ sample });
  await coach.reviewWorkout(ids[0]);
  step = "chat";
  const res = await coach.send("The 3.6 km took 21:30, felt easy (RPE 3)");
  assert.equal(res.error, null, res.errorDetail);
  assert.ok(chatInput.some((t) => t.content.includes(`ref=${ids[0]}`)), "the review's session id reaches the chat turns");
  const s = await store.sessions.get(ids[0]);
  assert.equal(s.sessionRpe, 3);
  assert.match(s.notes, /21:30/);
  assert.equal(res.actions[0].type, "updated_session");
});

// ---------------------------------------------------------------- dev mock

test("mock review: the v3 shape with a logging question from the gaps; '!fail <code>' in the notes fails it", async () => {
  const mock = createMockSample({ delayMs: 0, chunkMs: 0 });
  const { coach, ids } = await setup({ sample: mock, sessions: [{ ...RUN_SESSION, workoutId: "W1" }] });
  const res = await coach.reviewWorkout(ids[0]);
  assert.equal(res.error, null, res.errorDetail);
  assert.match(res.text, /^\*\*Summary:\*\* Easy run \+ strides is done and logged/);
  assert.match(res.text, /\*\*To log it better:\*\*\n1\. [^\n]+\n2\. Your notes mention 3\.6 km: was that a separate part of the run/);
  assert.match(res.text, /\*\*Next time:\*\*\n- Up next is \*\*Lower\*\*/);
  assert.match(res.text, /\*\*This week:\*\*/);
  const failing = await setup({ sample: createMockSample({ delayMs: 0, chunkMs: 0 }), sessions: [{ ...RUN_SESSION, notes: "!fail upstream_error" }] });
  const f = await failing.coach.reviewWorkout(failing.ids[0]);
  assert.equal(f.error, "upstream_error");
  assert.equal((await chatOf(failing.store)).at(-1).actions[0].type, "review_retry");
});

// ---------------------------------------------------------------- UI rules (pure helpers in ui/quicklog.js)

test("shouldReview: every done or partial save (with or without a plan workout), never a skip, only with the setting on", () => {
  const on = { settings: { reviewAfterWorkout: true } };
  assert.equal(shouldReview({ id: "a", status: "done", workoutId: "W1" }, on), true);
  assert.equal(shouldReview({ id: "a", status: "done" }, on), true, "History add without a plan workout");
  assert.equal(shouldReview({ id: "a", status: "partial" }, {}), true, "default on");
  assert.equal(shouldReview({ id: "a", status: "missed", workoutId: "W1" }, on), false);
  assert.equal(shouldReview({ id: "a", status: "done" }, { settings: { reviewAfterWorkout: false } }), false);
  assert.equal(shouldReview({ status: "done" }, on), false);
});

test("unreviewedSession: the newest done/partial session without a review (the Coach tab's card); never for chat logs, dismissed or old ones", () => {
  const s = (id, date, extra = {}) => ({ id, date, status: "done", createdBy: "manual", createdAt: `${date}T10:00:00Z`, reviewedAt: null, ...extra });
  const opts = { today: TODAY, state: { settings: { reviewAfterWorkout: true } } };
  // the owner's data: 12-04 un-reviewed, 12-03 reviewed, 12-02 and 11-30 un-reviewed
  const owner = [s("d4", "2026-12-04"), s("d3", "2026-12-03", { reviewedAt: "2026-12-03T19:00:00Z" }), s("d2", "2026-12-02"), s("d0", "2026-11-30")];
  assert.equal(unreviewedSession(owner, opts).id, "d4");
  assert.equal(unreviewedSession([...owner, s("d5", "2026-12-04", { status: "missed", createdAt: "2026-12-04T20:00:00Z" })], opts).id, "d4", "a skip is not a candidate");
  assert.equal(unreviewedSession([s("x", "2026-12-04", { reviewedAt: "t" }), s("y", "2026-12-03")], opts), null, "only the newest one is offered");
  assert.equal(unreviewedSession([s("c", "2026-12-04", { createdBy: "chat" })], opts), null, "the chat reply already covered it");
  assert.equal(unreviewedSession(owner, { ...opts, dismissed: ["d4"] }), null);
  assert.equal(unreviewedSession([s("old", "2026-11-20")], opts), null, "older than a week");
  assert.equal(unreviewedSession(owner, { ...opts, state: { settings: { reviewAfterWorkout: false } } }), null);
  assert.equal(unreviewedSession([], opts), null);
  assert.equal(unreviewedSession([s("p", "2026-12-04", { status: "partial" })], opts).id, "p");
});
