// Run parts, heart-rate ranges and the "Add to Garmin" guide in the UI (CONTRACT-v3, Agent C). Shared by the Plan
// tab (plan.js), the live workout sheet (workout.js) and History (history.js). Styles: "v3: run parts" in styles.css.

import { h, icon, append, button, replaceChildren, toast, safe, fmtClock, fmtPace } from "./components.js";
import { garminWorkout, garminText } from "../garmin.js";

const PART_KINDS = ["warmup", "run", "strides", "interval", "recovery", "cooldown", "other"];
const PART_LABELS = { warmup: "Warm-up", run: "Run", strides: "Strides", interval: "Intervals", recovery: "Recovery", cooldown: "Cool-down", other: "Other" };
const REP_KINDS = new Set(["strides", "interval"]);

function parseNum(v) {
  if (v === "" || v == null) return null;
  const n = Number(String(v).replace(",", ".").trim());
  return Number.isFinite(n) ? n : null;
}

/** "3.6 km", "0.62 km" (two decimals under 10 km). */
export function fmtPartKm(km) {
  const v = Number(km);
  if (!(v > 0)) return "";
  return `${v < 10 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10} km`;
}

/**
 * A new, empty run part.
 * @param {string} [kind]
 * @returns {{ label: string, kind: string, reps: null, distanceKm: null, durationSec: null, avgHr: null, notes: string }}
 */
export function newRunPart(kind = "run") {
  return { label: PART_LABELS[kind] || "Run", kind, reps: null, distanceKm: null, durationSec: null, avgHr: null, notes: "" };
}

/**
 * Split a one-part run draft into two parts: the current values become the first part ("Run"), then an empty
 * "Strides" part (the common case; the kind can be changed). Mutates `run`.
 * @param {{ distanceKm?: any, durationSec?: any, avgHr?: any, parts?: any[] }} run
 */
export function splitRun(run) {
  run.parts = [
    { ...newRunPart("run"), distanceKm: parseNum(run.distanceKm), durationSec: parseNum(run.durationSec), avgHr: parseNum(run.avgHr) },
    newRunPart("strides"),
  ];
}

/**
 * Totals line for parts: "Total 4.22 km · 26:06 · 6:11/km · avg HR 145".
 * @param {any} core
 * @param {any[]} parts
 * @returns {string}
 */
export function partsTotalText(core, parts) {
  const t = safe(() => core.runPartsTotals(core.normalizeRunParts(parts)), null);
  if (!t || (!t.distanceKm && !t.durationSec)) return "Total: enter a distance or time per part";
  return `Total ${[t.distanceKm ? fmtPartKm(t.distanceKm) : null, t.durationSec ? fmtClock(t.durationSec) : null,
    t.avgPaceSecPerKm ? fmtPace(core, t.avgPaceSecPerKm) : null, t.avgHr ? `avg HR ${t.avgHr}` : null].filter(Boolean).join(" · ")}`;
}

/**
 * The run-parts editor: one card per part (kind, reps for strides / intervals, distance, time mm:ss, avg HR,
 * remove), "+ Add part" and a live totals line. Edits `run.parts` in place. Removing down to one part folds it
 * back into the simple run (its values become the run's distance / time / HR) and calls onStructure.
 * @param {{ idBase: string, run: any, core: any, onChange: () => void, onStructure: (focusId?: string) => void }} opts
 * @returns {HTMLElement}
 */
export function runPartsEditor({ idBase, run, core, onChange, onStructure }) {
  const host = h("div", { class: "rp", role: "group", "aria-label": "Run parts" });
  const totalEl = h("p", { class: "rp-total num", id: `${idBase}-total`, "aria-live": "polite" });
  const updateTotal = () => { totalEl.textContent = partsTotalText(core, run.parts); };
  const changed = () => { updateTotal(); onChange(); };

  const clock = (id, sec, label, onSet) => {
    const s = Number(sec) > 0 ? Math.round(Number(sec)) : null;
    const minEl = h("input", { id: `${id}-min`, class: "input input-num", type: "text", inputmode: "numeric", autocomplete: "off", placeholder: "min", value: s != null ? String(Math.floor(s / 60)) : "", "aria-label": `${label} minutes` });
    const secEl = h("input", { id: `${id}-sec`, class: "input input-num", type: "text", inputmode: "numeric", autocomplete: "off", placeholder: "ss", value: s != null ? String(s % 60).padStart(2, "0") : "", "aria-label": `${label} seconds` });
    const read = () => {
      const m = parseNum(minEl.value), ss = parseNum(secEl.value);
      onSet(m == null && ss == null ? null : Math.max(0, Math.round((m || 0) * 60 + (ss || 0))));
    };
    minEl.addEventListener("input", read);
    secEl.addEventListener("input", read);
    return h("div", { class: "field" },
      h("label", { class: "field-label", for: `${id}-min` }, "Time", h("small", { class: "ws-unit" }, " mm:ss")),
      h("div", { class: "ws-clock" }, minEl, h("span", { class: "ws-colon", "aria-hidden": "true" }, ":"), secEl),
    );
  };
  const numField = (id, label, unit, value, onSet, inputmode = "decimal") => h("div", { class: "field" },
    h("label", { class: "field-label", for: id }, label, unit ? h("small", { class: "ws-unit" }, ` ${unit}`) : null),
    h("input", { id, class: "input input-num", type: "text", inputmode, autocomplete: "off", placeholder: unit || "", value: value ?? "", onInput: (e) => onSet(parseNum(e.target.value)) }),
  );

  function partCard(p, i) {
    const pid = `${idBase}-p${i}`;
    const kindSel = h("select", {
      id: `${pid}-kind`, class: "input select rp-kind", "aria-label": `Part ${i + 1} kind`,
      onChange: (e) => {
        const wasDefault = !p.label || p.label === PART_LABELS[p.kind];
        p.kind = e.target.value;
        if (wasDefault || !p.target) p.label = PART_LABELS[p.kind];
        if (!REP_KINDS.has(p.kind)) p.reps = null;
        onChange();
        fill(`${pid}-kind`);
      },
    }, PART_KINDS.map((k) => h("option", { value: k, selected: p.kind === k }, PART_LABELS[k])));
    const rep = REP_KINDS.has(p.kind);
    return h("div", { class: "rp-part", id: pid },
      h("div", { class: "rp-head" },
        h("span", { class: "rp-num num", "aria-hidden": "true" }, String(i + 1)),
        kindSel,
        p.label && p.label !== PART_LABELS[p.kind] ? h("span", { class: "rp-label" }, p.label) : null,
        button({ id: `${pid}-remove`, icon: "close", kind: "ghost", small: true, ariaLabel: `Remove part ${i + 1}`, onClick: () => remove(i) }),
      ),
      p.target?.text ? h("p", { class: "rp-plan num" }, h("span", { class: "rp-plan-label" }, "Plan "), p.target.text) : null,
      h("div", { class: "ws-grid" },
        numField(`${pid}-km`, "Distance", "km", p.distanceKm, (v) => { p.distanceKm = v; changed(); }),
        clock(`${pid}-time`, p.durationSec, `Part ${i + 1} time`, (v) => { p.durationSec = v; changed(); }),
      ),
      h("div", { class: "ws-grid" },
        rep ? numField(`${pid}-reps`, "Reps", "", p.reps, (v) => { p.reps = v; changed(); }, "numeric") : null,
        numField(`${pid}-hr`, "Avg HR", "bpm", p.avgHr, (v) => { p.avgHr = v; changed(); }, "numeric"),
      ),
    );
  }

  function remove(i) {
    run.parts.splice(i, 1);
    if (run.parts.length <= 1) {
      const only = run.parts[0] || {};
      run.distanceKm = only.distanceKm ?? null;
      run.durationSec = only.durationSec ?? null;
      if (only.avgHr != null) run.avgHr = only.avgHr;
      run.parts = [];
      onChange();
      onStructure(`${idBase}-split`);
      return;
    }
    onChange();
    fill(`${idBase}-p${Math.min(i, run.parts.length - 1)}-kind`);
  }

  function fill(focusId) {
    replaceChildren(host,
      run.parts.map(partCard),
      button({ id: `${idBase}-add`, label: "Add part", icon: "plus", kind: "quiet", small: true, onClick: () => { run.parts.push(newRunPart("run")); onChange(); fill(`${idBase}-p${run.parts.length - 1}-kind`); } }),
      totalEl,
    );
    updateTotal();
    if (focusId) requestAnimationFrame(() => host.querySelector(`#${CSS.escape(focusId)}`)?.focus());
  }
  fill();
  return host;
}

/**
 * Parts of a logged run as a small table (History detail).
 * @param {any} core
 * @param {any[]} parts
 * @returns {HTMLElement|null}
 */
export function runPartsTable(core, parts) {
  if (!Array.isArray(parts) || parts.length < 2) return null;
  return h("div", { class: "table-scroll" },
    h("table", { class: "sets-table rp-table" },
      h("thead", {}, h("tr", {}, ["Part", "Distance", "Time", "Pace", "HR"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", {}, parts.map((p) => {
        const pace = p.avgPaceSecPerKm || safe(() => core.paceSecPerKm(p.distanceKm, p.durationSec), null);
        return h("tr", {},
          h("td", {}, `${p.reps ? `${p.reps} × ` : ""}${p.label || PART_LABELS[p.kind] || "Part"}`),
          h("td", { class: "num" }, fmtPartKm(p.distanceKm) || "–"),
          h("td", { class: "num" }, p.durationSec ? fmtClock(p.durationSec) : "–"),
          h("td", { class: "num" }, pace ? fmtPace(core, pace) : "–"),
          h("td", { class: "num" }, p.avgHr ? String(p.avgHr) : "–"),
        );
      })),
    ));
}

/**
 * "Add your max HR in Settings to see bpm" with a Settings button (shown when a plan uses HR zones but the
 * profile has no max HR / LTHR).
 * @param {any} ctx
 * @param {string} id
 * @returns {HTMLElement}
 */
export function hrHint(ctx, id) {
  return h("p", { class: "rp-hr-hint" },
    "Add your max HR in Settings to see bpm. ",
    ctx.openSettings ? h("button", { type: "button", class: "link-btn", id, onClick: () => ctx.openSettings() }, "Open Settings") : null,
  );
}

/**
 * Collapsed "Add to Garmin" section for a run (or hybrid) workout: what to enter in the Garmin Connect app, step
 * by step (garmin.js), plus a Copy button.
 * @param {any} ctx
 * @param {any} workout plan Workout
 * @param {string} idBase
 * @param {{ open?: boolean, onToggle?: (open: boolean) => void }} [opts] keep the open state across re-renders
 * @returns {HTMLElement|null} null when the workout has no run block
 */
export function garminSection(ctx, workout, idBase, { open = false, onToggle = null } = {}) {
  const g = safe(() => garminWorkout(workout, { profile: ctx.data?.profile }), null);
  if (!g || !g.steps.length) return null;
  const list = h("ol", { class: "gm-steps num" });
  let k = -1;
  for (const s of g.steps) {
    k += 1;
    if (s.kind === "repeat") {
      list.appendChild(h("li", { class: "gm-step gm-repeat" },
        h("span", { class: "gm-type" }, `Repeat ${s.times} times`),
        h("ol", { class: "gm-sub" }, s.steps.map((x) => h("li", { class: "gm-step" }, stepBody(x)))),
      ));
    } else list.appendChild(h("li", { class: "gm-step" }, stepBody(s)));
  }
  const copy = button({
    id: `${idBase}-garmin-copy`, label: "Copy steps", icon: "copy", kind: "ghost", small: true,
    onClick: async () => {
      try {
        await navigator.clipboard.writeText(garminText(g));
        toast({ text: "Garmin steps copied" });
      } catch {
        toast({ text: "Copy isn't available here. Read the steps from the list." });
      }
    },
  });
  const el = h("details", { class: "gm", id: `${idBase}-garmin`, open });
  if (onToggle) el.addEventListener("toggle", () => onToggle(el.open));
  return append(el, [
    h("summary", { class: "gm-summary" }, h("span", {}, "Add to Garmin"), h("span", { class: "gm-sub-label" }, "what to enter on the watch"), icon("chevron", { size: 18 })),
    h("div", { class: "gm-body" },
      h("p", { class: "gm-path" }, "In the Garmin Connect app: ", h("strong", {}, g.path.join(" → "))),
      h("p", { class: "gm-name" }, "Name it ", h("strong", {}, g.name), ", then add these steps:"),
      g.skipped ? h("p", { class: "gm-note" }, "Only the run goes on the watch; do the rest from this app.") : null,
      list,
      h("p", { class: "gm-finish" }, g.finish),
      copy,
    ),
  ]);
}

function stepBody(s) {
  return [
    h("span", { class: "gm-type" }, s.type),
    h("span", { class: "gm-dur" }, s.duration.text),
    h("span", { class: "gm-target" }, s.target.text),
    s.note ? h("span", { class: "gm-note-inline" }, s.note) : null,
  ];
}
