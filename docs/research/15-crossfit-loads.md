# 15. CrossFit Rx loads and the owner's own load (2026-12)

Owner request (2026-12-08): "For the CrossFit/hiit workouts: research for weights recommendations - write me for each CrossFit workout the weights for each part - write rx weights and adv weights - the rx is the best option like in the CrossFit.com workouts and benchmarks and the adv is scaled option due to my history. You also need to show me the weights during the workout like in other exercises."

What the app does now (CONTRACT-v4, Agent E, `app/src/metcon.js`): every loaded movement in a metcon shows **Rx**, CrossFit's standard for that movement at the workout's stimulus tier or the named benchmark, and **You**, the owner's load from their history. These appear on the Plan card, in the live sheet (where a per-movement stepper logs the load actually used) and in History. The plan model writes only the movement and its tier. The app writes every number.

## 1. Sources

- **CrossFit benchmark pages** (crossfit.com/benchmark/&lt;name&gt;, read 2026-12):
  - Fran: thrusters 95/65 lb (intermediate 75/55, beginner 45/35).
  - Grace: clean and jerks 135/95 lb (115/75, 75/55).
  - Isabel: snatches 135/95 lb.
  - Diane: deadlifts 225/155 lb (185/125, 115/75).
  - Elizabeth: cleans 135/95 lb.
  - Karen: wall-ball shots 20/14 lb to 10/9 ft (14/10, 10/6 lb ×75).
  - DT: 155/105 lb.
- **CrossFit.com daily workouts, Sept to Dec 2026** (the mainsite pattern for non-benchmark days):
  - Kettlebells: 53/35 lb (09-02); 70/53 lb (09-08); Helen 53/35 (11-09).
  - Wall ball 20/14 lb to 10 ft, box 24/20 in (09-18).
  - Dumbbells: 50/35 lb (09-19, 11-28, 11-30); DB farmers carry 70/50 (10-07).
  - Thrusters 95/65 (09-22, 09-29); overhead squats 135/95 (10-02).
  - Cleans:
    - power cleans 135/95 (10-09)
    - hang power cleans 115/75 (10-19)
    - hang power cleans building 135-185 / 95-125, with an intermediate option of 95-135 (11-18)
    - hang squat cleans building 95-165 (12-05)
  - Front-rack lunges 185/125 (10-14); deadlifts 185/125 (10-17).
  - Nancy 95/65 (10-16); Diane 225/155 (10-23).
  - Wall ball 30/20 lb (10-24).
  - Power snatch 155/105 with DB 35/20 lb (10-30); snatch 185/125 (11-10).
  - Fight Gone Bad (11-06): ball 20/14 lb, SDHP and push press 75/55, box 20 in.
  - Sandbag 150/100 lb (10-03); CHAD ruck 45/35 lb on a 20-in box (11-11); Andi 65/45 (09-11).
  - Split jerk at 75 % of 1RM (11-20).
- **CrossFit Games kg conversions**: the 2025-2026 Open and Quarterfinal scorecards give 95 lb = 43 kg, 135 = 61, 225 = 102. Games 25.1 gives DB 50/35 lb = 22.5/15 kg (theprogrm and wodconnect write-ups, and the games.crossfit.com recap). The Games rulebook PDF (games-assets.crossfit.com) could not be fetched from this environment.
- **CrossFit Level 1 Training Guide** (scaling: keep the stimulus, scale load first) and doc 12 of this folder (mainsite intermediate options are about 60-70 % of Rx, beginner about 35-45 %).
- **Unbroken-set tiers**: CrossFit's own stimulus notes ("a load you can do 15-20+ unbroken when fresh" for light, "sets of 5 or fewer" for heavy), already used by doc 14 and PLAN_RULES §5.3.

## 2. Kg conversions (as CrossFit writes them)

| lb | kg | | lb | kg |
|---|---|---|---|---|
| 45 | 20 | | 155 | 70 |
| 55 | 25 | | 185 | 84 |
| 65 | 29 | | 225 | 102 |
| 75 | 34 | | DB 50 / 35 | 22.5 / 15 |
| 95 | 43 | | DB 70 / 50 | 32 / 22.5 |
| 105 | 47.5 | | KB 53 / 35 / 70 | 24 / 16 / 32 |
| 125 | 57 | | Ball 20 / 14 / 30 | 9 / 6 / 14 |
| 135 | 61 | | Box 24 / 20 in | 61 / 51 cm |

Wall-ball targets are 10/9 ft, written as 3.05/2.74 m.

## 3. The Rx table in the app (men / women, kg; DB and KB per hand)

| Family | light (≥ 20 unbroken) | moderate (6-19) | heavy (≤ 5) |
|---|---|---|---|
| Barbell (thruster, clean, squat, lunge) | 43 / 29 | 61 / 43 | 84 / 57 |
| Barbell overhead (snatch, jerk, push press) | 34 / 25 | 61 / 43 | 84 / 57 |
| Sumo deadlift high pull | 34 / 25 | 43 / 29 | 61 / 43 |
| Deadlift | 61 / 43 | 84 / 57 | 102 / 70 |
| Dumbbell | 15 / 10 | 22.5 / 15 | 32 / 22.5 |
| Kettlebell | 16 / 12 | 24 / 16 | 32 / 24 |
| Medicine ball | 6 / 4 | 9 / 6 | 14 / 9 |
| Sandbag | 45 / 34 | 68 / 45 | 68 / 45 |

A named benchmark in the workout title or block notes wins over the tier:

| Benchmark | Load |
|---|---|
| Fran | 43/29 |
| Grace, Isabel, Elizabeth | 61/43 |
| Diane | 102/70 |
| DT | 70/47.5 |
| Karen | 9/6 kg ball |
| Nancy | 43/29 |
| Helen | 24/16 KB |
| Fight Gone Bad | 9/6 ball, 34/25 bar, 51 cm box |
| Andi | 29/20 |

Non-load standards are shown with the Rx:
- box jumps: 61/51 cm box
- wall balls: "to 3.05 m" / "to 2.74 m"

About 60 movements are mapped (`METCON_MOVES`). Any other loaded catalog move still gets a personal load.

Tier of a movement:
1. The plan's `tier` on the CondItem.
2. Else the movement's default (carries heavy, Turkish get-up light…).
3. Else, for barbells, from the reps: 15 or more is light, 5 or fewer is heavy.
4. Else moderate, which is CrossFit's Rx for DB, KB and ball movements.

## 4. The owner's load ("You", stored as `advKg`)

1. **The movement's last metcon load** in the past year (`Session.conditioning[].items[].loadKg`, logged by the live sheet's steppers, the History form, or log_session / update_session `movements`).
2. Else **`core.estimateLoad`** (Agent F, ratio table in `app/src/load-ratios.js`, method in doc 16). It uses the movement's own sets and known lifts first. Failing those, it uses a related lift (hang power clean ≈ 0.65 × back squat, DB thruster ≈ 0.4 × press per hand…), and as a last resort a bodyweight standard. The input is the metcon's reps per set at **RIR 3** (RIR 4 for sets of 5 or fewer), a pace that holds round after round. A move with no rep count uses the tier's reps: 20, 10 or 5.
3. Else **Rx × an experience factor**:
   - regular or advanced CrossFitter: 0.8
   - some experience or intermediate: 0.65
   - otherwise: 0.45
   - medicine balls use 1 / 0.75 / 0.5 instead
4. Else a light default for the implement.

The result is then:
- **capped at Rx**;
- **capped by the location's kit**: `dumbbellMaxKg`; `kettlebellsKg` picks the heaviest bell at or under the value, else the lightest;
- **rounded to the implement**: barbell 2.5 kg steps from a 20/15 kg bar, DB 2.5, KB standard sizes, balls to ball sizes, sandbag 5.

The result is never null for a loaded movement.

**The owner's W2 EMOM** (12 min: hang power clean 3, DB thruster 8, DB snatch 8, row 8 cal; home with DBs up to 30 kg and one 20 kg KB):

| Movement | Before any metcon log | After the 60 / 2×17.5 / 17.5 kg log |
|---|---|---|
| Hang power clean (heavy) | Rx 84 kg · You 62.5 kg (back squat 100×5) | You 60 kg |
| DB thruster (moderate) | Rx 2×22.5 · You 2×20 kg (press 55×5) | You 2×17.5 kg |
| DB snatch (moderate) | Rx 22.5 kg · You 20 kg | You 17.5 kg |
| Row | (no load) | (no load) |

The owner's real loads were 60, 2×17.5 and 17.5, so the estimate is within one step and their own log takes over from then on.

## 5. Caveats

- 125 lb is 57 kg, so the heavy barbell tier is 84/57, not 84/61.
- The light DB tier of 15/10 kg rounds CrossFit's 35/20 lb to metric dumbbells.
- The DB box step-over counts as a single dumbbell (CrossFit uses both styles).
- The ratios are rules of thumb (doc 16). The owner's own metcon log always wins.
- An unknown sex reads as male for Rx. Profiles normally have sex.
