// Context snapshot for the chat instructions turn, plus workout/plan text formatters (owner: Agent B).
// Deterministic and budgeted: every section has its own byte cap and the whole is capped too.

import {
  clip, compactJson, compactValue, fmtDuration, fmtNum, fmtPace, formatSessionCompact,
  isPlainObject, joinSections, selectNotes, truncateBytes, utf8Bytes,
} from "./util.js";
import { itemAmount, loadingOf, exerciseLoadText, sidesLabel } from "../catalog.js";
import { condLoadPromptText } from "../metcon.js";
import { condAmountText } from "../wods.js";

/** Byte budgets of the snapshot sections (the total is capped separately). */
export const CONTEXT_BUDGETS = Object.freeze({
  profile: 6000,
  equipment: 3000,
  memory: 6000,
  plan: 3000,
  nextWorkout: 5000,
  trainingSummary: 4096,
  sessions: 3500,
});

/**
 * Text lines for one strength item, e.g.
 * "- back_squat (Back squat): 3×5 @RIR 2, rest 180s → target 102.5 kg × 5 (+2.5 kg) | alt front_squat";
 * a time / distance item: "- farmer_carry: 3×40s @RIR 2 → target 24 kg × 50s". CONTRACT-v5: a one-side exercise
 * says so ("3×9 each leg"), a pair's load reads "2×22.5 kg", a vest "+10 kg", and a never-loaded one (dead bug) "no load".
 * @param {object} item StrengthItem (optionally with `target` = core.nextTarget result)
 * @returns {string}
 */
export function formatStrengthItem(item) {
  if (!isPlainObject(item)) return "";
  const name = item.name && item.name.toLowerCase() !== String(item.exerciseId).replace(/_/g, " ") ? ` (${clip(item.name, 40)})` : "";
  // time / distance exercises (carries, holds, sleds) are dosed in seconds / metres per set, never reps (CONTRACT-v3)
  const amount = itemAmount(item);
  const timed = amount.measure === "time" || amount.measure === "distance";
  const ex = item.exerciseId || item.name;
  const L = loadingOf(ex);
  const side = sidesLabel(ex);
  const kgText = (kg) => exerciseLoadText(ex, kg, item.implement ?? null) || `${fmtNum(kg)} kg`;
  const dose = [
    `${item.sets ?? "?"}×${timed ? amount.text.replace(/ (s|m|min)$/, "$1") : item.reps ?? "?"}${side ? ` ${side}` : ""}`,
    item.targetRir !== null && item.targetRir !== undefined ? `@RIR ${item.targetRir}` : null,
    L.load === "none" ? "no load" : item.loadKg ? `${kgText(item.loadKg)} planned` : null,
  ].filter(Boolean).join(" ");
  const extras = [
    item.everySec ? `every ${item.everySec}s` : item.restSec ? `rest ${item.restSec}s` : null,
    item.tempo ? `tempo ${item.tempo}` : null,
    item.supersetGroup ? `superset ${item.supersetGroup}` : null,
  ].filter(Boolean).join(", ");
  let line = `- ${item.heavy ? "HEAVY " : ""}${item.exerciseId ?? "?"}${name}: ${dose}${extras ? `, ${extras}` : ""}`;
  const t = item.target;
  if (isPlainObject(t) && (t.loadKg !== undefined || t.reps !== undefined || t.note)) {
    const hasLoad = t.loadKg !== null && t.loadKg !== undefined;
    // CONTRACT-v4: a first exposure carries an estimate and its range; never print "no load"
    const kg = hasLoad && L.load !== "none" ? `${kgText(t.loadKg)}${t.lo != null && t.hi != null && t.lo < t.hi ? ` (range ${fmtNum(t.lo)}-${fmtNum(t.hi)})` : ""}` : null;
    const tAmt = t.durationSec ? `${t.durationSec}s` : t.distanceM ? `${t.distanceM}m` : null;
    const per = side ? ` ${side}` : "";
    const tl = tAmt
      ? `${kg ?? "bodyweight"} × ${tAmt}${per}`
      : kg ? `${kg}${t.reps ? ` × ${t.reps}${per}` : ""}` : `${t.reps ? `${t.reps} reps${per}, ` : ""}${L.load === "none" ? "no load" : "bodyweight or by feel"}`;
    line += ` → target ${tl}${t.note ? ` (${clip(t.note, 90)})` : ""}`;
  }
  if (item.notes) line += ` — ${clip(item.notes, 80)}`;
  if (Array.isArray(item.alternatives) && item.alternatives.length) line += ` | alt ${item.alternatives.slice(0, 3).join(", ")}`;
  return line;
}

/**
 * Text for one Block.
 * @param {object} block
 * @returns {string}
 */
export function formatBlock(block) {
  if (!isPlainObject(block)) return "";
  const b = block;
  if (b.kind === "strength") {
    const lines = (Array.isArray(b.items) ? b.items : []).map(formatStrengthItem).filter(Boolean);
    return b.label ? [`${clip(b.label, 30)}:`, ...lines].join("\n") : lines.join("\n");
  }
  if (b.kind === "conditioning") {
    const shape = [
      b.format, b.minutes ? `${b.minutes} min` : null, b.rounds ? `${b.rounds} rounds` : null,
      b.timeCapMin ? `cap ${b.timeCapMin} min` : null,
      b.workSec ? `${b.workSec}s on` : null, b.restSec ? `${b.restSec}s off` : null,
    ].filter(Boolean).join(" ");
    const items = (Array.isArray(b.items) ? b.items : []).map((it) => {
      if (!isPlainObject(it)) return "";
      const amt = condAmountText(it);
      const amount = amt ? `${amt} ` : "";
      // CONTRACT-v4: "3 hang_power_clean [heavy] Rx 84 / you 55 kg" when the item carries Rx / personal loads
      const loads = it.rxKg !== undefined || it.advKg !== undefined || it.you || it.youNote ? condLoadPromptText(it) : "";
      return `${amount}${it.exerciseId ?? clip(it.name, 30)}${loads ? ` ${loads}` : it.loadKg ? ` @${fmtNum(it.loadKg)} kg` : ""}`;
    }).filter(Boolean).join(", ");
    const tail = [b.goal ? `goal ${b.goal}` : null, b.targetRpe ? `target RPE ${b.targetRpe}` : null, b.scaling ? `scaling: ${clip(b.scaling, 100)}` : null]
      .filter(Boolean).join("; ");
    return `- conditioning ${b.name ? `"${clip(b.name, 40)}"${b.wod ? ` (wod ${b.wod})` : ""} ` : ""}${shape}: ${items}${tail ? ` (${tail})` : ""}`;
  }
  if (b.kind === "run") {
    const segs = (Array.isArray(b.segments) ? b.segments : []).map((s) => {
      if (!isPlainObject(s)) return "";
      const what = s.distanceM ? `${s.distanceM} m` : s.durationSec ? fmtDuration(s.durationSec) : "";
      const pace = Array.isArray(s.target?.paceSecPerKm) && s.target.paceSecPerKm.length === 2
        ? ` @ ${fmtDuration(s.target.paceSecPerKm[0])}-${fmtPace(s.target.paceSecPerKm[1])} (${Math.round(s.target.paceSecPerKm[0])}-${Math.round(s.target.paceSecPerKm[1])} s/km)` : "";
      const effort = [s.target?.hrZone ? `Z${s.target.hrZone}` : null,
        Array.isArray(s.target?.bpm) ? `HR ${s.target.bpm[0]}-${s.target.bpm[1]} bpm` : s.target?.byFeel ? "by feel" : null,
        s.target?.rpe ? `RPE ${s.target.rpe}` : null].filter(Boolean).join(" ");
      const rec = s.recoverySec ? `, ${s.recoverySec}s ${s.recoveryType || "rec"}` : "";
      return `${s.reps && s.reps > 1 ? `${s.reps}× ` : ""}${what}${pace}${effort ? ` ${effort}` : ""}${rec}`;
    }).filter(Boolean).join("; ");
    const head = [b.runType || "run", b.totalKm ? `${fmtNum(b.totalKm)} km total` : null,
      b.warmupMin ? `wu ${b.warmupMin} min` : null, b.cooldownMin ? `cd ${b.cooldownMin} min` : null].filter(Boolean).join(", ");
    return `- run ${head}${segs ? `: ${segs}` : ""}${b.notes ? ` — ${clip(b.notes, 80)}` : ""}`;
  }
  // warmup / cooldown / mobility
  const items = (Array.isArray(b.items) ? b.items : [])
    .map((it) => (isPlainObject(it) ? `${clip(it.name, 40)}${it.detail ? ` ${clip(it.detail, 40)}` : ""}` : ""))
    .filter(Boolean).join("; ");
  return `- ${b.kind || "block"}${b.minutes ? ` ${b.minutes} min` : ""}${items ? `: ${items}` : ""}`;
}

/**
 * Full text of a Workout (header + blocks).
 * @param {object} workout
 * @returns {string}
 */
export function formatWorkout(workout) {
  if (!isPlainObject(workout)) return "";
  const w = workout;
  const head = `${w.id ?? "?"} · ${clip(w.title || "Workout", 60)} (${[w.type, w.estMinutes ? `${w.estMinutes} min` : null, w.locationId].filter(Boolean).join(", ")})`;
  const lines = [head];
  if (w.intent) lines.push(`intent: ${clip(w.intent, 160)}`);
  for (const b of Array.isArray(w.blocks) ? w.blocks : []) {
    const t = formatBlock(b);
    if (t) lines.push(t);
  }
  return lines.join("\n");
}

/**
 * One-line-per-workout overview of a Plan with rotation status.
 * @param {object} plan
 * @param {{ done?: string[], label?: string }} [opts]
 * @returns {string}
 */
export function formatPlanOverview(plan, { done = [], label = "Plan" } = {}) {
  if (!isPlainObject(plan)) return "";
  const doneSet = new Set(Array.isArray(done) ? done : []);
  const workouts = Array.isArray(plan.workouts) ? plan.workouts : [];
  let nextMarked = false;
  const rows = workouts.map((w) => {
    let status = "later";
    if (doneSet.has(w.id)) status = "done";
    else if (!nextMarked) { status = "UP NEXT"; nextMarked = true; }
    return `- ${w.id} ${clip(w.title, 50)} · ${w.type ?? "?"}${w.estMinutes ? ` · ${w.estMinutes} min` : ""} · ${status}`;
  });
  const head = `${label} ${plan.id ?? ""} (week of ${plan.weekStart ?? "?"}, ${plan.status ?? "?"}): ${clip(plan.focus, 120)}`;
  return [head, ...rows].join("\n");
}

/**
 * One line for a WellnessEntry (CONTRACT-v2), e.g. "2026-11-07: readiness 62, sleep 78 (7.2 h), HRV balanced 48 ms, RHR 52".
 * Only the values that are set.
 * @param {object} e WellnessEntry
 * @returns {string}
 */
export function formatWellnessEntry(e) {
  if (!isPlainObject(e)) return "";
  const parts = [
    e.trainingReadiness != null ? `readiness ${fmtNum(e.trainingReadiness)}` : null,
    e.sleepScore != null || e.sleepHours != null
      ? `sleep${e.sleepScore != null ? ` ${fmtNum(e.sleepScore)}` : ""}${e.sleepHours != null ? ` (${fmtNum(e.sleepHours)} h)` : ""}` : null,
    e.hrvStatus || e.hrvMs != null ? `HRV${e.hrvStatus ? ` ${e.hrvStatus}` : ""}${e.hrvMs != null ? ` ${fmtNum(e.hrvMs)} ms` : ""}` : null,
    e.bodyBattery != null ? `body battery ${fmtNum(e.bodyBattery)}` : null,
    e.restingHr != null ? `RHR ${fmtNum(e.restingHr)}` : null,
    e.stress != null ? `stress ${fmtNum(e.stress)}` : null,
    e.notes ? `"${clip(e.notes, 80)}"` : null,
  ].filter(Boolean);
  return parts.length ? `${e.date ?? "?"}: ${parts.join(", ")}` : "";
}

/**
 * Wellness section body: the latest entry first (flagged when it's today's), then up to 4 earlier days for the trend.
 * @param {object[]} entries oldest first
 * @param {string} [today]
 * @returns {string}
 */
export function formatWellness(entries, today) {
  const list = (Array.isArray(entries) ? entries : []).filter(isPlainObject).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!list.length) return "";
  const latest = list[list.length - 1];
  const head = `Latest${latest.date === today ? " (today)" : ""}: ${formatWellnessEntry(latest)}`;
  const earlier = list.slice(-5, -1).reverse().map(formatWellnessEntry).filter(Boolean);
  return [head, ...(earlier.length ? ["Earlier:", ...earlier.map((l) => `- ${l}`)] : [])].join("\n");
}

function formatEquipment(profile, equipmentNames) {
  const eq = isPlainObject(profile?.equipment) ? profile.equipment : {};
  const locs = Array.isArray(eq.locations) ? eq.locations : [];
  const lines = locs.map((l) => {
    if (!isPlainObject(l)) return "";
    const items = Array.isArray(l.items) && l.items.length ? l.items.join(", ") : "bodyweight only";
    const extra = [
      l.dumbbellMaxKg ? `dumbbells up to ${fmtNum(l.dumbbellMaxKg)} kg` : null,
      Array.isArray(l.kettlebellsKg) && l.kettlebellsKg.length ? `kettlebells ${l.kettlebellsKg.map(fmtNum).join("/")} kg` : null,
      l.notes ? clip(l.notes, 100) : null,
    ].filter(Boolean).join("; ");
    const isDefault = l.id === eq.defaultLocationId ? " (default)" : "";
    return `- ${l.id} "${clip(l.name, 30)}"${isDefault}: ${items}${extra ? `; ${extra}` : ""}`;
  }).filter(Boolean);
  if (!lines.length) lines.push("- none recorded yet");
  const ids = Object.keys(isPlainObject(equipmentNames) ? equipmentNames : {});
  if (ids.length) lines.push(`Valid EQUIPMENT ids: ${ids.join(", ")}`);
  return lines.join("\n");
}

/**
 * Coach memory as prompt text: the rolling summary, then the notes chosen by selectNotes (standing facts such as
 * injuries, preferences and goals are kept however old; recent insights and decisions fill the rest).
 * @param {object} coach CoachMemory (summary already stripped of app markers)
 * @param {{ maxBytes?: number }} [opts] budget of the whole section
 * @returns {string}
 */
export function formatMemory(coach, { maxBytes = CONTEXT_BUDGETS.memory } = {}) {
  if (!isPlainObject(coach)) return "";
  const lines = [];
  if (coach.summary) lines.push(`Summary: ${clip(coach.summary, 2000)}`);
  const room = Math.max(600, maxBytes - utf8Bytes(lines.join("\n")) - 40);
  const notes = selectNotes(coach.notes, { maxBytes: room });
  if (notes.length) {
    lines.push("Notes (oldest → newest):");
    for (const n of notes) lines.push(`- ${n.date ?? ""} [${n.kind ?? "note"}] ${clip(n.text, 300)}`);
  }
  return lines.join("\n");
}

function profileForPrompt(profile, mode) {
  if (!isPlainObject(profile)) return "{}";
  const { equipment, version, updatedAt, ...rest } = profile;
  if (mode === "onboarding") {
    // Show the full shape (nulls included) so the coach knows which fields to fill.
    return JSON.stringify({ ...rest, equipment });
  }
  return JSON.stringify(compactValue(rest) ?? {});
}

/**
 * Build the context snapshot placed in the leading instructions turn (CONTRACT §5.4).
 * All numbers come from the app; the snapshot is cut to `maxBytes`.
 * @param {object} data
 * @param {"chat"|"onboarding"} data.mode
 * @param {string} data.today YYYY-MM-DD
 * @param {string} data.weekday
 * @param {object} data.profile
 * @param {object} [data.coach] CoachMemory with the summary already stripped of app markers
 * @param {object} [data.equipmentNames] catalog.EQUIPMENT
 * @param {object} [data.agreedPlan]
 * @param {object} [data.draftPlan]
 * @param {object} [data.state] AppState
 * @param {object} [data.nextWorkout] Workout whose strength items carry `target`
 * @param {object} [data.trainingSummary] core.trainingSummary result
 * @param {object[]} [data.recentSessions] newest first
 * @param {string} [data.pacesText] prompts/plan.js formatPaces() output
 * @param {object[]} [data.wellness] WellnessEntry[] oldest first (the latest is shown first)
 * @param {{ maxBytes?: number }} [opts]
 * @returns {string}
 */
export function buildContextSnapshot(data, { maxBytes = 26000 } = {}) {
  const d = isPlainObject(data) ? data : {};
  const B = CONTEXT_BUDGETS;
  const sections = [
    { title: "Today", body: `${d.today ?? "?"} (${d.weekday ?? ""})` },
    { title: d.mode === "onboarding" ? "Owner profile (full JSON, nulls = not asked yet)" : "Owner profile (JSON)",
      body: truncateBytes(profileForPrompt(d.profile, d.mode), d.mode === "onboarding" ? B.profile + 2000 : B.profile) },
    { title: "Equipment", body: formatEquipment(d.profile, d.equipmentNames), maxBytes: B.equipment },
    { title: "Coach memory", body: formatMemory(d.coach), maxBytes: B.memory },
  ];
  if (d.mode !== "onboarding") {
    const planLines = [];
    const state = isPlainObject(d.state) ? d.state : {};
    if (isPlainObject(d.agreedPlan)) planLines.push(formatPlanOverview(d.agreedPlan, { done: state.rotation?.done, label: "Agreed plan" }));
    else planLines.push("No agreed plan yet.");
    if (isPlainObject(d.draftPlan)) {
      const v = d.draftPlan.validation;
      const vText = isPlainObject(v) ? ` — validation: ${v.errors?.length ?? 0} errors, ${v.warnings?.length ?? 0} warnings` : "";
      planLines.push(`Draft plan ${d.draftPlan.id ?? ""} awaiting the owner's approval: ${clip(d.draftPlan.focus, 100)}${vText}`);
    }
    if (isPlainObject(state.pendingPlanRequest)) {
      const r = state.pendingPlanRequest;
      planLines.push(`Pending plan request (${r.kind}): ${clip(r.instruction, 200) || "no instruction"} — the owner still has to tap Generate.`);
    }
    sections.push({ title: "Plan", body: planLines.join("\n"), maxBytes: B.plan });
    sections.push({
      title: "Up next (full, with app-computed targets)",
      body: isPlainObject(d.nextWorkout) ? formatWorkout(d.nextWorkout) : (isPlainObject(d.agreedPlan) ? "All workouts in the rotation are done." : ""),
      maxBytes: B.nextWorkout,
    });
    sections.push({ title: "Running paces (computed by the app)", body: d.pacesText ?? "", maxBytes: 2000 });
    sections.push({ title: "Wellness (owner-reported, e.g. Garmin)", body: formatWellness(d.wellness, d.today), maxBytes: 1200 });
    sections.push({
      title: "Training summary (computed by the app; use these numbers)",
      body: d.trainingSummary ? compactJson(d.trainingSummary) : "",
      maxBytes: B.trainingSummary,
    });
    const recent = Array.isArray(d.recentSessions) ? d.recentSessions.slice(0, 3) : [];
    sections.push({
      title: "Last 3 sessions (newest first)",
      body: recent.length ? recent.map((s) => formatSessionCompact(s, { notesChars: 120, commentChars: 100 })).join("\n") : "None logged yet.",
      maxBytes: B.sessions,
    });
  }
  return joinSections(sections, maxBytes);
}

/** Notes that mention a distance, a time or strides ("3.6 km easy + 4 strides", "20 min"). */
const NOTE_NUMBERS_RE = /\b\d+(?:[.,]\d+)?\s*(?:km|k|mi|m|min|mins|minutes|sec|s)\b|\b\d+\s*(?:x\s*)?strides?\b/i;
/** A metcon format named in the notes ("done 16min amrap and not emom" → AMRAP: the first one written wins). */
const NOTE_FORMATS = [[/\bamrap\b/i, "AMRAP"], [/\bemom\b/i, "EMOM"], [/\btabata\b/i, "TABATA"], [/\bchipper\b/i, "CHIPPER"], [/\brounds? for time\b|\brft\b/i, "RFT"], [/\bfor time\b/i, "FOR_TIME"]];
/** A load in the notes: "60kg", "2X17.5", "2 x 22.5". */
/** Notes that state reps in reserve: "RIR 0", "@1", "2 in reserve", "4 left in the tank" (2026-12). */
const NOTE_RIR_RE = /\bRIR\s*[:=]?\s*\d+(?:[.,]\d)?|\b\d+\s*(?:reps?\s*)?(?:in reserve|left in the tank)\b/i;
/** Notes hinting that a lift went past the aim. */
const NOTE_GRIND_RE = /\b(?:grind\w*|failed|to failure|barely|struggl\w*|couldn'?t finish|missed (?:a )?reps?)\b/i;

/** True when an exercise's top load is ≥ 10 % above its last earlier logged top load (a jump that may change effort). */
function loadJump(ex, work, session, sessions) {
  const top = Math.max(0, ...work.map((st) => Number(st.loadKg) || 0));
  if (!(top > 0) || !Array.isArray(sessions)) return false;
  let prev = 0, prevDate = "";
  for (const s of sessions) {
    if (!isPlainObject(s) || s.status === "missed" || (session.id && s.id === session.id) || !(String(s.date) < String(session.date)) || String(s.date) < prevDate) continue;
    for (const e of Array.isArray(s.strength) ? s.strength : []) {
      if (!isPlainObject(e) || e.exerciseId !== ex.exerciseId) continue;
      const t = Math.max(0, ...(Array.isArray(e.sets) ? e.sets : []).filter((x) => isPlainObject(x) && x.type !== "warmup").map((x) => Number(x.loadKg) || 0));
      if (t > 0) { prev = String(s.date) > prevDate ? t : Math.max(prev, t); prevDate = String(s.date); }
    }
  }
  return prev > 0 && top >= prev * 1.1;
}

const NOTE_LOADS_RE = /\b(\d+(?:[.,]\d+)?)\s*kg\b|\b2\s*x\s*(\d+(?:[.,]\d+)?)\b/gi;

/**
 * What the post-workout review may ask about (v3 §B): data that is missing or ambiguous in a logged session, in
 * plain words, so the coach asks only about real gaps. Pure; never invents values. At most 5 lines.
 * - a run without time or without distance, or without any effort measure (RPE or average HR);
 * - run numbers that are only in the notes (e.g. a 3.6 km part next to strides) when the run has no parts;
 * - RIR-free logging (2026-12): sets without a logged RIR count as done at the plan's aim, so there is no "no RIR"
 *   gap. "RIR differs?" only on a signal that the aim was missed (Hard tag, reps short of the plan, a load ≥ 10 %
 *   above the last time, notes hinting at a grind); notes that state an RIR are saved with update_session, not asked;
 * - a loaded exercise without a load;
 * - a metcon without a result; a partial session whose notes don't say what was left out.
 * @param {object} session
 * @param {{ plannedWorkout?: object|null, sessions?: object[] }} [opts] sessions: the log (for the last top load per
 *   exercise; this session and later dates are skipped)
 * @returns {string[]}
 */
export function reviewGaps(session, { plannedWorkout = null, sessions = [] } = {}) {
  if (!isPlainObject(session) || session.status === "missed") return [];
  const out = [];
  const notes = String(session.notes ?? "").trim();
  const r = isPlainObject(session.run) ? session.run : null;
  if (r) {
    if (r.distanceKm && !r.durationSec) out.push("run: no time, so no pace");
    if (r.durationSec && !r.distanceKm) out.push("run: no distance");
    if (!r.rpe && !r.avgHr && !session.sessionRpe) out.push("run: no effort measure (RPE or average HR)");
    const hasParts = Array.isArray(r.parts) && r.parts.length > 0;
    const m = notes.match(NOTE_NUMBERS_RE);
    if (!hasParts && m) out.push(`run: the notes mention "${clip(m[0], 20)}", which is not in the run data (maybe a part of the run, e.g. easy km before strides)`);
  }
  const plannedItems = new Map();
  for (const b of Array.isArray(plannedWorkout?.blocks) ? plannedWorkout.blocks : []) {
    for (const it of Array.isArray(b?.items) ? b.items : []) if (it?.exerciseId && !plannedItems.has(it.exerciseId)) plannedItems.set(it.exerciseId, it);
  }
  // RIR-free logging (2026-12): unlogged RIR = trained at the aim. Notes that state an RIR are saved, never asked.
  const noteRir = notes.match(NOTE_RIR_RE);
  if (noteRir) out.push(`the notes state an RIR ("${clip(noteRir[0], 40)}"): save it as rir on those sets with update_session (don't ask)`);
  const grind = !noteRir && NOTE_GRIND_RE.test(notes);
  const differs = [];
  const noLoad = [];
  for (const ex of Array.isArray(session.strength) ? session.strength.filter(isPlainObject) : []) {
    const work = (Array.isArray(ex.sets) ? ex.sets : []).filter((st) => isPlainObject(st) && st.type !== "warmup");
    const name = clip(ex.name || ex.exerciseId || "an exercise", 30);
    if (work.length && loadingOf(ex.exerciseId || ex.name).load === "required" && work.every((st) => st.reps != null && st.loadKg == null && !st.bodyweight)) noLoad.push(name);
    if (!work.length || noteRir || work.some((st) => st.rir != null && st.rir !== "")) continue;
    const it = plannedItems.get(ex.exerciseId);
    const lo = Number(/\d+/.exec(String(it?.reps ?? ""))?.[0]);
    const why = [
      ex.feedback === "hard" ? "felt hard" : null,
      lo > 0 && work.some((st) => st.reps != null && Number(st.reps) < lo) ? `reps short of ${lo}` : null,
      loadJump(ex, work, session, sessions) ? "load ≥ 10% above last time" : null,
      grind ? "notes hint at a grind" : null,
    ].filter(Boolean);
    if (why.length) differs.push(`${name} (${why.join(", ")})`);
  }
  if (differs.length) out.push(`RIR differs from the aim? ${differs.slice(0, 2).join("; ")}: at most one short question (reps left on the last set), then save rir with update_session`);
  if (noLoad.length) out.push(`no load on ${noLoad.slice(0, 2).join(", ")}${noLoad.length > 2 ? ` (+${noLoad.length - 2} more)` : ""}`);
  for (const c of Array.isArray(session.conditioning) ? session.conditioning.filter(isPlainObject).slice(0, 2) : []) {
    const res = isPlainObject(c.result) ? c.result : {};
    if (![res.rounds, res.reps, res.timeSec, res.calories].some((v) => v != null && v !== "") && !res.completed) {
      out.push(`metcon (${c.format || "conditioning"}): no result (rounds, reps or time)`);
    }
  }
  // CONTRACT-v4: notes that say the metcon was done differently, or hold its loads, are fixed, not asked about
  const c0 = (Array.isArray(session.conditioning) ? session.conditioning : []).find(isPlainObject);
  if (c0 && notes) {
    const said = NOTE_FORMATS.map(([re, f]) => [notes.search(re), f]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0])[0]?.[1];
    const logged = String(c0.format || "").toUpperCase();
    if (said && said !== logged) out.unshift(`metcon: the notes say ${said} but it is logged as ${logged || "no format"}: fix the session with update_session (don't ask)`);
    // the live sheet pre-fills each movement with the planned load (Agent E), so the notes' loads count as saved
    // only when a logged movement load matches one of them
    const itemKg = (Array.isArray(c0.items) ? c0.items : []).filter(isPlainObject).map((it) => Number(it.loadKg)).filter((x) => x > 0);
    const noted = [...notes.matchAll(NOTE_LOADS_RE)].map((m) => Number(String(m[1] ?? m[2]).replace(",", ".")));
    if (noted.length && !noted.some((kg) => itemKg.includes(kg))) {
      out.push("metcon: the loads used are only in the notes: save them as movements with update_session");
    }
  }
  if (session.status === "partial" && !notes) out.push("saved as partial, and the notes don't say what was left out or why");
  return out.slice(0, 5);
}

/**
 * Context snapshot for the post-workout review (coach.reviewWorkout): the session just logged with its feedback,
 * app-computed next targets, the agreed plan's remaining (changeable) and done (locked) workouts, the progression
 * digest, wellness and the training summary. Budgeted like buildContextSnapshot.
 * @param {object} data
 * @param {string} data.today
 * @param {string} [data.weekday]
 * @param {object} data.profile
 * @param {object} [data.coach] CoachMemory (summary stripped of app markers)
 * @param {object} [data.equipmentNames]
 * @param {object} data.session the Session just logged
 * @param {object} [data.plannedWorkout] the plan workout it was logged against
 * @param {Array<{ exerciseId: string, name?: string, feedback: string|null, target?: object|null }>} [data.exercises]
 * @param {object[]} [data.remaining] remaining workouts (strength items carry `target`)
 * @param {object[]} [data.doneWorkouts] done or skipped workouts of the plan
 * @param {object} [data.plan] the agreed plan (id, focus)
 * @param {object} [data.digest] progress.progressionDigest result
 * @param {object[]} [data.wellness]
 * @param {object} [data.trainingSummary]
 * @param {string} [data.pacesText]
 * @param {string[]} [data.gaps] reviewGaps(session) (computed here when omitted)
 * @param {{ maxBytes?: number }} [opts]
 * @returns {string}
 */
export function buildReviewSnapshot(data, { maxBytes = 26000 } = {}) {
  const d = isPlainObject(data) ? data : {};
  const B = CONTEXT_BUDGETS;
  const s = isPlainObject(d.session) ? d.session : {};
  const exercises = Array.isArray(d.exercises) ? d.exercises.filter(isPlainObject) : [];
  const fbLines = [
    ...exercises.map((e) => `- ${e.exerciseId ?? clip(e.name, 30)}: ${e.feedback ?? "not tagged"}`),
    ...(Array.isArray(s.conditioning) ? s.conditioning : []).filter(isPlainObject)
      .map((c, i) => `- metcon ${i + 1} (${c.format || "conditioning"}): ${c.feedback ?? "not tagged"}`),
  ];
  const targetLines = exercises.filter((e) => isPlainObject(e.target)).map((e) => {
    const t = e.target;
    // CONTRACT-v5: "2×22.5 kg" for a pair, "no load" for a never-loaded exercise, "× 9 each leg" per side
    const none = loadingOf(e.exerciseId).load === "none";
    const load = !none && t.loadKg !== null && t.loadKg !== undefined
      ? `${exerciseLoadText(e.exerciseId, t.loadKg, e.implement ?? null) || `${fmtNum(t.loadKg)} kg`}${t.lo != null && t.hi != null && t.lo < t.hi ? ` (range ${fmtNum(t.lo)}-${fmtNum(t.hi)})` : ""}` : none ? "no load" : "bodyweight";
    const side = sidesLabel(e.exerciseId);
    const amt0 = t.durationSec ? `${t.durationSec}s` : t.distanceM ? `${t.distanceM}m` : t.reps ? t.reps : null;
    const amt = amt0 != null && side ? `${amt0} ${side}` : amt0;
    return `- ${e.exerciseId}: next ${load}${amt ? ` × ${amt}` : ""}${t.reason ? ` [${t.reason}]` : ""}${t.note ? ` — ${clip(t.note, 140)}` : ""}`;
  });
  const remaining = Array.isArray(d.remaining) ? d.remaining.filter(isPlainObject) : [];
  const done = Array.isArray(d.doneWorkouts) ? d.doneWorkouts.filter(isPlainObject) : [];
  const plan = isPlainObject(d.plan) ? d.plan : null;
  const gaps = Array.isArray(d.gaps) ? d.gaps.filter((g) => typeof g === "string" && g.trim()) : reviewGaps(s, { plannedWorkout: d.plannedWorkout });
  const sections = [
    { title: "Today", body: `${d.today ?? "?"} (${d.weekday ?? ""})` },
    { title: "Owner profile (JSON)", body: truncateBytes(profileForPrompt(d.profile, "chat"), B.profile) },
    { title: "Equipment", body: formatEquipment(d.profile, d.equipmentNames), maxBytes: B.equipment },
    { title: "Coach memory", body: formatMemory(d.coach, { maxBytes: 3000 }), maxBytes: 3000 },
    { title: "Workout just logged", body: formatSessionCompact(s, { notesChars: 300, commentChars: 0 }), maxBytes: 3000 },
    { title: "Planned version of it", body: isPlainObject(d.plannedWorkout) ? formatWorkout(d.plannedWorkout) : "", maxBytes: 3000 },
    { title: "Owner feedback (how each part felt)", body: fbLines.length ? fbLines.join("\n") : "None given." },
    {
      title: "Possible logging gaps (found by the app; ask about at most 2, only where the answer changes the log)",
      body: gaps.length ? gaps.map((g) => `- ${clip(g, 200)}`).join("\n") : "None found.",
      maxBytes: 1200,
    },
    { title: "Next targets (computed by the app after this session, feedback included; quote as given)", body: targetLines.join("\n"), maxBytes: 2500 },
    {
      title: `Remaining workouts of plan ${plan?.id ?? ""} (not done: the only ones update_plan_workout may change; rotation order, the first is up next)`,
      body: plan ? (remaining.length ? remaining.map(formatWorkout).join("\n\n") : "None: this was the last workout of the week.") : "No agreed plan.",
      maxBytes: 9000,
    },
    { title: "Done or skipped workouts (locked, never change)", body: done.map((w) => `- ${w.id} ${clip(w.title, 50)}`).join("\n") },
    { title: "Progress digest (computed by the app)", body: isPlainObject(d.digest) ? compactJson(d.digest) : "", maxBytes: 6000 },
    { title: "Wellness (owner-reported, e.g. Garmin)", body: formatWellness(d.wellness, d.today), maxBytes: 1200 },
    { title: "Training summary (computed by the app)", body: d.trainingSummary ? compactJson(d.trainingSummary) : "", maxBytes: 3000 },
    { title: "Running paces (computed by the app)", body: d.pacesText ?? "", maxBytes: 1500 },
  ];
  return joinSections(sections, maxBytes);
}
