# 26. How much may go up in one workout

2026-12-27, revised 2026-12-28 after reading the full papers. Question: can every exercise go up in weight or reps in the same workout? **Full** = whole paper read; **abstract** = paywalled, only the abstract was read.

## What the sources say
| Finding | Source | Read |
|---|---|---|
| Adding reps works about as well as adding load. 43 lifters started, 38 finished; squat, leg extension and calf raises only, 4 sets, 2×/week, 8 weeks, **every set to failure**. Squat 1RM +~20 kg in both groups, 2.0 kg more with load (90% CI −2.4 to 7.8); one of the thigh sites grew slightly more with reps. The authors see mixing both as reasonable | Plotkin 2022 | full |
| A 1RM test varies by a median 4.2% between days, **3.3% in people who already lift** (32 studies, 1,595 people). Squat: ±10-15 kg limits in most studies; bench ±3-5 kg. In about a third of the analyses the retest was higher. The authors still call the test reliable | Grgic 2020 | full |
| Raise the load 2-10% once the lifter does 1-2 reps more than planned | ACSM position stand 2009 | abstract |
| "2-for-2": two extra reps on the last set, two workouts running, then add load; ~2-5% upper body, ~5-10% lower body | NASM article (a practice rule, not a trial) | full |
| Later exercises lose reps, big or small muscle | 2026 review of trained lifters (full), Simão 2012 (abstract) | |
| Strength grows most in the lifts done early; muscle size doesn't depend on order (11 studies) | Nunes 2021 | abstract |
| "…you will not progress training load every week"; steps shrink over time | Zourdos, Stronger By Science | full |

**No study tests how many exercises may go up per workout.** What the evidence supports: small steps, reps as an equal route, priority lifts first, and that a rise of 2-3% in one week is within the day-to-day variation of a trained lifter, so one good day doesn't prove progress. The number below is a coaching rule.

What the full texts changed: 3.3% (not 4.2%) is the figure for trained lifters; the reps-or-load trial says nothing about the upper body or about sets stopped short of failure, so it is support, not proof.

## The rule
- Per workout at most **2 loads up** (novices 3); at least about a third of the known exercises repeats last time.
- **The turn rotates:** longest at the same load first; heavy lifts and "easy" get a head start.
- **Step size:** usually 2-5%, about 10% at most (the app's guard is 12.5%, so one 2.5 kg dumbbell step is allowed from 20 kg). A bigger step (10 → 12.5 kg = 25%) needs two reps above the range first. Added weight on pull-ups or dips counts bodyweight.
- Deload, taper and race weeks: nothing goes up.

## What the audit of the app showed
- Each exercise was progressed alone; nothing looked at the workout as a whole. In real logs up to 5 of 7 loads rose on one day.
- **Cause:** plans wrote one number ("3 × 10") with double progression. Hitting it once meant more weight next time. A range ("10-12") gives reps to climb first.
- The opposite error: a number set one rep above the last result read as a miss and cut the load.

## Where it lives
`core.PROGRESSION`, `workoutTargets` (plan card, live workout, coach, digest), `capPlanLoads` (saved plan), `progressionReport` (table for the plan tester), `prompts/plan.withRepRange`; rules in `PLAN_RULES` §3.6 and `PLAN_TEST_RULES` item 3.

## Sources
- Full: https://pmc.ncbi.nlm.nih.gov/articles/PMC9528903/ · https://pmc.ncbi.nlm.nih.gov/articles/PMC7367986/ · https://pmc.ncbi.nlm.nih.gov/articles/PMC13797723/ · https://www.nasm.org/resource-center/blog/training/progressive-overload-explained-programming-progress-for-every-client · https://www.strongerbyscience.com/weekly-load-progression/
- Abstract: https://pubmed.ncbi.nlm.nih.gov/19204579/ · https://link.springer.com/article/10.2165%2F11597240-000000000-00000 · https://pubmed.ncbi.nlm.nih.gov/32077380/
