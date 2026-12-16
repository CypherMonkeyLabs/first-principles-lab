# Contributing a mission 🧅

Thank you for helping! Missions are small JSON files, so no coding is needed.

1. Copy `missions/habit.json` to `missions/<your-slug>.json` (lowercase, dashes).
2. Add your slug to `missions/index.json` and to the `ASSETS` list in `sw.js` (for offline use).
3. Run `node scripts/validate.mjs` and `node --test tests/unit.test.mjs`. CI runs the same checks on every pull request and rejects missions that fail.

## What makes a good mission

- **A concrete, everyday problem with numbers.** "Ends every month at $0 on $3,600 take-home" beats "money is tight".
- **A goal step with three options**: exactly one `real` goal (an outcome you could check), one `solution` (a method dressed as a goal) and one `symptom` (a feeling or signal).
- **2–4 layers of *why?*** Branches are welcome; real problems rarely have one cause.
- **4–10 claims**, a mix of facts (measured, checkable) and assumptions (borrowed rules, fears, habits). Every assumption needs a `crack`: the sharpest of the 5 breaker questions (0–4), what asking it reveals, and a verdict (`inherited`, `partly` or `real`).
- **A Fermi estimate** (grown-up missions) whose answer changes the picture.
- **4–8 blocks** for the rebuild. Each lists the claims it `needs`; blocks that need an inherited assumption will wobble. The `minimum` lists the smallest set that reaches the goal, and must not include a wobbly block.
- **A twin** (grown-up missions): a different surface with the same skeleton, plus one sentence that names the shared shape.

## Template

```json
{
  "id": "my-mission", "title": "…", "emoji": "🧩", "audience": "adult", "domain": "…", "level": 2, "minutes": 8, "order": 8,
  "problem": "Who, what, the numbers, and the belief they hold.",
  "goal": { "prompt": "What is X really after?", "options": [
    { "text": "…", "kind": "solution", "why": "…" },
    { "text": "…", "kind": "symptom", "why": "…" },
    { "text": "…", "kind": "real", "why": "…" } ] },
  "layers": [ { "why": "Why …?", "branches": [ { "text": "…", "claims": ["c1", "c2"] } ] } ],
  "claims": [
    { "id": "c1", "text": "…", "kind": "fact", "why": "How we know." },
    { "id": "c2", "text": "…", "kind": "assumption", "why": "…",
      "crack": { "breaker": 0, "finding": "What the question reveals.", "verdict": "inherited" } } ],
  "fermi": { "question": "…", "unit": "…", "min": 0, "max": 1000, "step": 10, "answer": 100, "steps": ["…", "…"] },
  "blocks": [ { "id": "b1", "text": "…", "needs": ["c1"] } ],
  "minimum": { "blocks": ["b1"], "text": "…", "unit": "…", "bars": [ { "label": "Now", "value": 1 }, { "label": "Lean", "value": 2 } ] },
  "postmortem": { "prompt": "What did you believe that turned out wrong?", "examples": ["…"] },
  "twin": { "title": "…", "surface": "…", "claims": [ { "text": "…", "kind": "fact", "why": "…" } ], "mapping": "Same skeleton as …" },
  "sources": [], "license": "MIT"
}
```

## Style

Calm and kind, like a fellow learner. Plain words, real numbers, no hype, no pricing, no personal data. Gallery cards need a link to a primary or well-known source and a date; if something can't be checked, leave it out.
