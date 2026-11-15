# POST: 2026-11-21 · Same seed, same schedule (Saturday behind-the-build film)

Captions are copied from `calendar.json` (no factual change needed). The YouTube Shorts title and description are new (the calendar has none); they reuse the TikTok wording. Delivered as 4:5 instead of the calendar's 1:1, so one file serves LinkedIn, X, Instagram feed and Facebook.

## Files

| Platform | File | Frame |
|---|---|---|
| LinkedIn (feed video) | `4x5/out/4x5-v7.mp4` | 1080 x 1350, 15.5 s |
| X | `4x5/out/4x5-v7.mp4` | 1080 x 1350, 15.5 s |
| Instagram feed | `4x5/out/4x5-v7.mp4` | 1080 x 1350, 15.5 s |
| Facebook feed | `4x5/out/4x5-v7.mp4` | 1080 x 1350, 15.5 s |
| Instagram Reels, Stories | `9x16/out/9x16-v7.mp4` | 1080 x 1920, 15.5 s |
| TikTok | `9x16/out/9x16-v7.mp4` | 1080 x 1920, 15.5 s |
| YouTube Shorts | `9x16/out/9x16-v7.mp4` | 1080 x 1920, 15.5 s |

Renders live in `out/` (gitignored). Cover frame: frame 0 ("227 days", the replayed schedule, the PASS line). The film ends on the opening frame, so it loops.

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

Same file. Same seed. Same schedule.

Behind the build of Solvarium.
Follow for one planning fix a day.

#BuildInPublic #ProjectControls #SoftwareTesting #Scheduling

## Facebook

Behind the build: every Solvarium engine test replays a stored order for the public benchmark PSPLIB j12051_2 and must land on exactly 227 days. The engine has one seeded random generator, the engine tests run a fixed number of evaluations rather than a time limit, and a test fails if Math.pow is called during the search. Same file, same seed, same schedule.

## TikTok

We test that our scheduler repeats itself.
Same file, same seed: 227 days.
Every run.

Follow for one planning fix a day.

#BuildInPublic #Scheduling #SoftwareTesting

## YouTube Shorts

Title: Same file, same seed: 227 days, every run

Description: Every Solvarium engine test replays a stored order for the public benchmark PSPLIB j12051_2 and must land on exactly 227 days. One seeded generator, a fixed evaluation budget, no time limit, and no Math.pow in the search. Follow for one planning fix a day. #BuildInPublic #Scheduling

## Claims used

C01 (j12051_2, public benchmark), C04 (stored order replays to exactly 227 days with a clean audit, every engine test run; the receipt `PASS  makespan 227 (stored 227) · audit clean` is the test's output), C08 (seed 12 is the engine tests' seed; the second receipt names the j30 search), C13 (one seeded generator; fixed evaluations, no time limit, in the tests and the harness), C14 (Math.pow calls during the search: 0; one bit between platforms). On screen, "run 1" to "run 9" illustrate repeated runs; they are not a count. Not said: "the same on every machine" or "the Optimize window always gives the same result" (C13 do-not-say).

Sample project: not applicable (PSPLIB is a public benchmark).
