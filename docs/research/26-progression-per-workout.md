# 26. How much may go up in one workout

2026-12-27. Question: can every exercise go up in weight or reps in the same workout? Read through search summaries and open pages; items marked (abstract) were not read in full.

## What the sources say
| Finding | Source |
|---|---|
| Raise the load 2-10% once the lifter does 1-2 reps more than planned | ACSM position stand 2009 (abstract) |
| "2-for-2": two extra reps on the last set, two workouts running, then add load; ~2-5% upper body, ~5-10% lower body | NASM article (read; a practice rule, not a trial) |
| Adding reps works about as well as adding load over 8 weeks (43 trained lifters) | Plotkin 2022, PeerJ (abstract) |
| The same lift does fewer reps late in a workout, big or small muscle | Simão 2012 review (abstract) |
| Strength grows most in the lifts done early; muscle size doesn't depend on order (11 studies) | Nunes 2021 meta-analysis (abstract) |
| A 1RM test varies by a median 4.2% from day to day (32 studies) | Grgic 2020 (abstract) |
| "…you will not progress training load every week"; steps shrink over time | Zourdos, Stronger By Science (read) |

**No study tests how many exercises may go up per workout.** What the evidence supports: small steps, reps as an equal route, priority lifts first, and that a rise of 2-3% on every lift each week is smaller than normal day-to-day variation, so it can't be read as progress. The number below is a coaching rule.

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
- https://pubmed.ncbi.nlm.nih.gov/19204579/ · https://pubmed.ncbi.nlm.nih.gov/36199287/ · https://link.springer.com/article/10.2165%2F11597240-000000000-00000 · https://pubmed.ncbi.nlm.nih.gov/32077380/ · https://pubmed.ncbi.nlm.nih.gov/32681399/
- https://www.nasm.org/resource-center/blog/training/progressive-overload-explained-programming-progress-for-every-client · https://www.strongerbyscience.com/weekly-load-progression/
