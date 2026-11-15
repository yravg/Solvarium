# Treatment: Same stored order, 227 days (Saturday behind-the-build film), round 3

**One thing it leaves behind:** every engine test run puts the same stored order through the plain levelling engine, with no search, and it must land on exactly 227 days with a clean audit (C04). One idea; the seeded search and Math.pow are no longer in the film (round 2 review: they read as a reason for the replay and as "the same on every machine", which C13 and C14 do not allow).

**Frames:** 4:5 (1080 x 1350) for LinkedIn, X, Instagram feed, Facebook; 9:16 (1080 x 1920) for Reels, Stories, TikTok, Shorts. One timeline, two layouts (`L` chosen by frame height). 9:16 essentials in x 64-900 from y 900 down, y 250-1480. Length 14.75 s.

## Material

- The schedule is the engine's own replay: `data/make-data.mjs` loads `app/public/uploads/j12051_2.sm` and `app/public/best-order-227.json`, replays the stored order through `airl`, checks 227 days and a clean audit, and writes the 120 activities (start, duration, place in the stored order) and the daily use of the 4 resources with their capacities to `assets/data.js`. Every bar, every placement and every resource profile on screen is that data.
- The status line is the test's result in planner words (its output: `PASS  makespan 227 (stored 227) · audit clean`, `npm run test:engine`).
- No app capture. The app's own replay check (Settings > Quality > Solvers) carries a "= PlanLab 227" chip and is not in `claims.md`; a Gantt of another project would imply the app shows the test. The real mark and wordmark stay in the header from frame 0 to the end.

## Direction

- **Language:** mechanism. One transformation per scene; colour carries identity: indigo-soft = the stored-order schedule, white = a bar being placed and the finish line, teal = a passed check. `--sv-ink` ground. No red.
- **Route:** hybrid. A continuous spine (the replay), a burst of re-runs locking on the beat with a push into the finish corner, a hard cut to the mechanism (the order queue feeding the engine, macro then pull-back), a match cut on the finish line to the audit (resource profiles under their limits), a fold back to the opening layout.
- **Music:** minimal techno, 120 BPM, 4/4 (808 kick, hats, claps, synbass, square stab). Build under the accelerating replay, drop on its lock.

## Rhythm sheet (120 BPM, beat = 0.5 s)

```
stretch   time         energy  events/bar  moves                                                         music
hook      0.0-3.0      6       3           poster; run 2 from frame 1, locks 1.0; runs 3, 4 lock 2.0, 3.0  kick + hats, stab on each lock
burst     3.0-5.0      9       8           push into the finish corner; runs lock on 3.0 3.5 4.0 4.5     full groove, tick + check per run; stop 4.75
engine    5.0-8.0      4->8    3->6        hard cut: macro on the order queue, bars leave one by one,    half-time, filter opening, riser into 8.0
                                           pull back as the replay accelerates
lock      8.0-9.0      10      2           last bar lands on 227: flash, PASS                           drop: impact + subdrop
audit     9.0-12.0     7       3           match cut on the finish line: 4 resource profiles drawn,       full groove
                                           each under its limit; PASS · audit clean
fold      12.0-14.75   4       2           opening layout folds up; replay locks 13.5; checks climb       kick on the lines, ring
```

Hook within 3 s: the replay starts on frame 1 and locks on 1.0. Burst before 5 s: four locks on the beat, 3.0-4.5. Stop: 4.75-5.0. Peak: 8.0, the accelerating replay landing on 227. Landing on the brand: the lockup stays in the header; the end card holds 1.25 s after its last line, while the checks climb and the camera drifts in.

## Words (on screen, with times)

| time | headline (Inter 800, 72-80 px) | small (40 px, axis 32 px) | need | has |
|---|---|---|---|---|
| 0.0-5.0 | Every test run must / land on 227 days. (+ "Exactly." at 3.0) | PSPLIB j12051_2 / public benchmark / 120 activities, 4 resources · PASS · finish 227 d (stored 227 d) · audit clean | 2.9 s (+1.0) | 5.0 s |
| 5.0-9.0 | No search here: / the stored order goes / through the plain / levelling engine. | stored order (lane); PASS · finish 227 d (stored 227 d) at 8.1 | 4.1 s | 4.0 s, built in two parts, then held under the lock |
| 9.0-12.0 | A clean audit: / precedence and / resource capacity. | R1 · capacity 14, R2 · capacity 15, R3 · capacity 15, R4 · capacity 15; PASS · audit clean at 10.8 | 2.3 s | 3.0 s |
| 12.0-14.75 | Same stored order. (12.0) / 227 days. (12.75) / Every test run. (13.5) | the opening's small lines | 2.6 s | 2.75 s, then the loop |

## Claims on screen

C04: "227", "exactly", "stored order", "no search here: the stored order goes through the plain levelling engine", "clean audit: precedence and resource capacity", "every test run", the PASS lines. C01: PSPLIB j12051_2, public benchmark, 120 activities, 4 resources, capacities 14 / 15 / 15 / 15 per day. Axis ticks 0, 50, 100, 150 are the day scale of that replay. The checks illustrate repeated test runs; they are not a count. No seed, no evaluation count, no search result, no platform statement.

## Four stills

- **hook** 0.0 s: lockup, "Every test run must land on 227 days.", the full staircase, the 227 d finish line, the small lines.
- **hero** 8.0 s: the last bar of the accelerating replay lands on the 227 d line, teal flash.
- **densest** 4.4 s: pushed into the finish corner, a replay's head running into the line, five checks climbing the line, "Exactly."
- **end** 14.6 s: "Same stored order. 227 days. Every test run.", the staircase locked on 227, the checks climbing, a free corner for the signature.

## Continuity chain

run 1 (the poster) -> the same bars unplaced and placed again, locking on 227 -> faster, pushed into the corner where the last bar meets the line -> hard cut after the stop: the same 120 bars as a queue in stored order, leaving it one at a time through the engine into their places -> the last one lands on 227 -> match cut on the finish line to the resource profiles of that schedule, each under its limit -> the opening layout folds back up and replays once more (loop).

## Earlier rounds

Rounds 1-2 (builder A) are recorded in `review.md`. Round 2's search card (seed, fixed budget, no time limit) and Math.pow card are cut in round 3: they made the retell need "as a separate point" and implied a cross-platform result.
