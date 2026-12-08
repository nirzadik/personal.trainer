# Why the coach couldn't fix a logged workout the first time (2026-12)

Owner request (2026-12-08): "I talked with the chat about changing a workout I've done. Look it up, research it and fix the problem that it couldn't update the history at first try. Tell me what was the problem."

Scope: CONTRACT-v4, Agent G. Code: `src/brain.js` (update_session, review tools), `src/prompts/tools.js` (update_session schema), `src/core.js` (`mergeSessionPatch`, `normalizeCondItems`, `inferCondFormat`, `liveSessionInput`), `src/prompts/context.js` (`reviewGaps`), `src/knowledge/chat.js`, `src/prompts/chat.js`, `src/ui/history.js`. Tests: `tests/session-edit-2026-12.test.mjs`.

## What happened

| Step | What the app did |
|---|---|
| 1. Finish in the live workout sheet | Plan W2 "Handstand + power EMOM" (a 12 min EMOM) was saved as planned: format EMOM, description "12 min EMOM: 3 Hang Power Clean, 8 Dumbbell Thruster, …". Your notes said "done 16min amrap and not emom" and gave the loads, but the sheet stores the planned shape and keeps notes as text. The metcon had no place for per-movement loads, so 60 kg, 2×17.5 and 17.5 went only into the notes. |
| 2. Post-workout review | The review saw the mismatch and said "I'll update it from your answer", but it had no tool to change a logged session. It could only change upcoming plan workouts. |
| 3. "It still shows 12min emom - change it to 16min amrap" | The coach called update_session once. The session ended up as `format: null, description: ""`, with every result field empty. The title still said "EMOM", the loads were nowhere, and the coach told you it couldn't edit the title. |

## The causes

1. **The edit replaced the whole metcon instead of changing it.** update_session swapped in the `conditioning` list the coach sent, as a whole. It did not merge that list into the logged metcon. Any field the coach left out was reset to empty: the description, the format and the 6 rounds.
2. **The coach used field names the edit didn't understand.** For a metcon, the only field names the coach is ever shown are those of the logging tool (`metconFormat`, `summary`, `rounds`, …). update_session didn't list any fields; it said "patch: Session fields to replace". So the coach sent the logging names, and the edit silently dropped them, because it only knew `format` and `description`. The test rebuilds this call: `{ metconFormat: "AMRAP", summary: "16 min AMRAP: …loads…", rpe: 8, completed: true, feedback: "fine" }` produces exactly the stored version 3 (format null, description "", result empty, RPE 8, "fine"). The loads the coach "put in the summary" were lost with it.
3. **The title looked uneditable.** The edit did accept `title`, but the coach sent `workoutTitle` (the logging tool's name for it). That came back as "ignored", and the coach reported "I can't edit the title from here."
4. **There was nowhere to put minutes or loads.** A logged metcon had no per-movement list. "16 min" could only live inside the description, which step 1 then wiped.
5. **The review couldn't fix the session.** Its only tools changed upcoming plan workouts, so the fix waited for another chat message.
6. **History had nothing to fall back on.** With the format wiped, History showed just "Metcon", with no description, under the old "EMOM" title. The edit form then defaulted the format to AMRAP. History never read the plan; what you saw was the stored data.

## The fixes

- **Edits merge.** The new `core.mergeSessionPatch` changes only what is sent. A metcon edit merges into the logged metcon by position: the result merges field by field, and `items` replaces that metcon's movements. A run edit merges too. When the format, minutes or time cap change and no new description is sent, the description's shape follows ("12 min EMOM: …" → "16 min AMRAP: …"). When the format changes and no title is sent, a title that names the old format follows it too ("Handstand + power EMOM" → "Handstand + power AMRAP"). The tool reply lists these derived changes, plus any old result it kept (e.g. "rounds 6 … send rounds/reps if that is not the AMRAP score"), so the coach can correct them in the same turn.
- **The edit understands what the coach sends.** update_session now declares its fields, using the same names as log_session: `workoutTitle`; per metcon `metconFormat`, `minutes`, `timeCapMin`, `summary`, `rounds`, `reps`, `timeSec`, `calories`, `completed`, `scaled`, `rpe`, `feedback`, and `movements` (the loads, mapped to `conditioning[].items` in Agent E's shape; `items` itself can't be a schema property name). It also takes `strength`, `run`, `pain` and `feedback`. Only `sessionId` is required. The older `{patch: …}` and `{session: …}` shapes and plain Session names (`title`, `format`, `description`, `result`) still work. The schema is 3,110 of 4,096 bytes; log_session is untouched.
- **Loads are kept.** `normalizeSession` now keeps `conditioning[].items` (`core.normalizeCondItems`: names map to catalog ids). The live sheet's Finish (`core.liveSessionInput`) keeps any per-movement data the sheet holds, and the History edit form keeps the logged movements when you save. Agent E owns showing and entering the loads.
- **The review can fix the session it reviews.** update_session is now a review tool, and in the review it refuses any other session id. `reviewGaps` puts "the notes say AMRAP but it is logged as EMOM: fix the session with update_session (don't ask)" at the top, plus "the loads used are only in the notes". REVIEW_RULES say: fix it in one call with only what changed, say what you fixed, and never ask what the notes already say. I chose this over "ask once, then the chat fixes it" because your notes were unambiguous ("Log it that way"); asking would have cost one more message. If the notes are unclear, the existing "To log it better" question still applies.
- **The chat rules** (CHAT_RULES, corrections line) now say: send only what changed, in one call; check the returned line and fix what is still wrong in the same turn; never say a field can't be edited.
- **History shows the logged metcon.** When a stored metcon has no format, History reads it from the description (`core.inferCondFormat`) in the card, the detail and the edit form.

## Not changed

- The live sheet still logs the planned format. A different format written only in the notes is caught by the review, which fixes it. Guessing a new format from free text at Finish felt too risky.
- Your session `2026-12-08-ilqryu` is still as version 3 left it. Ask the coach once, e.g. "log it as a 16 min AMRAP, clean 60, thrusters 2×17.5, snatch 17.5", and it now updates the format, description, title and loads in one call.
