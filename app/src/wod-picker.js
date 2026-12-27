// Picks the CrossFit workouts the plan writer and the chat coach may choose from (CONTRACT-v6): real workouts from
// wod-library.js, filtered by the location's kit, the owner's skills and dislikes, not repeated, and balanced over
// type, length and movement, with the owner's loads filled in. Pure; deterministic for the same input.

import { getExercise, equipmentCheck, findExercise } from "./catalog.js";
import { fillWorkoutCondLoads, kgText, condItemCount } from "./metcon.js";
import { allWods, wodBlock, getWod, schemeTotal, strictBudget, strictMaxes, withStrictMax, metconMinutes, metconTraits, metconIssues, isLibraryBlock, crossfitPrefs, isRegularCrossfitter, AVOID_MOVES, condAmountText } from "./wods.js";

const DAY = 86400000;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const num = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
/** Small stable hash → 0-1, so the short list changes week to week but not between two calls. */
function rand(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Strict skills whose volume needs some history first. */
const GYM_SKILL = new Set(["handstand_push_up", "wall_walk", "pistol_squat", "chest_to_bar_pull_up", "toes_to_bar", "l_sit", "dip"]);

/** Metcons already done or planned: [{ date, wod, moves:Set, erg, type }], newest first. */
function historyOf(sessions, plans, today) {
  const out = [];
  const add = (date, wod, items, name) => {
    const w = getWod(wod) ?? (name ? getWod(name) : null);
    const moves = new Set((items ?? []).map((it) => it?.exerciseId).filter(Boolean));
    if (!w && !moves.size) return;
    const t = metconTraits({ items: items ?? [] });
    out.push({ date, wod: w?.id ?? null, moves, erg: t.erg, type: w?.type ?? null });
  };
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!s?.date || s.status === "missed" || (today && s.date > today)) continue;
    for (const c of s.conditioning ?? []) if (isObj(c)) add(s.date, c.wod, c.items, c.name);
  }
  for (const p of Array.isArray(plans) ? plans : []) {
    for (const w of p?.workouts ?? []) for (const b of w?.blocks ?? []) if (b?.kind === "conditioning") add(p.weekStart ?? today, b.wod, b.items, b.name);
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

/**
 * The short list of workouts for this owner, best first and balanced.
 * @param {{ profile?: object, sessions?: object[], plans?: object[], today?: string, locationId?: string|null, limit?: number,
 *   light?: boolean, seed?: string, filter?: { maxMinutes?: number, minMinutes?: number, type?: string, erg?: boolean,
 *   run?: boolean, include?: string[], exclude?: string[], barbell?: boolean } }} opts
 *   light: a deload / return week (no heavy bars, ≤ 12 min, RPE 7)
 * @returns {Array<{ id: string, name: string, type: string, minutes: number, block: object, partA: string[] }>}
 */
export function pickWods({ profile = null, sessions = [], plans = [], today = "", locationId = null, limit = 8, light = false, seed = "", filter = {} } = {}) {
  const eqp = profile?.equipment;
  const locs = Array.isArray(eqp?.locations) ? eqp.locations : [];
  const loc = locs.find((l) => l?.id === (locationId || eqp?.defaultLocationId)) ?? locs[0] ?? null;
  const items = new Set(Array.isArray(loc?.items) ? loc.items : []);
  const outdoors = locs.some((l) => (l?.items ?? []).some((x) => x === "outdoor_route" || x === "track"));
  if (outdoors) items.add("outdoor_route");
  const prefs = crossfitPrefs(profile);
  const banned = new Set(prefs.avoid.flatMap((a) => AVOID_MOVES[a] ?? [a]));
  for (const d of profile?.preferences?.dislikes ?? []) { const ex = findExercise(String(d)); if (ex) banned.add(ex.id); }
  const idsOf = (list) => (Array.isArray(list) ? list : []).map((x) => getExercise(x)?.id ?? findExercise(String(x))?.id ?? String(x));
  const inc = idsOf(filter.include), exc = new Set(idsOf(filter.exclude));
  const hist = historyOf(sessions, plans, today);
  const recentTypes = hist.slice(0, 8).map((h) => h.type);
  const known = new Set((Array.isArray(sessions) ? sessions : []).flatMap((s) => [...(s?.strength ?? []), ...(s?.conditioning ?? []).flatMap((c) => c?.items ?? [])].map((x) => x?.exerciseId)).filter(Boolean));
  const maxes = strictMaxes(profile, sessions); // strict skills with a known max: sets and time follow it
  for (const id of Object.keys(maxes)) known.add(id);
  const scored = [];
  for (const w of allWods()) {
    const ids = w.items.map((x) => x[0]);
    if (ids.some((id) => banned.has(id) || exc.has(id))) continue;
    if (loc && items.size && ids.some((id) => { const ex = getExercise(id); return !ex || !equipmentCheck(ex, items).ok; })) continue;
    if (inc.length && !inc.every((id) => ids.includes(id))) continue;
    if (filter.type && w.type !== filter.type) continue;
    const block = withStrictMax(wodBlock(w.id, { light }), maxes);
    const minutes = Math.round(metconMinutes(block) ?? 12);
    const t = metconTraits(block);
    if (filter.maxMinutes && minutes > filter.maxMinutes) continue;
    if (filter.minMinutes && minutes < filter.minMinutes) continue;
    if (filter.erg === false && t.erg || filter.erg === true && !t.erg) continue;
    if (filter.run === false && ids.includes("run")) continue;
    if (filter.barbell === true && !t.barbell || filter.barbell === false && t.barbell) continue;
    if (light && (w.type === "power" || minutes > 14 || block.items.some((it) => it.tier === "heavy"))) continue;
    const over = Object.entries(maxes).some(([id, max]) => {
      const rounds = block.minutes ? 1 : num(block.rounds) || 1;
      return block.items.some((it) => it.exerciseId === id && (schemeTotal(it.scheme) ?? (num(it.reps) || 0) * rounds) > strictBudget(max));
    });
    if (over && !inc.length) continue;
    let score = rand(`${seed}|${w.id}`) * 3;
    for (const h of hist) {
      const ago = today && h.date ? Math.max(0, daysBetween(h.date, today)) : 0;
      if (h.wod === w.id) score -= ago < 56 ? 100 : 0; // a retest comes after 8 weeks (a benchmark then earns a bonus)
      else if (ago <= 21) score -= [...h.moves].filter((m) => ids.includes(m)).length * (ago <= 10 ? 1.2 : 0.6);
      if (h.wod === w.id && ago >= 56 && ago <= 120) score += 1.5;
    }
    score -= recentTypes.filter((x) => x === w.type).length * 0.4;
    if (known.size) score -= w.items.filter(([id]) => GYM_SKILL.has(id) && !known.has(id)).length * 1.5; // never logged: rarely first
    if (w.custom && !hist.some((h) => h.wod === w.id)) score += 2; // the coach's own, made for this owner: let it be tried
    if (filter.own === true && !w.custom) continue;
    if (minutes < 6) score -= 2.2; // very short pieces now and then, not every week
    if (t.erg) score -= 0.6;
    scored.push({ w, block, minutes, t, score });
  }
  scored.sort((a, b) => b.score - a.score || (a.w.id < b.w.id ? -1 : 1));
  // balance: spread types, at most 1 in 4 with an erg, one very short, and no lead movement three times
  const out = [];
  const count = (f) => out.filter(f).length;
  const capOf = (type) => (filter.type ? limit : type === "power" || type === "classic" ? Math.max(2, Math.ceil(limit * 0.38)) : Math.max(1, Math.floor(limit / 4)));
  // two power metcons first (31 % of CrossFit.com's metcons are heavy), then the rest by score
  if (!filter.type) out.push(...scored.filter((c) => c.w.type === "power" && c.score > -50 && c.minutes >= 6).slice(0, limit >= 6 ? 2 : 1));
  // and a real choice for the short day: at least three of 10 minutes or less (the rules want one ≤ 10 and one 11-20)
  if (!filter.type && limit >= 6 && !(filter.minMinutes > 0)) for (const c of scored) {
    if (count((x) => x.minutes <= 10) >= 3) break;
    if (c.minutes <= 10 && c.score > -50 && !out.includes(c) && count((x) => x.w.type === c.w.type) < 2) out.push(c);
  }
  for (const strict of [true, false]) {
    for (const c of scored) {
      if (out.length >= limit) break;
      if (out.includes(c) || c.score < -50) continue;
      if (strict) {
        if (!(filter.maxMinutes <= 12) && c.minutes <= 10 && count((x) => x.minutes <= 10) >= Math.ceil(limit / 2)) continue; // at least half longer than 10 min
        if (count((x) => x.w.type === c.w.type) >= capOf(c.w.type)) continue;
        if (filter.erg !== true && c.t.erg && count((x) => x.t.erg) >= Math.max(1, Math.floor(limit / 4))) continue;
        if (c.minutes < 6 && count((x) => x.minutes < 6) >= 1) continue;
        if (c.w.items.some((x) => count((y) => y.w.items.some((z) => z[0] === x[0])) >= 3)) continue;
      }
      out.push(c);
    }
  }
  const ctx = { profile, sessions, today };
  return out.sort((a, b) => b.score - a.score).map((c) => {
    const filled = fillWorkoutCondLoads({ title: "", locationId: loc?.id ?? null, blocks: [c.block] }, ctx, { force: true }).blocks[0];
    return { id: c.w.id, name: c.w.name, type: c.w.type, minutes: c.minutes, block: filled, partA: [...c.w.a] };
  });
}

/** "5 rounds for time", "AMRAP 14", "EMOM 12", "5 × 2:00 on / 1:00 off". */
function shapeText(b) {
  const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  if (b.format === "AMRAP" || b.format === "EMOM") return `${b.format} ${b.minutes}`;
  if (b.format === "RFT") return `${b.rounds} rounds for time`;
  if (b.workSec) return `${b.rounds} × ${clock(b.workSec)} on${b.restSec ? ` / ${clock(b.restSec)} off` : ""}`;
  if (b.format === "INTERVALS" && b.rounds && b.minutes) return `every ${b.minutes / b.rounds} min × ${b.rounds}`;
  return b.format === "INTERVALS" ? "intervals" : "for time";
}

/** One prompt line per candidate: "- dt | DT | power, ~12 min | 5 rounds for time: 12 deadlift 55 kg, … | goal 11-14 min | Part A: …". */
export function wodLine(c) {
  const items = c.block.items.map((it) => {
    return `${condAmountText(it)} ${it.exerciseId}${it.loadKg ? ` ${kgText(it.loadKg, condItemCount(it), true)}` : ""}`.trim();
  }).join(", ");
  return `- ${c.id} | ${c.name} | ${c.type}, ~${c.minutes} min | ${shapeText(c.block)}: ${items}${c.block.goal ? ` | goal ${c.block.goal}` : ""} | A: ${c.partA.join(", ")}`;
}

/** The owner asked for something easy: their metcon stays as the model wrote it. */
const EASY_ASK = /\b(eas(y|ier)|light(er)?|recover\w*|gentle|rest|short(er)?|no barbell|simple|tired|sore|pain|hurts?|injur\w*|sick|deload)\b/i;
/** The lift(s) of Part A: exercise ids of the strength blocks before the metcon. */
const partAIds = (w, at) => w.blocks.slice(0, at).filter((b) => b?.kind === "strength").flatMap((b) => (b.items ?? []).map((it) => it?.exerciseId)).filter(Boolean);

/**
 * The safety net after the model wrote a plan (CONTRACT-v6): on CrossFit days, a metcon that isn't from the list
 * (nothing else was asked for), repeats within the week or fails metconIssues is replaced by the best listed workout
 * that suits its Part A. No model call. Light weeks and newcomers are left alone.
 * @param {object} plan normalized plan
 * @param {Array} candidates pickWods result
 * @param {{ profile?: object, instruction?: string, light?: boolean }} ctx
 * @returns {{ plan: object, replaced: string[] }} replaced: workout ids
 */
export function strengthenMetcons(plan, candidates, { profile = null, instruction = "", light = false } = {}) {
  const replaced = [];
  if (light || !isRegularCrossfitter(profile) || !Array.isArray(candidates) || !candidates.length || EASY_ASK.test(instruction)) return { plan, replaced };
  const asked = String(instruction).trim() !== "";
  const { avoid } = crossfitPrefs(profile);
  const used = new Set();
  const inPlan = new Set((plan.workouts ?? []).flatMap((w) => (w?.blocks ?? []).map((b) => b?.wod)).filter(Boolean));
  const workouts = (plan.workouts ?? []).map((w) => {
    if (w?.type !== "conditioning" || !Array.isArray(w.blocks)) return w;
    const at = w.blocks.findIndex((b) => b?.kind === "conditioning");
    if (at < 0) return w;
    const b = w.blocks[at];
    const ok = (isLibraryBlock(b) || asked) && !metconIssues(b, { avoid }).length && !(b.wod && used.has(b.wod));
    if (ok) { if (b.wod) used.add(b.wod); return w; }
    const lifts = partAIds(w, at);
    const free = candidates.filter((c) => !used.has(c.id) && !inPlan.has(c.id) && !metconIssues(c.block, { avoid }).length && !c.block.items.some((it) => lifts.includes(it.exerciseId)));
    const pick = free.find((c) => lifts.length && lifts.every((x) => c.partA.includes(x))) ?? free.find((c) => lifts.some((x) => c.partA.includes(x))) ?? free[0];
    if (!pick) return w;
    used.add(pick.id);
    replaced.push(w.id);
    const blocks = [...w.blocks];
    blocks[at] = pick.block;
    return { ...w, ...metconTitle(lifts, pick.block), blocks };
  });
  return { plan: replaced.length ? { ...plan, workouts } : plan, replaced };
}

/** Title and intent of a CrossFit workout from its Part A lift and metcon: "CrossFit: Overhead press + DT". */
export function metconTitle(lifts, block) {
  const a = lifts.map((id) => getExercise(id)?.name).filter(Boolean)[0];
  return { title: `CrossFit: ${a ? `${a} + ` : ""}${block.name}`.slice(0, 60), intent: String(block.notes || "").slice(0, 70) };
}
