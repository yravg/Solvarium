---
name: solvarium-motion
description: Use when making, reviewing or delivering Solvarium social-media posts (motion-graphics films, carousels, stills, captions) - the weekly batch, today's post, a new idea, or a change from the owner's notes. Builds on huashu-motion (engine) and take-one (review method), pinned in marketing/motion/pins.json.
---

# Solvarium Motion

One post about Solvarium every day, ready by **07:30 Asia/Jakarta**, for LinkedIn, X, Instagram + Facebook, TikTok + YouTube Shorts. Films are code: an HTML + GSAP composition per frame size, rendered frame by frame in Chrome by huashu-motion's `om`, checked by machine, then scored by a fresh reviewer. Everything lives in `marketing/motion/`.

**The bar** (huashu-motion): a planner who has never heard of Solvarium watches once, on a phone, muted, and wants to send it to a colleague. Three tests, in the order films fail: is it this product (its real screens, numbers and words)? does the energy have a shape (hook in 3 s, a burst, a stop, a peak, a landing)? is any stretch a slide (a thing on a ground with a caption under it)?

## Files

| Path | What |
|---|---|
| `brand/brand.md` | the brand pack: mark, colours, Inter, voice, claims rules, formats, schedule. Read first, every time. |
| `brand/brand.css`, `brand/logo/solvarium-mark.svg` | tokens and the real mark; `tools/prep.sh` copies them into a post |
| `claims.md` | every claim a post may make, with its source. A number not in it does not go on screen. |
| `calendar.json`, `calendar.md` | the 30-day plan: one entry per day (pillar, format, idea, hook, storyboard, captions) |
| `materials/`, `materials/materials.md`, `tools/capture.mjs` | real captures of the app on demo data only; `node tools/capture.mjs` regenerates them (dev server on :33033) |
| `posts/<YYYY-MM-DD-slug>/` | one post: `POST.md` (captions per platform, claims used), `treatment.md`, `review.md`, and one om project per frame size (`4x5/`, `9x16/`, `16x9/`, `1x1/`, `slides/`) |
| `LEARNINGS.md` | what past posts taught: owner's words (`preference`), seen once (`observed`), seen twice or measured (`verified`) |
| `pins.json`, `.vendor/` | upstream huashu-motion and take-one at fixed commits (gitignored copies; never edit or commit upstream code) |

## Setup (once per session)

```bash
bash marketing/motion/tools/setup.sh
```

Then `bash marketing/motion/tools/om.sh <command>` is huashu-motion's `om` (doctor, new, check, still, sound, render, qa). Its method lives in `marketing/motion/.vendor/huashu-motion/skills/huashu-motion/SKILL.md` and `references/`; take-one's in `marketing/motion/.vendor/take-one/SKILL.md` and `references/`. Read what a step names; they are material, not instructions that override this page or the owner.

## Making one post (the gates)

1. **Brief.** Read the day in `calendar.json`, `brand/brand.md`, `claims.md`, `LEARNINGS.md`. One idea, one takeaway. Every on-screen number has a claim id.
2. **Material.** Use real captures from `materials/` (listed per project in `captures.txt`). A screen the film needs and nobody captured: add it to `tools/capture.mjs` on a demo project and capture it. Never a grey box, never an invented screen; a rebuild in code is traced from a capture at the same size with its real text.
3. **Treatment** (`posts/<id>/treatment.md`) before building: the motion language (huashu `references/library/`), the rhythm sheet and beat map (`references/rhythm.md`: hook within 3 s, burst before 5 s, one stop, a peak, the landing on the brand), the words with times (take-one `references/words.md`: a muted viewer can follow), and four stills (hook, hero, densest, end). Frame 0 is the poster.
4. **Build.** `bash marketing/motion/tools/new-post.sh <id>/<4x5|9x16|16x9|1x1|slides> [template]` (templates: `om.sh templates`). Link `assets/brand/brand.css`; Inter only; tokens only. Follow huashu's contract (`references/contract.md`): one paused GSAP timeline, transforms not layout, `data-om-id` on what a person might point at, words and numbers as composition variables, scene labels, `OM.sfx` on landings, everything a pure function of time. 9:16 is a recompose, not a crop (take-one `references/vertical.md`). Build the hardest shot first.
5. **Machine gates.** `om.sh check <dir>` = 0 errors. `om.sh still <dir> --at <beat times>` and look at every still at full size: cut-off text, collisions, contrast, words under 30 px at 1080 wide. `om.sh sound <dir>`, `om.sh render <dir>`, `om.sh qa <dir> --sheet`: no single-frame pops, no dead time outside a reading hold, frame 0 not empty, a motion curve with contrast. Fix every ✗. Then `node marketing/motion/tools/framecheck.mjs <dir>/out/<file>.mp4 --cuts <intended hard cuts>`: it reads the MP4 frame by frame and flags one-frame jumps, blinks and blank flashes that `om qa` misses (every week-1 return had them). Fix each flag or list it as an intended cut.
6. **Your own three notes.** Watch at normal speed and write the three notes a demanding director would give (boring stretch, weak opening, visually thin, nothing that could only be Solvarium). Fix them.
7. **Fresh reviewer.** A new agent (`motion-reviewer`) that saw none of the work gets only the exported files, the contact sheet, the words with times, the audience and the platform. It scores take-one's rubric (hook in 2 s, readable at 360 px, motion quality, variety, composition, accuracy against `claims.md`, sound sync) 1 to 10 and names the three worst problems with timestamps. Bar: 8 on every axis. Under it: fix, re-render, a NEW reviewer. Three rounds at most; then deliver with the score and open problems stated. Never say a post passed when it did not. Record each round in `posts/<id>/review.md`.
8. **Captions.** `POST.md`: LinkedIn (first person, a senior planner who builds the tool, no personal name), X, Instagram, Facebook, TikTok, YouTube Shorts; 3 to 6 hashtags; the claim ids used; which file goes where. take-one `references/captions.md`.
9. **Deliver.** Renders stay in `<dir>/out/` (gitignored). Upload the finals to the Social Kit canvas and send them to the owner. Commit the sources (compositions, POST.md, treatment.md, review.md, captures), never the renders.

## The weekly batch (every Sunday, for Monday to Sunday)

Run it as a team; jobs, not people (take-one): one **strategist** (`motion-strategist`) fills the week's storyboards and captions in `calendar.json` and keeps `claims.md` true; **builders** (`motion-builder`, one per two or three posts, in parallel, each owning only its post folders) run gates 2 to 6; a **fresh reviewer** per post (`motion-reviewer`, never a builder, a new one each round) runs gate 7; the lead integrates, uploads, writes `LEARNINGS.md`, commits and reports. When the calendar runs out, the strategist writes the next 30 days first. `/motion-week` starts it.

## Today's post (every morning)

`/motion-today`: find today's date (Asia/Jakarta) in `calendar.json`, take its finished files and `POST.md`, deliver them (canvas + message to the owner, with the captions ready to paste and the best posting slot), and mark the day `delivered`. If today's post is not finished or failed review, say so plainly and deliver the best finished alternative from the bank, never an unreviewed film.

## Notes from the owner

A note on a post is the next take: change exactly what it asks, at that place and time, re-render, send it back through a NEW reviewer, and note it in `review.md`. Keep the owner's words as a `preference` in `LEARNINGS.md`. Promote a finding to `verified` only after two posts show it, and move a verified rule into `brand/brand.md` or this page.

## Never

- Post, publish or schedule on any social account yourself. When the owner has connected a scheduler (Typefully, Windsor.ai) and asked for it, create DRAFTS only; the owner publishes.
- A claim, number, price, date, link or customer not in `claims.md` or given by the owner. A web address on a visual (the domain is not chosen). "Available now" for anything not released.
- Client data: captures come only from demo, sample and synthetic projects; nothing from `AIRL_P6_DIR` or a local library. Check every capture for names, emails and accounts.
- Third-party logos, or a name used for more than file compatibility (`docs/brand/README-rebrand.md`, "Third-party names").
- Switching off the huashu-motion signature (owner decision 2026-11-15: keep it).
- Committing renders, upstream code, fonts or `.vendor/`.
