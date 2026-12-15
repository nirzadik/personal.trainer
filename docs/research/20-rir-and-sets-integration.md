# 20. RIR and sets per exercise: integration into the skill and the app

Prepared 2026-12-15 (Agent K). Merges two independent reports into the personal-trainer skill and the app:
- `18-rir-proximity-to-failure.md` ("Is it good to keep RIR 3 in each exercise?"), referred to below as **R18**;
- `19-sets-per-exercise.md` ("Is 2 sets per exercise enough, or must each get 3-4?"), referred to below as **R19**.

Neither research agent saw the skill or the app. Both answered from the owner's description: male, 28, 70 kg, intermediate, squat 100×5, bench 90×5, deadlift 100×5, OHP 55×5, 3 lifting days plus 1-2 metcons and 1-2 easy runs, currently in a deload week.

## 1. The answers in two lines

- **RIR 3 everywhere:** fine for the heavy barbell lifts, too easy for accessories and isolation, and too static across a block. The aim should depend on the exercise and fall from week to week.
- **2 sets per exercise:** fine in a deload, and fine in build weeks when the muscle gets enough weekly sets elsewhere or the sets are hard. Heavy main lifts get 3-5 work sets in build weeks. What counts is hard sets per muscle per week (~10-20).

## 2. The rules now in the skill and the app

### 2.1 RIR aim by category and block week

The skill's version is `programming.md` §4. The app's version is `core.RIR_SCHEME` and PLAN_RULES §3.1.

| Category | Wk 1 | Wk 2 | Wk 3-4 | Wk 5-6+ | Deload |
|---|---|---|---|---|---|
| Heavy lifts (squat, bench, OHP, row, weighted pull-up) | 3 | 3 | 2 | 2 (last set or a rep test at 1) | 4 |
| Deadlift and heavy hinges | 3 | 3 | 2 | 2 (never below 2, never AMRAP) | 4 |
| Other compounds, 6-12 reps | 3 | 2 | 2 | 1 (hinges, split squats and lunges 2) | 4 |
| Isolation and machines, 10-20 reps | 2 | 2 | 1, last set 0 | 1, last set 0 | 3 |
| Olympic lifts, jumps, throws | 3+, stop at the first slow or ugly rep | same | same | same | same |
| Holds, carries, sleds | No RIR. Dosed by time or distance, ending 3-5 s before form breaks | | | | about half the time |

Modifiers:
- **Calibration** (first plan, a new exercise, or after ≥2 weeks off): RIR 3 on everything.
- **+1 RIR** on leg lifts within about 24 h of a hard metcon or long run.
- **+1-2 RIR** for the day on poor readiness.
- **Novices:** RIR ≥2.
- **Optional calibration:** rep out the last isolation set; do a main-lift rep test every 3-4 weeks (squat, bench or press with safeties, never deadlift).

### 2.2 Sets per exercise (work sets)

| Category | Build week | Deload | Test week |
|---|---|---|---|
| Heavy lift | 3-5 × 3-6 | 2-3, same load or −10% | Top set + 0-2 back-off sets |
| Secondary compound | 3 (2-4) × 6-12 | 2 | 1-2 easy sets, or skip |
| Isolation | 2-3 × 10-20 (3-4 for a priority muscle with little compound work) | 1-2 | 0-1 |
| Core, carries, balance drills | 2-3 (carries 2-4 × 30-60 s) | 1-2 | 0-1 |

**Weekly hard sets per muscle** (fractional counting: indirect sets count ½):
- Intermediate: 10-20.
- With metcons and runs: about 10-16, and legs about 10-14. Count a metcon that hammers a muscle as 1-3 sets for it. That works out to about 6-12 lifting sets for the legs.
- At most about 6-8 hard sets per muscle per session (the app's MUSCLE_STACK check stays at ≤8).

**2 sets is enough when** any of these hold:
- it is a deload week;
- the muscle gets ≥4 sets elsewhere that week, or is trained 2+ times a week;
- the sets are hard (RIR 0-2);
- it is Wk 1 of a block;
- a hard metcon or run hits the muscle within 24 h.

**Use 3-5 sets when** any of these hold:
- it is a build-week heavy lift;
- it is the only direct work for a priority muscle;
- the muscle is trained once a week;
- the sets are deliberately easy (RIR 3+).

A single-leg RDL done 2×3 is a balance drill, not hamstring volume.

**Deload:**
- Sets −30-50%; 1-2 per exercise is fine.
- Same exercises, same frequency, same load (or −10%).
- RIR 4 (isolation 3).
- Never a week off.

### 2.3 Easy / Fine / Hard (logging unchanged)

The owner logs load × reps plus Easy / Fine / Hard. RIR is the coach's aim. It is assumed unless the owner states one in the notes, and the review may ask at most one RIR question. No per-set RIR input was added back.

What changed is how a tag is read. R18 maps the tags to bands: Easy ≈ 4+ RIR, Fine ≈ 2-3, Hard ≈ 0-1. The old relative nudge disagreed with those bands at the edges:
- **Hard at an aim of 3** was read as RIR 2, which is "Fine" territory. It is now read as **min(aim − 1, 1)**, so 1.
- **Easy at an aim of 1** was read as RIR 3. It is now read as **max(aim + 2, 4)**, so 4.

For aims of 2 (the old default) nothing changes. The new reading is in `core.rirInfo` / `effectiveRir`, in `trainer.py effective_rir` and `log --feel`, and in the UI hint (`feelHint`: "Hard = fewer than 2 left · Easy = 4+ left").

A side effect needed a guard: a "hard" at an aim of 3 is now an effort overshoot. On the rpe model that alone would have cut the load 5%. `nextTarget` therefore turns a tag-only overshoot into the usual feedback hold ("felt hard: hold"), so one "hard" never cuts and two in a row still drop 5-10%. A logged RIR far below the aim still cuts, as before.

## 3. What changed where

### Skill (`.claude/skills/personal-trainer/`)

- **`SKILL.md`**
  - Mode 2 heavy-lift dose: RIR 3 → 2 across the block; deadlift never below 2 and never AMRAP.
  - Blocks: the aim falls by week.
  - Default-dose table: new rows for sets per exercise and RIR by category × week. Concurrent weekly sets added. The deload row is now −30-50% sets at RIR 4. The progression row now reads the tags as bands.
  - Mode 3 `--feel` reading; Mode 4 +1 RIR after a metcon or long run; Mode 7 sets/RIR answers; new pre-send checklist line.
- **`references/programming.md`**
  - §1: proximity to failure and concurrent weekly volume.
  - §2: heavy-lift effort and dose.
  - §4: new RIR category × week table, sets-per-exercise table, "2 sets vs 3-5" rules, tag reading as bands, calibration, and the mesocycle example aligned.
  - §5: deload "how" and volume red flags.
  - §7: block rhythm and rep test (never deadlift).
  - §8: effort and sets with metcons and runs.
  - §11: two new myths.
- **`references/coaching-and-checkins.md`**: new "Progression with the RIR scheme" covering:
  - the two levers (load rule and falling aim), used one at a time;
  - reading tags against the aim;
  - not chasing a lower aim through fatigue;
  - calibration data instead of RIR questions;
  - deload triggers and restarting at the Wk 1 aims;
  - sets questions.

  The block review now also checks how the tags tracked the aims.
- **`assets/plan-template.md`**: an effort line by block week; the deload line; example rows for compound, isolation and carry.
- **`references/data-format.md`, `conditioning.md`, `running.md`**: the `--feel` reading; power work at RIR 3+; the concurrent leg-volume note (counting metcon sets); +1 RIR near quality or long runs.
- **`scripts/trainer.py`**: `effective_rir` uses the band reading. `--help` documents it.

### App (`app/`)

- **`src/core.js`**
  - New `RIR_SCHEME`, `RIR_CALIBRATION`, `RIR_FLOOR_HINGE_LUNGE`, `rirCategory`, `rirAim` and `rirAims`.
  - `rirInfo` uses the band reading.
  - `nextTarget` holds on a tag-only overshoot.
  - `validatePlan` gets an **RIR_SCHEME** warning (never an error), with at most one warning of each kind:
    1. a build or test week ≥2 where every rep-dosed item has the same RIR ≥3 ("RIR 3 everywhere"), or else an isolation item at RIR ≥3;
    2. a hold, carry or sled with a targetRir;
    3. a deadlift-family or heavy hinge below RIR 2, or written as AMRAP.

  The existing HEAVY_SETUP check already flags a non-deload heavy lift with <3 sets.
- **`src/progress.js`**
  - The digest carries `rirAim` ({main, compound, isolation, power}) for the week being written: 3 everywhere in a calibration or return week, the deload column in a deload week.
  - The deload wording is now "RIR 4 (isolation 3)" instead of "RIR 3-4".
- **`src/knowledge/plan.js`** (PLAN_RULES)
  - §3.1: new "Sets per exercise" and "RIR aim" lines, the table above in compact form. Holds take no targetRir.
  - §3.2: dose at the §3.1 aim.
  - §3.6: hybrid volume (legs ≈10-14 counting metcon sets; upper 10-16).
  - §3.8: deload.
  - Block rhythm: the aim falls; never a deadlift rep test.
  - §1 lists RIR_SCHEME; §5.2: crisp doubles; §9 self-check.
  - Trimmed elsewhere to stay inside the plan-prompt fixture budget (61,316 of 61,440 B): metcon Rx numbers the app fills itself, the metcon-variety warning list duplicated in §5.9, and some duplicate wording.
- **`src/knowledge/chat.js`** (CHAT_RULES, 14,262 of 14,336 B)
  - "leave 1-3 reps in reserve" is now "effort at the plan's aim".
  - New line on sets and RIR questions.
  - REVIEW_RULES and COMMENT_RULES needed no change.
- **`src/prompts/plan.js`**: the example plan's farmer carry no longer has a targetRir.
- **`src/ui/quicklog.js`**: the aim line for timed items reads "Aim: end 3-5 s before form breaks". `feelHint` matches the band reading.
- **Tests**: `tests/rir-sets-2026-12.test.mjs` (10 tests). Two expectations in `rir-free-logging-2026-12.test.mjs` were updated for the new Hard reading and the timed aim text.

## 4. What was kept, and why

- **RIR-free logging** (owner decision). R18 suggested one extra tap ("reps left on the last set"). We did not add it. The skill instead uses calibration sets (last-set rep-outs on isolation, periodic main-lift rep tests) and at most one RIR question on a signal.
- **Heavy lifts at RIR 2-3.** Both reports support this, and the concurrent training is the strongest argument for it. R18's 6-week variant takes main lifts to 1 in the last build week. We kept them at 2, with the rep test (last set at 1) as the only push toward 1, because of the metcons and runs and R18's own advice to keep heavy barbell work at 2-3.
- **10-20 weekly sets for an intermediate; ≤2 exercises and ≤8 hard sets per muscle per session.** These match R19 (≈6-8 sets per session before a new session beats a new set).
- **Deload cadence of about 6 build weeks.** R19's survey reports 5.6 ± 2.3 weeks, and the app's `buildWeeksDeloadDue` stays 6.
- **HEAVY_SETUP (≥3 sets on a heavy lift outside deload and return weeks).** R19 notes deadlift is often done for 1-3 sets. A 2-set heavy deadlift is defensible, but the warning stays: the lift's practice value and the existing rule outweigh a rare false positive.
- **"+1 set on ≤2 priority lifts from Wk 3".** This is compatible with R18's optional RP-style set progression.
- **The owner's current deload** (squat and bench 3×5, other lifts 2 sets, about −33% sets). R19 calls it textbook. Under the new rules it would be written at RIR 4 rather than 3; the sets do not change.

## 5. Where the reports disagree (with each other or with the old skill)

| Topic | R18 | R19 | Old skill / app | Adopted |
|---|---|---|---|---|
| Deload effort | RIR 4-5 (isolation 3), ~½ sets | Main lift RIR 3-4, compounds 3, isolation 2-3 | RIR 3-4 | **RIR 4, isolation 3** (the overlap); sets −30-50% |
| Olympic / explosive | RIR 4+ (velocity loss 10-20%) | — | "RIR 2+" (Part A doubles) | **RIR 3+, stop at the first slow or ugly rep** (technique limits these lifts before reps do) |
| Week 1 of a block | Table: main 3, compounds 2-3, isolation 2; text: "week 1 at 3-4" | Start near minimum volume | Calibration week at 3 | **Calibration, new lifts, return: 3. A normal Wk 1 after a deload follows the table** (loads are known; new accessories count as new exercises) |
| Leg volume with metcons + runs | Not quantified | Legs ~10-14 (fractional, metcon counted) | 6-12 hard sets at ≥3 runs, ≥30 km/week or ≥2 metcons (research 07) | **6-12 lifting sets ≈ 10-14 counting a leg-heavy metcon as 1-3 sets**. Both rules hold once metcon sets are counted. Upper body 10-16 |
| Hard / Easy reading | Bands (Hard 0-1, Fine 2-3, Easy 4+) | — | Relative (aim − 1, aim + 2) | **Relative, clamped to the bands**: min(aim − 1, 1), max(aim + 2, 4) |
| Strength per session | — | ~2 direct sets capture most of the detectable strength effect | Heavy lifts 3-5 sets | **3-5 kept.** Practice and specificity at heavy loads is practitioner consensus, and R19 itself recommends 3-5 |
| Was the old skill "RIR 3 everywhere"? | — | — | The skill already said "most sets 1-3, heavy ~2, last isolation set 0-1", but nothing made the aim change across a block. In the app, 3 was the default in several places (calibration week, unknown lifts, deload and return RIR 3-4), so plans tended to carry 3 forward | **A category × week table, the digest's `rirAim`, and a warning when a build week ≥2 is flat at RIR ≥3** |

## 6. Evidence caveats

- **The proximity-to-failure dose-response is exploratory.** Robinson 2024 estimated RIR retrospectively. The "≈10% growth at 0 RIR vs ≈5% at 10 RIR" figure comes through Stronger By Science. The extra growth from a true RIR 4 to 1-2 (about 10-20% relative) is a linear extrapolation, not a measured effect.
- **RIR accuracy data are small and heterogeneous** (Halperin 2022 is an exploratory meta-analysis; the Remmert studies have n = 9-58). The direction is consistent: underprediction of about 1 rep, and worse far from failure and above 12 reps.
- **Many category rules are practitioner opinion**, graded as such in R18: deadlift RIR ≥2 and no AMRAP, holds by time with "seconds in reserve", +1 RIR around metcons, the block progression of RIR, and the Easy/Fine/Hard bands. They agree across RP, Juggernaut, 3DMJ, SBS and 5/3/1, but are not trial-tested.
- **R19 relies on some secondary sources:**
  - the thresholds in Pelland 2026 and Remmert 2026 (abstracts, preprints and downstream citations; the units are inconsistent across them);
  - the ACSM 2026 figures (press material);
  - Krieger 2009's 46% (via Ralston 2017);
  - Spiering 2021's "1 set, 1 session, 32 weeks" (abstract recalled from memory);
  - the NSCA set ranges (secondary summaries);
  - Schoenfeld 2017's 0.37% per set (not re-verified).
- **R18 also relies on some secondary sources:** several numbers come via Stronger By Science, and the 3DMJ book values were not verified. R18 also cites Pelland as a 2024 preprint; R19 cites the 2026 journal version.
- **Population:** most studies ran 6-12 weeks, mostly in young men, mostly measuring muscle thickness by ultrasound. Maintenance data (1 set maintains for months) are for young adults; older adults need more.
- **Single-set caveat:** Hermann 2025 suggests proximity to failure matters more when set volume is very low. This is a reason not to combine 1-set work with high RIR outside a deload week.
- **Concurrent-training interference** is small for hypertrophy and maximal strength (Schumann 2022) and larger for explosive strength. The leg caps and +1 RIR rules manage fatigue; they are not evidence of blunted growth.
