# Solvarium Motion

Daily social posts about Solvarium, made as motion graphics from code. The runbook is the skill `.claude/skills/solvarium-motion/SKILL.md`; the team is `.claude/agents/motion-{strategist,builder,reviewer}.md`; `/motion-week` builds the next seven days, `/motion-today` delivers today's post.

## Run it

```bash
bash marketing/motion/tools/setup.sh                          # pinned tools into .vendor/, then om doctor
bash marketing/motion/tools/new-post.sh 2026-11-16-proof/4x5  # a new om project with the brand, Inter and its captures
bash marketing/motion/tools/om.sh check  marketing/motion/posts/2026-11-16-proof/4x5
bash marketing/motion/tools/om.sh render marketing/motion/posts/2026-11-16-proof/4x5
bash marketing/motion/tools/om.sh qa     marketing/motion/posts/2026-11-16-proof/4x5 --sheet
node marketing/motion/tools/pdf.mjs carousel.pdf slide-*.png  # a LinkedIn document carousel
node marketing/motion/tools/capture.mjs                       # re-capture the app (dev server on :33033, demo data only)
```

`tools/prep.sh <dir>` restores what is not committed (GSAP and the om runtime from the pin, Inter, brand files, captures) in a fresh session.

## On the Mac mini (later)

Install Node 22+, ffmpeg (`brew install node ffmpeg`) and Google Chrome, clone the repo, run `bash marketing/motion/tools/setup.sh`. `tools/om.sh` finds Chrome in `/Applications`; renders are faster there (huashu-motion quotes about 12 to 15 s for a 30 s film on a 14-core Mac). Point the weekly batch at it with Remote Control once it is set up.

## What is committed

Compositions, POST.md, treatment.md, review.md, captures (PNG), the calendar, claims and learnings. Never renders (`out/`), upstream code (`.vendor/`, `posts/*/vendor/`), fonts or sound files: `.gitignore` here keeps them out.
