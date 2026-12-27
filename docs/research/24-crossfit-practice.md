# C. Practice and science: speeds, loads, week design

**How to read this.** No mark = I read the paper or page. **[S]** = search snippet or abstract summary only. **[E]** = my own estimate.
**Not reachable:** BarBend, BoxRox, Boxlife, Squarespace-hosted sites (direct fetches blocked), PubMed pages, PeerJ, the Journal of Human Kinetics PDF. After those refusals I did not try the other commercial sites, so everything from Invictus, HWPO, Mayhem, Linchpin and Street Parking is [S]. For CompTrain I found only Bergeron's older gym template; for PRVN nothing usable.

## 1. Movement speeds

### What has been measured
- Fran, 95 kg athlete, 3:42: thrusters 0.50 reps/s in all rounds; butterfly pull-ups 0.75-0.80, kipping 0.58-0.62, strict 0.53 reps/s for 9. Transitions averaged 6 s, breaks 15 s ([Mangine 2022](https://www.frontiersin.org/articles/10.3389/fspor.2022.949429/full)).
- Open 20.1 (8 ground-to-overhead 43 kg + 10 bar-facing burpees): athletes finishing in 9:00, 10:06 and just outside 15:00 cycled the bar at 0.42 / 0.38 / 0.23 reps/s and burpees at 0.33 / 0.31 / 0.23. Station changes took 1.8-4.6 s (same paper).
- EMOM with "as fast as possible" sets: 4 power cleans at 61 kg ≈ 11 s, 8 kipping pull-ups ≈ 15 s, 6 DB thrusters ≈ 14 s, 10 burpees ≈ 30 s. **The same work done continuously took 11:48 instead of the ~6 min those sets add up to** ([EMOM vs RFT, 2024](https://www.frontiersin.org/articles/10.3389/fphys.2024.1511961/full)). Fresh speeds therefore underestimate a real metcon by about half.
- [Open norms 2011-2022](https://www.mdpi.com/2075-4663/11/2/24) give whole-workout percentiles, which I used to calibrate fatigued speeds. Example: 7 min of burpees, male median 101, 80th percentile 113.

### Table (sec per rep)
Fresh = inside an unbroken set. Fatigued = net time in a hard metcon, short breaks included, station changes excluded. Full list and per-item sources are in `C-speeds.json`.

| Movement | Fresh | Fatigued | Per 10, fatigued | Basis | Conf. |
|---|---|---|---|---|---|
| Thruster 40-43 kg | 2.1 | 4.0 | 40 s | measured + Open | high |
| Power clean ~60 kg | 2.8 | 4.4 | 44 s | measured + Open | medium |
| Hang power clean | 2.4 | 3.8 | 38 s | [E] | low |
| Clean and jerk ~60 kg | 4.0 | 6.0 | 60 s | Grace norms | high |
| Heavy single, 75%+ | 8-10 | 15-18 | – | [E] | low |
| Power snatch 35-40 kg | 2.4 | 3.8 | 38 s | [E] + Open | medium |
| Deadlift ~100 kg | 2.2 | 3.3 | 33 s | [E] + Open | medium |
| Front / overhead squat | 2.6 / 2.8 | 4.0 / 4.2 | 40 s | [E] | low |
| Push press / push jerk | 1.8 / 2.0 | 2.8 / 3.0 | 29 s | [E] + Open | medium / low |
| DB snatch 22.5 kg | 2.0 | 3.0 | 30 s | [E] + Open | medium |
| DB thruster 2x22.5 | 2.3 | 4.0 | 40 s | measured | medium |
| Devil press | 5.0 | 7.5 | 75 s | [E] | low |
| KB swing | 1.9 | 2.6 | 26 s | [E] + Helen norms | medium |
| Wall ball 9 kg | 2.4 | 3.4 | 34 s | [E] + Open | medium |
| Burpee | 3.0 | 4.3 | 43 s | measured + Open | high |
| Bar-facing burpee | 3.6 | 5.2 | 52 s | measured | high |
| Push-up | 1.3 | 2.4 | 24 s | [E] + Open | medium |
| Pistol / air squat | 2.8 / 1.3 | 4.0 / 1.8 | 40 / 18 s | [E] | low / medium |
| Sit-up / V-up | 2.0 / 1.9 | 2.8 / 3.0 | 29 s | [E] | low |
| Lunge, per step | 1.6 | 2.3 | 23 s | [E] | low |
| Box jump / DB step-up | 2.0 / 2.6 | 2.8 / 3.6 | 28 / 36 s | [E] + Open / [E] | medium / low |
| Rope single | 0.5 | 0.7 | 7 s | [E] | medium |
| Kipping pull-up, C2B, T2B, HSPU | 1.6-2.4 | 2.6-4.0 | – | reference only (strict only here) | mixed |

**Strict gymnastics.** I found no timing study of strict toes-to-bar, HSPU or dips inside metcons, so only one figure here (fresh pull-up) rests on data:

| Movement | Fresh | Fatigued | Sustainable set, rounds 1-5 | Total in one metcon |
|---|---|---|---|---|
| Strict pull-up | 2.0 | 3.5 | 4-7 | 25-40 |
| Strict chest-to-bar | 2.4 | 4.5 | 2-5 | 15-25 |
| Strict toes-to-bar | 3.0 | 5.0 | 3-6 | 20-35 |
| Strict HSPU | 2.5 | 5.5 | 2-4 | 10-25 |
| Ring dip | 2.2 | 4.0 | 3-6 | 20-35 |
| Bar dip | 1.9 | 3.2 | 5-10 | 30-50 |

Set sizes and totals are all [E]. The rule used is 35-50% of the fresh max per set; **test the strict HSPU max first**. In Open 19.3 the median man scored 96 reps; by my reading of the scoring, 90 came before the strict HSPU, so he managed about six ([norms](https://www.mdpi.com/2075-4663/11/2/24)).

**Ergs.** Row 11-16 cal/min in a repeatable metcon [E]. The PM formula ([Concept2](https://www.concept2.co.uk/service/monitors/pm2/how-to-use/using-display-options) [S]: 4 x W/1.1639 + 300 cal/h) puts 13/min at about 2:15/500 m, 16.6 at 2:00 and 20 at 1:50. Bike 10-16 cal/min [E], low confidence: the model is unknown, so calibrate on logs.
**Runs, per 400 m [E]:** 200s at 90-115 s, 400s at 95-120 s, 800s at 105-130 s, easy 135-155 s.
**Station change:** 3-6 s in a gym; 8-12 s at home; 10-15 s onto an erg; 25-45 s for a plate change [E, except the gym value].

### Does it predict?
Fatigued speeds + 6 s per change gave a mean predicted/observed ratio of 1.05 (SD 0.15, range 0.84-1.31) against the median in 18 workouts: 16 Open or benchmark workouts and two lab metcons. 14 of 18 were within 20%. This is a fit check, not an independent test, because part of the table was tuned on the same data. It overestimates fast, light work (Fran, 13.2) and underestimates grinders (12.3).

## 2. Load and effort


| Type | Load, % of that lift's 1RM | Set size | Time |
|---|---|---|---|
| Light cycling | 35-50% | 10-20 | 5-12 min |
| Moderate | 50-65% | 5-10 | 6-15 min |
| Heavy metcon | 65-75% | 2-5 | 6-14 min |
| Power EMOM / interval | 70-80% | 1-3 per 60-90 s | 10-16 min |
| Strength part | 80-90% | 1-4, rest 2-4 min | 15-22 min |

Anchors:
- 3 rounds of 20 wall balls + 20 power cleans at **40%** took trained men 8:54, with lactate 18 mmol/L ([48 h recovery study](https://pmc.ncbi.nlm.nih.gov/articles/PMC6786329/)). Light is not easy.
- Experienced male functional-fitness athletes average ~101 kg in the clean and jerk, so 60 kg is about **60%** for them ([load study 2026](https://www.mdpi.com/2075-4663/14/3/108)), and a larger share for a lighter athlete.
- In that 8-week trial (22 experienced athletes), only the group using loads set from **their own 1RM** significantly improved back squat and clean. Small study, but it supports % loads over copied Rx.
- Peak power in the power clean and hang power clean comes at **≥70%** ([Soriano meta-analysis](https://link.springer.com/article/10.1007/s40279-015-0341-8) [S]).
- Power cleans at **80%** in sets of 6 held power with 20-40 s between reps, but not when done straight through ([Hardee](https://pubmed.ncbi.nlm.nih.gov/23121475/) [S]). This is the case for EMOMs and quick singles.
- Invictus sessions [S]: every 90 s x10, 2 power clean and jerks at **70-80%**; 12 sets building 50→75%; 3 min windows of barbell then max burpees, 2:00 rest ([one of several posts found](https://invictusfitness.com/?p=113765)).
- Squat+press+deadlift total explained 77% of Grace and 42% of Fran, nothing in Cindy ([Butcher 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4527742/), n=14).

### Power and heavy metcons (no erg needed)
Average output is load x reps / time, so heavier only wins if rest does not balloon. Example [E]: 30 clean and jerks at 60 kg in 3:30 = 8.6 kg·reps/s; at 75 kg in 5:30 = 6.8. Three forms [E]:
1. **Sprint barbell**, 55-65%, 30-45 total reps, 2-6 min (Grace type).
2. **Heavy couplet or complex**, 65-75%, 2-5 reps a set, 5-8 rounds, 8-14 min. DT's standard 70 kg can be 75-80% of a lighter athlete's clean: start lower.
3. **Power intervals**, 70-80%, 1-3 reps every 60-90 s, or 1-2 min hard with 1-2 min off, 4-8 rounds. Stop adding load when speed drops.

### Format changes effort
Identical work felt like RPE 4 as an EMOM, but averaged 7 and **peaked at 9** for time (lactate 6.5 vs 11.2, HR 82% vs 91% of max; [2024 study](https://www.frontiersin.org/articles/10.3389/fphys.2024.1511961/full)). An EMOM with 30 s rest is skill work unless load or reps make it hard. An RPE 7 cap on the whole-session rating removes the hard finish.

## 3. The week: 2 strength + 2 CrossFit + 1 easy run

**What the evidence says**
- In trained lifters, concurrent endurance work cost some lower-body 1RM gain (ES -0.35). The cost appeared **only when both were in the same session** (-0.66 vs -0.10) ([Petré 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8053170/)). These are mostly classic endurance studies, not CrossFit.
- Another review also found a lower-body cost in men (-0.43), but no difference by training status ([2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC10933151/)). Schumann's found no loss of maximal strength or muscle, only of explosive strength, mainly same-session ([S](https://pubmed.ncbi.nlm.nih.gov/34757594/)). So the reviews conflict.
- HIIT did not reduce muscle or upper-body strength; lower-body cost ES -0.25 ([Sabag](https://pubmed.ncbi.nlm.nih.gov/29658408/) [S]).
- Lifting first gives ~7% better lower-body dynamic strength than endurance first ([Eddens](https://pubmed.ncbi.nlm.nih.gov/28917030/) [S]).
- Snatch singles at 80% + touch-and-go sets + a 10 min AMRAP, then another hard session 24 h later: squat power was back to baseline 24 h after each ([Tibana 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4924482/), n=9). After two other metcons, CK and trunk endurance were off at 24 h and back at 48 h ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC6786329/)). Fran may need more than 24 h ([S](https://www.pubmed.gov/38194958/)).
- Sets to failure slow recovery by 24-48 h ([S](https://pubmed.ncbi.nlm.nih.gov/28965198/)).

**Does this justify an RPE 7 cap? No.** Costs are small to moderate, mostly lower-body, and linked to same-session stacking and failure. No study I found tested an RPE cap. Limit the number of hard metcons (two), place them well, and keep the main squat and deadlift progress on the strength days.

**Recommended order [E]**

| Day | Session |
|---|---|
| Mon | **Strength 1:** back squat, bench, weighted pull-up |
| Tue | **CrossFit 1:** power snatch or hang clean technique/power, then a short-to-medium metcon light on squats |
| Wed | Easy run |
| Thu | **Strength 2:** deadlift, press, row, dips; optional finisher |
| Fri | Off |
| Sat | **CrossFit 2:** one heavy lift (front squat or clean and jerk), then the longer or squat-heavy metcon |
| Sun | Off |

- Two hard metcons sit 4 days apart, and each heavy leg day has 48 h or more before the next.
- Split: absolute strength on Mon/Thu, Olympic lifts and front squat on CrossFit days. This keeps the slow lifts out of the same-session penalty.
- The strength part on CrossFit days is **one** exercise, 12-20 min, no failure. Pair it as either (a) same pattern on purpose (heavy clean, then lighter cleans) or (b) different pattern (press, then legs). Avoid heavy deadlifts followed by high-rep hinging.

**The counter-view.** CrossFit staff coach Peter Shaw argues against routinely doing both, because each lowers the other's intensity ([article](https://www.crossfit.com/pro-coach/strength-and-metcon)). HWPO coach Josh Godinez ranks strength and skill above metcons when time is short ([S](https://www.hwpotraining.com/blog/making-it-count-how-to-prioritize-training-when-time-and-energy-are-tight)). Bergeron's gym used 3-4 days of 6-15 min couplets/triplets, 1-2 strength days and one 20+ min day ([S](https://boxlifemagazine.com/why-the-majority-of-your-workouts-should-be-couplets-and-triplets/)). The owner asked for both, so the answer is a short strength part and a protected metcon.

**Finishers.** Coaching articles agree on 5-10 min, one purpose, harder after upper-body work, light or none after heavy squats or deadlifts [S].
- Good after upper-body [E]: 6-8 x 20-30 s bike sprints; 5 x 200 m run; 5 min of heavy step-ups or lunges.
- After full-body [E]: a 6-8 min strict-gymnastics EMOM, carries, or nothing.
- Filler [E]: light DB + abs + easy calories at a chat pace; the same handstand holds before every session with no progression.

## 4. Boring, bad, great

There is little direct data. What exists:
- CrossFitters report more enjoyment, challenge and affiliation as motives than other lifters ([S](https://pubmed.ncbi.nlm.nih.gov/27870750/)).
- Randomly varied exercises raised intrinsic motivation in trained men with similar strength gains, though the fixed group did slightly better on one muscle ([Baz-Valle 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6934277/) [S]). Vary metcons, keep main lifts fixed.
- Invictus lists workouts that all feel the same as a warning sign and says too-easy days lead to plateaus ([S](https://invictusfitness.com/?p=121616)).

**Reading [E].** Boring: no decision to make, no load that matters, nothing to beat. Bad: one small muscle fails first, or a redundant pairing nobody intended. Great: a clear question ("can I hold touch-and-go at 60?"), a score, and a known hard point.

**Progression.** Coach Eric O'Connor suggests a repeat or benchmark every 1-2 weeks, or a set of tests repeated quarterly ([article](https://www.crossfit.com/pro-coach/ask-a-coach-test-retest-workouts)). For two CrossFit days a week [E]: one repeat every 2-3 weeks, retest after 8-12, and progress one variable at a time (load, then density, then set size). Pacing data favour even rounds: in 2020 Open athletes, rep pace, breaks and consistency on gymnastics were the best predictors ([Mangine 2024](https://www.frontiersin.org/articles/10.3389/fspor.2024.1344036/full)).

## 5. Home gym

Street Parking [S] builds each workout from work:rest, load, movement mix and mental demand, with versions by equipment ([page](https://streetparking.com/blogs/news/the-strategy-behind-our-programming)). Rules for a home gym [E]:
- **One barbell, one load per metcon.** If two lifts share the bar, the weaker lift sets the weight, or change plates only inside a planned rest.
- With no rings, box or GHD listed: bar dips, DB step-ups on the bench (check it is stable), lateral or bar-facing burpees, strict knee raises.
- Erg in at most half of the metcons. Alternatives: run, burpees, rope singles, or no monostructural piece at all.

## 6. Limits that still apply

- Injury rates vary hugely by method: 0.27-0.74 per 1,000 h in a [survey of 3,049](https://pmc.ncbi.nlm.nih.gov/articles/PMC6201188/), 18.9 in a [12-week prospective study](https://pmc.ncbi.nlm.nih.gov/articles/PMC7137139/) that counted any pain costing one day.
- Shoulder and low back lead in both. Previous injury (OR 3.2) and switching between Rx and scaled loads (OR 3.5) raised risk; experience was mildly protective (OR 0.7) (same 12-week study).
- **Fitness does not prevent rhabdo.** A competitor reached CK 77,590 U/L after a two-day event that included 60 unaccustomed GHD sit-ups. That report also cites three very fit cases out of six, and cases after ~200 pull-ups with ~400 push-ups, or repeated chin-up sets to failure ([case report](https://pmc.ncbi.nlm.nih.gov/articles/PMC6026788/)).
- A review of 63 functional-training cases found the arms and upper body most affected; over a third of cases were poorly documented ([S](https://doaj.org/article/2f19557157ef40a4a47d57b2b363af61)). No safe rep threshold exists.
- Red flags: dark urine, severe swelling, pain or weakness out of proportion → medical care the same day.

## Design rules

1. Estimate time as reps x fatigued speed + 12 s per station change. Show ±15%, and correct from the log.
2. Two hard CrossFit days, RPE 8-9 at the finish. Go easier in deload weeks or on poor recovery, not by default.
3. Strength part first: one exercise, 12-20 min, no failure.
4. Set metcon loads from the athlete's own 1RM, never from Rx.
5. Barbell or heavy DB in most metcons; at least one power or heavy piece a week, as strength part or metcon.
6. Ergs in at most half of metcons. Never calories + light DB + abs.
7. Vary time: over 2 weeks, one under 7 min, two of 8-15, one of 16-25.
8. Strict reps only: sets of 35-50% of fresh max. Pull-ups 4-7, T2B 3-6, HSPU 2-4, dips 5-10.
9. Cap strict pulling at ~40 reps per metcon, HSPU ~25. Raise weekly volume of any movement by ~20% at most, and restart at half after 2+ weeks off [E].
10. Use EMOMs for power and skill, for-time or AMRAP for conditioning. If an EMOM leaves over 25 s rest, it must be heavy.
11. Heavy or high-power reps: 1-3 every 60-90 s at 70-80%.
12. Limit by lungs or legs, not grip or shoulders, unless that is the stated aim.
13. No heavy hinge before high-rep hinge; no hard squat metcon the day after heavy squats.
14. Finisher only after upper-body work, 5-10 min, one purpose. Otherwise none.
15. One bar, one load, two to four stations.
16. No same main pairing twice in 3 weeks, except planned repeats.
17. One repeat every 2-3 weeks, retest at 8-12, and always record a score.
18. Give each workout a target score, a break plan and one scaling option.
