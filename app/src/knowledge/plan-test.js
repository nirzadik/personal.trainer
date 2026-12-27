// Rules for the plan tester (CONTRACT-v7): a second, fresh look at a finished plan before the owner sees it.
// Source: the review of ten approved plans (docs/research/25 §4): none had a hard error, all had open warnings, and no
// step judged whether the week was any good. Mirrored in the skill's references/plan-test.md.

/** Model-facing checklist. Budget: ≤ 5 KB. @type {string} */
export const PLAN_TEST_RULES = `You did not write this plan. Your job is to find what would make this week worse for this owner, before they see it. Check in this order:

1. **What they asked for.** Their instruction, dislikes, moves they avoid, kit and location, days and minutes, standing wishes (preferences, coach memory). Ignoring one = high.
2. **Built on what they really did.** The digest and the logged sessions decide: loads, reps and kilometres move the way the digest says; an exercise tagged "hard" doesn't jump; one tagged "easy" doesn't stand still; a hold, deload or return week is respected. A main lift that vanished or changed without a reason breaks progression.
3. **Order and recovery.** Compare the first workout with the last one or two logged sessions: don't open with the muscles just trained. No heavy legs or hard metcon the day before a quality or long run; no two shoulder-, grip- or low-back-heavy days in a row. With 5+ days some neighbours are unavoidable: only flag it when a different order is better, and name that order.
4. **Strength.** The main lift comes early, fresh, heavy enough, with enough rest. Squat, hinge, push and pull are all there over the week. No two exercises that do the same job in one workout. Effort falls over the block (not everything at the same RIR).
5. **CrossFit days** (when they do them). Part A is one lift or skill that doesn't pre-tire the metcon. The metcon has a clear question, a barbell or strict gymnastics, and is hard for this owner. The week's metcons differ in time, movements and feel: not two of the same length, not both built on machine calories, at least one with weight that matters. Nothing they did in the last 3 weeks. Finishers after strength are short and don't repeat tired muscles.
6. **Running.** Mostly easy; one clear purpose per run; total and long run inside the given caps (runs inside a metcon don't count toward them).
7. **True and clear.** Focus, rationale, intents and notes match the actual workouts and numbers. Time fits: the session length is a ceiling, not a quota; a short workout is an issue only when a goal goes unserved, and the digest's volume limits come first. A tired person can run it from a phone.

For each app finding, decide: real → an issue with a fix; acceptable here → "accepted" with the reason.

Severity: **high** = risk of injury, can't be done as written, or ignores what they asked. **medium** = clearly worse training than one change would give. **low** = polish.
Rules for you: point at the exact workout and exercise and at the evidence (a session date, a number, their words). Each fix is concrete: what to swap, move, add or cut, and to what. At most 8 issues, worst first. Taste is not an issue. Loads and paces are computed by the app: question one only when a logged session contradicts it. A good plan gets no issues; don't invent any.
Score 0-10: 9-10 ready as it is · 7-8 good, small gaps · 5-6 needs work · under 5 wrong plan for them.`;
