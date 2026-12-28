// Designing a new metcon (CONTRACT-v7): turns the coach's design into a library entry, checks it the way the archive
// says a good metcon looks, and writes the design brief. Pure (catalog + library data); shared with the metcon-builder skill.

import { getExercise, equipmentCheck, findExercise } from "./catalog.js";
import { allWods, wodBlock, estimateMetcon, metconMinutes, metconIssues, metconTraits, schemeTotal, wodGoal, crossfitPrefs, AVOID_MOVES, isBarbellMove, isErg, strictMaxes, strictSetSize, strictBudget } from "./wods.js";
import { BLUEPRINTS, DESIGN_RULES, REP_BUDGET } from "./knowledge/metcon-design.js";

export const METCON_TYPES = Object.freeze(["sprint", "power", "classic", "gym", "intervals", "long"]);
export const METCON_FORMATS = Object.freeze(["FOR_TIME", "RFT", "AMRAP", "EMOM", "INTERVALS", "CHIPPER"]);
/** Minutes a type may take: [low, high]. */
const BAND = { sprint: [1.5, 8], power: [3, 25], classic: [4, 20], gym: [4, 24], intervals: [8, 32], long: [12, 32] };
const num = (x) => (x == null || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);
const text = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const nameOf = (id) => getExercise(id)?.name ?? id;
/** Loads assumed when the design names none: men's CrossFit standard per hand / bell / ball. */
const DEFAULT_RX = [[/^dumbbell_|^devil_press$/, 22.5], [/kettlebell|^goblet_squat$/, 24], [/^wall_ball$/, 9]];

/** "15 cal", "400 m", "0:30", "30 sec", "max reps", "21-15-9", "4x8" → library amount text, or null. */
export function parseAmount(raw, exerciseId) {
  const s = String(raw ?? "").toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
  if (!s) return null;
  if (/^max\b/.test(s)) return "max";
  if (/^\d+(-\d+)+(-?(…|\.\.\.))?$/.test(s) || /^\d+(-\d+)+ ?(reps|cal(orie)?s?)$/.test(s)) return s.replace(/ ?(reps|cal(orie)?s?)$/, "").replace(/-?(…|\.\.\.)$/, "-…");
  let m = /^(\d+) ?[x×] ?(\d+)( ?reps)?$/.exec(s);
  if (m) return `${m[1]} × ${m[2]}`;
  m = /^(\d+):(\d\d)$/.exec(s);
  if (m) return `${Number(m[1]) * 60 + Number(m[2])}s`;
  m = /^(\d+(?:\.\d+)?) ?(reps?|c|cals?|calories|m|meters?|metres?|km|s|secs?|seconds?|min|minutes?)?$/.exec(s);
  if (!m || !(Number(m[1]) > 0)) return null;
  const n = Number(m[1]), u = m[2] ?? "";
  if (/^c/.test(u)) return `${Math.round(n)}c`;
  if (u === "km") return `${Math.round(n * 1000)}m`;
  if (/^min/.test(u)) return `${Math.round(n * 60)}s`;
  if (/^m/.test(u)) return `${Math.round(n)}m`;
  if (/^s/.test(u)) return `${Math.round(n)}s`;
  return `${Math.round(n)}${!u && /_cal$/.test(String(exerciseId)) ? "c" : ""}`;
}

/**
 * The coach's design → a library entry. Collects every problem instead of stopping at the first.
 * @param {object} d { name, type, format, minutes, rounds, workSec, restSec, stimulus, why, inspiredBy, partA[], goal,
 *   items: [{ exerciseId, amount, percent, of, rxKg, note }] }
 * @returns {{ entry: object|null, problems: string[] }}
 */
export function designToWod(d, { now = "" } = {}) {
  const problems = [];
  const name = text(d?.name, 40);
  if (!name) problems.push("name is missing");
  const fmt = String(d?.format ?? "").toUpperCase().replace(/[^A-Z]+/g, "_").replace(/^ROUNDS_FOR_TIME$/, "RFT").replace(/^FORTIME$/, "FOR_TIME");
  if (!METCON_FORMATS.includes(fmt)) problems.push(`format must be one of ${METCON_FORMATS.join(", ")}`);
  const type = String(d?.type ?? "").toLowerCase();
  if (!METCON_TYPES.includes(type)) problems.push(`type must be one of ${METCON_TYPES.join(", ")}`);
  const pos = (v) => (num(v) > 0 ? Math.round(num(v)) : null);
  const min = pos(d?.minutes), rounds = pos(d?.rounds), work = pos(d?.workSec), rest = pos(d?.restSec);
  if ((fmt === "AMRAP" || fmt === "EMOM") && !min) problems.push(`${fmt} needs minutes`);
  if (fmt === "RFT" && !rounds) problems.push("RFT needs rounds");
  if (fmt === "INTERVALS" && !(rounds && (work || min))) problems.push("INTERVALS needs rounds plus workSec (and restSec), or rounds plus total minutes (every X min)");
  const items = [];
  let bar = null;
  for (const it of Array.isArray(d?.items) ? d.items.slice(0, 8) : []) {
    const ex = getExercise(it?.exerciseId) ?? findExercise(String(it?.exerciseId ?? ""));
    if (!ex) { problems.push(`unknown movement "${text(it?.exerciseId, 40)}"`); continue; }
    const amount = parseAmount(it?.amount, ex.id);
    if (!amount) { problems.push(`${ex.id}: amount "${text(it?.amount, 20)}" not understood ("15", "15 cal", "400 m", "30 s", "21-15-9", "max")`); continue; }
    if (isErg(ex.id) && /^\d+$/.test(amount)) { problems.push(`${ex.id}: give calories ("15 cal") or metres ("500 m")`); continue; }
    const o = {};
    let pct = num(it?.percent);
    if (pct > 1) pct /= 100;
    if (isBarbellMove(ex.id)) {
      const of = getExercise(it?.of)?.id ?? findExercise(String(it?.of ?? ""))?.id ?? ex.id;
      if (!(pct >= 0.25 && pct <= 0.95)) problems.push(`${ex.id}: percent of 1RM is missing or outside 25-95`);
      else { o.pct = Math.round(pct * 100) / 100; o.of = of; bar ??= []; bar.push([ex.id, o.pct, of]); }
    } else {
      const std = DEFAULT_RX.find(([re]) => re.test(ex.id))?.[1] ?? null;
      const rx = num(it?.rxKg) > 0 ? num(it.rxKg) : std;
      if (rx) o.rx = rx;
    }
    if (text(it?.note, 60)) o.note = text(it.note, 60);
    items.push([ex.id, amount, o]);
  }
  if (!items.length) problems.push("no movements");
  if (problems.length) return { entry: null, problems };
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32) || "metcon";
  const partA = (Array.isArray(d.partA) ? d.partA : []).map((x) => getExercise(x)?.id ?? findExercise(String(x))?.id).filter(Boolean).slice(0, 4);
  const entry = {
    id: `my_${slug}`, name, date: null, custom: true, createdAt: now || null, fmt,
    ...(min ? { min } : {}), ...(rounds ? { rounds } : {}), ...(work ? { work } : {}), ...(rest ? { rest } : {}),
    type, stim: text(d.stimulus, 120), a: partA, items, ...(text(d.goal, 60) ? { goal: text(d.goal, 60) } : {}), why: text(d.why, 200), basedOn: text(d.inspiredBy, 60),
  };
  const climb = ladderReach(entry);
  if (climb) entry.items.forEach((it, i) => { if (climb.totals[i]) it[2].total = climb.totals[i]; });
  // the app's estimate beats a goal worked out by hand; only intervals and EMOMs keep a written one
  if (!["INTERVALS", "EMOM"].includes(fmt) && wodGoal(entryBlock(entry), { ...entry, goal: undefined })?.goal) delete entry.goal;
  return { problems, entry };
}

/** How far an open ladder ("1-2-3-…") gets inside an AMRAP: { rounds, totals: reps per item } or null without one. */
export function ladderReach(entry) {
  if (entry.fmt !== "AMRAP" || !entry.min) return null;
  const steps = entry.items.map(([, amount]) => {
    if (!/…$/.test(amount)) return null;
    const n = amount.match(/\d+/g).map(Number);
    return { from: n[0], by: n.length > 1 ? n[1] - n[0] : n[0] };
  });
  if (!steps.some(Boolean)) return null;
  const block = entryBlock(entry);
  const totals = steps.map(() => 0);
  let sec = 0, rounds = 0;
  for (let k = 0; k < 60; k++) {
    const reps = steps.map((x) => (x ? x.from + k * x.by : null));
    const one = { ...block, items: block.items.map((it, i) => (reps[i] ? { ...it, scheme: null, reps: reps[i] } : it)) };
    const t = estimateMetcon(one, entry).roundSec;
    if (!t || sec + t > entry.min * 60) break;
    sec += t; rounds += 1;
    reps.forEach((n, i) => { if (n) totals[i] += n; });
  }
  return rounds ? { rounds, totals } : null;
}

/** Whole-workout amount of item i: reps (or null when open-ended). Ladders ("1-2-3-…") and "max" use the library total. */
function totalReps(entry, block, i) {
  const it = block.items[i], lib = entry.items[i][2]?.total;
  if (lib) return lib;
  if (!it.scheme && !num(it.reps)) return null;
  const s = schemeTotal(it.scheme);
  if (s != null) return s;
  if (it.scheme) return null;
  if (entry.fmt === "AMRAP") { const e = estimateMetcon(block, entry); return e.roundSec ? Math.round((num(it.reps) * entry.min * 60) / e.roundSec) : null; }
  if (entry.fmt === "EMOM") return Math.round((num(it.reps) * (entry.min ?? 10)) / (entry.items.length > 1 ? entry.items.length : 1));
  return num(it.reps) * (entry.rounds ?? 1);
}
const biggestSet = (amount) => { const n = String(amount).match(/\d+/g)?.map(Number) ?? []; return /×/.test(amount) ? n[1] : n.length ? Math.max(...n) : null; };
const PRESS_OVERHEAD = /^(overhead_press|push_press|push_jerk|split_jerk|handstand_push_up|dumbbell_push_press|thruster|cluster|dumbbell_thruster)$/;
const PULL_GRIP = /^(pull_up|chin_up|chest_to_bar_pull_up|toes_to_bar|hanging_knee_raise|rope_climb)$/;
const HINGE = /^(deadlift|sumo_deadlift|kettlebell_swing|sumo_deadlift_high_pull|dumbbell_deadlift|romanian_deadlift)$/;
const SQUAT = /^(front_squat|back_squat|overhead_squat|thruster|cluster|wall_ball|goblet_squat|air_squat|dumbbell_thruster|squat_clean|pistol_squat)$/;

/**
 * Judge a metcon entry. level "fix" = don't save it like this; "note" = say it or think again.
 * @param {object} entry library-format entry
 * @param {{ profile?: object, sessions?: object[], today?: string }} [ctx]
 * @returns {{ ok: boolean, minutes: number|null, issues: Array<{ level: "fix"|"note", text: string }>, totals: object, closest: string[] }}
 */
export function checkMetcon(entry, { profile = null, sessions = [], today = "" } = {}) {
  const issues = [];
  const fix = (t) => issues.push({ level: "fix", text: t }), note = (t) => issues.push({ level: "note", text: t });
  const block = entryBlock(entry);
  const ids = entry.items.map((x) => x[0]), uniq = [...new Set(ids)];
  const minutes = metconMinutes(block, entry);
  const t = metconTraits(block);
  const prefs = crossfitPrefs(profile);
  // the owner
  for (const x of metconIssues(block, { avoid: prefs.avoid })) fix(x);
  const loc = (profile?.equipment?.locations ?? []).find((l) => l?.id === profile?.equipment?.defaultLocationId) ?? profile?.equipment?.locations?.[0];
  if (loc?.items?.length) {
    const kit = new Set([...loc.items, ...((profile.equipment.locations ?? []).some((l) => l?.items?.includes?.("outdoor_route")) ? ["outdoor_route"] : [])]);
    for (const id of uniq) if (!equipmentCheck(getExercise(id), kit).ok) fix(`${nameOf(id)}: not possible with the kit at ${loc.name ?? "home"}`.replace("the kit at their kit", "their kit"));
  }
  for (const d of profile?.preferences?.dislikes ?? []) { const id = findExercise(String(d))?.id; if (id && uniq.includes(id)) fix(`${nameOf(id)}: the owner dislikes it`); }
  // purpose and clock
  if (entry.custom && entry.stim.length < 12) fix("no purpose: say in one line what limits them and how it should feel");
  const [lo, hi] = BAND[entry.type] ?? [2, 32];
  if (minutes == null) note("the time can't be estimated: check it by hand");
  else if (minutes < lo || minutes > hi) fix(`~${Math.round(minutes)} min is outside a ${entry.type} metcon (${lo}-${hi} min): change the reps or the type`);
  if (uniq.length > 5) fix(`${uniq.length} movements: keep 2-3, 4-5 only in long ones`);
  else if (uniq.length >= 4 && minutes != null && minutes < 12) note(`${uniq.length} movements in ~${Math.round(minutes)} min: most real ones this short have 2-3`);
  if (uniq.length === 1 && entry.type !== "sprint" && entry.type !== "power" && !isErg(ids[0])) note("one movement only: real ones like this are sprints or heavy intervals");
  if (entry.fmt === "INTERVALS" && entry.min && entry.rounds && !entry.work) {
    const every = (entry.min / entry.rounds) * 60, work = estimateMetcon(block, entry).roundSec;
    if (work && work > every * 0.9) fix(`each round takes ~${Math.round(work / 5) * 5} s but starts every ${every} s: no rest left; cut reps or start less often`);
    else if (work && work < every * 0.35) note(`each round takes ~${Math.round(work / 5) * 5} s of ${every} s: a lot of rest, fine for heavy work only`);
  }
  // reps against the archive
  const totals = {};
  entry.items.forEach(([id], i) => { const n = totalReps(entry, block, i); if (n) totals[id] = (totals[id] ?? 0) + n; });
  for (const [id, n] of Object.entries(totals)) {
    const b = REP_BUDGET[id];
    if (!b) continue;
    if (n > b[1] * 1.5) fix(`${nameOf(id)}: ~${n} reps in total; real ones stay near ${b[0]}-${b[1]}`);
    else if (n > b[1] * 1.15) note(`${nameOf(id)}: ~${n} reps is a lot (usual ${b[0]}-${b[1]})`);
    else if (n < b[0] * 0.5) note(`${nameOf(id)}: only ~${n} reps (usual ${b[0]}-${b[1]}): is it doing anything?`);
  }
  // a strict skill with a known max: its set size and total follow the owner, not the usual budget
  const maxes = strictMaxes(profile, sessions);
  entry.items.forEach(([id, amount]) => {
    const max = maxes[id];
    if (!max) return;
    const size = strictSetSize(max), set = biggestSet(amount) ?? 0, n = totals[id] ?? 0;
    if (n > strictBudget(max)) fix(`${nameOf(id)}: ~${n} reps with a max of ${max} strict is a queue at the wall: stay at ${strictBudget(max)} or fewer`);
    else if (set > size.hi) note(`${nameOf(id)}: ${set} at a time with a max of ${max}: say "sets of ${size.text}"`);
  });
  // load against the set size (Epley, two reps short of failure), only when the % is of the same lift
  entry.items.forEach(([id, amount, o = {}]) => {
    const pct = o.pct ?? (entry.bar && isBarbellMove(id) ? entry.bar[1] : null), of = o.of ?? entry.bar?.[0];
    const set = biggestSet(amount);
    if (!pct || !set || of !== id) return;
    const unbroken = Math.max(1, Math.round(30 * (1 / pct - 1) - 1));
    if (pct >= 0.8 && set > 5) fix(`${nameOf(id)}: sets of ${set} at ${Math.round(pct * 100)}%: use ≤3 reps or a lighter bar`);
    else if (set > unbroken * 3) note(`${nameOf(id)}: ${set} reps at ${Math.round(pct * 100)}% means 3 or more breaks: say so in the plan or go lighter`);
    if (pct < 0.4 && set < 10) note(`${nameOf(id)}: ${set} reps at ${Math.round(pct * 100)}% is very light: more reps or more load`);
  });
  if (entry.custom) {
    const bars = entry.items.filter(([id]) => isBarbellMove(id));
    if (bars.length > 1) {
      const loads = new Set(bars.map(([, , o]) => `${o.of}|${o.pct}`));
      if (loads.size > 1 && !bars.some(([, , o]) => /plate|strip|heavier|lighter|change|kg/i.test(o.note ?? ""))) fix("one bar, one load: give every barbell movement the same percent and `of` (the weaker lift), or write the plate change in a note");
    }
    entry.items.forEach(([id, amount], i) => { const c = block.items[i].calories; if (c && c < 15 && minutes > 5) fix(`${nameOf(id)} ${c} cal: too small to matter; 15-30 cal or 250-500 m, or no machine`); void amount; });
    if (!entry.a.length) note("no Part A lifts named: say which lifts don't pre-tire it");
  }
  // overlap
  const n = (re) => uniq.filter((x) => re.test(x)).length;
  if (n(SQUAT) >= 3) fix("three squatting movements: legs fail before the lungs work");
  if (n(PULL_GRIP) >= 1 && n(HINGE) >= 1 && uniq.some((x) => /^(row_cal|rower)$/.test(x))) note("hinge + bar hang + rowing all tax grip and back: only on purpose");
  if (n(PRESS_OVERHEAD) >= 3) fix("three overhead pressing movements: shoulders decide it, nothing else");
  else if (n(PRESS_OVERHEAD) === 2 && n(/^(push_up|hand_release_push_up|dip|ring_dip|bench_press)$/) >= 1) note("two overhead presses plus another push: shoulders decide it");
  // novelty
  const sig = (w) => [...new Set(w.items.map((x) => x[0]))].sort().join("+");
  const amounts = (w) => w.items.map((x) => `${x[0]}:${x[1]}`).sort().join("|");
  const others = allWods().filter((w) => (entry.custom ? w !== entry : w.id !== entry.id)); // a second save of the same design is a copy too
  const twins = others.filter((w) => sig(w) === sig(entry));
  const same = twins.find((w) => amounts(w) === amounts(entry) && (w.rounds ?? 0) === (entry.rounds ?? 0) && (w.min ?? 0) === (entry.min ?? 0));
  if (entry.custom && same) fix(`this is "${same.name}" (${same.id}): use that one or change it`);
  else if (entry.custom && twins.length) note(`same movements as "${twins[0].name}": make sure the shape is really different`);
  const recent = (Array.isArray(sessions) ? sessions : []).filter((s) => s?.date && today && s.date <= today && (Date.parse(today) - Date.parse(s.date)) / 864e5 <= 21)
    .flatMap((s) => (s.conditioning ?? []).map((c) => ({ date: s.date, moves: new Set((c?.items ?? []).map((x) => x?.exerciseId).filter(Boolean)) })));
  const rep = recent.find((r) => uniq.length > 1 && uniq.every((x) => r.moves.has(x)));
  if (rep) note(`they did these movements together on ${rep.date}`);
  const closest = others.map((w) => ({ w, k: new Set(w.items.map((x) => x[0])) })).map(({ w, k }) => ({ w, s: uniq.filter((x) => k.has(x)).length / new Set([...uniq, ...k]).size }))
    .filter((x) => x.s >= 0.4).sort((x, y) => y.s - x.s).slice(0, 3).map((x) => x.w.id);
  return { ok: !issues.some((x) => x.level === "fix"), minutes: minutes == null ? null : Math.round(minutes), barbell: t.barbell, gymnastics: t.gym, issues, totals, closest };
}

/** Block of an entry that may not be registered yet. */
export function entryBlock(entry) {
  return wodBlock(entry);
}

/**
 * What the coach reads before designing: the rules, blueprints for the wanted type, rep budgets of the movements this
 * owner can do, and what the last weeks lacked.
 * @param {{ profile?: object, type?: string, recent?: string[], loads?: string[] }} o
 */
export function designBrief({ profile = null, type = "", recent = [], loads = [] } = {}) {
  const loc = (profile?.equipment?.locations ?? []).find((l) => l?.id === profile?.equipment?.defaultLocationId);
  const kit = loc?.items?.length ? new Set([...loc.items, ...((profile.equipment.locations ?? []).some((l) => l?.items?.includes?.("outdoor_route")) ? ["outdoor_route"] : [])]) : null;
  const banned = new Set(crossfitPrefs(profile).avoid.flatMap((a) => AVOID_MOVES[a] ?? [a]));
  for (const d of profile?.preferences?.dislikes ?? []) { const ex = findExercise(String(d)); if (ex) banned.add(ex.id); }
  const can = (id) => !banned.has(id) && (!kit || equipmentCheck(getExercise(id), kit).ok);
  const maxes = strictMaxes(profile);
  const prints = BLUEPRINTS.filter((b) => !METCON_TYPES.includes(type) || b.type === type || (type === "sprint" && b.band[0] <= 5));
  return [DESIGN_RULES,
    `# Blueprints\n${prints.map((b) => `- ${b.name} (${b.type}, ${b.band[0]}-${b.band[1]} min): ${b.shape}. ${b.why}. Like: ${b.examples.join(", ")}`).join("\n")}`,
    `# Rep budgets (whole workout, usual per round)\n${Object.entries(REP_BUDGET).filter(([id]) => can(id)).map(([id, b]) => `${id} ${b[0]}-${b[1]} (${b[2]})`).join(" · ")}`,
    Object.keys(maxes).length ? `# Their strict max in one set\n${Object.entries(maxes).map(([id, m]) => `${id} ${m}: sets of ${strictSetSize(m).text}, at most ${strictBudget(m)} in the workout`).join(" · ")}` : "",
    loads.length ? `# Their 1RM estimates\n${loads.join(" · ")}` : "",
    recent.length ? `# Metcons in the last weeks: do something else\n${recent.join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

/** Library entry ⇄ document: items [[id, amount, opts]] become objects, because the db takes no nested arrays. */
export function metconToDoc(m) {
  return { ...m, items: m.items.map(([exerciseId, amount, o]) => ({ ...(o ?? {}), exerciseId, amount })) };
}
export function metconFromDoc(d) {
  if (!d || typeof d !== "object" || !Array.isArray(d.items)) return null;
  return { ...d, items: d.items.filter((x) => x && typeof x === "object").map(({ exerciseId, amount, ...o }) => [exerciseId, amount, o]) };
}
