# 16. Load estimation without history (2026-12)

Owner request (2026-12-08): "Don't ever tell me that you don't know weights because there is no history yet. You must give me weight option, if you're not sure - give me weight scale or options."

The evidence: asked for weights for an EMOM (hang power clean, DB thruster, DB snatch), the coach twice said it couldn't give numbers because the app had no history, and only on the third ask gave ranges (40-50 kg, 12.5-17.5 kg per hand, 15-20 kg). The owner then used 60 kg, 2 × 17.5 kg and 17.5 kg, so the late ranges were also too low for an experienced CrossFitter. The cause in code: `core.nextTarget` returned `loadKg: null` for a first exposure and the prompts printed "no load yet"; the chat rules told the model "Missing → say so".

What the app does now: `core.estimateLoad` (data in `app/src/load-ratios.js`) always returns a start load and a range for a loaded exercise.

## Method

1. **Own history:** the best e1RM of the last 3 exposures (Epley with RIR, as `core.e1rm`), or the top working load for carries, sleds and swings.
2. **Own profile baseline** (`profile.experience.knownLifts`; an unknown RIR counts as 1).
3. **A related lift** with data (logged first, then profile), × the ratio in the table: the closest relation listed first.
4. **An anchor lift implied by any data:** each of back squat, deadlift, bench press, overhead press and barbell row is inferred from any logged or known lift that lists it (median), else from another anchor through the anchor cross-ratios, then × the target's ratio.
5. **Bodyweight standards** for the anchor lift, by sex and level, × the ratio (unknown sex: the average of the two; unknown weight: 70-78 kg; unknown level: novice, or intermediate with ≥ 2 training years).

The 1RM becomes a load for the target reps at the target RIR: load = 1RM / (1 + (reps + RIR)/30) (inverse Epley, the app's e1RM formula). Rounding: barbell 2.5 kg from 20 kg, DBs 2.5 kg, KBs to the location's bells (else standard sizes), machines 5 kg, cables 2.5 kg; the location's heaviest dumbbell caps DB loads (with a note to add reps, pause or slow the tempo). A barbell-based ratio used with dumbbells is ×0.42 per hand. Ranges by evidence: history ±5 %, own baseline ±7 %, related lift ±12 %, an inferred anchor ±15 %, standards −25 % / +20 %. The note always says how to choose within the range: first set easy (RIR ≥ 4) → up a step, grindy (RIR ≤ 1) → down.

## Ratio table (summary; the full table is `app/src/load-ratios.js`)

Ratio = target 1RM ÷ related 1RM. DB/KB = per hand unless "one".

| Family | Ratios |
|---|---|
| Anchors | bench ≈ 0.75 × back squat; deadlift ≈ 1.18 × back squat; press ≈ 0.63 × bench; barbell row ≈ 0.8 × bench |
| Squat | front 0.85, pause 0.85, box 0.95, safety bar 0.9, zercher 0.75, overhead 0.6 × back squat; goblet (one) 0.32, DB/KB front squat 0.25 × back squat; leg press 1.8; hack 0.9 |
| Thrusters | barbell 1.15 × press (0.6 × back squat); DB 0.4 × press per hand; KB 0.38 × press |
| Hinge | RDL 0.7, stiff-leg 0.65, trap bar 1.05, sumo 1.0, rack pull 1.1, good morning 0.45, hip thrust 1.1 × deadlift; DB RDL 0.3, DB deadlift 0.35 per hand; KB swing (one, working load) 0.2 × deadlift; SDHP 0.45 × deadlift |
| Lunge | BSS / DB lunges ≈ 0.22 × back squat per hand; barbell lunges 0.5-0.55 × back squat; step-ups 0.2 |
| Push | incline 0.82, close grip 0.88, floor 0.9 × bench; DB bench 0.37, incline DB 0.32 × bench; push press 1.3, push jerk 1.4, split jerk 1.45 × press; DB press 0.4, DB push press 0.5 × press |
| Pull | pendlay 0.95, T-bar 0.8, cable/machine row 0.9, lat pulldown 0.85 × barbell row; DB row 0.45 × barbell row (per hand) |
| Olympic | power clean 0.68, hang power clean 0.65, squat clean 0.78, clean & jerk 0.75, power snatch 0.54, squat snatch 0.62 × back squat; (≈ 0.58 / 0.55 / 0.65 × deadlift); power ≈ 0.85 × full; snatch ≈ 0.8 × clean & jerk; DB snatch (one) 0.42 × press; DB hang clean 0.22 × back squat; devil press 0.3 × press |
| Carries (working, 30-60 s) | farmer 0.35, suitcase 0.28 (one), sandbag 0.5 × deadlift; front rack 0.18 × back squat; overhead 0.3 × press |
| Isolation (rough) | curls 0.45 × barbell row (DB 0.2 per hand); pushdown 0.35, skull crusher 0.35 × bench; lateral raise 0.15 × press; leg extension 0.5 × back squat; leg curl 0.3-0.35 × deadlift |
| Balls | wall ball 9 / 6 kg (CrossFit standard), slam ball 12 / 8, med-ball clean 12 / 9 |

### Bodyweight standards (1RM × bodyweight; novice / late novice / intermediate / advanced)

| Lift | Men | Women |
|---|---|---|
| Back squat | 1.0 / 1.25 / 1.5 / 2.0 | 0.75 / 0.95 / 1.15 / 1.5 |
| Deadlift | 1.25 / 1.5 / 1.8 / 2.3 | 1.0 / 1.2 / 1.45 / 1.85 |
| Bench press | 0.75 / 0.95 / 1.2 / 1.5 | 0.45 / 0.6 / 0.75 / 0.95 |
| Overhead press | 0.5 / 0.6 / 0.75 / 0.95 | 0.3 / 0.4 / 0.5 / 0.65 |
| Barbell row | 0.6 / 0.75 / 0.95 / 1.2 | 0.4 / 0.5 / 0.65 / 0.8 |

## Sources and rationale

- **Squat / front squat / clean / snatch ratios:** Greg Everett, Catalyst Athletics, "The Olympic Lifts: Relationships & Ratios" and "The Relation of Snatch, Clean & Jerk and Squat Weights" (back squat ≈ 125-135 % of the clean; snatch ≈ 78-83 % of the clean & jerk; front squat ≈ 110-128 % of the C&J). Reference values summarised by BoxRox ("How to Calculate Strength With Weightlifting Ratios": snatch 82.5 %, power clean 85 %, front squat 110 %, back squat 125 % of the C&J). Weightlifting coaching tables: front squat ≈ 85 % of back squat, overhead squat ≈ 70 %. Breaking Muscle, "Squatting and Deadlifting: Their Correlation With the Olympic Lifts" (clean ≈ 80-84 % of squat, 54-56 % of deadlift; power versions ≈ 85 % of the full lift).
  - Rationale for CrossFitters: they power clean closer to their full clean than weightlifters, so the power / hang power ratios sit near the top of those ranges (0.65-0.68 × back squat), not the bottom. The owner's AMRAP at 60 kg hang power clean (back squat 100×5) fits: 0.65 × 120 = 78 kg est. 1RM → 65 kg for 3 reps at RIR 3.
- **Bench / squat / deadlift / press relations:** Fitness Volt lift-ratio benchmarks (typical male bench ≈ 63 % and deadlift ≈ 118 % of squat; bench : squat 0.60-0.85, deadlift : squat 1.10-1.30, press : bench 0.55-0.75). The app uses 0.75 bench : squat (trained lifters, like the owner's 0.9) and 0.63 press : bench.
- **Dumbbell vs barbell:** Fitness Volt, "Bench Press vs Dumbbell Bench Press" (each dumbbell ≈ 40 % of the barbell 1RM); Garage Gym Reviews survey (barbell ≈ 36 % more than DB bench → ≈ 37 % per hand). The app uses 0.37 for DB bench, 0.4 for DB press vs barbell press, and 0.42 as the generic barbell → per-hand factor. The owner's own data agrees: DB bench 30×8 (e1RM 38) vs bench 90×5 (e1RM ~105-108) = 0.36.
- **DB snatch, DB thruster:** StrengthLevel user data (average male DB snatch 19.8 kg vs barbell snatch 43.1 kg, ≈ 0.46; DB thruster intermediate ≈ 24-30 kg per hand). Set at 0.42 × press for the DB snatch and 0.4 × press per hand for the DB thruster, which reproduces the owner's 17.5 kg in a 16-min AMRAP within the range.
- **Bodyweight standards:** a blend of the ExRx / Kilgore-Rippetoe-Pendlay strength standards and StrengthLevel's tables (intermediate male squat ≈ 1.5 × BW, bench ≈ 1.2 × BW, press ≈ 0.75 × BW); Jeff Nippard's ranges as summarised by BoxRox (squat 1.25-1.75, bench 1-1.5, deadlift 1.5-2.25 × BW at intermediate). Women ≈ 0.6-0.75 of the male multiple (StrengthLevel female tables).
- **Wall ball:** CrossFit standard 9 / 6 kg (20 / 14 lb) to 3.05 / 2.74 m (see Agent E's 15-crossfit-loads.md for the Rx tables).
- **Load from 1RM:** Epley, the same formula as the app's e1RM and the NSCA %1RM-reps chart in `programming.md`.

Limits: ratios are population averages; individual levers, technique and conditioning move them by ±10-15 %, hence the ranges and the "first set" rule. Machine loads vary by brand; the estimate is a start, and the first logged set replaces it (basis "history" from then on).

Links (accessed 2026-12-08): catalystathletics.com/article/1786; breakingmuscle.com/squatting-and-deadlifting-their-correlation-with-the-olympic-lifts; boxrox.com (?p=133994); fitnessvolt.com/strength-standards/research/squat-bench-deadlift-ratio; fitnessvolt.com/strength-standards/compare/bench-press-vs-dumbbell-bench-press; garagegymreviews.com (?p=192560); strengthlevel.com/strength-standards/snatch-vs-dumbbell-snatch/kg; strengthlevel.com/strength-standards/dumbbell-thruster-vs-thruster/kg; boxrox.com (?p=151389).
