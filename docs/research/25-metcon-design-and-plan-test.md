# 25. Designing new metcons, and testing plans before they are shown

2026-12-27. Two follow-ups to 21-24: what the coded CrossFit.com archive says about *building* a workout, and what an audit of the app's own planning flow showed.

## 1. Data
The 777 workouts coded in `22-crossfit-archive-2024-2026.md`; 633 are mixed metcons (not lifting only, not one machine or run). Rep and load parsing is automatic, so single rows can be wrong; medians are steadier. Durations of for-time workouts are model estimates (22, "Weakest numbers").

## 2. New counts (633 mixed metcons)
| Combination | Workouts |
|---|---|
| Weightlifting + gymnastics | 225 (36%) |
| Gymnastics + run / row / bike / rope | 101 (16%) |
| Gymnastics only | 96 (15%) |
| All three | 93 (15%) |
| Weightlifting + run / row / bike / rope | 68 (11%) |
| Weightlifting only | 50 (8%) |

**Minutes per round** (rounds for time; median, middle half): 3 rounds 4.8 (3.6-5.9, n 62) · 4 rounds 3.2 (n 13) · 5 rounds 2.8 (1.9-3.4, n 41) · 10 rounds 1.1 (0.8-1.4, n 14). Total: about 14, 13, 14 and 11 min.

**Barbell sets, heavy vs lighter** (heavy = about 100 kg deadlift, 69 kg clean, 61 kg snatch and up for men): reps per round 9 (5-12) vs 15 (10-25); total 21 (10-30) vs 45 (30-75); whole workout 8.7 vs 12.9 min.

**Usual reps per round** (rounds for time / AMRAP): deadlift 10 / 10 · clean 10 / 5 · snatch 15 / 10 · pull-up 15 / 10 · toes-to-bar 10 / 10 · burpee 11 / 10 · strict handstand push-up 9 / 5 · wall walk 5 / 2 · wall ball 30 / 40 · box jump 15 / 20.

**Partners:** deadlift (68 workouts) with clean or snatch 20, handstand work 15, box jump 12; thruster (41) with pull-ups 15, burpees 10; toes-to-bar (57) with burpees 13, clean or snatch 13, running 10.

## 3. What was built from it
- `app/src/knowledge/metcon-design.js`: 11 design rules, 14 blueprints (each with a time band and real examples) and rep budgets per movement. Budgets come from the counts above and 22 §6; strict pull-ups, toes-to-bar, handstand push-ups and dips are cut to 40-60%.
- `app/src/metcon-design.js`: turns a design into a library entry and checks it: time band for its type, total reps, set size against % of 1RM, one bar = one load, stacked movements, kit, dislikes, copies of known workouts.
- **Check of the checker:** run on the 92 real workouts in the library it accepts 89 and has no remark at all on most. The three it refuses are odd by design (a 32-minute interval piece, a 20-minute carry, a 4-minute pull-up race). A filler ("12 cal bike, 10 light step-ups, 10 v-ups") is refused.
- Skill `crossfit-metcon-builder` and the chat tool `create_metcon` use the same code.

**Limits.** The blueprints describe what CrossFit.com publishes. No study here compares designs for training effect. "Fun" and "boring" are judgements.

## 4. Audit of the planning flow
Ten approved weeks were re-read. All had 0 hard errors, and 50 open warnings together: hard days back to back 32, low weekly sets 5, same metcon style as last time 5, repeated metcon 2, and six single ones.
- The flow only acted on hard errors: one repair call, nothing else. Warnings went to the owner.
- Code can count sets and kilometres. It can't see that a week opens with the muscles trained the day before, that a wish from the chat was missed, that two CrossFit days feel the same, or that the text doesn't match the plan.
- With five hard-ish days a week some neighbours are unavoidable, so a warning needs a judgement: change it, or accept it and say why.

**Change:** write → test → improve → test again → show (`app/CONTRACT-v7.md`, skill `references/plan-test.md`). The tester is a separate call that sees the plan and the evidence, not the writer's reasoning. One improve round; a worse result is thrown away; what stays open is shown.
**One real trial** (separate model runs, each seeing only the app's prompt): the first test scored a sample week 6.4 with six issues, among them a first workout that repeated the last one, two short metcons and a duplicate press. After the improve step the second test gave 8.3, all six solved, and caught a text mismatch the change itself had caused. The trial also exposed a disliked exercise offered as a swap; code now removes those.
**Not measured yet:** how much better the plans get. The score is the tester's own opinion; compare it with how the weeks go.

## Update 2026-12-28: metcons are written at Rx

The owner asked for metcons planned the way CrossFit.com posts them, with their own version beside each. What changed:

- **Library:** 27 workouts had reps cut for a strict athlete. All 27 were compared with their CrossFit.com post or benchmark page and now hold the original reps; the cut reps became the `you` version. The kit swaps stay (bar dips for ring dips, no vest).
- **No fixed load on the post:** 8 workouts prescribe a share of a max, "for load" or a free choice. They show that text as Rx instead of an invented number.
- **New metcons:** barbell loads are standard Rx bars. The checker judges reps, time and load at Rx, for the athlete such a bar is written for (`RX_ATHLETE`: median of Rx ÷ share over the library, the rest by lift ratios; our estimate, not a CrossFit figure). Rep budgets for pull-ups, toes-to-bar, handstand push-ups and dips are back at the archive's numbers; a move noted "strict" has its own budget.
- **The athlete's version:** load = the same share of their own 1RM, never above Rx. Reps = the library's version, or half of the kipping moves (three quarters of pulls the workout already calls strict), then limited to about 5 × a known strict max.
- **Estimates:** kipping speeds at Rx (pull-up 2.2 s, toes-to-bar 3 s, handstand push-up 3.2 s a rep, breaks included) are our estimates. The goal shown to the athlete uses the strict speeds of 21 §4.
