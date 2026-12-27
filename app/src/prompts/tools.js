// Chat tool definitions as Claude sees them: name, description, JSON Schema (owner: Agent B).
// The `execute` implementations live in brain.js; this file is static data so it stays reviewable.

import { METCON_FORMATS, METCON_TYPES } from "../metcon-design.js";

const NUM = { type: "number" };
const STR = { type: "string" };
const BOOL = { type: "boolean" };
const DATE = { type: "string", description: "YYYY-MM-DD" };
const SESSION_TYPES = ["strength", "run", "conditioning", "hybrid", "mobility", "other"];
const RUN_TYPES = ["easy", "long", "tempo", "threshold", "intervals", "hills", "fartlek", "recovery", "strides", "race"];
const COND_FORMATS = ["AMRAP", "EMOM", "FOR_TIME", "RFT", "INTERVALS", "TABATA", "CHIPPER"];
const MISSED_REASONS = ["travel", "time", "sick", "pain", "motivation", "other"];
const FEEDBACK = ["easy", "fine", "hard"];
const HRV_STATUSES = ["balanced", "unbalanced", "low", "poor"];
const strEnum = (values, description) => ({ type: "string", enum: values, ...(description ? { description } : {}) });

// Every inputSchema below sticks to a conservative JSON Schema subset that any tool API accepts:
// single `type` strings, `properties`, `required`, `items`, `enum` (strings, with type "string") and `description`.
// No type arrays, no null types (optional fields are simply omitted), no oneOf/anyOf/allOf/$ref, no
// additionalProperties, and no property NAMED like a schema keyword (type, title, format, description, id, …):
// naive schema walkers read those as keywords. checkToolSchema() enforces this; tests and the mock run it.

/** Value lists brain.js validates against (some are given to Claude as descriptions to keep schemas small). */
export const TOOL_ENUMS = Object.freeze({ SESSION_TYPES, RUN_TYPES, COND_FORMATS, MISSED_REASONS, FEEDBACK, HRV_STATUSES });

/** Kinds accepted by add_coach_note (CoachMemory.notes[].kind). */
export const NOTE_KINDS = ["insight", "decision", "injury", "preference", "goal"];

/** Schema keywords this app may use. */
export const SCHEMA_KEYWORDS = Object.freeze(["type", "properties", "required", "items", "enum", "description"]);
/** Allowed values of `type`. */
export const SCHEMA_TYPES = Object.freeze(["object", "array", "string", "number", "integer", "boolean"]);
/** Property names that must not be used because they are JSON Schema keywords (any draft). */
export const RESERVED_PROPERTY_NAMES = Object.freeze([
  "type", "title", "description", "format", "items", "properties", "required", "enum", "const", "default", "examples",
  "pattern", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minLength", "maxLength",
  "minItems", "maxItems", "uniqueItems", "contains", "minProperties", "maxProperties", "additionalProperties",
  "patternProperties", "propertyNames", "dependencies", "dependentRequired", "dependentSchemas", "oneOf", "anyOf",
  "allOf", "not", "if", "then", "else", "id", "definitions", "nullable", "readOnly", "writeOnly", "deprecated",
  "contentMediaType", "contentEncoding", "discriminator", "example",
]);
/** Size caps (bytes, UTF-8): sample.d.ts says ≤ 4 KB per schema and ≤ 1 KB per tool description. */
export const SCHEMA_LIMITS = Object.freeze({ schemaBytes: 4096, descriptionBytes: 1024, propertyDescriptionBytes: 300, maxDepth: 8 });

const PROPERTY_NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const utf8 = (s) => (typeof TextEncoder !== "undefined" ? new TextEncoder().encode(String(s)).length : String(s).length);

/**
 * Check one tool inputSchema against the conservative subset above.
 * Size is measured on the JSON pretty-printed with 2 spaces, so it stays under 4 KB however the platform counts.
 * @param {unknown} schema
 * @returns {string[]} problems (empty = OK)
 */
export function checkToolSchema(schema) {
  const problems = [];
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!isObj(schema)) return ["inputSchema must be an object"];
  if (schema.type !== "object") problems.push("root type must be \"object\"");
  let size = Infinity;
  try { size = utf8(JSON.stringify(schema, null, 2)); } catch { problems.push("schema is not JSON-serializable"); }
  if (size > SCHEMA_LIMITS.schemaBytes) problems.push(`schema is ${size} bytes pretty-printed (max ${SCHEMA_LIMITS.schemaBytes})`);
  const walk = (node, path, depth) => {
    if (!isObj(node)) { problems.push(`${path} must be a schema object`); return; }
    if (depth > SCHEMA_LIMITS.maxDepth) { problems.push(`${path} is nested too deeply`); return; }
    for (const k of Object.keys(node)) if (!SCHEMA_KEYWORDS.includes(k)) problems.push(`${path} uses unsupported keyword "${k}"`);
    if (typeof node.type !== "string") problems.push(`${path}.type must be one string`);
    else if (!SCHEMA_TYPES.includes(node.type)) problems.push(`${path}.type "${node.type}" is not allowed`);
    if ("description" in node && (typeof node.description !== "string" || !node.description.trim() ||
        utf8(node.description) > (depth === 0 ? SCHEMA_LIMITS.descriptionBytes : SCHEMA_LIMITS.propertyDescriptionBytes))) {
      problems.push(`${path}.description must be a short non-empty string`);
    }
    if ("enum" in node) {
      if (node.type !== "string") problems.push(`${path}.enum needs type "string"`);
      if (!Array.isArray(node.enum) || !node.enum.length || node.enum.some((v) => typeof v !== "string" || !v) || new Set(node.enum).size !== node.enum.length) {
        problems.push(`${path}.enum must be a non-empty list of unique strings`);
      }
    }
    if (node.type === "object") {
      if ("items" in node) problems.push(`${path}: items on an object`);
      if ("properties" in node && !isObj(node.properties)) problems.push(`${path}.properties must be an object`);
      const props = isObj(node.properties) ? node.properties : {};
      for (const [name, sub] of Object.entries(props)) {
        if (!PROPERTY_NAME_RE.test(name)) problems.push(`${path}: property name "${name}" is not a plain identifier`);
        if (RESERVED_PROPERTY_NAMES.includes(name)) problems.push(`${path}: property name "${name}" is a schema keyword`);
        walk(sub, `${path}.${name}`, depth + 1);
      }
      if ("required" in node) {
        if (!Array.isArray(node.required) || node.required.some((r) => typeof r !== "string" || !(r in props)) || new Set(node.required).size !== node.required.length) {
          problems.push(`${path}.required must list unique declared properties`);
        }
      }
    } else {
      if ("properties" in node || "required" in node) problems.push(`${path}: properties/required on a non-object`);
      if (node.type === "array") {
        if (!("items" in node)) problems.push(`${path}: array without items`);
        else walk(node.items, `${path}[]`, depth + 1);
      } else if ("items" in node) problems.push(`${path}: items on a non-array`);
    }
  };
  walk(schema, "inputSchema", 0);
  // Claude's API counts raw JSON nesting (every object/array, root = 1), not schema levels:
  // properties -> x -> items -> properties -> y adds five. Mirror that so a too-deep schema
  // fails here instead of refusing every chat request with "inputSchema nests deeper than 8".
  const jsonDepth = (v) => (v !== null && typeof v === "object" ? 1 + Math.max(0, ...Object.values(v).map(jsonDepth)) : 0);
  const nesting = jsonDepth(schema);
  if (nesting > SCHEMA_LIMITS.maxDepth) problems.push(`inputSchema nests ${nesting} levels deep (max ${SCHEMA_LIMITS.maxDepth})`);
  return problems;
}

/**
 * Check a whole tool definition as sample.d.ts describes it (name, description, inputSchema).
 * @param {{ name?: unknown, description?: unknown, inputSchema?: unknown }} tool
 * @returns {string[]} problems (empty = OK)
 */
export function checkToolSpec(tool) {
  const problems = [];
  if (typeof tool?.name !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(tool.name)) problems.push("name must be 1-128 of A-Z a-z 0-9 _ -");
  if (typeof tool?.description !== "string" || !tool.description.trim() || utf8(tool.description) > SCHEMA_LIMITS.descriptionBytes) {
    problems.push("description must be 1 B-1 KB");
  }
  if (tool?.inputSchema !== undefined) problems.push(...checkToolSchema(tool.inputSchema));
  return problems;
}

/**
 * Tool specs keyed by name. `startLabel` is the UI label while the tool runs.
 * Descriptions are all Claude knows about a tool, so they say what it does, what it returns and when to use it.
 * Field names avoid schema keywords (sessionType, workoutTitle, metconFormat, summary, sessionId); brain.js maps
 * them back to the stored Session shape and also accepts the plain names.
 * @type {Record<string, { name: string, description: string, inputSchema: object, startLabel: string }>}
 */
export const TOOL_SPECS = {
  log_session: {
    name: "log_session",
    startLabel: "Logging workout…",
    description:
      "Save a workout the owner reports (or a missed day with status \"missed\"). Expand set notation: \"100x5,5,4\" = 3 sets; \"3x8 @60\" = 3 sets of 8 at 60 kg. " +
      "Use exerciseId when known, else name (the app maps names); per set omit loadKg for bodyweight (loadKg = one DB/KB; implement e.g. dumbbell_pair|dumbbell_single), rir only if they gave one (else the plan's aim is assumed), warmup true for a warm-up set; conditioning summary = what the workout was, movements = each loaded movement with the kg used. Set workoutId to the planned id, or \"next\" when they did the up-next workout; omit for unplanned sessions. status \"missed\" WITH a workoutId skips that workout (Up next moves on); for a missed day they will still do, omit workoutId. " +
      "Omit any number the owner did not give. feedback = how an exercise or metcon felt overall (easy/fine/hard), only when the owner said so. " +
      "The app computes pace, PRs and the rotation. Returns {id, prs, nextTargets, upNext}. A duplicate of an already logged session is refused.",
    // Flat (no `session` wrapper) to keep the schema small; brain.js also accepts { session: {...} }.
    inputSchema: {
      type: "object",
      properties: {
        date: DATE,
        workoutTitle: STR,
        sessionType: { type: "string", description: SESSION_TYPES.join("|") },
        status: { type: "string", description: "done|partial|missed" },
        missedReason: { type: "string", description: MISSED_REASONS.join("|") },
        workoutId: { type: "string", description: "W1…|next" },
        durationMin: NUM,
        strength: {
          type: "array",
          items: {
            type: "object",
            properties: {
              exerciseId: STR,
              name: STR,
              // Set fields live in the description, not nested properties: the API caps
              // inputSchema at 8 JSON levels and strength[].sets[].properties.x made 9.
              sets: {
                type: "array",
                description: "per set {reps,loadKg,warmup:bool,rir if given}; holds/carries: durationSec, sleds: distanceM",
                items: { type: "object" },
              },
              implement: STR,
              feedback: strEnum(FEEDBACK),
            },
          },
        },
        run: {
          type: "object",
          properties: {
            runType: { type: "string", description: RUN_TYPES.join("|") },
            distanceKm: NUM, durationSec: NUM, avgHr: NUM, rpe: NUM,
            splits: { type: "array", items: NUM, description: "sec per km" },
            parts: { type: "array", items: { type: "object" }, description: "in order {kind:run|strides|warmup|cooldown|interval|recovery|other,reps,distanceKm,durationSec,avgHr}" },
          },
        },
        conditioning: {
          type: "array",
          items: {
            type: "object",
            properties: {
              metconFormat: { type: "string", description: COND_FORMATS.join("|") },
              summary: STR,
              rounds: NUM, reps: NUM, timeSec: NUM, calories: NUM,
              completed: BOOL, scaled: BOOL, rpe: NUM, feedback: strEnum(FEEDBACK),
              movements: { type: "array", items: { type: "object" }, description: "{name,reps,loadKg} used; DB/KB: one" },
            },
          },
        },
        pain: {
          type: "array",
          items: {
            type: "object",
            properties: { area: STR, score: { type: "number", description: "0-10" }, when: { type: "string", description: "during|after|next_morning" } },
          },
        },
        readiness: { type: "number", description: "1-5" },
        sessionRpe: { type: "number", description: "1-10" },
        notes: STR,
      },
      required: ["sessionType"],
    },
  },

  get_plan: {
    name: "get_plan",
    startLabel: "Checking the plan…",
    description:
      "Read the training plan. which=\"next\": the up-next workout of the agreed plan in full, with app-computed target load/reps for every strength item and Rx / your kg for every loaded metcon move (quote these numbers as given). " +
      "which=\"agreed\" or \"draft\": that plan's overview; add workoutId to get one workout in full.",
    inputSchema: {
      type: "object",
      properties: {
        which: strEnum(["next", "agreed", "draft"]),
        workoutId: STR,
      },
      required: ["which"],
    },
  },

  update_profile: {
    name: "update_profile",
    startLabel: "Updating profile…",
    description:
      "Save changes to the owner's profile: screening, goals, schedule, equipment, experience, injuries, preferences, basics. Deep-merges `patch`; arrays replace, except " +
      "equipment.locations (merged by id) and injuries (merged by area). Equipment items must be EQUIPMENT ids from the context. Paces and race times may be \"mm:ss\" strings. Returns a short summary of what changed.",
    inputSchema: {
      type: "object",
      properties: {
        patch: {
          type: "object",
          description: "Partial Profile, e.g. {\"schedule\":{\"daysPerWeek\":4}} or {\"equipment\":{\"locations\":[{\"id\":\"home\",\"name\":\"Home\",\"items\":[\"dumbbells\",\"bench\"],\"dumbbellMaxKg\":30}]}}",
          properties: {
            name: STR, age: NUM, sex: STR, heightCm: NUM, weightKg: NUM,
            screening: { type: "object", description: "answers{heartCondition,chestPain,dizziness,chronicCondition,medications,boneJoint,supervisedOnly: bool}, pregnant, notes, outcome: cleared|cleared_with_modifications|needs_clearance" },
            injuries: { type: "array", items: { type: "object", description: "{area, status: current|past, painScore, aggravators, notes}" } },
            goals: { type: "object", description: "primary, secondary[], why, success12w, targetDate, modalities{strength,running,conditioning: bool}, event{type,distanceKm,date,goalTimeSec}|null" },
            schedule: { type: "object", description: "daysPerWeek, minutesPerSession, preferredDays[], notes" },
            equipment: { type: "object", description: "defaultLocationId, locations[{id,name,items[],dumbbellMaxKg,kettlebellsKg[],notes}]" },
            experience: { type: "object", description: "level: novice|late_novice|intermediate|advanced, trainingAgeYears, running{currentWeeklyKm,longestRecentRunKm,recentRace{distanceKm,timeSec,date},easyPaceSecPerKm,maxHr,lthr,restingHr (bpm)}, conditioning{experience: none|some|regular}, knownLifts[{exerciseId,loadKg,reps,rir,date}]" },
            preferences: { type: "object", description: "likes[], dislikes[] (exerciseIds or text), tone, logging, crossfit{daysPerWeek, intensity: hard|mixed|moderate, avoid[kipping|double_under|exerciseId], notes}" },
            onboarded: BOOL,
          },
        },
      },
      required: ["patch"],
    },
  },

  get_history: {
    name: "get_history",
    startLabel: "Reading history…",
    description:
      "Logged sessions, newest first, as compact lines (sets as load×reps with RIR, runs with pace). Filter by date range or sessionType. " +
      "With exerciseId: only sessions containing it, plus app-computed stats (best e1RM, recent trend, stall/fatigue flag).",
    inputSchema: {
      type: "object",
      properties: {
        from: DATE,
        to: DATE,
        sessionType: strEnum(SESSION_TYPES),
        exerciseId: STR,
        limit: { type: "number", description: "default 8, max 20" },
      },
    },
  },

  update_session: {
    name: "update_session",
    startLabel: "Updating workout…",
    // CONTRACT-v4 (Agent G): flat fields with log_session's names (no `patch` wrapper, though brain.js still takes
    // {patch} and {session}); only what is sent changes. Metcon movements are `movements` (`items` is a schema keyword).
    description:
      "Correct a logged session by sessionId (from log_session, history, the context or a reviewed_session ref), rename it, or save coachComment. Send only what changes: everything else stays. " +
      "strength and pain: send the full list. conditioning merges into the logged metcon(s) by position, so a fix like " +
      "{\"conditioning\":[{\"metconFormat\":\"AMRAP\",\"minutes\":16,\"rounds\":6,\"movements\":[{\"name\":\"Hang power clean\",\"loadKg\":60}]}]} keeps the rest; " +
      "the description's \"12 min EMOM\" part and a title naming the old format follow the new format unless you send summary / workoutTitle. " +
      "To tag how exercises felt: feedback [{exerciseId, feedback: easy|fine|hard}] (\"metcon\" for the conditioning). An RIR the owner states (\"squat last set RIR 0\"): rir [{exerciseId, rir, set}]; sets without one count as the plan's aim. " +
      "Returns the updated session line: check it shows what the owner asked for.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: STR,
        workoutTitle: STR,
        date: DATE,
        sessionType: strEnum(SESSION_TYPES),
        status: strEnum(["done", "partial", "missed"]),
        durationMin: NUM,
        sessionRpe: NUM,
        notes: STR,
        coachComment: STR,
        conditioning: {
          type: "array",
          description: "merged by position into the logged metcons; [] removes them",
          items: {
            type: "object",
            properties: {
              metconFormat: { type: "string", description: COND_FORMATS.join("|") },
              minutes: { type: "number", description: "AMRAP/EMOM length" },
              timeCapMin: NUM,
              summary: { type: "string", description: "what was done, e.g. \"16 min AMRAP: 3 hang power clean, 8 DB thrusters, …\"" },
              rounds: NUM, reps: NUM, timeSec: NUM, calories: NUM,
              completed: BOOL, scaled: BOOL, rpe: NUM, feedback: strEnum(FEEDBACK),
              movements: {
                type: "array",
                description: "loads used per movement (replaces the list): {exerciseId or name, reps, calories, distanceM, durationSec, loadKg (DB/KB per hand), notes}",
                items: { type: "object" },
              },
            },
          },
        },
        strength: { type: "array", description: "full list: {exerciseId or name, sets:[{reps, loadKg, rir, warmup}], feedback}", items: { type: "object" } },
        run: { type: "object", description: "run fields to change (merged): runType, distanceKm, durationSec, avgHr, rpe, splits, parts" },
        pain: { type: "array", description: "full list: {area, score 0-10, when: during|after|next_morning}", items: { type: "object" } },
        feedback: { type: "array", description: "[{exerciseId or name, feedback}]", items: { type: "object" } },
        rir: { type: "array", description: "an RIR the owner stated (notes or chat): [{exerciseId or name, rir, set: 1-based work set or \"last\"; omit = all work sets}]", items: { type: "object" } },
      },
      required: ["sessionId"],
    },
  },

  update_plan_workout: {
    name: "update_plan_workout",
    startLabel: "Adjusting the plan…",
    description:
      "Change ONE remaining (not done) workout of the agreed plan: per-item sets/reps (or durationSec/distanceM)/targetRir/loadKg/restSec tweaks, swapTo another exercise id (equipment-checked), drop an item, " +
      "set its whole metcon (metcon: an id from find_metcons), shorten its conditioning or run, or move it to another rotation position. Done workouts are refused. The app validates the plan (equipment, time, run ramp) and rejects changes that add errors, " +
      "returning the issues. The owner sees each change with Undo. Use for small adjustments after feedback, readiness or a review; structural changes go through request_plan. " +
      "Returns {ok, workout} or {ok:false, issues}.",
    inputSchema: {
      type: "object",
      properties: {
        workoutId: { type: "string", description: "W1… of the agreed plan" },
        reason: { type: "string", description: "≤ 140 chars, shown to the owner" },
        changes: {
          type: "array",
          description: "changes to strength or conditioning items, matched by their current exerciseId",
          items: {
            type: "object",
            properties: {
              exerciseId: STR,
              sets: NUM,
              reps: { type: "string", description: "e.g. \"5\" or \"8-10\"" },
              durationSec: { type: "number", description: "seconds per set (carries, holds), not reps" },
              distanceM: { type: "number", description: "metres per set (sleds), not reps" },
              targetRir: NUM,
              loadKg: NUM,
              restSec: NUM,
              swapTo: { type: "string", description: "exercise id to use instead" },
              drop: { type: "boolean", description: "remove this item" },
              note: STR,
            },
            required: ["exerciseId"],
          },
        },
        metcon: { type: "string", description: "find_metcons id: replaces the workout's metcon (or adds one); \"none\" removes it" },
        conditioningMinutes: NUM,
        conditioningRounds: NUM,
        targetRpe: NUM,
        runKm: { type: "number", description: "new total km of the run block" },
        estMinutes: NUM,
        moveTo: { type: "number", description: "new 1-based position in the rotation" },
      },
      required: ["workoutId", "reason"],
    },
  },

  log_wellness: {
    name: "log_wellness",
    startLabel: "Saving wellness…",
    description:
      "Save daily readiness metrics the owner reports (e.g. from Garmin): training readiness, sleep score and hours, HRV status and ms, body battery, resting HR, stress. " +
      "One entry per date; a second call for the same date merges. Send only the numbers given, or the owner's pasted text in pasted. " +
      "Returns the saved entry plus an app-computed readiness light (green/amber/red vs their own baseline) to guide today's training.",
    inputSchema: {
      type: "object",
      properties: {
        date: DATE,
        trainingReadiness: { type: "number", description: "0-100" },
        sleepScore: { type: "number", description: "0-100" },
        sleepHours: NUM,
        hrvStatus: strEnum(HRV_STATUSES),
        hrvMs: NUM,
        bodyBattery: { type: "number", description: "0-100" },
        restingHr: NUM,
        stress: { type: "number", description: "0-100" },
        notes: STR,
        pasted: { type: "string", description: "a pasted block of metrics as the owner sent it; the app reads the numbers (fields you set win)" },
      },
    },
  },

  request_plan: {
    name: "request_plan",
    startLabel: "Preparing plan request…",
    description:
      "Queue a plan request: kind \"generate\" for next week's plan, \"revise\" to change the current draft. This only shows the owner a Generate button; a separate step writes the plan. " +
      "Put the owner's wishes in instruction. Never write a full plan in chat.",
    inputSchema: {
      type: "object",
      properties: {
        kind: strEnum(["generate", "revise"]),
        instruction: { type: "string", description: "≤ 400 chars" },
      },
      required: ["kind"],
    },
  },

  add_coach_note: {
    name: "add_coach_note",
    startLabel: "Saving note…",
    description:
      "Save one durable fact to long-term memory (≤ 300 chars): an insight, decision, injury, preference or goal that matters in future weeks. Use sparingly; profile fields go in update_profile.",
    inputSchema: {
      type: "object",
      properties: {
        kind: strEnum(NOTE_KINDS),
        text: STR,
      },
      required: ["kind", "text"],
    },
  },

  find_metcons: {
    name: "find_metcons",
    startLabel: "Looking through CrossFit workouts…",
    description:
      "Search the app's library of real CrossFit.com workouts, already filtered for the owner's equipment, skills, dislikes and recent metcons, with their own loads and a goal time. " +
      "Use it whenever they want a metcon, a better, harder or different one; never make one up. Returns [{id, line}]; put one in the plan with update_plan_workout {metcon: id}.",
    inputSchema: {
      type: "object",
      properties: {
        feel: { type: "string", description: "power (heavy bar) | sprint (≤8 min) | classic | gym (strict gymnastics) | intervals | long; omit for a mix" },
        maxMinutes: NUM, minMinutes: NUM,
        erg: { type: "boolean", description: "false = no rower or bike" },
        run: { type: "boolean", description: "false = no running" },
        barbell: BOOL,
        include: { type: "array", items: STR, description: "movements it must have" },
        exclude: { type: "array", items: STR, description: "movements to leave out" },
        easier: { type: "boolean", description: "true for a tired or deload week" },
        own: { type: "boolean", description: "true = only the metcons you created for the owner" },
      },
    },
  },

  create_metcon: {
    name: "create_metcon",
    startLabel: "Designing a metcon…",
    description:
      "Design a NEW CrossFit metcon for the owner and save it to the workout library. Use when they ask you to create, invent or build one, or nothing in find_metcons fits. " +
      "Step 1: call with only {feel} (or nothing): returns the design brief (rules, blueprints, rep budgets, their 1RMs, recent metcons). Step 2: call with the whole design. " +
      "The app checks time, reps, loads, kit and novelty: {ok:false, fix:[…]} → correct and call again; ok → saved, with its line and goal. Then offer update_plan_workout {metcon: id}. {remove: id} deletes one of yours.",
    inputSchema: {
      type: "object",
      properties: {
        feel: strEnum(METCON_TYPES),
        name: { type: "string", description: "1-4 plain words" },
        metconFormat: strEnum(METCON_FORMATS),
        minutes: { type: "number", description: "AMRAP, EMOM, or INTERVALS total (every minutes/rounds)" },
        rounds: NUM,
        workSec: NUM, restSec: NUM,
        stimulus: { type: "string", description: "one line for the owner: what limits you, how it should feel" },
        why: { type: "string", description: "why this design: the pairing and the twist" },
        inspiredBy: { type: "string", description: "blueprint or workout it grew from" },
        partA: { type: "array", items: STR, description: "lifts that suit Part A before it" },
        movements: {
          type: "array",
          description: "in order",
          items: {
            type: "object",
            properties: {
              exerciseId: STR,
              amount: { type: "string", description: "\"12\", \"15 cal\", \"400 m\", \"30 s\", \"21-15-9\", \"1-2-3-…\", \"max\"" },
              percent: { type: "number", description: "barbell: % of 1RM (25-95)" },
              of: { type: "string", description: "lift whose 1RM it uses (default itself); same for all lifts on one bar" },
              rxKg: { type: "number", description: "DB/KB/ball kg each" },
              note: STR,
            },
            required: ["exerciseId", "amount"],
          },
        },
        remove: { type: "string", description: "id (my_…) to delete" },
      },
    },
  },

  get_exercise_info: {
    name: "get_exercise_info",
    startLabel: "Looking up exercise…",
    description:
      "Look up an exercise by name or id. Returns the catalog entry (id, pattern, muscles, equipment), whether the owner's equipment allows it at each location (with missing items), up to 3 allowed substitutes, and startLoad: the app's start weight and range for `reps` at `rir` (kg, lo, hi; DB/KB perHand) from their log, related lifts or strength standards. Use it whenever they ask what weight to use.",
    inputSchema: {
      type: "object",
      properties: {
        query: STR,
        reps: { type: "number", description: "reps per set or per round (default 8)" },
        rir: { type: "number", description: "reps in reserve (default 2; metcons 3-4)" },
        locationId: STR,
      },
      required: ["query"],
    },
  },
};

/** Chat-mode tools in priority order (kept first when `limits().tools.maxCount` is smaller). */
export const CHAT_TOOL_ORDER = [
  "log_session", "get_plan", "update_session", "update_plan_workout", "log_wellness",
  "update_profile", "get_history", "request_plan", "add_coach_note", "get_exercise_info", "find_metcons", "create_metcon",
];

/**
 * Post-workout review tools (coach.reviewWorkout): change remaining workouts, fix the reviewed session from the
 * owner's notes (update_session, refused for any other session id; CONTRACT-v4), check swaps, read history.
 */
export const REVIEW_TOOL_ORDER = ["update_plan_workout", "update_session", "get_exercise_info", "get_history"];

/** Onboarding-mode tools: centred on update_profile. */
export const ONBOARDING_TOOL_ORDER = ["update_profile", "get_exercise_info", "request_plan"];
