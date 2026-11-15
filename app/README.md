# Personal Trainer app (claude.ai artifact)

The phone app at <https://claude.ai/artifact/KqESMFqUQDTYnM7axLPMqd>: a coach chat, a workout history and a weekly plan. It runs inside Claude (it calls Claude for chat, plans and comments) and stores your data in the artifact's own database, not in this repo.

## What lives where

| Lives in this repo (edit here) | Lives only in the artifact code |
|---|---|
| **The coaching knowledge** the app sends to Claude, as Markdown in `knowledge/`: | **Prompt assembly** (`src/prompts/*`): which data goes into each prompt, size budgets, the plan JSON format, the tool definitions |
| `plan.md`: how weekly plans are designed (heavy lifts, muscle overlap, running, CrossFit Part A + metcon, scheduling, brevity) | **The plan validator** (`src/core.js` `validatePlan`): equipment, time, run-load errors, and the warnings HEAVY_\*, MUSCLE_STACK, CF_PART_A, COND_\* |
| `chat.md`: the coach chat (safety, logging, today's workout, reply length) | **The progression engine** (`src/core.js`, `src/progress.js`): next-load targets, e1RM, PRs, stalls, deload timing, run caps |
| `review.md`: the post-workout review | **The exercise catalog** (`src/catalog.js`): ~250 exercises with muscles, equipment and joint stress |
| `onboarding.md`: the first-run intake | **The UI** (`src/ui/*`): chat, history, plan cards, live workout |
| `comment.md`: the coach comment on each logged session | **Storage** (`src/store.js`): your profile, sessions, plans and chat in the artifact database |
| The full built page, `personal-trainer.html` (a copy of the published artifact) | |

The Claude Code skill in `.claude/skills/personal-trainer/` is a separate, file-based coach. It shares the same rules (heavy lifts, muscle overlap, CrossFit structure) in its `references/` and its `trainer.py plan-volume` check.

## Changing the coaching rules
1. Edit a file in `knowledge/`.
2. `python3 app/tools/sync_knowledge.py build` writes it into `personal-trainer.html` and bumps `KNOWLEDGE_VERSION`.
3. `node app/tools/test_validator.mjs` checks the validator still accepts the prompt's example plan and flags the bad cases.
4. Publish `personal-trainer.html` to the artifact URL above.

`sync_knowledge.py check` exits 1 when the page and the Markdown disagree; `extract` pulls the texts out of a page (for importing an artifact edited elsewhere).

## Plan fields added in this version
- `"heavy": true` on 1-2 main compounds per gym strength workout (shown with a **Heavy** tag): 3-5 sets of 3-6, rest 180-300 s, ramp sets in notes, first in the workout.
- `"label": "Power" | "Skill" | "Gymnastics"` on Part A of a CrossFit workout (shown as the block title).
- `"everySec"`: EMOM-style sets ("every 90 s") instead of `restSec`.
- Session time is estimated from each set's rest (+~40 s per compound set, +3 min of ramp sets per heavy lift).
- Shorter text limits: focus 50, rationale 160, intent 70 characters, notes ≤6 words, ≤3 plan notes; chat replies ≤80 words, reviews ≤80, comments ≤50.
