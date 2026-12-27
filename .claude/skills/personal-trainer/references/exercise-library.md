# Exercise Library, Substitutions & Technique

## Contents
1. Movement patterns: options by equipment
2. Picking exercises for a plan
3. Substitution algorithm
4. Joint-friendly swaps by complaint
5. Technique: cues and common faults for the main lifts
6. Self-check movement screen (overhead squat)
7. Muscle mapping for the tracker

---

## 1. Movement patterns: options by equipment

Roughly most to least loadable. Mark options in the profile **YES**, **SUB** (substitute only) or **NO**.

| Pattern | Full gym | Dumbbells / kettlebells | Bodyweight / bands |
|---|---|---|---|
| **Squat** (knee-dominant) | back/front/safety-bar squat, hack squat, leg press, belt squat, Smith squat | goblet squat, DB front squat, heels-elevated goblet | tempo/pause squat, sissy squat, wall sit, band squat |
| **Hinge** (hip-dominant) | deadlift, trap-bar deadlift, RDL, hip thrust, good morning, back extension | DB/KB RDL, single-leg RDL, KB swing, DB hip thrust | single-leg glute bridge, band pull-through, hamstring walkout, Nordic curl |
| **Single-leg** | Bulgarian split squat, walking lunge, step-up, single-leg leg press | DB split squat, reverse lunge, step-up | split squat, reverse lunge, skater squat, pistol progressions |
| **Horizontal push** | bench, incline bench, machine press, dips | DB bench/incline/floor press | push-up ladder (incline → floor → deficit → weighted/band), chair dips |
| **Vertical push** | overhead press, machine shoulder press, landmine press | DB/KB press (seated/standing), half-kneeling press | pike push-up, elevated pike, handstand progressions |
| **Horizontal pull** | barbell row, chest-supported row, cable row, T-bar | one-arm DB row, chest-supported DB row | inverted row (table/rings/TRX), band row |
| **Vertical pull** | pull-up/chin-up, lat pulldown, assisted pull-up | DB pullover (partial sub only) | doorway-bar pull-up, negatives, band-assisted, band pulldown |
| **Knee flexion** | seated/lying leg curl | DB leg curl (bench), slider curl | Nordic curl, slider/towel curl, band curl |
| **Carry / core** | farmer's/trap-bar carry, cable crunch, hanging leg raise, ab wheel, Pallof | suitcase/front-rack carry, plate-loaded plank / side plank, weighted sit-up | plank, side plank, dead bug, hollow, bird dog, band Pallof |
| **Isolation** | leg extension, cable fly, cable lateral raise, pushdown, calf machines | DB lateral raise, fly, curls (incline, hammer, Zottman, concentration, spider), overhead extension, skull crusher, Tate press, single-leg calf | band lateral raise/curl/pushdown, calf raise off a step |

**How each exercise is counted** (prescribe, log and progress in this unit, never as reps):
- **Time (seconds per set):** carries (farmer's, suitcase, front-rack, overhead, sandbag, med-ball), planks and side planks, hollow / superman / L-sit / wall-sit / handstand holds, dead hangs, hill sprints. Prescribe "3 × 40 s @ 24 kg"; log `24x40s`.
- **Distance (metres per set):** sled push / drag (fixed distance, progress load), bear crawls, handstand walks, shuttle runs and sprints. Prescribe "4 × 20 m @ 100 kg"; log `100x20m`.
- **Calories:** erg pieces programmed for calories (row, ski, air bike). Rower and ski erg otherwise by distance, bikes and stair climbers by time.
- **Reps:** everything else, including bodyweight moves (push-ups, pull-ups, box jumps) and loaded CrossFit moves (wall balls, KB swings, thrusters).

**Sides, implement count and loadability** (the app's `src/exercise-loading.js` has the answer for every exercise; research: `docs/research/17-exercise-loading.md`):
- **Per side.** Single-leg, single-arm and one-side exercises, and alternating strength moves, count **per side**. Write the side in the reps: "Bulgarian split squat 3 × 9 each leg", "side plank 3 × 30 s each side", "one-arm DB row 3 × 10 each arm", "suitcase carry 2 × 40 s each side". Per side: BSS, split squat, all lunges and step-ups, single-leg RDL / bridge / calf raise / leg press, pistol, skater and cossack squats, one-arm DB row, KB press / clean / clean-and-press, landmine press, renegade row, kickback, cable lateral raise, external rotation, suitcase and waiter carries, side and Copenhagen planks, bird dog, Pallof press, woodchop, Russian twist, Turkish get-up, lateral bounds. **Not per side:** alternating conditioning moves that CrossFit counts in total: alternating DB / KB snatch ("12 DB snatches" = 6 each arm), DB box step-overs, jumping lunges, mountain climbers, handstand shoulder taps.
- **Implement count.** The load is always **one implement's weight**, and you say how many: a pair is "2×22.5 kg" (BSS with two DBs, DB bench, farmer carry, DB thruster); one implement is "22.5 kg" (goblet squat, KB swing, one-arm row, DB snatch, a barbell's total); a vest or dip belt is "+10 kg". So BSS with two 22.5 kg dumbbells is "3 × 9 each leg @ 2×22.5 kg", never "45 kg" and never a bare "22.5 kg".
- **Loadability.** Each exercise is `none`, `optional` or `required`:
  - **None: never give a load.** No kg, no "0 kg", no "BW" target. Progress reps, time, tempo, range or a harder variation. This covers dead bug, bird dog, hollow hold / rock, V-up, lying and hanging leg / knee raises, toes-to-bar, knees-to-elbows, L-sit, ab wheel, GHD sit-up, superman, bicycle crunch, Copenhagen plank, mountain climber, bear crawl, inchworm, incline / diamond / hand-release push-ups, pike and box-pike push-ups, HSPU and all handstand work, ring row, kipping / butterfly / chest-to-bar / jumping / negative / band-assisted pull-ups, rope climb, muscle-ups, Nordic curl, glute-ham raise, box jumps, broad and tuck jumps, jumping lunges, bounds, all burpees, jumping jacks, high knees, jump rope, battle rope, sprints and shuttles, run, row, ski, bikes, stair climber, elliptical and swim. Murph's vest is a workout note, not a per-exercise load.
  - **Optional: bodyweight unless you write the load.** Push-up / deficit / ring push-up (vest, plate), dip and ring dip (dip belt, vest), bench dip (plate on the lap), pull-up / chin-up (dip belt, vest), inverted row (vest, plate on the chest), BSS / split squat / lunges / step-up (DB pair), lateral lunge / cossack / pistol (one bell, goblet), skater squat (light DB pair), air squat (vest only), wall sit (plate on the thighs), sissy squat (plate at the chest), glute bridge (barbell, DB), single-leg bridge and calf raise (one DB), back extension (plate), plank / side plank (plate), crunch / sit-up (plate, med ball), Russian twist (plate, med ball), dead hang (dip belt), jump squat (DB pair, trap bar), walk / incline walk (vest).
  - **Required:** everything with a barbell, dumbbell, kettlebell, machine, cable, band, sandbag, med ball or sled in the name or setup. Bands have no kg: name the band ("red band"). The assisted pull-up machine's number is the assistance (less is harder).

Time / distance progression: add 5 s or m per set (10 once past 30) up to ~1.5 × the starting dose, then add load and return to the start.

**Home gym priorities:** adjustable dumbbells (heavy enough to row for ~10), adjustable bench, doorway pull-up bar, bands. Usual gaps: knee flexion (sliders/Nordics) and quad isolation.

## 2. Picking exercises for a plan

- Per pattern pick 1 **main lift** (stable, loadable, tracked for the whole block) and 0-2 **secondary** picks that change the joint action or muscle length.
- **Stretched-position picks** for growth: RDL, deep squat/hack squat, Bulgarian split squat, incline curl, overhead triceps extension, seated leg curl, deficit push-up, cable/DB fly, standing calf raise with a pause in the stretch, lat pulldown/pull-up from a full hang.
- **Stable for near-failure work:** machines, cables, chest-supported rows, and DB variations are safer to push to 0-1 RIR than barbell squats, deadlifts or rows.
- **Weekly coverage check:** squat, hinge, single-leg, horizontal and vertical push and pull, knee flexion and core each appear ≥1×. Push:pull sets about 1:1 (pull-biased for desk workers). Quads:hamstrings roughly 1:1 to 3:2.
- **Keep main lifts for ≥1 block (4-8+ weeks)** so progress is measurable; swap accessories every 1-3 blocks for joints, boredom or stalls. Random session-to-session rotation hurts progress (Kassiano 2022).
- Machines ≈ free weights for muscle; free weights build free-weight strength better (Haugen 2023).

## 3. Substitution algorithm

When exercise X can't be done (equipment, pain, preference):
1. **Same pattern, same primary muscles.** Match the pattern, not just the muscle.
2. **Filter by available equipment.**
3. **Remove aggravating features** for pain: deep knee flexion, overhead position, axial loading, impact, grip, wrist extension, end-range shoulder positions. Prefer supported, stable variants (machines, chest-supported rows, a box to limit depth).
4. **Similar loadability and skill:** bilateral free weight > machine > unilateral > bands/bodyweight. If the substitute has a lower load ceiling, raise the rep range (6-8 → 10-20) or add tempo/pauses to keep sets hard.
5. **Similar ROM and stretched-position stimulus** where possible.
6. **Preference:** exercises they like first; never ones they hate.
7. **Re-baseline:** don't carry the old e1RM over 1:1; give a start load and range from the ratio table (`programming.md` §4, e.g. DB bench ≈ 0.37 × bench per hand) and calibrate on the first set at ~3 RIR. Never leave the load blank or "unknown".
8. **Record it** in `plan.md` (alternatives column) and `decisions.md` with the reason.

## 4. Joint-friendly swaps by complaint

Use with the pain traffic light in `safety-and-scope.md`. Modifying is in scope; diagnosing is not.

| Irritated area | Usually aggravates | Try instead |
|---|---|---|
| Front of knee | deep loaded knee flexion, lunges, jumping, downhill running | box squat to tolerable height, limited-range leg press, Spanish squat/wall sit (isometric), low step-up, hip thrust, leg curl, hip abduction |
| Low back | heavy axial loading, loaded flexion, long pulls from the floor | trap-bar or block pulls, RDL to mid-shin, hip thrust, belt squat/leg press, chest-supported row, goblet squat, walking, curl-up/side plank/bird dog |
| Shoulder | overhead pressing, deep dips, wide-grip bench, behind-neck work | landmine press, neutral-grip DB press, incline instead of overhead, floor press, cable/band external rotation, chest-supported row, partial-range lateral raise |
| Elbow | heavy gripping, straight-bar curls, skull crushers | neutral/rope/EZ-bar variants, straps, slower tempo, isometrics, wrist flexor/extensor loading |
| Wrist | front rack, flat-hand push-ups, straight-bar pressing | push-up handles/fists, neutral-grip DB press, safety-bar squat, straps |
| Hip (front pinch) | deep flexion, wide deep squats | box squat to parallel, narrower stance, hip thrust, limited-depth split squat |
| Achilles/calf | jumping, running volume, loaded deep dorsiflexion | pain-monitored seated/standing calf raises (then heavy slow), cycling, rowing |

## 5. Technique: cues and common faults

Give 1-2 cues per set, external cues first ("push the floor away"). Ask for video: side view for squat, deadlift, RDL and OHP; 45° from the head end for bench. If a fault persists after dropping load ~10-20% and one cue, regress the variation or suggest an in-person coach (sources: SBS guides, NSCA).

| Lift | Setup & key cues | Common fault → fix |
|---|---|---|
| **Squat** | Bar on upper traps (not on the C7 bump); feet ~shoulder width, toes out ~15-30°; big belly breath and brace before each rep; knees track over toes 1-2; depth = as low as neutral spine allows (≥ parallel trains glutes/adductors more: Kubo 2019) | Knees cave → "spread the floor", lighter load, banded/goblet squats · Heels lift or falls forward → heel wedge/lifting shoes, slightly wider stance, ankle work · Hips shoot up out of the hole ("good-morning squat") → "drive traps back into the bar", pause squats, front/goblet squats, don't rush the sticking point · Lower back rounds at depth → squat to a box/pins at the depth they control |
| **Deadlift** | Bar over mid-foot, shins near the bar; narrowest grip that clears the legs; hips back until arms hang straight; lats on ("protect your armpits", "pull the bar into your shins"); pull slack out before the floor | Bar drifts forward → bar over mid-foot, lats tighter, bar stays in contact with legs · Hips rise first → "push the floor away", set hips a bit lower, pause just off the floor · Back rounds → reduce load, re-brace each rep, trap-bar or block pulls · Leans back at lockout → "stand tall, squeeze glutes" · Jerks the bar → "pull the slack out" |
| **RDL** | Soft knees fixed; push hips back, bar slides down thighs; stop where hamstrings limit with a neutral spine (often mid-shin) | Turns into a squat → less knee bend, "hips to the wall" · Rounds → shorter range |
| **Bench** | Eyes under bar; shoulder blades back and down, slight arch; feet planted; bar low in the palm over the forearm; touch between nipple line and bottom of the sternum; elbows tucked a little on the way down, bar travels back toward the face on the way up | Butt lifts → feet flatter/further forward, less leg drive · Elbows flared + high touch → lower touch point, ~45-70° elbows · Bouncing → brief touch or pause · Wrists bent back → bar lower in the palm, wraps · Shoulder ache → narrower grip, DB/neutral grip, floor press |
| **Overhead press** | Grip just outside shoulders; glutes and abs tight, ribs down; bar path straight, head back then "through the window" | Big lean back → lighter load, squeeze glutes, half-kneeling/seated variant · Bar swings forward around the face → move head, not the bar |
| **Row** | Hinged or chest-supported, torso still; pull elbows toward the hip; pause; control the lowering | Torso heaving → chest-supported row or lighter load · Shrugging → "elbows to back pockets" |
| **Pull-up / pulldown** | Full hang, shoulders down first, chest to bar; control the descent | Half reps/kipping → band assist or pulldown at a load that allows full range; negatives 3-5 s |
| **Hip thrust** | Upper back on bench edge, shins vertical at the top, chin tucked, ribs down; finish with glutes | Arching the low back at lockout → "ribs down, tuck the pelvis", stop at hip neutral |
| **Split squat / lunge** | Stance long enough that the front heel stays down; torso slightly forward for glutes; back knee toward the floor | Front knee caves → lighter, slower, "knee over 2nd toe" · Balance loss → hold support, wider stance |

**Breathing:** brace on heavy compounds. Clients with hypertension or other cardiovascular issues exhale on effort and avoid long breath-holds (`safety-and-scope.md`).

## 6. Self-check movement screen (NASM overhead squat, adapted)

Optional, **not diagnostic**; guides warm-up choices only. Film 5 reps front and side, barefoot, feet hip-width, arms overhead, to chair height.

| Observation | Often associated (tight / under-active) | Add to warm-up |
|---|---|---|
| Feet turn out or flatten | calves, peroneals / glute med, tibialis | calf stretch, short-foot drill, single-leg balance |
| Knees cave in | adductors, TFL / glute med and max | banded side steps, banded squats, adductor stretch |
| Excessive forward lean | calves, hip flexors / glutes, erectors | calf + hip-flexor stretch, glute bridge, heels-elevated goblet squat |
| Low back arches | hip flexors, lats / glutes, deep core | hip-flexor + lat stretch, dead bug |
| Arms fall forward | lats, pecs / mid-low traps, cuff | lat/pec stretch, prone Y/T, band pull-aparts |
| Heels rise | soleus / tibialis | calf stretch, ankle mobility, heel elevation for now |
| Shift to one side | asymmetry | single-leg work, side-lying hip abduction |

If **heels elevated** fixes lean or heel rise, ankles are the likely limiter; if **hands on hips** fixes the arch or arms, lats/pecs are. Corrective sequence (5-10 min inside the warm-up): roll ~30 s → stretch 30 s → activate 10-15 slow reps → integrate in a full movement for 10-15 reps.

## 7. Muscle mapping for the tracker

`trainer.py report` counts weekly hard sets per muscle from a built-in map of ~100 exercises, with partial matching ("paused bench press" = bench press). Muscles: chest, front delts, side delts, rear delts, upper back, lats, lower back, biceps, triceps, forearms, quads, hamstrings, glutes, adductors, calves, abs.

For exercises reported as "unmapped", add a row to `<data-home>/exercises.csv`:
```
exercise,pattern,primary,secondary
Zercher Squat,squat,quads;glutes,upper back;abs
Pendulum Squat,squat,quads,glutes
```
