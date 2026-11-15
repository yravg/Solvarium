# Social posts: Solvarium Motion, week 1 (2026-11-15)

Owner asks: marketing, branding, posts and animation for social media; motion graphics at the level of the best open repos (huashu-motion, take-one); a plugin that matches the app so the posts keep getting better; an agent team; a post every day. Render in the cloud for now (a Mac mini M5 Pro later); no GitHub-billed runners.

## What exists (branch `claude/peaceful-cori-1um9rm`)
- Runbook: `.claude/skills/solvarium-motion/SKILL.md` (gates, weekly batch, today's post, owner notes, the Never list); agents `motion-strategist`, `motion-builder` (with its "Before you report" checklist), `motion-reviewer` (fresh eyes, exported files only); commands `/motion-week`, `/motion-today`.
- Engine and method, pinned in `marketing/motion/pins.json`: huashu-motion `om` (MIT; HTML + GSAP rendered frame by frame; the "Made with huashu-motion" signature stays, owner 2026-11-15) and take-one (MIT; method only: a new reviewer per round, 8 on every axis, at most 3 rounds, then ship with the score stated).
- `marketing/motion/`: `brand/` (brand.md, brand.css from the app's tokens, real mark, Skedy), `claims.md` (every on-screen number maps to a claim with its source; NOT ALLOWED rows), `calendar.json` (30 days, 16 Nov - 15 Dec; built days point at their folder), `posts/<date-slug>/` (POST.md = words, captions and files; treatment.md; review.md), `tools/` (setup, om wrapper, prep, capture of demo data, pdf, `framecheck.mjs`), `deliveries/2026-11-16.json` (date -> files by canvas asset id), `LEARNINGS.md`.
- `tools/framecheck.mjs`: per-frame grey difference; flags SPIKE / BLINK / FREEZE that `om qa` missed. `--cuts` names only a true hard cut between two scenes, never a zoom step.
- Delivery: final renders are assets on the Social Kit canvas https://claude.ai/artifact/Lpoqzjy4VfzFAKHxkmVzyH (board "Week of 16 Nov 2026"). Renders are never committed (`.gitignore`).
- Scheduled tasks (owner's account): "Solvarium daily post delivery" 07:11 WIB every day (reads the manifest, sends a day's files and captions only when its status is final; never posts); "Solvarium weekly posts batch" Sunday 09:39 WIB (strategist, builders, fresh reviewers, uploads, next manifest, draft PR). The batch task stores no connectors, so its draft-PR step may fail; the remedy is to recreate it from the claude.ai routines page with the GitHub connector.
- Local CI instead of GitHub runners: `node tools/gate-local.mjs` runs a workflow job from its YAML here and prints an Evidence line (poteto gate 8/9 on 98fb8b70b; Bombadil is red on main too).

## Week 1 (16-22 Nov), each scored by fresh reviewers
| Day | Post | Result |
|---|---|---|
| Mon 16 | j12051_2: 92 -> 267 (Level button) -> 226, best known 220, three runs | final at the cap: composition 6, sound 6; hook, readability, motion, brand 7; variety 8; accuracy 9 |
| Tue 17 | FIDIC 2017 8.3 carousel + 9:16 teaser | final at the cap: readability 7, variety 7 |
| Wed 18 | DCMA #3 lags tip | final at the cap: readability, accuracy, sound 7 |
| Thu 19 | Skedy proposes, you accept | final at the cap: six axes 7; accuracy 9, brand 9 |
| Fri 20 | N/A bukan berarti lulus (Bahasa Indonesia) | PASS in round 2 |
| Sat 21 | Same stored order, 227 days | final at the cap: motion 5, hook 6, composition 6, readability / variety / brand 7, sound 8, accuracy 9 |
| Sun 22 | Poll: which DCMA check fails most | final at the cap: hook 7 |

Monday: round 1 and round 2 RETURN (round 2: the 267 was not named as Solvarium's own Level button, which C03 requires; the 220 beat carried the 226 setting line). Round 3 was the cap (RETURN: composition and sound 6); objective fixes after it (92 clear of the axis, an 11.5 s camera jump eased, a readable +6 close-up, a hit on every landing, 44 px qualifiers) give the shipped files 4x5 v15 and 9x16 v17, framecheck PASS with no cuts.

## Corrections that matter (all in claims.md)
- PlanLab's 312 / 249 is not reproduced: NOT ALLOWED. No "P6 X% longer".
- The warm-started j12051_2 search runs 21,000 evaluations (1,000 samples + 20,000 steps), not 20,000.
- FIDIC 2017 8.3: 28 days after receiving the Notice of commencement; the Engineer has 21 days (14 for a revised programme).
- No typical LD rate, no Office add-in claim, no "available now", no web address (C48: early access only).
- Client counts (52 round-tripped, 62 projects) stay internal (owner).

## Open (owner)
- One type system for the brand (posts use Inter like the app; the public site uses Space Grotesk / Plex).
- The public site still shows "52/52 real P6 projects" and PlanLab 312 / 249, and "436 of 480 at 1,500 evaluations" reads a budget as a total: conflicts with claims.md.
- A native speaker's read of the Indonesian posts; trademark and domain; Paddle keys; Windows cloud signing.
- 28 Nov and 7 Dec are marked needs-rewrite in the calendar (the weekly batch rewrites them).
