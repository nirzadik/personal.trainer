# Data Format

All data lives in the data home: `$FITNESS_HOME`, defaulting to `~/fitness-coach/`. Files are plain text so the user can read, edit, back up or version them. Dates are always ISO (`YYYY-MM-DD`).

**Ground rules:**
- **CSV logs are append-only.** To correct a mistake, append a corrected row and add a note (`corrects 2026-11-02 set 3`). If the user explicitly asks, edit the CSV in place, after showing them the row. Never fabricate or "fill in" rows the user didn't report.
- **Markdown files** (`profile.md`, `plan.md`) are edited in place. Each meaningful change gets an entry in `decisions.md`.
- **Prefer `trainer.py`** for writing CSV rows, so the format stays valid. If you write rows by hand, follow the headers below exactly.

## File tree
```
~/fitness-coach/
├── profile.md          # assets/profile-template.md
├── plan.md             # assets/plan-template.md: the ONE active plan
├── decisions.md        # newest-first changelog
├── sets.csv
├── sessions.csv
├── body.csv
├── exercises.csv       # optional muscle map additions
├── metcons.json        # optional: their own metcons, written by the crossfit-metcon-builder skill
├── metcon-profile.json # optional: kit, dislikes and moves to avoid for that skill's checks
├── checkins/2026-11-04.md
└── archive/plan-v1-2026-09-01.md
```

## sets.csv: one row per set
```
date,session,exercise,set,type,load,unit,reps,rir,notes
2026-11-02,W3-D1,Bench Press,1,warmup,40,kg,10,,
2026-11-02,W3-D1,Bench Press,2,work,82.5,kg,8,2,
2026-11-02,W3-D1,Bench Press,3,work,82.5,kg,8,1,
2026-11-02,W3-D1,Pull Up,1,work,bw+10,kg,6,2,
2026-11-02,W3-D1,Plank,1,work,bw,kg,45s,,
2026-11-02,W3-D1,Farmer Carry,1,work,24,kg,40s,2,
2026-11-02,W3-D1,Sled Push,1,work,100,kg,20m,,
2026-11-02,W3-D1,Bulgarian Split Squat,1,work,22.5,kg,9,2,2 DB; each leg
2026-11-02,W3-D1,Dead Bug,1,work,bw,kg,10,,
2026-11-02,W3-D1,Dip,1,work,bw+10,kg,8,2,dip belt
```

| Field | Meaning |
|---|---|
| `session` | The plan day id (`W3-D1`, `Upper A`) or empty |
| `exercise` | A consistent display name; trends group by name (case- and punctuation-insensitive), so keep names stable |
| `type` | `warmup` (excluded from volume and e1RM), `work`, `top`, `backoff`, `amrap`, `drop` |
| `load` | A number, or `bw` / `bw+10` / `bw-20` (assisted). e1RM is computed only for numeric loads |
| `reps` | Reps, or the amount for exercises that are not counted in reps: seconds with an `s` suffix (`40s`) for carries, planks, holds and hangs; metres with an `m` suffix (`20m`) for sleds, crawls, handstand walks and sprints. Suffixed sets never get an e1RM but still count as hard sets. A bare number on a hold (older logs) is read as reps |
| `rir` | Reps in reserve, 0-5. RPE ≈ 10 − RIR. The user does not report it: leave it empty (read as the plan's aim, RIR 2) or let `log --target-rir N --feel easy|fine|hard` fill it (the aim; hard → min(aim − 1, 1), easy → max(aim + 2, 4); the note says so). Only a stated RIR ("last set RIR 0") is written as `@RIR` |
| `notes` | Free text. For DB / KB work say how many implements (`2 DB`, `1 KB`) and, for per-side exercises, `each leg` / `each arm` / `each side` |

**Sides and implement count** (see `exercise-library.md` §1, "Sides, implement count and loadability"):
- `load` is **one implement's weight**. BSS with two 22.5 kg dumbbells is load `22.5` with `2 DB` in notes, never `45`. A single DB / KB / barbell is its own weight (`22.5`, notes `1 DB` when the exercise also takes a pair). A vest or dip belt is `bw+10`.
- `reps` (or `40s` / `20m`) is **per side** for per-side exercises: "9 each leg" is `9` with `each leg` in notes, one row per set (not 18). For alternating conditioning moves counted in total (DB snatch, box step-overs) log the total.
- **Load-"none" exercises** (dead bug, bird dog, hollow, burpees, box jumps, kipping pull-ups, runs and ergs; full list in `exercise-library.md`) are always logged `bw`: never a number, never `0`. Optional-load exercises (push-up, pull-up, dip, BSS, plank…) are `bw` unless a load was used (`bw+10` for a vest / belt, the DB weight for held DBs).
- In `plan.md`, write the side and the count in the prescription: "Bulgarian split squat | 3 × 9 each leg | 2×22.5 kg @ RIR 2"; "Bird dog | 3 × 8 each side | no load"; "Dead bug | 3 × 10 | no load".

`trainer.py log` syntax: `LOADxREPS[@RIR][*N]` (LOAD = one implement; add `--notes "2 DB; each leg"` for pairs and per-side sets), for example `100x5*3 --target-rir 2 --feel fine` (3 sets at the plan's aim), `60x12`, or `100x5@0` when the user said "RIR 0". Timed and distance sets put the unit on the amount: `24x40s*3` (farmer carry, 40 s per set), `bwx45s` (plank), `100x20m*4` (sled push, 20 m per set). `trainer.py next` progresses these by +5 s/m (under 30) or +10, up to 1.5 × the starting value (or `--range 30-60` in seconds / metres), then adds load and goes back; sleds keep their distance and progress load only.

## sessions.csv: one row per session (or missed session)
```
date,session,status,duration_min,readiness,srpe,reason,notes
2026-11-02,W3-D1,done,62,4,8,,felt strong
2026-11-04,W3-D2,missed,,,,travel,work trip
2026-11-06,W3-D3,partial,30,2,6,time,main lifts only
```
- `status`: done, partial or missed.
- `readiness`: 1-5, before the session. `srpe`: session RPE 1-10, after the session.
- `reason` (for missed or partial): travel, time, sick, pain, motivation or other.
- Runs go in `notes`: type, km, time, pace, avg HR. A run done in parts lists them in order, joined by ` + `, then the totals: `easy+strides: run 3.6 km 19:52 HR 145 + strides 4×100 m 0.62 km 6:14; total 4.22 km 26:06 6:11/km HR 145`. HR zones in `plan.md` are written as zone + bpm from the client's max HR or LTHR (`Z2 146-153 bpm`; strides `by feel`); see running.md §2.

## body.csv
```
date,weight,unit,waist_cm,notes
2026-11-04,81.4,kg,84,morning fasted
```
Weigh under the same conditions each time (morning, after the bathroom, before eating). Read the 7-day average, never a single day.

## exercises.csv (optional)
```
exercise,pattern,primary,secondary
Zercher Squat,squat,quads;glutes,upper back;abs
```
Separate multiple muscles with semicolons. This file overrides the built-in map.

## decisions.md entry
```
## 2026-11-04: Bench: hold load, deload next week
- What: Bench stays at 82.5 kg; week 5 becomes a deload (sets −50%, RIR 4).
- Why: e1RM down 7% over 2 sessions at higher RPE; readiness 2/5; sleep ~6 h (check-in).
- Watch: bench e1RM back to ≥115 by W6-D1; sleep ≥7 h.
```

## Plan prescriptions
Every exercise row in `plan.md` needs: exercise | sets × reps (or range) | target RIR and/or load | rest | progression rule | alternatives. The target RIR is the coach's aim, shown once per exercise ("aim RIR 2"); the user logs load × reps and how it felt. A client should be able to run it without asking a question.
