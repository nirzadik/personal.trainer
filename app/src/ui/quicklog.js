// Owner: Agent D (v2 feedback + review: Agent F). Logging planned workouts from the Plan tab: "Start" (live sheet, workout.js) /
// "Done as planned" / "Skip". Shared by plan.js (card actions) and history.js (the prefilled quick-log form). Keeps
// the session log and the rotation consistent, and every write comes with an Undo that reverts both.
// v2: the Easy / Fine / Hard feedback control, and the post-workout review the save tap starts (coach.reviewWorkout).

import { h, icon, safe, toast, plural, errorText, button, createTicker, fmtElapsed, replaceChildren, placeToastHost } from "./components.js";

/** Exercise feedback values and labels (Session.strength[].feedback, CONTRACT-v2). */
export const FEEDBACK_OPTIONS = [
  ["easy", "Easy"],
  ["fine", "Fine"],
  ["hard", "Hard"],
];

/**
 * Optional 3-way Easy / Fine / Hard control (none selected by default; tapping the selected one clears it).
 * @param {{ id: string, label: string, value?: string|null, onChange: (v: string|null) => void }} opts
 * @returns {HTMLElement}
 */
export function feedbackControl({ id, label, value = null, onChange }) {
  let current = FEEDBACK_OPTIONS.some(([v]) => v === value) ? value : null;
  const wrap = h("div", { class: "fb-row" });
  const group = h("div", { class: "segmented fb-seg", role: "group", "aria-label": `${label}: how did it feel?`, id });
  const btns = FEEDBACK_OPTIONS.map(([v, text]) => h("button", {
    type: "button",
    class: `seg fb-${v}`,
    id: `${id}-${v}`,
    "aria-pressed": String(current === v),
    onClick: () => {
      current = current === v ? null : v;
      btns.forEach((b, i) => b.setAttribute("aria-pressed", String(FEEDBACK_OPTIONS[i][0] === current)));
      onChange?.(current);
    },
  }, text));
  group.append(...btns);
  wrap.append(h("span", { class: "fb-label", "aria-hidden": "true" }, "Felt"), group);
  return wrap;
}

/**
 * The coach's aim for an exercise, shown once per exercise (RIR-free logging, 2026-12): the owner logs load × reps and
 * how it felt; RIR is the target, never a field. "Aim: RIR 2 · 2 reps left in the tank"; "" without an aim.
 * @param {number|string|null} targetRir
 * @param {"reps"|"time"|"distance"} [measure]
 * @returns {string}
 */
export function aimText(targetRir, measure = "reps") {
  const n = targetRir == null || targetRir === "" ? null : Number(targetRir);
  if (n == null || !Number.isFinite(n)) return "";
  // holds, carries, sleds have no RIR (docs/research/18 §3): the cue is time-based
  if (measure === "time" || measure === "distance") return "Aim: end 3-5 s before form breaks";
  return `Aim: RIR ${n} · ${n === 0 ? "no reps left: last good rep" : `${n} ${n === 1 ? "rep" : "reps"} left in the tank`}`;
}

/**
 * One-line key for the Easy / Fine / Hard tag against the aim (it drives progression; core.rirInfo reads Hard as
 * min(aim − 1, 1) and Easy as max(aim + 2, 4), docs/research/20): "Hard = fewer than 2 left · Easy = 4+ left".
 * Defaults to an aim of 2.
 * @param {number|string|null} targetRir
 * @returns {string}
 */
export function feelHint(targetRir) {
  const raw = targetRir == null || targetRir === "" ? 2 : Number(targetRir);
  const n = Number.isFinite(raw) ? raw : 2;
  const easy = Math.max(n + 2, 4);
  if (n >= 2) return `Hard = fewer than 2 left · Easy = ${easy}+ left`;
  return n > 0 ? `Hard = no reps left · Easy = ${easy}+ left` : `Hard = a grind or missed reps · Easy = ${easy}+ left`;
}

/** Short chip label for a feedback value ("Hard"), or "". */
export function feedbackLabel(v) {
  return FEEDBACK_OPTIONS.find(([x]) => x === v)?.[1] || "";
}

export const MISSED_REASONS = [
  ["time", "No time"],
  ["travel", "Travel"],
  ["sick", "Sick"],
  ["pain", "Pain"],
  ["motivation", "Motivation"],
  ["other", "Other"],
];

/**
 * Toast with several actions (components.toast takes one). Same look and host as components.toast.
 * @param {{ text: string, actions?: Array<{ label: string, ariaLabel?: string, fn: Function }>, timeout?: number, kind?: string }} opts
 * @returns {() => void} dismiss
 */
export function actionToast({ text, actions = [], timeout = 8000, kind = "info" }) {
  if (actions.length <= 1) return toast({ text, action: actions[0], timeout, kind });
  const host = placeToastHost();
  let timer = null;
  const el = h("div", { class: `toast toast-${kind} pl-toast`, role: "status" }, h("span", { class: "toast-text" }, text));
  const dismiss = () => {
    clearTimeout(timer);
    el.remove();
  };
  for (const a of actions) {
    el.appendChild(h("button", {
      type: "button",
      class: "toast-action",
      "aria-label": a.ariaLabel || a.label,
      onClick: async () => {
        dismiss();
        await a.fn();
      },
    }, a.label));
  }
  host.replaceChildren(el);
  timer = setTimeout(dismiss, timeout);
  return dismiss;
}

/**
 * The session logged for a plan workout (done/partial preferred over missed, newest first), or null.
 * Sessions without a planId count when they are dated inside or after the plan's week.
 * @param {any} ctx
 * @param {any} plan
 * @param {string} workoutId
 * @returns {any|null}
 */
export function findLoggedSession(ctx, plan, workoutId) {
  if (!plan || !workoutId) return null;
  const list = (ctx.data.sessions || []).filter((s) => s?.workoutId === workoutId
    && (s.planId === plan.id || (!s.planId && String(s.date) >= String(plan.weekStart || ""))));
  if (!list.length) return null;
  const rank = (s) => (s.status === "missed" ? 1 : 0);
  return [...list].sort((a, b) => rank(a) - rank(b) || String(b.date).localeCompare(String(a.date)) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")))[0];
}

/**
 * Prefilled Session draft for a plan workout (core.sessionFromWorkout with today's targets).
 * @param {any} ctx
 * @param {any} plan
 * @param {any} workout
 * @returns {any}
 */
export function workoutDraft(ctx, plan, workout) {
  return ctx.core.sessionFromWorkout(workout, {
    sessions: ctx.data.sessions,
    today: ctx.today(),
    planId: plan?.id ?? null,
    profile: ctx.data.profile,
    phase: plan?.block?.phase ?? null,
  });
}

/**
 * What a draft is missing before it can be saved without the form (loads for loaded lifts, reps for AMRAP sets,
 * seconds / metres for timed or distance exercises,
 * a run without distance and time). Empty when "Done as planned" can save it directly.
 * @param {any} draft
 * @returns {string[]}
 */
export function missingForDirectSave(draft) {
  const out = [];
  for (const ex of draft?.strength || []) {
    // time / distance exercises (carries, holds, sleds) need seconds / metres, never reps
    const measure = ex.target?.measure;
    if (measure === "time" && (ex.sets || []).some((st) => st.durationSec == null)) out.push(`the time for ${ex.name}`);
    else if (measure === "distance" && (ex.sets || []).some((st) => st.distanceM == null)) out.push(`the distance for ${ex.name}`);
    else if (measure !== "time" && measure !== "distance" && (ex.sets || []).some((st) => st.reps == null)) out.push(`reps for ${ex.name}`);
    else if ((ex.sets || []).some((st) => !st.bodyweight && st.loadKg == null)) out.push(`a load for ${ex.name}`);
  }
  if (draft?.run && !draft.run.distanceKm && !draft.run.durationSec) out.push("the run distance");
  return out;
}

/** Advance the rotation for `workoutId` of the agreed plan. Resolves an undo that takes it back out. */
async function advanceRotation(ctx, plan, workoutId) {
  const { store, core } = ctx;
  if (!plan || plan.status !== "agreed" || !workoutId || !(plan.workouts || []).some((w) => w.id === workoutId)) return null;
  const prev = ctx.data.state?.rotation || { planId: null, done: [] };
  const rotation = core.markWorkoutDone(ctx.data.state, plan, workoutId);
  const already = prev.planId === plan.id && (prev.done || []).includes(workoutId);
  if (already) return null;
  await store.state.update({ rotation });
  // Undo: take it back out of the CURRENT rotation (core.unmarkWorkoutDone), so workouts logged since stay done.
  return async () => {
    const st = ctx.data.state;
    if (st?.rotation?.planId !== plan.id) return;
    await store.state.update({ rotation: core.unmarkWorkoutDone(st, plan, workoutId) });
  };
}

function newId(date) {
  return `${date}-${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;
}

/**
 * Save a new manual session: core.normalizeSession + core.detectPrs, store.sessions.add, advance the rotation when it
 * belongs to the agreed plan, then a toast with Undo (removes the session and restores the rotation) and, with
 * `view`, "View in History".
 * @param {any} ctx
 * @param {any} input loosely shaped Session (normalizeSession input)
 * With `review` (every save that finishes a workout: Plan "Done as planned", the live sheet's Finish, History
 * "Add workout") and the "Summary after each workout" setting on, the save tap also starts the coach's post-workout
 * review (startWorkoutReview) for a done or partial session, with or without a plan workout.
 * @param {{ view?: boolean, toastText?: string, review?: boolean, source?: "plan"|"workout"|"history" }} [opts]
 * @returns {Promise<any>} the stored session
 */
export async function saveLoggedSession(ctx, input, { view = false, toastText, review = false, source = "plan" } = {}) {
  const { store, core } = ctx;
  const now = new Date().toISOString();
  let session = safe(() => core.normalizeSession(input, { today: ctx.today() }), null) || { ...input };
  session = { ...session, createdBy: "manual" };
  if (session.status !== "missed") {
    const prior = (ctx.data.sessions || []).filter((x) => String(x.date) <= String(session.date));
    const prs = safe(() => core.detectPrs(session, prior), null);
    if (Array.isArray(prs)) session.prs = prs;
  }
  if (!session.id) session.id = newId(session.date);
  session.createdAt = session.createdAt || now;
  session.updatedAt = now;
  const res = await store.sessions.add(session);
  if (res?.id) session = { ...session, ...(res.session || {}), id: res.id }; // the store assigns the id
  const plan = session.planId ? (ctx.data.plans || []).find((p) => p.id === session.planId) : null;
  let undoRotation = null;
  try {
    undoRotation = session.workoutId ? await advanceRotation(ctx, plan, session.workoutId) : null;
  } catch (err) {
    toast({ text: errorText(ctx.coach, err), kind: "error" });
  }
  const undo = async () => {
    try {
      await res?.undo?.();
      await undoRotation?.();
      toast({ text: session.status === "missed" ? "Skip undone" : "Log undone" });
    } catch (err) {
      toast({ text: errorText(ctx.coach, err), kind: "error" });
    }
  };
  const prCount = session.prs?.length || 0;
  const text = toastText || (session.status === "missed"
    ? `Skipped · ${session.title}`
    : `${view ? "Logged" : "Saved"} · ${session.title}${prCount ? ` · ${plural(prCount, "PR")}` : ""}`);
  const actions = [{ label: "Undo", fn: undo }];
  if (view) {
    actions.push({
      label: "View in History",
      fn: () => {
        ctx.nav("history");
        ctx.history?.openSession(session.id);
      },
    });
  }
  actionToast({ text, actions });
  if (review && shouldReview(session, ctx.data.state)) startWorkoutReview(ctx, session, { source });
  return session;
}

/**
 * One tap "Done as planned": saves the prefilled draft as is. Resolves null (nothing saved) when the draft is
 * missing something (see missingForDirectSave): the caller opens the form instead.
 * @param {any} ctx
 * @param {any} plan
 * @param {any} workout
 * @returns {Promise<any|null>}
 */
export async function logAsPlanned(ctx, plan, workout) {
  const draft = workoutDraft(ctx, plan, workout);
  if (missingForDirectSave(draft).length) return null;
  return saveLoggedSession(ctx, draft, { view: true, review: true, source: "plan" });
}

/**
 * Skip a plan workout: logs a `missed` session with the reason and moves "Up next" on (the rotation counts the
 * workout as handled). Undo removes both.
 * @param {any} ctx
 * @param {any} plan
 * @param {any} workout
 * @param {{ reason?: string, notes?: string }} [opts]
 * @returns {Promise<any>}
 */
export async function skipWorkout(ctx, plan, workout, { reason = "other", notes = "" } = {}) {
  return saveLoggedSession(ctx, {
    date: ctx.today(),
    planId: plan.id,
    workoutId: workout.id,
    title: workout.title || workout.id,
    type: workout.type,
    status: "missed",
    missedReason: MISSED_REASONS.some(([v]) => v === reason) ? reason : "other",
    notes: String(notes || "").trim(),
    createdBy: "manual",
  }, { view: true });
}

// ---------------------------------------------------------------------------------------------
// Post-workout review (v2; v3: after every finishing save, never silent). Started only from a tap (the save, or
// "Review now" in the Coach tab); one call at a time; never retried by code. coach.reviewWorkout stores the reply,
// or the failure with a "Review now" action, in the chat.

/** @type {null | { ctl: AbortController, t0: number, title: string, ticker: any, sessionId: string }} */
let reviewJob = null;
/** @type {Set<() => void>} */
const reviewListeners = new Set();

/**
 * Is "Summary after each workout" on (state.settings.reviewAfterWorkout, default true)?
 * @param {any} ctx
 * @returns {boolean}
 */
export function reviewEnabled(ctx) {
  return ctx.data.state?.settings?.reviewAfterWorkout !== false;
}

/**
 * Does a just-saved session get a post-workout review? Any done or partial session (with or without a plan
 * workout), never a skip (missed), and only with the setting on.
 * @param {any} session
 * @param {any} state AppState
 * @returns {boolean}
 */
export function shouldReview(session, state) {
  return Boolean(session?.id) && session.status !== "missed" && state?.settings?.reviewAfterWorkout !== false;
}

/** @returns {boolean} true while a post-workout review is running */
export function reviewBusy() {
  return Boolean(reviewJob);
}

/** @returns {string|null} the id of the session being reviewed right now, or null */
export function reviewingSessionId() {
  return reviewJob?.sessionId ?? null;
}

/**
 * Be told when a review starts or ends (the Coach tab updates its "Review now" buttons and card).
 * @param {() => void} fn
 * @returns {() => void} unsubscribe
 */
export function onReviewChange(fn) {
  reviewListeners.add(fn);
  return () => reviewListeners.delete(fn);
}

function notifyReview() {
  for (const fn of [...reviewListeners]) safe(fn, null);
}

/**
 * The session the Coach tab's "hasn't been reviewed" card offers (v3 §B), or null. Pure: it never calls Claude
 * (the card only starts a review from a tap). The newest done/partial session, when it has no review yet
 * (reviewedAt null), the setting is on, it was not logged through the chat (the chat reply covered it), it is at
 * most `maxAgeDays` old and its card was not dismissed.
 * @param {any[]} sessions any order
 * @param {{ today?: string, state?: any, dismissed?: Iterable<string>, maxAgeDays?: number }} [opts]
 * @returns {any|null}
 */
export function unreviewedSession(sessions, { today = "", state = null, dismissed = [], maxAgeDays = 7 } = {}) {
  if (state?.settings?.reviewAfterWorkout === false) return null;
  const list = (Array.isArray(sessions) ? sessions : []).filter((s) => s && s.id && s.status !== "missed");
  if (!list.length) return null;
  const newest = [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")))[0];
  if (newest.reviewedAt || newest.createdBy === "chat") return null;
  if (new Set(dismissed || []).has(newest.id)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(today) && /^\d{4}-\d{2}-\d{2}$/.test(String(newest.date))) {
    const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${newest.date}T00:00:00Z`)) / 86400000;
    if (days > maxAgeDays) return null;
  }
  return newest;
}

/**
 * Run coach.reviewWorkout for a session, with a status strip (elapsed time + Stop) shown on every tab. The review
 * (or, when it fails or is stopped, a message with "Review now") lands in the Coach chat; a toast says so (with
 * "Open Coach" when elsewhere). Does nothing when the coach is unavailable; when another review is running it says
 * so and leaves this one to the Coach tab's card.
 * @param {any} ctx
 * @param {{ id: string, title?: string }} session
 * @param {{ source?: "plan"|"workout"|"history"|"retry" }} [opts]
 * @returns {boolean} started
 */
export function startWorkoutReview(ctx, session, { source = "plan" } = {}) {
  const { coach } = ctx;
  if (!coach || typeof coach.reviewWorkout !== "function" || !session?.id) return false;
  if (ctx.coachStatus().available === false) return false;
  const title = session.title || "your workout";
  if (reviewJob) {
    if (reviewJob.sessionId !== session.id) toast({ text: `The coach is still reviewing ${reviewJob.title}. Review ${title} from the Coach tab afterwards.`, timeout: 8000 });
    return false;
  }
  const ctl = new AbortController();
  const ticker = createTicker(() => renderReviewStrip());
  reviewJob = { ctl, t0: Date.now(), title, ticker, sessionId: session.id };
  ticker.start();
  notifyReview();
  Promise.resolve()
    .then(() => coach.reviewWorkout(session.id, { signal: ctl.signal, source }))
    .then((res) => finish(res?.error || null, res))
    .catch((err) => finish(err?.code || "upstream_error", null));

  function finish(code, res) {
    ticker.stop();
    reviewJob = null;
    renderReviewStrip();
    notifyReview();
    const changes = (res?.actions || []).filter((a) => a.type === "plan_change").length;
    const openCoach = ctx.route !== "coach" ? { label: "Open Coach", fn: () => ctx.nav("coach") } : null;
    if (code === "cancelled") {
      toast({ text: changes ? `Review stopped · ${plural(changes, "plan change")} kept` : "Review stopped", action: openCoach });
    } else if (code === "not_found") {
      toast({ text: "That workout no longer exists, so there's nothing to review." });
    } else if (code) {
      toast({
        text: `The workout summary didn't finish: ${errorText(coach, code)}`,
        kind: "error",
        timeout: 12000,
        action: { label: "Review now", fn: () => startWorkoutReview(ctx, session, { source: "retry" }) },
      });
    } else {
      const text = changes ? `Coach reviewed ${title} · ${plural(changes, "plan change")}` : `Coach reviewed ${title}`;
      toast({ text, timeout: 9000, action: openCoach });
    }
  }
  return true;
}

function renderReviewStrip() {
  let host = document.getElementById("review-host");
  if (!host) {
    host = h("div", { id: "review-host", class: "rv-host", "aria-live": "polite" });
    document.body.appendChild(host);
  }
  document.documentElement.classList.toggle("rv-on", Boolean(reviewJob));
  if (!reviewJob) {
    replaceChildren(host);
    return;
  }
  const job = reviewJob;
  const elapsed = fmtElapsed(Date.now() - job.t0);
  const existing = host.querySelector(".rv-strip");
  if (existing) {
    existing.querySelector(".rv-time").textContent = elapsed;
    return;
  }
  replaceChildren(host, h("div", { class: "rv-strip", role: "status", id: "review-status" },
    h("span", { class: "pulse", "aria-hidden": "true" }),
    h("span", { class: "rv-text" }, "Coach is reviewing your workout"),
    h("span", { class: "rv-time num", "aria-label": "elapsed" }, elapsed),
    button({ id: "review-stop", label: "Stop", icon: "stop", kind: "stop", small: true, onClick: () => job.ctl.abort() }),
  ));
}

// ---------------------------------------------------------------------------------------------
// Ask the coach about one exercise (2026-12)

/** "About Back Squat (Full body A, 4 × 5 · aim RIR 2, target 102.5 kg × 5): " — the owner finishes the sentence. */
export function askCoachText({ name, where = "", facts = [] }) {
  const inside = [where, ...facts].map((x) => String(x ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(", ");
  return `About ${String(name || "this exercise").trim()}${inside ? ` (${inside})` : ""}: `;
}

/**
 * The small "Ask" button of an exercise row. `before` runs first (close a sheet that covers the Coach tab).
 * @returns {HTMLButtonElement|null} null when the coach isn't there
 */
export function askCoachButton(ctx, { name, where = "", facts = [], id = undefined, before = null }) {
  if (!name) return null;
  return h("button", {
    type: "button", class: "btn btn-secondary btn-sm ask-btn", id, "aria-label": `Ask the coach about ${name}`,
    onClick: () => { before?.(); ctx.chat?.prefill(askCoachText({ name, where, facts })); },
  }, icon("coach", { size: 18 }), h("span", {}, "Ask"));
}
