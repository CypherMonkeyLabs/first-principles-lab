# 🧅 First Principles Lab

A small, free, open-source practice lab for first-principles thinking. I'm exploring, learning, and sharing.

**Peel a problem down to what's true, then build back up.** Every mission walks the same 8 moves:

| | Move | Memory hook | What you do |
|---|---|---|---|
| 🎯 | Goal | Aim first | Pick the real goal, not a fix in disguise or a symptom |
| 🧅 | Peel | Onion | Tap to peel layers of *why?* (causes can branch) |
| 🫧 | Float or Fall | Fact or bubble? | Sort each claim, with your confidence, before the reveal |
| 🔨 | Hammer | 5 questions | Crack each assumption with one of five questions |
| 🧮 | Estimate | Rough numbers | A quick Fermi estimate that changes the picture |
| 🧱 | Rebuild | Lego | Stack solution blocks; blocks on popped bubbles wobble |
| 📏 | Ruler | Ghost minimum | Compare your tower with the smallest build that works |
| 🪞 | Postmortem | What fooled me? | Write what you believed that turned out wrong |

## What's inside

- **5 grown-up missions** (Habit, Budget, Study plan, Tech bug, Career), each playable as 📖 worked example → 🧩 faded → 🎯 solo → ⏱️ timed solo, plus a short **"same structure, new surface" twin**.
- **Kid mode** with 2 picture missions (kitchen and playground) and 3 whys.
- **Sandbox** for your own real problem, saved only in your browser.
- **Review deck**: spaced breaker drills on new mini-cases at day 1, 2, 4, 8 and 16.
- **Belief-diff share links** (the worksheet is compressed into the link itself; nothing is uploaded) and a **1080 × 1350 PNG share card**.
- **Printable one-page worksheet** (Letter or A4).
- **Thinkers' gallery**: 8 short cards, each linking its source.
- Works **offline** after the first visit, 4 pastel themes, sound effects (off by default), reduced-motion friendly.

No accounts, no tracking, no AI calls, no build step: plain HTML, CSS and ES modules.

## Run it locally

```bash
python3 -m http.server 8000
# open http://localhost:8000/
```

## Tests

```bash
node scripts/validate.mjs           # mission files vs missions/schema.json + cross-checks
node --test tests/unit.test.mjs     # reducer, scoring, share links, review schedule, schema rejects broken missions
npm i --no-save playwright @axe-core/playwright && npx playwright install chromium
BASE=http://localhost:8000/ node tests/e2e/gate.mjs   # release gate in a real browser
```

## Add a mission

See [CONTRIBUTING.md](CONTRIBUTING.md). Missions are plain JSON files in `missions/`.

## Note

This is a personal learning project, made with AI help. It may contain mistakes, so please check the original sources linked in the gallery. Not affiliated with anyone named in it. The missions are invented, everyday examples. Free and open source, always (MIT).
