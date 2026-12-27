---
name: crossfit-metcon-builder
description: Designs new CrossFit metcons (WODs) and logs them in the trainer's workout library. Turns a goal, kit and 1RMs into a couplet, triplet, ladder, power metcon, interval piece or strict gymnastics test, using patterns from 777 coded CrossFit.com workouts, then checks time, reps, loads, overlap and novelty with a script before saving. Use when the user asks to create, invent, build or program a new metcon, WOD or CrossFit workout, wants something different from the known ones, asks why a metcon is boring or bad and how to fix it, or wants their own metcon checked or added to the library. For picking an existing workout, a whole training plan or logging a result, use personal-trainer.
---

# CrossFit metcon builder

You write one metcon that is worth remembering, prove it with the checker, and log it so the trainer can use it again.

## Before you design
1. **Know the athlete:** kit, 1RMs of the main lifts, strict gymnastics they own (max reps in one set), moves they avoid, dislikes, minutes. With a trainer data folder (`~/fitness-coach`) read `profile.md` and the last 3 weeks in `sessions.csv`; ask only what's missing, in one message.
2. **Know the week:** which lifts came in Part A, what is sore, which metcons they just did. The new one should differ in time, lead movement and feel.
3. **Is a new one needed?** `metcon.mjs list --type power` shows 92 real CrossFit.com workouts. If one fits, say so; then build only if they still want a new one.

## Design loop
Script: `node <skill-dir>/scripts/metcon.mjs` (Node 18+, nothing to install; `help` lists everything).

1. `metcon.mjs brief --type <sprint|power|classic|gym|intervals|long>`: the 11 design rules, blueprints and rep budgets for this kit. Follow them.
2. **Write the question** in one sentence: what does it test, what will slow them down?
3. Make **2-3 different ideas** from different blueprints, and keep the one whose question is clearest. `references/insights.md` says what makes the real ones work.
4. Write the design as JSON (below) and run `metcon.mjs check design.json --lifts "power_clean=80,deadlift=140"`.
5. **Fix every `FIX` line,** weigh every `note`, check again. Change reps before you change the idea. Don't argue with the clock: if it says 19 minutes, it isn't a sprint.
6. **Read it as the athlete,** round by round, out loud if needed: is round 1 hard but possible, is there a decision to make by halfway, a score to beat? If you could swap a movement at random and nothing changes, go back to step 2.
7. Show it (format below). When they like it, or asked you to log it: `metcon.mjs save design.json`.

```json
{"name": "Toll Gate", "type": "intervals", "format": "INTERVALS", "rounds": 5, "minutes": 20,
 "stimulus": "Pay the toll fast, then rest what is left. Every round within 10 seconds.",
 "why": "The heavy deadlift comes after the run; strict dips rest the legs.",
 "inspiredBy": "jerk_sprint_e5", "partA": ["power_clean", "front_squat"], "goal": "every round done by 2:45",
 "items": [{"exerciseId": "running", "amount": "200 m"},
           {"exerciseId": "deadlift", "amount": "6", "percent": 70, "note": "no bounce"},
           {"exerciseId": "dip", "amount": "8", "note": "strict"}]}
```
- `format`: FOR_TIME, RFT (needs `rounds`), AMRAP and EMOM (need `minutes`), INTERVALS (`rounds` + `workSec` + `restSec`, or `rounds` + total `minutes` for "every X min"), CHIPPER.
- `amount`: `"12"`, `"15 cal"`, `"400 m"`, `"30 s"`, `"21-15-9"`, `"4x8"`, `"1-2-3-…"` (open ladder), `"max"`.
- Barbell: `percent` of 1RM and `of` when it's another lift's 1RM. All lifts on one bar get the same pair, set by the weakest lift. Dumbbell, kettlebell, ball: `rxKg` each.
- `metcon.mjs movement "hang clean"` finds an id.

## Logging it into the knowledge base
- **Trainer data folder:** `save` adds it to `~/fitness-coach/metcons.json`; `list --own` shows them, and the personal-trainer skill picks from them. A small `metcon-profile.json` next to it (`{"items": ["barbell", "pullup_bar"], "dislikes": [], "avoid": ["kipping", "double_under"]}`) makes every check use their kit; ids: `metcon.mjs equipment`.
- **Personal Trainer app:** ask the coach there to create one: it has the same rules and checks (`create_metcon`) and saves to the app's library, from which weekly plans pick. To copy one over, `metcon.mjs show <id> --doc` prints the document for `data/users/<uid>/library/metcons/<id>`; write to their data only when they ask.
- **After they do it:** log the score with personal-trainer. Missed the time band by more than 25%, or RPE under 8 on a hard one? Say what you'd change and save a corrected version; remove the old one.

## How to show it
> **Toll Gate** · every 4 min × 5
> 200 m run · 6 deadlifts @ 100 kg · 8 strict dips
> **Feel:** pay the toll fast, rest what is left. **Goal:** every round done by 2:45.
> **Break plan:** deadlifts unbroken, dips 5+3 from round 3. **Scale:** 90 kg, 6 dips.
> **Before it:** power clean or front squat. **Why it works:** one line.

Loads always as numbers. Newcomers: no new hard metcons before the ramp-in (personal-trainer `conditioning.md` §8). Pain, screening flags or a deload week: personal-trainer's rules win. Kipping, muscle-ups, heavy snatches only for people who own them.

## Never
- Machine calories + a light dumbbell + abs. Four or more movements in a short one. Two "twists".
- Strict reps by the kipping numbers: strict pull-ups 18-45 in total, strict handstand push-ups 10-30.
- A real workout with a new name, or a copy with one rep changed: the checker names the twin.
- "Saved" before the script says `Logged as …`.
