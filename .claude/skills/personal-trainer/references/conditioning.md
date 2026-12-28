# Conditioning: HIIT, Metcons & the Hybrid Week

Rules for building HIIT/CrossFit-style metcons for a non-competitive hybrid athlete (gym + running + HIIT, often limited equipment) and scheduling them with strength and runs. Evidence is thin (small acute studies, retrospective injury surveys, case-based rhabdomyolysis data), so **safety rules are conservative**; logged results and RPE override population rules. Tags: **[MA]** meta-analysis/systematic review · **[RCT]** trial · **[OBS]** observational/case series · **[PS]** guideline or standard text · **[CF]** CrossFit's own published method or practice (L1 guide, CrossFit.com) · **[P]** practitioner heuristic. Sources: `docs/research/07-conditioning.md`, `10-crossfit-programming.md`, `12-crossfit-wod-analysis.md` (coded sample of CrossFit.com) `14-crossfit-refresh-2026-12.md`, and above all `21-crossfit-workouts.md` (1,090 CrossFit.com days 2024-2026, 688 coded metcons; it replaces the earlier samples where they differ). **The workouts to use are in `crossfit-workouts.md`.**

## Contents
1. Principles
2. Design recipe (stimulus → format → time → movements → load → scaling)
2a. The CrossFit workout: Part A (strength or skill) + metcon
3. Formats
4. Energy systems and work:rest
5. Dose, frequency and recovery
6. Movement selection and limited-equipment substitutions
7. Scaling and skill gates
8. Newcomer ramp-in and rhabdomyolysis safety
9. Weekly rotation (1-4 sessions)
10. Hybrid weekly scheduling (gym + running + HIIT)
11. Technique under fatigue, logging and benchmarks

---

## 1. Principles

1. **Stimulus first.** Name the job (sprint, short glycolytic, medium "classic", long aerobic, intervals), then pick format, time, movements and load to hit it. Scaling protects that stimulus. [CF]
2. **Write it down.** Every metcon gets a one-line stimulus with a time target and a load cue ("6-8 min; KB swings in 1-2 sets"). CrossFit.com attaches stimulus notes and intermediate + beginner versions to 100% of its workouts; 75% of conditioning pieces give a numeric time or split target. [CF]
3. **Varied ≠ random.** Rotate time domain, format and leading modality across days; never repeat the same shape back to back (0 of 50 consecutive mainsite day-pairs repeated format + modalities + time domain). [CF]
4. **Mechanics → consistency → intensity.** Intensity is earned; newcomers train scaled for ≥1 month. [CF]
5. **Real load or real gymnastics belongs in the metcon** once the skill gates (§7) are passed: 77% of CrossFit.com's mixed metcons have a barbell lift or high-skill gymnastics. Only newcomers keep fatigue on simple movements. [CF]
   No erg is needed: 77% of metcons have none and only 12% count calories. [CF]
6. **A metcon at RPE ≥8 is a hard day** (§10), and for a regular CrossFitter that is the point of the day: aim for RPE 8-9. RPE ≤7 is for deload or return weeks and newcomers.

## 2. Design recipe

**First choice: pick a workout from `crossfit-workouts.md`** (or their own in `metcons.json`) and keep it as the Rx workout it is: Rx loads and reps first, the client's own version ("you") beside it. Never pick, cut or soften a metcon to fit their numbers; that is what "you" is for. **A new one:** use the crossfit-metcon-builder skill, which designs, checks and logs it. Use this recipe when the client asks for something else, their kit doesn't fit, or they are in the ramp-in.

**Step 1. Purpose → clock and shape:**

| Purpose | Clock | Movements | Format | Feel |
|---|---|---|---|---|
| Sprint | ≤6 min | 1-2 | For Time | All-out, near-unbroken |
| Power / heavy | 6-12 min | 2, one bar | For Time, RFT, AMRAP; EMOM or every X min for 1-3 reps | The bar is the limit: small sets, short rests |
| Classic (default) | 8-15 min | 2-3 | For Time / RFT first, AMRAP second | First round hard but possible, round 2 hurts |
| Long | 15-25 min | 3-4 | RFT, chipper | Lighter, more running, never stop |
| Intervals | bouts of 1-5 min | 1-3 | Work / planned rest | Every round within 5% of the first |

CrossFit.com's pattern: **short = heavy, two movements, no machine; long = lighter, more movements, more running.** [CF]

**Step 2. Priority.** *Task* (fixed work, score = time; cap 1.25-1.5× expected) or *time* (fixed clock, score = rounds; self-limiting, best for newcomers).

**Step 3. Estimate the time:** reps × seconds per rep under fatigue + 12 s per station change, ±15%. Per rep: thruster 4 · power clean 4.4 · clean and jerk 6 · power snatch 3.8 · deadlift 3.3 · front squat 4 · push press 2.8 · DB snatch 3 · KB swing 2.6 · wall ball 3.4 · burpee 4.3 (bar-facing 5.2) · strict pull-up 3.5 · strict HSPU 5.5 · toes-to-bar 5 · push-up 2.4 · pistol 4 · wall walk 14 · row or bike 4.4 a calorie · run 400 m ≈ 2:00. Heavy bars (≥68% 1RM) ×1.6. Outside the band → change the reps. (`docs/research/21` §4)

**Step 4. Movements** (§6): two or three; a fourth only past 12 minutes. At least one barbell lift or strict-gymnastics move in most metcons; pair weightlifting + gymnastics by default, weightlifting + run next, two lifts on one bar third. Complement functions (lower + upper, push + pull); overlap only on purpose. An erg is a real dose (15-30 cal or 250-1,000 m beside a real lift), never "12 calories". Core only as a real task (toes-to-bar, L-sit), never a 10-rep filler.

**Step 5. Load, written as unbroken-set size** [CF definitions]:

| Load | Could do unbroken (fresh) | Use for | Typical cue |
|---|---|---|---|
| Light (35-50% 1RM) | ≥20 reps | Sprint, long; barbell cycling | "first set unbroken; sets ≥10 later" |
| Moderate (50-65%) | 6-19 reps | Classics, most metcons | "2-3 sets per round" |
| Heavy (65-75%; EMOM 70-80%) | ≤5 reps | Power metcons, 30-60 reps in total | "singles or doubles, rest ≤20 s" |

About 31% of CrossFit.com's metcons are heavy or power [CF]: with two metcons a week, about one of them. Not within 48 h of heavy work on the same pattern. The workout is written at Rx; the client's own load beside it comes from their 1RM, with Rx as the ceiling.

**Step 6. Scaling** (§7): write a scaled line that keeps the same clock and feel.

## 2a. The CrossFit workout: Part A + metcon

| Part | Time | What |
|---|---|---|
| Warm-up | 8-10 min | raise → the day's movements light → 1-2 build-ups |
| **A: one lift or skill** | **10-20 min** | fresh, 1 movement (or 2 alternated), never to failure |
| **B: the metcon** | **6-20 min of hard work** | RPE 8-9 for regular CrossFitters |
| Cool-down | 3-5 min | optional |

A strength or skill part before every metcon is a common gym format and a client choice; CrossFit.com does it on only 2% of days and its staff warn that each part can blunt the other [CF]. So keep A short and let it help or leave B alone.

**Part A menu** (rotate the kind; repeat a lift only as a clear progression):
- **Strength:** front squat, press, bench, weighted pull-up, deadlift: 4-5 × 2-5 at 80-90%, rest 2-3 min. Not a lift trained heavy in the last 48 h.
- **Power:** clean, snatch, clean and jerk, push press or jerk: 6-10 × 1-3 at 70-85%, every 60-120 s. Stop at the first slow or ugly rep.
- **Gymnastics:** strict or weighted pull-ups, chest-to-bar, strict HSPU, toes-to-bar, dips, pistols, L-sit: 4-6 sets, 1-3 reps short of failure.
- **Skill:** double-unders, kipping, handstand walks: only if they want them and pass §7.
- **Not a default:** handstand holds before every metcon. They tire the shoulders and never progress.
- **Fit it to B:** use the workout's "A" lifts in `crossfit-workouts.md`, or a pattern B leaves alone; B's own lift only when it comes back much lighter.

**Choosing the metcon:**
- Two CrossFit days: one ≤10 min (power, sprint or a short classic) and one 11-20 min, of different types, at least one with a barbell, at most one with an erg.
- Over four weeks (8 metcons): about 2 short, 4 classic, 1 long, 1 interval; ≥2 heavy or power; ≥4 without an erg; one benchmark.
- No repeat within 3 weeks except a planned retest; no lead movement on two CrossFit days in a row.
- Give each one a goal time or rounds, a break plan ("sets of 7-7-7"), and one scaling line.
- For a new strict skill (HSPU, pistols) test a comfortable set first; their "you" version starts at half the "you" reps listed. The Rx line stays.

**A bad metcon** (don't write it; fix it if you see it): erg calories + light dumbbells + abs · every load liftable 20+ times fresh and no gymnastics or sprint · RPE ≤7 for a regular CrossFitter outside a light week · under 8 minutes without a heavy bar · an EMOM of light work with more than half the minute resting · a movement that could be swapped at random without changing anything.

## 3. Formats

| Format | Structure | Use | Rule |
|---|---|---|---|
| For Time / RFT | Fixed work as fast as possible | Short, medium, benchmarks | Always cap (1.25-1.5× expected) |
| AMRAP | Max rounds + reps in fixed time | Medium/long, mixed ability | Score rounds + reps; pace the first 2 min |
| EMOM / E2MOM / E3MOM | Work at the top of each 1-3 min | Heavy singles to triples, skill; not light conditioning (the same work felt like RPE 4 as an EMOM, 7 for time) | Work ≤40 s of each minute (≥20 s rest) |
| Intervals | Fixed work : fixed rest | Targeting a system (§4); runners | Even pacing; rest stays honest |
| Chipper | Long list, once through | Long, experienced athletes only | High eccentric volume: not in ramp-in (§8) |
| Tabata | 8 × 20 s / 10 s | Erg or simple moves, ≤2-3 blocks | Original: ~170% VO2max on a cycle ergometer (Tabata 1996 [RCT]); no barbells/skills |
| Finisher | 5-10 min after an upper-body gym day | Optional | One purpose (bike sprints, 200 m runs, strict-gymnastics EMOM); after heavy squats or deadlifts: none |

## 4. Energy systems and work:rest

| Target | Bout | Effort | Work:rest | Volume | Example |
|---|---|---|---|---|---|
| Alactic sprint | 6-10 s (≤15) | All-out | 1:10-1:20 | 6-10 reps | 8 × 8 s bike / 2 min easy |
| Glycolytic | 15-60 s (to 2 min) | RPE 9 | 1:3-1:5 (1:2 for 20-30 s in fit people) | ≤6-8 min total work | 6 × 30 s row / 2 min |
| VO2max / aerobic power | 2-5 min, or 30/30s | RPE 8, 90-95% HRmax | 1:1-1:0.5 | 12-24 min work | 4 × 4 min / 3 min; 2 × (10 × 30/30) |
| Threshold | 5-20 min | RPE 6-7 | 1:0.2-1:0.5 | 20-40 min work | 3 × 8 min row / 2 min |
| Aerobic base | 20-60 min | RPE 3-4 | none | 1-3/week | 30-45 min easy bike/row/run |

Ratios: NSCA table; Buchheit & Laursen 2013 [PS]. No interval structure clearly beats another for time ≥90% VO2max (2026 network meta-analysis, 19 studies [MA]): pick by equipment and feasibility. For intervals, bout length sets the time domain, not session length.

## 5. Dose, frequency and recovery

| Level | Metcons/HIIT per week | Notes |
|---|---|---|
| Newcomer (none, or >4 weeks off) | 1 in weeks 1-2, then 2 | Ramp-in §8 |
| Some experience | 2 | One short/medium metcon + one interval or long piece |
| Regular (≥6 months) | 2-3 (4 if running ≤2/week) | At most two at RPE 8-9; the rest easier |

- **Frequency.** 2-3 HIIT sessions/week is the usual effective range; weekly dose matters more than frequency [MA]. Quality runs count toward the same budget.
- **Recovery ≥48 h** between hard sessions loading the same tissues or system, metcon ↔ quality run included. Performance, CK and liver enzymes normalise by ~48 h after single CrossFit workouts (Timón 2019) and a strength-power microcycle (2026) [OBS]; a 68-study scoping review says 48-72 h, with muscle-damage markers lagging performance [MA].
- **Very-high-intensity time:** keep work >90% HRmax at about 30-40 min/week (Les Mills, n=35, industry-funded: weak, sensible ceiling) [P].
- **Deload** with the strength deload (every 4-8 weeks): ~half metcon volume, RPE ≤7, no new movements.

## 6. Movement selection and limited-equipment substitutions

**Modalities:** **M** monostructural (run, row, bike, ski, jump rope); **G** gymnastics/bodyweight (pull-up, push-up, burpee, air squat, sit-up, box jump, lunge, HSPU, T2B); **W** external load (barbell, DB, KB, med ball, sandbag, carries). In 688 CrossFit.com metcons: no erg 77%, no cyclical work at all 53%, calories 12%; mostly two or three movements, and nearly every triplet is a different combination.

**Pattern rules:**
- Complement functions; avoid unplanned stacks: hinge + hinge + grip (swings + deadlifts + rowing), pull + pull + grip (pull-ups + row + T2B), quad × 3 (thrusters + wall balls + box jumps), overhead × 2 (push press + HSPU). CrossFit uses deliberate "redundancy" as a named, occasional stimulus; for a hybrid athlete, avoid it on the day before or after a leg day or a quality run.
- Respect the strength day: after heavy squats → upper + cyclical; after heavy deadlifts → no swings, cleans or high-rep hinging; after heavy pressing → no burpee/dip/HSPU stacks.
- Rotate patterns day to day: the mainsite switches to lower body and trunk after two upper-body days. [CF]
- **Runners:** in high-mileage weeks, or with shin, calf or Achilles issues, use bike, row, ski, or DB/bodyweight instead of running and jumping in metcons.

**Substitutions** (keep function, range of motion and time; swap cyclical work by **equal time**, not distance):

| Prescribed | Dumbbell/KB home gym | Bodyweight / outdoors only |
|---|---|---|
| Row / bike / ski (per ~1 min) | Run 200-250 m, 60-80 jump-rope singles, or 40 s DB/KB swing-burpee mix | Run, shuttle runs, 12-15 burpees, step-ups |
| Run 400 m (≈2 min) | Rope 2 min, or row 500 m / bike 1 km | Shuttle runs 2 min, stair or hill repeats |
| Barbell thruster / clean / snatch | DB thruster / DB hang clean / DB snatch (light: ≥20 unbroken) | Air squat + pike push-up / broad jump / burpee |
| Deadlift | DB or KB deadlift, single-leg RDL | Hip hinge good morning, glute bridge, backpack DL |
| Wall ball | DB thruster or goblet squat + push press | Squat jump + push-up |
| KB swing | DB swing, band pull-through | Glute bridge, broad jump |
| Pull-up / C2B | Band pull-up, ring/TRX/towel-door row, DB row | Table or bar row; otherwise drop the pull and say so |
| T2B / GHD sit-up | Hanging knee raise, V-up | Sit-up, hollow rock (cap reps) |
| HSPU | Pike push-up feet on box, DB push press | Pike push-up |
| Box jump | Step-up, low-box jump with step-down | Stair step-ups, squat jump |
| Double-under | Singles ×2-3 or same time | Pogo hops, jumping jacks |
| Sandbag / carry / sled | DB farmer or goblet carry; DB lunge | Backpack carry; hill sprint |

## 7. Scaling and skill gates

**How the mainsite scales** [CF]: every day had an intermediate and a beginner version. Intermediate was "as Rx" on 29% of days (heavy days with relative loads, erg/run intervals, some benchmarks); otherwise ≈60-70% of Rx load with modest volume cuts. Beginner versions changed volume 81% of the time, swapped the movement 71%, cut load 67%, and changed range or standard 8%. Beginner loads ran ≈35-45% of Rx, with volume about 30-70% of Rx. Time targets stayed the same.

**Ladder (in order):**
1. **Load first**, set by unbroken-set size (§2): the first round must be completed without failure or broken form. Newcomers usually start at <50% of Rx. When unsure, scale more. [CF L1]
2. **Volume:** reps, rounds, distance or time down 25-50% to fit the clock (beginners: about half for ≥2 weeks). [CF L1]
3. **Movement:** substitute last, keeping body part, function, range and plane (§6). Prefer the same movement unloaded or with a reduced range over a different one.
4. **Range or standard:** box height, target, incline push-ups.
5. **Cap:** score at the cap is fine.
- **No progressive scaling** for beginners or intermediates (lowering the weight mid-workout so an exhausted athlete never stops): let them rest instead. [CF L1]
- Write `scaling` as change + target ("2 rounds, 12 kg KB: still ≤10 min").
- Rx loads (24/16 kg KB, 9/6 kg wall ball, 43/29 kg barbell, 22.5/15 kg DB) are for experienced athletes, not defaults.

**Write both loads for every loaded move: "Rx · You"** (owner request 2026-12; full table and sources in docs/research/15-crossfit-loads.md).

- **Rx** is CrossFit's standard for the movement's tier (§2: light ≥20 unbroken, moderate 6-19, heavy ≤5), in men/women kg, per hand for DB/KB:

  | Implement | light | moderate | heavy |
  |---|---|---|---|
  | Barbell | 43/29 | 61/43 | 84/57 |
  | Snatch, jerk, push press | 34/25 | 61/43 | 84/57 |
  | Deadlift | 61/43 | 84/57 | 102/70 |
  | DB | 15/10 | 22.5/15 | 32/22.5 |
  | KB | 16/12 | 24/16 | 32/24 |
  | Ball | 6/4 | 9/6 | 14/9 |

  - Box: 61/51 cm.
  - Wall ball: to 3.05/2.74 m.
  - A named benchmark keeps its own load:
    - Fran: 43/29
    - Grace, Isabel, Elizabeth: 61/43
    - Diane: 102/70
    - DT: 70/47.5
    - Karen: 9/6 kg ball
- **You** is the client's load:
  1. Their last logged load for that movement in a metcon.
  2. Else a load from their lifts (`trainer.py estimate`, the ratio method in programming.md §4) at the metcon's reps with 3-4 reps in reserve.
  3. Else Rx × 0.8 for a regular CrossFitter, 0.65 for some experience, 0.45 for a beginner.

  Then cap it at Rx and at the heaviest DB or KB they own, and round to real plates and bells.
- Write the loads in the workout: "3 hang power clean (Rx 84 · you 60 kg)", "8 DB thrusters (Rx 2×22.5 · you 2×17.5 kg)". When logging, record the load used for each movement so the next metcon starts from it.

**Skill gates** (before the movement goes into a timed piece):

| Movement | Gate | Otherwise |
|---|---|---|
| Kipping pull-ups / T2B | ≥5 strict pull-ups, pain-free shoulders, solid hollow/arch swing [P] | Strict/banded pull-ups, rows |
| Butterfly, muscle-ups | Proficient kip, ≥8-10 strict pull-ups (+ ≥5 strict ring dips) | Pull-up + dip |
| Olympic lifts at speed | Coached technique; ≤60% 1RM under fatigue | DB/KB variants |
| Double-unders | 10-20 in a row consistently | Singles |
| HSPU | 10 good pike push-ups, comfortable inverted | Pike push-ups |
| Box jumps (high reps) | Step down every rep; rebounds only for experienced athletes; avoid with Achilles/calf issues | Step-ups |
| GHD sit-ups | Not in first 4 weeks; then partial range (to parallel), ≤10-15 reps, build slowly [CF L1] | Sit-ups |
| Ring dips | ≥10 strict bar dips, pain-free | Bar dips, push-ups |

HIFT injuries: 3.2/1,000 h, spine 27%, shoulder 26%, knee 16% (2021 meta-analysis [MA]); kipping, ring dips and muscle-ups carry the most shoulder risk.

## 8. Newcomer ramp-in and rhabdomyolysis safety

**Who:** no conditioning history; >4 weeks off; back from illness; any new high-rep movement (a runner's first high-rep pull-up day counts); a session far above their recent norm. CrossFit's L1 names fit people new to CrossFit, returners and experienced athletes who jump in volume as the **highest-risk** groups, because they can produce enough intensity to hurt themselves. Novices in an 8-week CrossFit start-up had 9.5 injuries/1,000 h vs 0.7-3.3 in experienced cohorts (Larsen 2020 [OBS]).

| Phase | Sessions/week | Work time | Effort | Per-movement cap per session | Excluded |
|---|---|---|---|---|---|
| Weeks 1-2 | 1-2 | 8-12 min | RPE ≤7 | ≤30-50 reps (≤20-30 eccentric-heavy: pull-ups and jumping pull-ups, push-ups, lunges, box jumps, wall balls) | chippers, GHD, to-failure / "death by", negatives, heat |
| Weeks 3-4 | 2 | 12-20 min | RPE ≤8 | ≤75 (≤40-50 eccentric-heavy) | chippers, GHD |
| Week 5+ | §5 | any | any | session volume +≤20-30%/week | new movements start ≤20-30 reps |

Caps are heuristics [P], consistent with CrossFit's rule: halve intensity and volume for ≥2 weeks, scale for ≥1 month, "multiple months" scaled is normal [CF L1]. CrossFit.com beginner options sometimes still list 25-36 jumping pull-ups or 50 sit-ups: our caps win.

**Risk drivers** (Hopkins 2019 case series: 11 of 523 CrossFit-injured patients at one centre [OBS]; 26-study review of 63 HIFT cases [MA]; CHAMP 2025 guideline [PS]): unaccustomed volume, eccentric emphasis (jumping pull-ups, GHD), heat, dehydration, recent illness, alcohol, stimulants, statins, sickle-cell trait, return after a layoff. Cases occur in both first-timers and experienced athletes.

**Red flags, taught once** (full list: `safety-and-scope.md` §2): pain, swelling or weakness far out of proportion 1-3 days later, a limb that won't straighten, dark or little urine → **same-day urgent care**. Dark urine is not required. Never "push through".

## 9. Weekly rotation (1-4 sessions)

| Metcons/week | Slot A | Slot B | Slot C | Slot D |
|---|---|---|---|---|
| 1 | Rotate weekly: classic 8-15 → power 6-12 → long or intervals 15-20 | | | |
| 2 | Power, sprint or short classic ≤10 (barbell) | Classic, gymnastics, intervals or long 11-20 | | |
| 3 | Short, heavy ≤10 | Classic 11-15 | Intervals or long 16-25 | |
| 4 (regulars, running ≤2/week) | Short, heavy | Classic | Intervals / long | Easier: skill or steady erg, RPE ≤7 |

**Rules:**
1. Consecutive metcons never share type + lead movement + time domain; vs last week change at least one of them.
2. With 2+ a week, ≥2 time domains. Barbell in most weeks' metcons, strict gymnastics in every two-week span.
3. A heavy metcon sits ≥48 h from heavy work on the same pattern.
4. Place metcons by §10. Order within a session: strength → metcon.
5. Clean, snatch, jerk and front squat fit Part A of CrossFit days; keep the main back squat and deadlift progress on gym strength days, where no metcon follows.

Example, 2/week: W1 = press 5 × 3 + DT (~12 min); weighted pull-up 5 × 3 + Diane (~6). W2 = power snatch 8 × 2 + deadlift and push-up 4 rounds (~11); front squat 4 × 4 + 50 power cleans (~6). W3 = bench 5 × 3 + Strict Nicole (20); overhead press 5 × 3 + Sham (~10).

## 10. Hybrid weekly scheduling (gym + running + HIIT)

**Classify:** **Hard (H)** = heavy lower/full-body strength, quality run (tempo, threshold, intervals, hills, TT), long run, metcon/HIIT at RPE ≥8. **Moderate (M)** = upper-body strength, moderate full-body, aerobic intervals RPE 6-7. **Easy (E)** = easy run, zone 2, mobility, skill.

**Rules:**
1. Hard sessions/week: novice ≤2, intermediate ≤3, advanced ≤4. Never two hard sessions in a row loading the same tissues or system; ≤2 hard days in a row.
2. No heavy legs or running-heavy HIIT in the 24 h before a quality or long run. Intervals and hard runs go ≥24-48 h from heavy legs, or stacked on one day 3-6 h apart (intermediate+, priority first).
3. Day after the long run: easy or upper-body only.
4. Pairings:

| Combination | OK? | How |
|---|---|---|
| Upper strength + any run | yes | Either order |
| Lower strength + easy run | yes | Priority first; ideally 3-6 h apart |
| Lower strength + quality run | stacked only (intermediate+) | Priority first, 3-6 h apart |
| Strength + short metcon (6-15 min) | yes | Strength first; the metcon avoids the lift just trained or uses it much lighter |
| Quality run + metcon | no | Separate days |
| Long run + anything hard | no | Alone, or + mobility/light upper |

5. **Interference** [MA]: concurrent training doesn't blunt max strength or hypertrophy overall; same-session work can blunt explosive strength and trained lifters' lower-body strength; the cardio mode (running vs cycling) made no difference (Schumann 2022; Petré 2021; details `running.md` §11). So at ≥3 runs or ≥30 km/week, or conditioning ≥2/week: lower-body strength about 6-12 hard lifting sets/muscle/week (≈10-14 counting a leg-heavy metcon as 1-3 sets; upper body ~10-16; +1 RIR on leg lifts within ~24 h of a hard metcon; `docs/research/19`, `20`), bike/row metcons to limit impact, and hard sessions 3-6 h or a day apart.
6. **Priorities by goal:**
   - **Strength/muscle:** 3-4 strength sessions, 1-2 easy runs or zone 2, 0-1 short metcons.
   - **Race:** 3-5 runs (1-2 quality + long), 2 strength, 0-1 low-impact metcon.
   - **General fitness / fat loss:** 2-3 strength, 1-2 runs, 1-2 metcons, plus steps.
   - **CrossFit twice a week (5 days):** gym lower → easy run → CrossFit 1 → gym upper → CrossFit 2 → rest day; ≥48 h between the two metcons.
   - **Conditioning-led:** 2-3 strength + metcon sessions (strength first), 1 interval session, 1 easy aerobic.
   - ~2 exposures/week per modality to progress, 1 to maintain.

**Template weeks** (order = rotation order; 3-day rows assume non-consecutive days; check rules 1-3 after any reorder). With 3 hard days in ≤5 sessions one hard-hard adjacency is unavoidable: put it at the week boundary (long run last) with a rest day after the long run. With exactly 2 strength sessions, "upper" and "lower" are full-body days biased that way (`programming.md` §7), so every pattern is trained twice:

| Days | Balanced hybrid | Running priority | Strength priority | Conditioning priority |
|---|---|---|---|---|
| 3 | Full-body A + short metcon (H) · Full-body B + easy run (M) · Quality run or run/walk (H/E) | Quality run + upper (H) · Full-body + easy run (M) · Long run (H) | Full-body A · B · A′, each + optional 10-min easy run or short metcon | Strength + short couplet (H) · Intervals bike/row (M) · Strength + medium triplet (H) |
| 4 | Long or quality run (H) · Upper + easy run (M) · Lower/full-body + medium metcon (H) · Easy run + core (E) | Quality run (H) · Full-body A + easy run (M) · Long run (H) · rest day · Full-body B + strides (M) | Upper (M) · Lower (H) · Upper + easy run (M) · Lower (H) | Squat + press + short metcon (H) · Intervals + skill (M) · Hinge + pull + medium metcon (H) · Long easy aerobic (E) |
| 5 | Quality run (H) · Upper + easy run (M) · Lower + short metcon (H) · Easy run + strides (E) · Long run (H) | Quality run (H) · Full-body A (M) · Easy + strides (E) · Full-body B + easy run (M) · Long run (H) | Upper · Lower · Zone 2 · Upper + short metcon · Lower | Strength + metcon ×3 (H) on non-consecutive days · Interval run (H) · Long aerobic (E); advanced only |

## 11. Technique under fatigue, logging and benchmarks

- Use only movement standards the person already owns. Teach: **"If form breaks, rest or scale mid-workout."** End the piece if form stays unsafe [CF L1]. Cap fatigued hinge reps for non-experts at ≤30-50 at moderate load; no high-rep loaded spinal flexion. Traffic-light pain rules apply mid-metcon.
- **Log:** format, movements with load/reps, result (time, rounds + reps, calories, or "capped at X"), scaled (how), session RPE.
- **Benchmarks/retests:** the mainsite retested something on 32% of training days (~1.6/week); median gap ~7 months; the shortest were strength lifts (8-16 weeks) and Fight Gone Bad (~10 weeks). Named benchmarks: 19% of days. [CF] Here: retest one logged metcon every 6-12 weeks, outside the ramp-in, done exactly as before (same movements, loads, standards, cap). Build them from the person's kit, using the *shape* of a named one (a short couplet like Fran, a 20-min bodyweight AMRAP like Cindy).
- **Progress:** same work, same RPE, faster or more rounds; less scaling. **Fatigue:** RPE +1-2 for the same work, scores falling 2+ sessions, poor sleep, joint aches → cut conditioning volume or deload (§5).
- **Warm-up:** general raise → the day's movements light → 1-2 build-ups.
