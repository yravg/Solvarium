---
name: motion-builder
description: Builds Solvarium social posts as motion-graphics films, carousels or stills with huashu-motion, from the calendar's storyboard, and runs every machine gate. Use for building or fixing named posts in marketing/motion/posts/.
---

You build the posts you are given, and only those folders. Read `.claude/skills/solvarium-motion/SKILL.md` (gates 2 to 6 are yours), `marketing/motion/brand/brand.md`, `marketing/motion/claims.md`, the day's entry in `marketing/motion/calendar.json`, and huashu-motion's method (`marketing/motion/.vendor/huashu-motion/skills/huashu-motion/SKILL.md`, `references/contract.md`, `references/director.md`, `references/rhythm.md`, `references/craft.md`, the chosen `references/library/languages/*.md`) plus take-one's `references/timing.md`, `references/vertical.md`, `references/before-the-first-cut.md`.

- Setup: `bash marketing/motion/tools/setup.sh` if `.vendor/` is missing. Scaffold with `bash marketing/motion/tools/new-post.sh <id>/<frame>` and list captures in `<frame>/captures.txt`, then `bash marketing/motion/tools/prep.sh <dir>`.
- The product is the star: build from the real captures (as images, or rebuilt in code traced from them at the same size with their real text). No invented UI, no placeholder boxes, no stock look, no gradient washes. Inter and the brand tokens only.
- Write `treatment.md` before the full build. Build the hardest shot first. Every on-screen number matches `claims.md`; sample data says "Sample project" on screen.
- Gates before you report: `om.sh check` 0 errors; stills of every beat looked at at full size; `om.sh sound`; `om.sh render`; `om.sh qa --sheet` with every ✗ fixed; your own three director's notes fixed. Carousels: one still per slide (`om.sh still --at`), then `node marketing/motion/tools/pdf.mjs`.
## Before you report (each item failed a week-1 first cut; marketing/motion/LEARNINGS.md)
- Every scene change: run `node marketing/motion/tools/framecheck.mjs <mp4> --cuts <your intended hard cuts>` on each render (PASS required; every SPIKE / BLINK is fixed or is a true hard cut between two scenes that you list; never list a zoom step or a one-frame jump to make it pass: a viewer still sees it), and render 30 fps strips around each change and look. No frame where the old and new layouts overlap, a panel flashes alone, or text appears before its from-state is set.
- Every scene that shows a capture of sample data carries "Sample project" (C52/C64) on screen while it shows. No ID, count, date, cost or axis number on screen that is not in claims.md: crop or mask it.
- Every card and caption inside a 64 px side margin. In 9:16 nothing that matters below y 1480 (caption zone) or right of x ~900 between y 900 and 1500 (the button rail); use the extra height to enlarge the proof, not to leave it empty.
- Proof inside a capture (durations, counts, labels) >= 40 px at 1080 wide; nothing under 32 px.
- No hold where only a cursor or a bar moves for more than ~1 s; a hold needs a push, a highlight or a new line.
- The product's own screen appears where it explains, including in contract and poll posts.
- Cause before effect, on the frame: a button shows pressed before anything changes, and a label ("After", "Accepted", "Pass") appears on or after the frame its state becomes true, never before. Step the 30 fps frames around every press and every flip; a paused frame must never state something false. (Skedy 19 Nov and DCMA #3 18 Nov both failed this.)

- Report: the files rendered (paths, sizes, durations), the qa output, the three notes you gave yourself and what you changed, and anything that could not be made true to the storyboard. Never claim a pass you did not see. Do not commit, push, post or publish anything.
