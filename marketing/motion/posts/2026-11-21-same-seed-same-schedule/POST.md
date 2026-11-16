# POST: 2026-11-21 · Same stored order, 227 days (Saturday behind-the-build film)

Final (2026-11-15, after the third and last fresh review; the film ships with the scores stated in `review.md`): the hook now says "One stored order." first, the film is 14.75 s, and the captions are unchanged in substance. Round 3 (after the second fresh review): the film is now one idea, the stored-order replay (C04). The seeded search and Math.pow cards are cut, so the captions no longer carry them either: the Math.pow line ("pow can differ by one bit between platforms, and one bit can change which order is drawn") went beyond `claims.md` and read as "the same on every machine". The search appears once, in the LinkedIn caption only, marked as a separate test, in C13's words. Delivered as 4:5 instead of the calendar's 1:1, so one file serves LinkedIn, X, Instagram feed and Facebook. The YouTube Shorts title and description are new (the calendar has none).

## Files

| Platform | File | Frame |
|---|---|---|
| LinkedIn (feed video) | `4x5/out/4x5-v21.mp4` | 1080 x 1350, 14.75 s |
| X | `4x5/out/4x5-v21.mp4` | 1080 x 1350, 14.75 s |
| Instagram feed | `4x5/out/4x5-v21.mp4` | 1080 x 1350, 14.75 s |
| Facebook feed | `4x5/out/4x5-v21.mp4` | 1080 x 1350, 14.75 s |
| Instagram Reels, Stories | `9x16/out/9x16-v23.mp4` | 1080 x 1920, 14.75 s |
| TikTok | `9x16/out/9x16-v23.mp4` | 1080 x 1920, 14.75 s |
| YouTube Shorts | `9x16/out/9x16-v23.mp4` | 1080 x 1920, 14.75 s |

Renders live in `out/` (gitignored). Cover frame: frame 0, held 0.5 s (the Solvarium lockup, "One stored order. Every test run must land on 227 days.", the replayed schedule with its 227 d finish line, the PSPLIB lines and the PASS line).

## LinkedIn

A finish date you cannot reproduce is a finish date you cannot defend.

So one of Solvarium's engine tests does no searching at all. It takes a stored activity order for the public benchmark PSPLIB j12051_2 (120 activities, 4 shared resources) and puts it through the plain levelling engine.

Every test run, it must land on exactly 227 days, with a clean audit: precedence kept, and no resource above its capacity (14, 15, 15 and 15 units a day). A change that moves the finish by a single day fails the test.

The search is tested separately: same project, same seed, same evaluation budget gives the same schedule, and in the engine tests it runs a fixed number of evaluations, never a time limit.

It is the least visible part of the build, and the one a planner relies on without knowing it.

Follow along for one planning fix a day.

#BuildInPublic #ProjectControls #SoftwareTesting #Scheduling

## X

Every Solvarium engine test puts a stored activity order for the public benchmark PSPLIB j12051_2 through the plain levelling engine. No search. It must land on exactly 227 days, with a clean audit, every test run.

## Instagram

No search. One stored order.
Every test run: 227 days, exactly.
A clean audit: precedence and resource capacity.

Same stored order. 227 days. Every test run.

Behind the build of Solvarium.
Follow for one planning fix a day.

#BuildInPublic #ProjectControls #SoftwareTesting #Scheduling

## Facebook

Behind the build: one of Solvarium's engine tests puts a stored activity order for the public benchmark PSPLIB j12051_2 (120 activities, 4 resources) through the plain levelling engine, with no search. Every test run must land on exactly 227 days, with a clean audit of precedence and resource capacity. Same stored order, 227 days, every test run.

## TikTok

We test that our scheduler repeats itself.
Same stored order, no search: 227 days.
Every test run.

Follow for one planning fix a day.

#BuildInPublic #Scheduling #SoftwareTesting

## YouTube Shorts

Title: Same stored order, 227 days, every test run

Description: Every Solvarium engine test puts a stored activity order for the public benchmark PSPLIB j12051_2 through the plain levelling engine, with no search. It must land on exactly 227 days, with a clean audit (precedence and resource capacity). Follow for one planning fix a day. #BuildInPublic #Scheduling

## Claims used

C01 (PSPLIB j12051_2: public benchmark, 120 activities, 4 resources with capacities 14, 15, 15, 15 a day; on screen as "R1 · capacity 14" to "R4 · capacity 15"), C04 (the stored order replays to exactly 227 days through the plain levelling engine, with a clean audit of precedence and resource capacity, on every engine test run; on screen: "No search here: the stored order goes through the plain levelling engine.", "PASS · finish 227 d (stored 227 d) · audit clean", "Same stored order. 227 days. Every test run."), C13 (LinkedIn caption only, as a separate test).

Not said, on screen or in a caption: a seed or evaluation count, Math.pow, "the same on every machine" (C13, C14), "227 is optimal" or "Solvarium finds 227 from scratch" (C04), any third-party comparison. The checks on screen illustrate repeated test runs; they are not a count. The axis numbers (0, 50, 100, 150, 200) are the day scale of the replay.

Sample project: not applicable (PSPLIB is a public benchmark).
