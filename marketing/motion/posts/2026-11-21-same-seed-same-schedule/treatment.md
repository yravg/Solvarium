# Treatment: Same seed, same schedule (Saturday behind-the-build film)

**One thing it leaves behind:** same file, same seed, same evaluation budget: the same schedule, and the tests check it every run.

**Frames:** 4:5 (1080 x 1350) instead of the calendar's 1:1, so one file serves LinkedIn, Instagram feed, Facebook and X; 9:16 (1080 x 1920) for Reels, Stories, TikTok, Shorts. One timeline, two layouts (`L` chosen by frame height; 9:16 essentials in x 56-940, y 250-1480). Length 15.5 s (calendar: 14; 1.5 s more so the Math.pow line and its reason can each be read twice).

## Material (the product is the star)

- The schedule on screen is the engine's own replay: `data/make-data.mjs` loads `app/public/uploads/j12051_2.sm` and `app/public/best-order-227.json`, replays the stored order through `airl`, checks 227 days and a clean audit, and writes the 120 real activities (start, duration, position in the stored order) to `assets/data.js`. Each run on screen places the bars in that stored order, which is how the plain levelling engine places them.
- The receipt line is the engine test's own output, word for word: `PASS  makespan 227 (stored 227) · audit clean` (`npm run test:engine`, run 2026-11-15).
- No app capture: the engine test has no screen. `captures.txt` is not needed.

## Direction

- **Language:** mechanism (one sentence, one transformation; colour carries identity: indigo-soft = the stored-order schedule, teal = a passed check, white = the finish line) with a kinetic-type middle.
- **Route:** hybrid. A continuous spine (the replay), a burst of re-runs on the beat (2.5-5.0 s), two hard cuts (5.0, 8.5) and a fold back to the opening frame (the loop point).
- **Ground:** `--sv-ink`, white type. No red: nothing here is a critical path.
- **Music:** minimal techno, 120 BPM in 4/4: 808 kick four on the floor, hats, a one-note synbass, a square-lead stab. Repetition is the point of the film, so the groove repeats exactly. A tick on every re-lock. Different world from Monday's pulse minimalism.

## Rhythm sheet (120 BPM, beat = 0.5 s)

```
stretch    time        beats  energy  events/bar  moves                                                    music
hook       0.0-2.5     1-5    6       3           poster (run 1 done); replay run 2, re-lock at 1.0         kick + hats, stab on the lock
burst      2.5-5.0     5-10   9       8           runs 3-9 accelerate, a check stacks per run               full groove, tick per run
cut        5.0-8.5     10-17  6       3           hard cut: seed 12 tile, slots fill, stopwatch struck       half-time, filter
peak       8.5-12.0    17-24  7       3           macro on Math.pow, pull back, strike, 0 slams             drop, impact on the 0
fold       12.0-15.5   24-31  4       1           fold back to the opening frame (run 1); mark + wordmark   groove thins to the kick, ring
```

Hook within 3 s: run 2 re-locks at 1.0 s. Burst before 5 s: seven re-runs between 2.5 and 4.8 s. Stop: the cut at 5.0 lands on half a beat of silence. Peak: the 0 at 9.9 s. Landing on the brand: 12.4 s, mark and wordmark bottom right.

## Words (on screen, with times)

| time | headline (Inter 800, 76 px) | small (>= 30 px) | need | has |
|---|---|---|---|---|
| 0.0-2.5 | Every test run / replays it | j12051_2 · stored order · run 1, then run 2 | 2.0 s | 2.5 s |
| 2.5-5.0 | It must land on / 227 days. Exactly | run 3 ... run 9; receipt `PASS makespan 227 (stored 227) · audit clean` | 2.6 s | 2.5 s + 227 stays on screen |
| 5.0-8.5 | In the tests: / one seed, / a fixed number / of evaluations, / no time limit (each part lands with its picture) | seed 12 (tile) | 4.1 s | 3.5 s, built in three parts; the whole is up 1.6 s |
| 8.5-12.0 | Math.pow calls during / the search: 0 | pow can differ by one bit between platforms | 2.3 + 2.9 s | 3.5 + 3.0 s |
| 12.0-15.5 | Same file. Same seed. / Same schedule. | j12051_2 · stored order · run 1 | 2.3 s | 3.5 s |

Word changes against the storyboard: none; "In the tests: one seed, a fixed number of evaluations, no time limit" is built in parts as it is said. "run 9" is the last run counter shown: an illustration of repeated runs, not a count of test runs.

## Claims on screen

227 and "stored order" (C04), j12051_2 (C01), "same seed / same schedule" and "fixed number of evaluations, no time limit" in the tests (C13), seed 12 in the engine tests (C08: `test-engine.mjs` runs its searches at seed 12), Math.pow 0 and the one-bit line (C14), the two receipt lines (the test's own output: `PASS  makespan 227 (stored 227) · audit clean`, C04; `PASS  Math.pow calls during the j30 search: 0`, C14 and C08). Run counters 1 to 9 illustrate repeated runs; they are not a count of test runs. No other number.

## Four stills

- **hook** 0.0 s: "227 days", the replayed schedule, one check, the receipt, the headline.
- **hero** 9.9 s: Math.pow struck through, the teal 0.
- **densest** 4.6 s: the re-run burst, seven checks, the finish line flashing.
- **end** 15.0 s: the opening frame back, "Same file. Same seed. Same schedule.", mark + wordmark bottom right, a free corner for the signature.

## Continuity chain

run 1 schedule -> the same bars replayed (ghosts relight in stored order) -> the re-runs speed up, checks stack -> hard cut on the beat to the seed (why it repeats) -> the slots fill to a fixed count, the stopwatch is struck -> hard cut to the macro on Math.pow -> pull back, strike, 0 -> the opening frame folds back up from below (loop point).

## As built (changes against the plan above)

- Run 3 replays slowly (1.0 s) straight after run 2 settles, so the hook has no dead second; every re-lock in the burst gives the frame a small punch (3-4.5 %).
- Scene B fills the slots a second time in exactly the same seeded order (`OM.random(seed)`, the composition variable `seed` = 12): the picture repeats itself, which is the point.
- The fold replays run 1 once more (12.4-13.6 s) and re-locks on 227 with one check: the end frame is the opening frame with the closing line (loop point). The mark and wordmark land at 13.75 s and hold 1.75 s.
- 9:16 has its own layout values (smaller rows, receipt inside y 1480, lockup clear of the finish line).
- The two hard cuts (5.0, 8.5 s) sit half a frame in, so the motion-blurred export never blends two shots (`om qa` on the first blurred export reported a double cut at 8.5 / 8.53 s); scene C fades out just before the fold, so the closing line never lands on top of Math.pow.

## Director's notes (gate 6), after watching v2 (4:5) at speed and on the contact sheet

1. **The replay reads as a flicker at phone size**: 3 px bars, ghosts at 16 %. Fixed: bars 3.7-3.8 px, ghosts at 8 %, each newly placed bar stays white longer, so the stored order visibly sweeps down the cascade.
2. **The stopwatch is on screen before its line, and the grey strike reads as a disabled icon.** Cause: the clock function overwrote the timeline's entrance. Fixed: the entrance moved into the clock (arrives 0.35 s before "no time limit"), the strike is white, the body dims to 40 %.
3. **The Math.pow scene is one generic layout for 2.5 s, and the fold catches two texts on top of each other.** Fixed: the engine test's own line `PASS  Math.pow calls during the j30 search: 0` lands under the 0 (it rhymes with the opening receipt); scene C, its reason line and the receipt leave in 0.12-0.16 s before the opening frame rises.

## Round 2 (after the fresh review, 2026-11-15)

The structure above is replaced as follows (details and reasons in `review.md`).
- **Hook, 0-2.5 s:** the lockup in the header, then "A public benchmark schedule. / Every test run must / replay it to 227 days." (72 px), the meta lines and the status line (40 px). Run 2 replays and locks at 1.0 s; a teal highlight lands on "227 days".
- **Montage, 2.5-5.0 s:** the line is pushed out left as "It must land on / 227 days. / Exactly." (96 px) slides in from the right. The chart window punches in 1.4x on the "227 d" label (2.0-2.6 s). The runs lock on 3.0, 3.5, 4.0 and 4.5 s with a check each.
- **Search card, 5.0-9.0 s:** "The search in the tests: / one seed, / a fixed evaluation / budget, / no time limit". The run-1 fill marks its first 24 slots; the 7.5 s hit wipes the tray; the run-2 refill lands in the same marks ("run 2 · same seed · same budget").
- **Math.pow card, 9.0-12.0 s:** "The search uses / no Math.pow", the macro pull-back, the strike, "pow can differ by one bit between platforms", then the stamp "PASS · Math.pow calls during the search: 0".
- **End, 12.0-15.5 s:** the opening frame rises back. "Same stored order." (12.0), "227 days." (12.8) and "Every run." (13.6) each land; the stored order replays and locks at 13.6 s. Scale 1, as on frame 0 (the loop seam).
- **Score:** the same techno world with the stretches re-timed (hook 10, burst 10, seed 16, pow 12, fold 14 eighths).
