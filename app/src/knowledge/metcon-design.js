// How to design a new CrossFit metcon: rules, blueprints and rep budgets taken from the coded CrossFit.com archive
// (docs/research/22, §3-7; docs/research/25). Shared by the app (create_metcon tool) and the metcon-builder skill.

/** Order of work and rules, model-facing. */
export const DESIGN_RULES = `# How to build a new metcon
**Write it as CrossFit.com would post it: an Rx workout with Rx loads and Rx reps, for any fit CrossFitter.** Never make it for this owner: no loads from their 1RM, no reps cut to what they can do. The app adds their version (their load, their strict reps) beside every movement.
1. **Question first.** One sentence: what does it test, and what will make them slow down (lungs, one muscle group, grip, a heavy bar, skill)? No answer = no workout.
2. **Blueprint and clock.** Take one blueprint below and its time band. Short = heavy, two movements, no machine. Long = lighter, more movements, more running.
3. **Lead movement:** a barbell lift or a hard gymnastics move. It carries the workout.
4. **Partner that lets it live.** It works what the lead rests (pull with squat, burpee or sprint with a hinge, press with legs), or overlaps on purpose and you say so. Real pairs: 36% weightlifting + gymnastics, 16% gymnastics + run/row, 15% all three, 11% weightlifting + run/row, 15% gymnastics only, 8% one bar only.
5. **Third movement only if it changes something:** it breaks up the pair, resets the breathing or closes a gap. Never abs as filler, never "12 calories". Four movements only past 12 minutes.
6. **Reps from the budget table,** then a standard Rx bar (men, kg): 34, 43, 52, 61, 70, 84, 93, 102, 111, 125, 143. Usual: snatch 43-61, thruster 43-52, clean and jerk 61-70, clean 61-84, front squat 61-84, overhead squat 43-61, back squat 84-102, deadlift 84-125. Heavy: sets of 5-12, about 20-60 reps in total. Lighter: sets of 10-25, 45-75 in total. The shorter the workout, the heavier the bar. Dumbbells 22.5 each, kettlebell 24, wall ball 9.
7. **One bar, one load.** The weaker lift sets the weight. Change plates only in a planned rest.
8. **One twist, not three:** a ladder, a sandwich, a load that climbs as reps fall, a rest that must be earned, max reps after fixed work. Most great workouts are plain.
9. **Do the maths.** The checker estimates the time. Outside the band → change reps, not the idea.
10. **Read it as an Rx athlete.** Round 1 hard but possible, round 2 clearly harder, a decision to make by halfway (hold on or drop the bar), a score to beat. If you could swap a movement at random and nothing changes, start again.
11. **Name it** in 1-4 plain words. Give a goal, a break plan and one scaling line. Gymnastics count as the usual Rx standard; write "strict" in the note when that is the test.`;

/**
 * Skeletons that keep coming back on CrossFit.com. band: minutes; examples: library ids.
 * type matches the library ("sprint", "power", "classic", "gym", "intervals", "long").
 */
export const BLUEPRINTS = Object.freeze([
  { id: "one_lift", type: "sprint", name: "One lift, fast", band: [2, 7], shape: "For time: 30-50 reps of one lift at 61-84 kg", why: "A pacing test: touch-and-go or quick singles", examples: ["grace", "isabel", "fifty_cleans"] },
  { id: "descending_couplet", type: "classic", name: "Descending couplet", band: [4, 11], shape: "21-15-9 or 15-12-9 of a lift and a gymnastics move", why: "Reps fall just as fatigue rises, so the pace can stay high", examples: ["diane", "elizabeth", "hang_clean_burpee"] },
  { id: "small_heavy_sets", type: "power", name: "Small heavy sets", band: [6, 12], shape: "5-10 rounds: 3-7 heavy reps + 3-12 of a quick move (burpee, sprint, pull-up)", why: "The bar stays heavy because every set is short", examples: ["ingrid", "heavy_fives_burpee", "sham"] },
  { id: "one_bar_complex", type: "power", name: "One bar, several lifts", band: [5, 15], shape: "5-10 rounds of 2-3 lifts on the same bar, big lift first, weakest lift last", why: "Grip and rack never rest; the question is where to put the bar down", examples: ["dt", "bar_complex_10", "clean_front_squat_14"] },
  { id: "climbing_ladder", type: "power", name: "Climbing ladder", band: [7, 15], shape: "AMRAP or for time: 1-2-3… or 2-4-6-8-10 of two moves; load may climb too", why: "Starts easy, ends with a set they may not finish", examples: ["clean_jerk_climb", "jerk_front_squat_ladder", "open_25_1"] },
  { id: "countdown", type: "classic", name: "Countdown", band: [8, 14], shape: "10-9-8…-1 of two moves that share nothing", why: "Each round is shorter: it pulls them forward", examples: ["bench_pull_up_ladder", "tup"] },
  { id: "long_descend", type: "long", name: "Long descending ladder", band: [12, 20], shape: "21-18-15-12-9-6-3 of a light bar and burpees or an erg", why: "84 reps each: unbroken bar, one honest pace", examples: ["larry", "bench_bike"] },
  { id: "round_triplet", type: "classic", name: "Three-part rounds", band: [8, 16], shape: "3-5 rounds: 200-400 m run (or 250-500 m row) + 8-15 of a lift + 10-20 gymnastics", why: "Lungs, legs and pull in turn; rounds of 2-5 minutes", examples: ["db_clean_t2b_run", "run_thruster_pull_up"] },
  { id: "steady_amrap", type: "classic", name: "Short-round AMRAP", band: [8, 20], shape: "AMRAP 8-20: 2-3 moves, 5-10 reps each, rounds of 1-2.5 minutes", why: "Even rounds win; the score is easy to beat next time", examples: ["db_dt", "clean_front_squat_14"] },
  { id: "sandwich", type: "classic", name: "Sandwich", band: [6, 24], shape: "Buy-in, a block, the same buy-in again", why: "The second slice shows what the middle cost", examples: ["clean_squat_clean_100", "bike_clean_jerk", "wade"] },
  { id: "every_x", type: "intervals", name: "Every few minutes", band: [12, 25], shape: "Every 3-5 min × 4-5: a heavy five or a fixed run/row + reps; what is left is rest", why: "Work fast, earn the rest; every round within 5%", examples: ["jerk_sprint_e5", "snatch_row_e5", "interval_nancy"] },
  { id: "work_then_max", type: "intervals", name: "Fixed work, then max reps", band: [10, 24], shape: "4-10 windows of 1-3 min with equal rest: a fixed buy-in, then max reps of one move", why: "The faster the buy-in, the bigger the score", examples: ["snatch_burpee_windows", "shuttle_back_squat"] },
  { id: "gymnastics_test", type: "gym", name: "Strict gymnastics under breath", band: [7, 20], shape: "AMRAP or rounds: a run, wall walk or squat + one strict set that stops 1-2 short of failure", why: "Quality sets with a high heart rate", examples: ["strict_nicole", "wall_walk_pistol", "jt"] },
  { id: "strip_the_bar", type: "power", name: "Strip the bar", band: [3, 12], shape: "Heavy to light: 9 / 15 / 21 or 21 / 15 / 9 of three lifts, taking plates off", why: "The load drops as they tire, so power stays up", examples: ["pit_stop", "heavy_to_light"] },
]);

/**
 * Reps over the whole workout: [low, high, usual per round]. CrossFit.com medians and middle halves (docs/research/22 §6,
 * 25 §2), at Rx.
 */
export const REP_BUDGET = Object.freeze({
  power_snatch: [15, 75, "3-15"], hang_power_snatch: [15, 60, "3-15"], squat_snatch: [10, 30, "1-5"], overhead_squat: [20, 75, "5-15"],
  power_clean: [20, 60, "5-10"], hang_power_clean: [20, 60, "3-15"], squat_clean: [15, 45, "3-10"], hang_squat_clean: [15, 45, "3-10"], clean_and_jerk: [10, 45, "1-10"], cluster: [15, 35, "3-10"],
  deadlift: [20, 100, "5-15"], sumo_deadlift_high_pull: [30, 90, "8-15"], thruster: [30, 75, "5-12"], front_squat: [20, 84, "5-15"], back_squat: [25, 80, "8-15"],
  push_press: [25, 75, "5-15"], push_jerk: [20, 60, "5-12"], split_jerk: [10, 40, "1-5"], overhead_press: [20, 50, "5-12"], bench_press: [30, 90, "5-15"], barbell_walking_lunge: [20, 80, "8-16"],
  dumbbell_snatch: [30, 100, "8-15"], dumbbell_thruster: [30, 75, "8-15"], dumbbell_hang_clean: [30, 75, "8-15"], dumbbell_clean_and_jerk: [30, 90, "6-15"], dumbbell_push_press: [30, 90, "8-15"], dumbbell_deadlift: [40, 100, "10-15"],
  dumbbell_step_up: [30, 100, "10-20"], dumbbell_walking_lunge: [30, 100, "10-20"], devil_press: [15, 45, "4-8"], kettlebell_swing: [45, 125, "10-21"], goblet_squat: [40, 100, "10-20"], wall_ball: [50, 150, "15-30"],
  pull_up: [36, 95, "5-21"], chin_up: [36, 95, "5-21"], chest_to_bar_pull_up: [25, 60, "5-15"], toes_to_bar: [40, 87, "8-20"], handstand_push_up: [21, 50, "5-21"], dip: [30, 75, "8-21"], ring_dip: [30, 75, "5-21"],
  wall_walk: [8, 24, "1-5"], pistol_squat: [30, 100, "10-20"], push_up: [40, 120, "10-20"], hand_release_push_up: [40, 120, "8-15"], air_squat: [60, 200, "15-30"], burpee: [30, 100, "6-15"], bar_facing_burpee: [25, 90, "3-12"],
  lateral_burpee_over_dumbbell: [25, 90, "3-12"], walking_lunge: [40, 160, "10-30"], sit_up: [50, 150, "15-50"], v_up: [40, 120, "15-30"],
});

/** The same for a movement the design calls strict ("strict" in its note): strict Rx workouts on CrossFit.com. */
export const STRICT_BUDGET = Object.freeze({
  pull_up: [25, 60, "5-15"], chin_up: [25, 60, "5-15"], chest_to_bar_pull_up: [20, 45, "3-10"], toes_to_bar: [20, 50, "5-10"], handstand_push_up: [18, 45, "3-15"],
});
