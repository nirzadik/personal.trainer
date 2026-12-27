# Personal Trainer: a Claude skill and an app

This repository holds three things built on the same coaching knowledge:

1. **The skill** (`.claude/skills/personal-trainer/`): a personal-trainer skill for Claude Code and claude.ai, with data in plain files. Described below.
2. **The metcon builder** (`.claude/skills/crossfit-metcon-builder/`): a skill that designs new CrossFit workouts from patterns in 777 real ones, checks them with a script and logs them in the library.
3. **The app** (`app/`): a private claude.ai Artifact for one owner, used on the phone: a coach chat, workout history and a weekly plan for gym, running and HIIT. Claude is called from the page on the owner's plan; data lives in the artifact's database. See [app/README.md](app/README.md), [app/CONTRACT.md](app/CONTRACT.md) and the [architecture review](app/docs/reviews/2026-11-architecture-review.md).

All share the same training rules. In brief:
- **Gym:** every strength session has 1-2 heavy lifts first (3-5 sets of 3-6, 3-5 min rest, ramp-up then straight sets), and never overloads one muscle (≤2 exercises and ≤8 hard sets per muscle; never two high-damage moves like RDL + Nordic together).
- **CrossFit:** every session is A) one lift or skill for 10-20 min, then B) a hard metcon (RPE 8-9 for regulars) picked from 92 real CrossFit.com workouts, varied week to week. Most have a barbell or strict gymnastics and no machine. Every loaded movement shows the CrossFit Rx load and the owner's own load.
- **New metcons:** on request the coach designs one, a checker tests its time, reps, loads and novelty, and it joins the library that weekly plans pick from.
- **Every weekly plan is tested before the owner sees it:** a second, independent look scores it, the plan is improved, and it's tested again. The draft shows the score, what changed and what is still open.
- **Writing and logging exercises:** each is counted in its own measure (reps, seconds for carries and holds, metres for sleds), per side where it is one-sided ("9 each leg"), with the load as one implement's weight ("2×22.5 kg"); exercises that can't take weight never get one. A weight is always given, as a number or a range, even the first time. The owner logs load × reps and how it felt; RIR is the coach's aim, assumed unless the owner says otherwise.
- **Runs:** heart-rate ranges in bpm from the owner's threshold or max HR, an "Add to Garmin" step list, and runs logged in parts.

The skill's rules live in `.claude/skills/personal-trainer/references/`; the app's live in `app/src/knowledge/` (the text sent to Claude) and are enforced by the plan checker in `app/src/core.js`.

## The skill

An evidence-based personal-trainer skill for Claude. You and Claude design a training program together. Claude saves the program to plain files, logs your workouts, and adapts the plan over time, the way a certified coach would.

## What it does
- **Onboarding.** Runs a PAR-Q+ style safety screen, then sets goals and asks about schedule, equipment, injuries and preferences. It only asks for what it needs to start.
- **Co-designed plan.** Offers 2-3 split options with a recommendation. Every exercise is written as sets × reps, effort (RIR), rest, progression rule and alternatives.
- **Workout logging.** Tracks e1RM, PRs, weekly hard sets per muscle and adherence, using a small Python tool so Claude never does the math in its head.
- **Weekly check-ins.** Applies decision rules for progression, stalls, deloads and bodyweight trends.
- **Safety and scope.** Covers red flags, a pain traffic light, special populations and referral. It never diagnoses.

The knowledge comes from ACSM, NSCA, NASM and ACE frameworks and from 2017-2025 meta-analyses. See `docs/research/` for the research notes behind the skill.

## Repository layout
```
.claude/skills/personal-trainer/
├── SKILL.md              # workflow, core rules, decision tables
├── references/           # loaded on demand: safety, programming, exercises, coaching, data format
├── scripts/trainer.py    # logging + calculations (Python 3, stdlib only)
└── assets/               # templates: profile, plan, check-in, decisions
.claude/skills/crossfit-metcon-builder/   # design, check and log new metcons (Node 18+)
docs/research/            # background research reports (01-28)
docs/qa/                  # skill QA passes
app/                      # the Artifact app (src, tests, tools, docs)
```

## Install
- **Claude Code (this repo):** open the repo in Claude Code. Project skills in `.claude/skills/` load automatically.
- **Claude Code (all projects):** copy `.claude/skills/personal-trainer` and `.claude/skills/crossfit-metcon-builder` to `~/.claude/skills/`.
- **claude.ai:** zip each skill folder (or package it as a `.skill` file) and upload it under Settings → Capabilities → Skills.

## Use
Just talk to Claude: *"Let's build a training plan together"*, *"Log today: squat 100x5,5,5 @2"*, *"What do I do today?"*, *"Weekly check-in"*.

Your data lives in `~/fitness-coach/`, or in `$FITNESS_HOME` if you set it. It stays outside this repo, and you shouldn't commit personal health data to it.

## The tracker script
```bash
python3 .claude/skills/personal-trainer/scripts/trainer.py --help
# init · status · log · session · body · e1rm · next · pct · plan-volume · report
```

## Disclaimer
This skill provides general fitness coaching. It is not medical advice, and it recommends professional assessment when something calls for it.
