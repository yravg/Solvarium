# POST: 2026-11-21 · Same seed, same schedule (Saturday behind-the-build film)

Captions are copied from `calendar.json`, with one factual fix made in round 2 (2026-11-15, after the fresh review): the Instagram, TikTok, Facebook and Shorts lines "Same file. Same seed. Same schedule." / "same seed: 227 days" tied the seed to the stored-order replay, which uses no seed and no search (C04). They now say "Same stored order. 227 days. Every run."; the seed stays only where the search is meant (C13). The YouTube Shorts title and description are new (the calendar has none). Delivered as 4:5 instead of the calendar's 1:1, so one file serves LinkedIn, X, Instagram feed and Facebook.

## Files

| Platform | File | Frame |
|---|---|---|
| LinkedIn (feed video) | `4x5/out/4x5-v15.mp4` | 1080 x 1350, 15.5 s |
| X | `4x5/out/4x5-v15.mp4` | 1080 x 1350, 15.5 s |
| Instagram feed | `4x5/out/4x5-v15.mp4` | 1080 x 1350, 15.5 s |
| Facebook feed | `4x5/out/4x5-v15.mp4` | 1080 x 1350, 15.5 s |
| Instagram Reels, Stories | `9x16/out/9x16-v19.mp4` | 1080 x 1920, 15.5 s |
| TikTok | `9x16/out/9x16-v19.mp4` | 1080 x 1920, 15.5 s |
| YouTube Shorts | `9x16/out/9x16-v19.mp4` | 1080 x 1920, 15.5 s |

Renders live in `out/` (gitignored). Cover frame: frame 0 (the Solvarium lockup, "A public benchmark schedule. Every test run must replay it to 227 days.", the replayed schedule, the PASS line). The film ends on the opening frame, so it loops.

## LinkedIn

If a tool gives a different finish date every time you press the button, you cannot defend that date.

So Solvarium's engine is built to repeat itself:
• One seeded random number generator. Same project, same seed, same evaluation budget: the same schedule.
• In the engine tests and the benchmark harness the search runs a fixed number of evaluations, never a time limit.
• Every engine test run replays a stored order for the public benchmark PSPLIB j12051_2. It must land on exactly 227 days, with a clean resource audit.
• A test counts Math.pow calls during the search and fails on any: pow can differ by one bit between platforms, and one bit can change which order is drawn.

It is the least visible part of the build, and the one a planner relies on without knowing it.

Follow along for one planning fix a day.

#BuildInPublic #ProjectControls #SoftwareTesting #Scheduling

## X

Every Solvarium engine test replays a stored order for PSPLIB j12051_2. It must land on exactly 227 days, every run.
One seeded generator, a fixed evaluation budget, and a test that fails if Math.pow is called in the search.

## Instagram

Run 1: 227 days.
Run 2: 227 days.
Every run: 227 days.

Same stored order. 227 days. Every run.

Behind the build of Solvarium.
Follow for one planning fix a day.

#BuildInPublic #ProjectControls #SoftwareTesting #Scheduling

## Facebook

Behind the build: every Solvarium engine test replays a stored order for the public benchmark PSPLIB j12051_2 and must land on exactly 227 days. The engine has one seeded random generator, the engine tests run the search with one seed and a fixed evaluation budget rather than a time limit, and a test fails if Math.pow is called during the search. Same stored order, 227 days, every run.

## TikTok

We test that our scheduler repeats itself.
Same stored order: 227 days.
Every run.

Follow for one planning fix a day.

#BuildInPublic #Scheduling #SoftwareTesting

## YouTube Shorts

Title: Same stored order, 227 days, every run

Description: Every Solvarium engine test replays a stored order for the public benchmark PSPLIB j12051_2 and must land on exactly 227 days. The search in the tests: one seed, a fixed evaluation budget, no time limit, and no Math.pow. Follow for one planning fix a day. #BuildInPublic #Scheduling

## Claims used

C01 (PSPLIB j12051_2: public benchmark, 120 activities, 4 resources), C04 (the stored order replays to exactly 227 days with a clean audit on every engine test run; on screen "PASS · finish 227 d (stored 227 d) · audit clean"), C08 (seed 12 is the engine tests' seed), C13 (the search in the tests: one seed, a fixed evaluation budget, no time limit; "run 2 · same seed · same budget" on the illustrated slot grid), C14 (the search uses no Math.pow; pow can differ by one bit between platforms; "PASS · Math.pow calls during the search: 0").

Kept apart on purpose (round 2): the replay (C04: no seed, no search) and the seeded search (C13) are separate cards; the film ends on the replay's own truth. No run numbers on screen (only a row of checks). Not said: "the same on every machine" (C13, C14: not shown), "the Optimize window always gives the same result" (C13 do-not-say). The slot grid is an illustration of a fixed budget filled in a seeded order (176 slots, not the real count).

Sample project: not applicable (PSPLIB is a public benchmark).
