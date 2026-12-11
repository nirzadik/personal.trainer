// How each catalog exercise is sided and loaded (CONTRACT-v5). Pure data, no imports.
// catalog.js reads it; the UI, prompts, core.estimateLoad and metcon.js use it through catalog helpers.
//
// Entry: { sides, load, implements, defaultImplement, note? }
//   sides            null (both sides at once, or a whole-body move) | "leg" | "arm" | "side": the exercise is done one
//                    side at a time and its reps / time / distance are counted PER SIDE ("9 each leg", "30 s each side").
//                    Alternating moves (alternating DB curl, walking lunge) also count per side.
//   load             "none"     never externally loaded in practice (dead bug, bird dog, burpee): no kg anywhere
//                    "optional" a bodyweight move that can take load (push-up + vest, pull-up + belt, BSS + DBs)
//                    "required" needs an external load to be the exercise (bench press, DB row, KB swing)
//   implements       the realistic ways to load it, most common first (empty when load = "none"):
//                    barbell | trap_bar | ez_bar | smith | landmine | dumbbell_pair | dumbbell_single |
//                    kettlebell_pair | kettlebell_single | plate | machine | cable | band | weight_vest | dip_belt |
//                    sandbag | med_ball | sled
//   defaultImplement the one the app assumes when a plan or log names none (null when load = "none").
//
// The load number (loadKg) is always the weight of ONE implement: "2×22.5 kg" for dumbbell_pair / kettlebell_pair,
// "22.5 kg" for a single dumbbell / bell / barbell total / machine stack, "+10 kg" for weight_vest / dip_belt.
// Researched per exercise; sources and the reasoning per group: docs/research/17-exercise-loading.md.

/** @type {Readonly<Record<string, {sides: null|"leg"|"arm"|"side", load: "none"|"optional"|"required", implements: string[], defaultImplement: string|null, note?: string}>>} */
export const EXERCISE_LOADING = Object.freeze({
  // seed entries (the research pass fills in every catalog exercise)
  bulgarian_split_squat: { sides: "leg", load: "optional", implements: ["dumbbell_pair", "kettlebell_pair", "barbell", "dumbbell_single", "smith"], defaultImplement: "dumbbell_pair" },
  dead_bug: { sides: null, load: "none", implements: [], defaultImplement: null },
  dumbbell_bench_press: { sides: null, load: "required", implements: ["dumbbell_pair"], defaultImplement: "dumbbell_pair" },
  dumbbell_row: { sides: "arm", load: "required", implements: ["dumbbell_single", "kettlebell_single"], defaultImplement: "dumbbell_single" },
  farmer_carry: { sides: null, load: "required", implements: ["dumbbell_pair", "kettlebell_pair", "trap_bar"], defaultImplement: "dumbbell_pair" },
  suitcase_carry: { sides: "side", load: "required", implements: ["dumbbell_single", "kettlebell_single"], defaultImplement: "dumbbell_single" },
  push_up: { sides: null, load: "optional", implements: ["weight_vest", "plate", "band"], defaultImplement: "weight_vest" },
  back_squat: { sides: null, load: "required", implements: ["barbell", "smith"], defaultImplement: "barbell" },
});

/** The implement ids, for validation. */
export const IMPLEMENTS = Object.freeze([
  "barbell", "trap_bar", "ez_bar", "smith", "landmine", "dumbbell_pair", "dumbbell_single", "kettlebell_pair",
  "kettlebell_single", "plate", "machine", "cable", "band", "weight_vest", "dip_belt", "sandbag", "med_ball", "sled",
]);
