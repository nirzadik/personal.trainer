// Source of the crossfit-metcon-builder skill's script (.claude/skills/crossfit-metcon-builder/scripts/metcon.mjs).
// It uses the app's own library, time model and checks; build it with:  npm run build:skill
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { allWods, condAmountText, condYouAmount, crossfitPrefs, getWod, isBarbellMove, metconMinutes, RX_ATHLETE, setCustomWods, standardBar, withOwnerVersion, wodBlock } from "../src/wods.js";
import { checkMetcon, designBrief, designToWod, metconFromDoc, metconToDoc } from "../src/metcon-design.js";
import { EQUIPMENT, getExercise, searchExercises } from "../src/catalog.js";

const HELP = `metcon.mjs: design, check and log CrossFit metcons (Node 18+, no installs)

  Metcons are Rx workouts, as CrossFit.com posts them; the athlete's own version is printed beside Rx.

  brief [--type power]            rules, blueprints, Rx rep budgets
  list [--type power] [--own]     the library: CrossFit.com workouts + your own
  show <id> [--doc]               one workout in full (--doc: as a document for the app's database)
  movement <text>                 find an exercise id
  equipment                       the ids a kit profile may use
  check <design.json | ->         estimate the time, judge the design; saves nothing
  save <design.json | ->          check, then log it in the library (refused while anything must be fixed)
  remove <id>                     delete one of your own

Options: --home <folder> (default $FITNESS_HOME or ~/fitness-coach; library = <folder>/metcons.json)
         --profile <file.json>    kit, dislikes and moves to avoid: {"items":["barbell","pullup_bar",…],"dislikes":[…],"avoid":["kipping","double_under"]}
                                  (default <folder>/metcon-profile.json when it exists)
         --lifts "power_clean=80,deadlift=140"   1RMs in kg: print the athlete's own load beside Rx
         --max "handstand_push_up=5,pull_up=12"  strict reps in one set: print their own reps beside Rx`;

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args.splice(i, 2)[1] ?? ""; };
const flag = (name) => { const i = args.indexOf(`--${name}`); if (i < 0) return false; args.splice(i, 1); return true; };
const fail = (msg) => { console.error(msg); process.exit(1); };
const readJson = (file) => { try { return JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8")); } catch (e) { return fail(`Can't read ${file}: ${e.message}`); } };

const home = resolve((opt("home") ?? process.env.FITNESS_HOME ?? join(homedir(), "fitness-coach")).replace(/^~(?=\/|$)/, homedir()));
const libraryFile = join(home, "metcons.json");
const profileFile = opt("profile") ?? (existsSync(join(home, "metcon-profile.json")) ? join(home, "metcon-profile.json") : null);
const type = opt("type") ?? "";
const lifts = Object.fromEntries(String(opt("lifts") ?? "").split(",").map((x) => x.split("=")).filter((x) => x[0] && Number(x[1]) > 0).map(([k, v]) => [k.trim(), Number(v)]));
const maxes = Object.fromEntries(String(opt("max") ?? "").split(",").map((x) => x.split("=")).filter((x) => x[0] && Number(x[1]) > 0).map(([k, v]) => [k.trim(), Number(v)]));
const own = flag("own"), asDoc = flag("doc");
const [cmd, target] = args;

const kit = profileFile ? readJson(profileFile) : null;
const strange = (kit?.items ?? []).filter((x) => !EQUIPMENT[x]);
if (strange.length) fail(`Unknown equipment in ${profileFile}: ${strange.join(", ")}. Run: metcon.mjs equipment`);
const profile = kit ? {
  equipment: { defaultLocationId: "kit", locations: Array.isArray(kit.items) && kit.items.length ? [{ id: "kit", name: "their kit", items: kit.items }] : [] },
  preferences: { dislikes: kit.dislikes ?? [], crossfit: { avoid: kit.avoid ?? [] } },
} : null;
const saved = existsSync(libraryFile) ? readJson(libraryFile) : [];
if (!Array.isArray(saved)) fail(`${libraryFile} should hold a list of metcons`);
setCustomWods(saved.map(metconFromDoc).filter(Boolean));

const shape = (w) => (w.work ? `${w.rounds} × ${w.work} s on${w.rest ? ` / ${w.rest} s off` : ""}` : w.fmt === "INTERVALS" && w.min ? `every ${w.min / w.rounds} min × ${w.rounds}`
  : w.min ? `${w.fmt} ${w.min} min` : w.rounds ? `${w.rounds} rounds for time` : "for time");
const kg = (x) => Math.round(x / 2.5) * 2.5;
function render(w) {
  const block = withOwnerVersion(wodBlock(w), { maxes, avoid: kit ? crossfitPrefs(profile).avoid : null, entry: w });
  const rxMin = Math.round(metconMinutes(block, w, { rx: true }) ?? 0), youMin = Math.round(metconMinutes(block, w) ?? 0);
  const minutes = rxMin ? `~${rxMin} min${youMin && youMin !== rxMin ? ` at Rx, ~${youMin} for you` : ""}` : "";
  return [
    `${w.name} (${w.id}) · ${shape(w)} · ${w.type}${minutes ? ` · ${minutes}` : ""}`,
    ...w.items.map(([id, , o = {}], i) => {
      const pct = o.pct ?? (w.bar && isBarbellMove(id) ? w.bar[1] : null), of = o.of ?? w.bar?.[0];
      const it = block.items[i];
      const bar = pct ? o.rx ?? (o.pct ? null : w.bar?.[2]) ?? (w.bar?.[3] ? null : standardBar(pct * RX_ATHLETE[of])) : o.rx ?? null;
      const rx = bar ? `Rx ${bar} kg` : pct && w.bar?.[3] ? `Rx ${w.bar[3]}` : "";
      const mine = pct && lifts[of] ? `${Math.max(20, Math.min(kg(lifts[of] * pct), bar ?? Infinity))} kg` : pct ? `${Math.round(pct * 100)}% of ${of.replaceAll("_", " ")} 1RM, at most Rx` : "";
      const you = [condYouAmount(it), mine, it.youNote].filter(Boolean).join(", ");
      return `  ${condAmountText(it)} ${it.name}${rx ? ` @ ${rx}` : ""}${o.note ? ` · ${o.note}` : ""}${you ? `   [you: ${you}]` : ""}`;
    }),
    `  Goal (your version): ${block.goal || "beat your score next time"}`, `  Feel: ${w.stim}`, `  Scale: ${block.scaling}`,
    w.a?.length ? `  Part A before it: ${w.a.join(", ")}` : "", w.why ? `  Why: ${w.why}` : "", w.basedOn ? `  Grew from: ${w.basedOn}` : "",
  ].filter(Boolean).join("\n");
}
function judge(file) {
  const design = readJson(file ?? "-");
  const { entry, problems } = designToWod(design, { now: new Date().toISOString() });
  if (!entry) { console.log(problems.map((p) => `FIX   ${p}`).join("\n")); process.exit(2); }
  const r = checkMetcon(entry, { profile });
  console.log(render(entry));
  console.log(`\n${r.issues.map((x) => `${x.level === "fix" ? "FIX  " : "note "} ${x.text}`).join("\n") || "No remarks."}`);
  if (r.closest.length) console.log(`Closest in the library: ${r.closest.join(", ")}`);
  return { entry, ok: r.ok };
}
const write = (list) => { mkdirSync(dirname(libraryFile), { recursive: true }); writeFileSync(libraryFile, `${JSON.stringify(list, null, 2)}\n`); };

if (cmd === "brief") {
  console.log(designBrief({ profile, type }));
} else if (cmd === "list") {
  for (const w of allWods()) if ((!type || w.type === type) && (!own || w.custom)) console.log(`${w.id} · ${w.name} · ${shape(w)} · ${w.type} · ${w.items.map(([id, a]) => `${a} ${id}`).join(", ")}`);
} else if (cmd === "show") {
  const w = getWod(target);
  if (!w) fail(`No metcon "${target}"`);
  console.log(asDoc ? JSON.stringify(metconToDoc(w)) : render(w));
} else if (cmd === "movement") {
  const hits = searchExercises([target, ...args.slice(2)].join(" ")).slice(0, 8);
  console.log(hits.map((e) => `${e.id} · ${e.name}`).join("\n") || "Nothing found");
} else if (cmd === "equipment") {
  console.log(Object.keys(EQUIPMENT).join(" "));
} else if (cmd === "check") {
  process.exit(judge(target).ok ? 0 : 2);
} else if (cmd === "save") {
  const { entry, ok } = judge(target);
  if (!ok) { console.log("\nNot saved: fix the FIX lines first."); process.exit(2); }
  const base = entry.id;
  for (let n = 2; saved.some((x) => x.id === entry.id); n++) entry.id = `${base}_${n}`;
  write([...saved, metconToDoc(entry)]);
  console.log(`\nLogged as ${entry.id} in ${libraryFile}`);
} else if (cmd === "remove") {
  if (!saved.some((x) => x.id === target)) fail(`No own metcon "${target}"`);
  write(saved.filter((x) => x.id !== target));
  console.log(`Removed ${target}`);
} else {
  console.log(HELP);
  if (cmd && cmd !== "help" && cmd !== "--help") process.exit(1);
}
