# Review: 2026-11-21-same-seed-same-schedule

## Round 1 review and round 2 changes

**Round 1 (fresh reviewer, 2026-11-15): RETURN.** Hook 5, composition 7, every other axis 6. Full report: `review-packs/seed/review-round1.md` in the lead's scratchpad. The three worst problems:
1. The poster did not say what it shows ("it", "j12051_2", "makespan").
2. The payoff mixed two claims: the stored-order replay (C04, no seed, no search) and the seeded search (C13). The end line also dropped "same evaluation budget" and implied the same result on every machine.
3. The run montage was off the beat: the 227 blurred, a double exposure at 3.60 s, and the grid snapped empty at 7.37 s.

**Round 2 changes (builder A), both frames:**

| Review point | Change |
|---|---|
| Accuracy: replay and search mixed | Two separate cards. The replay (scene A, C04) ends on "Same stored order. 227 days. Every run." The search card reads "The search in the tests: one seed, a fixed evaluation budget, no time limit" (C13). Its rerun tag reads "run 2 · same seed · same budget". The Math.pow card reads "The search uses no Math.pow", then "pow can differ by one bit between platforms", then "PASS · Math.pow calls during the search: 0" (C14, no j30). No "same on every machine" anywhere. |
| Run numbers 1-9 | Removed; only a row of checks, which appears at run 2 and is gone on frame 0 and on the end frame (no lone check). |
| Hook words | Headline "A public benchmark schedule. / Every test run must / replay it to 227 days." at 72 px; a teal highlight lands on "227 days" as run 2 locks (1.1 s). Meta "PSPLIB j12051_2 · public benchmark / 120 activities, 4 resources" and status "PASS · finish 227 d (stored 227 d) · audit clean", both at 40 px. No "makespan". |
| Montage | Locks on the beats 3.0, 3.5, 4.0, 4.5 s, each with a sprung check and a tick. The bars reset 0.1 s after each lock and replay within the beat. The chart punches in on its own window at 2.0-2.6 s (1.4x), anchored on the "227 d" label, which then stays sharp and still: no blur, no punch on the number. "It must land on / 227 days. / Exactly." (full stop) enters at 2.5 s at 96 px. |
| Double exposure | The cross-fade is gone. Every scene-A switch now uses the cut time (half a frame in), so the blurred export blends no two layouts (checked on 30 fps strips around 1.0, 2.3, 3.0, 4.5, 5.0, 7.5, 9.0 and 11.85 s). |
| Grid reset | On the 7.5 s hit, a 0.15 s column wipe instead of a one-frame snap. Run 1 leaves white marks on its first 24 evaluations; run 2's first evaluations land in exactly those marks, so both patterns end overlaid and matching. |
| Frozen hold 10.6-11.85 s | The Math.pow card now has the strike (9.85), the reason line (10.2) and the PASS stamp (10.7) with a slow drift. The search card runs 0.5 s longer (5.0-9.0). |
| Readability | Every explaining line is 40 px or more (meta, status, reason, tag, stamp); the kicker is 44 px, axis labels 32 px. One "0" on the Math.pow card. |
| 9:16 | Re-laid out for the safe zone: nothing that matters below y 1480 or right of x 900 between y 900 and 1500; status and stamp lines broken by hand. The chart grew only from 480 to 528 px of rows: the four-line headline and the 1480 line leave no more room. |
| Loop seam | The end frame is frame 0's layout at scale 1 (same chart, meta, status, lockup); only the headline differs. |
| Brand | The real mark and "Solvarium" sit in the header from frame 0 to the end. No capture used: none in `materials/` shows the engine test, and the Level-menu capture (`level-result-menu.png`) shows the app's own search on 1km road #5, not the tests. |

**Gates on the round 2 renders:**
- `om check`: 4:5 0 errors, 0 warnings. 9:16 0 errors, 1 warning (the two-line status's text box overlaps "PASS"; visually clean).
- `om qa`: no ✗ in either frame.
- `framecheck --cuts 5.02,9.02`: PASS in both. 9:16 shows FREEZE 13.97-15.50 s, the end-card hold on the closing line.
- Files: `4x5/out/4x5-v15.mp4`, `9x16/out/9x16-v19.mp4`.

## Round 2 review and round 3 changes

**Round 2 (fresh reviewer, 2026-11-15): RETURN.** Hook 7, readability 7, motion 6, variety 7, composition 6, accuracy 6, brand 6, sound sync 7. Full report: `review-packs/seed-r2/review-round2.md` in the lead's scratchpad. Round 3 (builder F) is the last round.

**Round 3 changes, both frames.** The film is now one idea: the stored-order replay (C04). New structure: hook 0-3 s, burst 3-5 s, engine 5-8.5 s, lock 8.5-9.5 s, audit 9.5-12.5 s, end 12.5-15.25 s (`treatment.md` has the rhythm sheet).

| Review point | Change |
|---|---|
| 1. Accuracy: Math.pow scene, search tied to the replay | Math.pow scene and search card cut (no "Separately" card either: the retell is now one sentence). New engine scene: "No search here: / the stored order goes through the plain levelling engine." (C04 wording): the 120 real bars wait in a queue in stored order and leave it one at a time into their places (macro on the first five, then the camera pulls back as the rest accelerate), the last landing on the 227 d line on the drop (8.5 s); then "PASS · finish 227 d (stored 227 d)". New audit scene: "A clean audit: / precedence and resource capacity." over the replay's own daily use of R1-R4 under their capacities 14 / 15 / 15 / 15 (C01, computed by `data/make-data.mjs`, which stops if any day is over), a check per resource, "PASS · audit clean". End card "Same stored order. / 227 days. / Every test run." Captions: the Math.pow line is gone (it said "one bit can change which order is drawn", beyond C14); C13 stays only in the LinkedIn caption, as a separate test. |
| 2. Push crops the staircase short of 227 | The axis moved under the chart (0, 50, 100, 150, 200 and a bold "227 d" at the finish line). Every camera move in scene A is anchored on the finish corner (the "227 d" label's right edge, the tick row's bottom): a slow push from frame 1, a push to 1.5x landing on 3.0, then step cuts one frame after the 3.5 / 4.0 / 4.5 locks (4:5: 2.0, 2.5, 3.0x; 9:16: 2.2, 3.0, 3.8x). In every framing the last bar meeting the 227 d line, "200" and "227 d" are in frame; the replay head runs into the line on each lock. The checks climb the right side of the finish line, inside x 1016 (4:5) and x 900 (9:16). |
| 3. Dim pop at 0.47 s, ~2 s dead across the seam, lines off the hits | Run 2 starts on frame 1 with a 4-frame unplace wipe (no one-frame dim). The end lands "Every test run." with the final lock on the 14.0 hit and ends 1.25 s later (15.25 s); the signature gets the last 1.2 s; the checks climb and the camera drifts in to the last frame. End lines on 12.5, 13.25 and 14.0, each with a hit; step cuts with a hit each; no stopwatch any more. |
| 4. Hook: 12-word headline for 2.2 s | 8 words, "Every test run must / land on 227 days.", on frame 0 and held to 4.8 s; "Exactly." lands on 3.0 with the push. Something lands at 1.0 s: run 2 locks (finish line flash, a check, the teal pill on "227 days", tick). |
| 5. Composition / brand | 9:16 re-laid for the height: the staircase is 776 x 792 px (rows 610-1402), the PSPLIB and PASS lines sit in its empty lower-left triangle, nothing that matters below y 1480 or right of x 900 below y 900. No capture: the engine test has no screen; the app's in-app replay check (Settings > Quality > Solvers) is not in `claims.md` and shows a "= PlanLab 227" chip; a Gantt of another project would imply the app shows the test. The real mark and wordmark stay in the header from frame 0 to the end. No code words on screen. |

**Director's notes (gate 6), after the first draft render (v16) and its strips:**
1. *The opening is one chart at one scale for 3 s, and `om qa` called it a flat opening (peak 1.0).* Fixed: a slow push from frame 1, then the corner push and three step cuts on the beat, each framing tighter, so "Exactly." is shown, not only said (qa peak 2.2 in 4:5, 1.5 in 9:16).
2. *Edges: the drifts in the engine and audit scenes pushed "227 d" and the R1 label out of their windows, and the hook's teal pill left a sliver on exit (4.93 s).* Fixed: the engine drift takes the finish corner as its anchor once the pull-back has settled at exactly 1.0; the audit camera has one anchor in the middle of the panels; leaving lines fade as they rise.
3. *The engine scene did not read as "through the engine": the places were invisible in the macro, the flights too short to see a stream, and "No search here:" was a small grey kicker.* Fixed: places at 14 %, fast flights 0.42-0.30 s (a visible stream from the gate down the staircase), the kicker 54 px white, and the engine words land on the cut itself after the stop (this also makes the 5.03 s cut register as a hard cut in 9:16).

**Gates on the round 3 renders (both frames):**
- `om check`: 4:5 0 errors, 0 warnings. 9:16 0 errors, 1 warning (the two-line status: the span's box overlaps "PASS"; the frame is clean, as in round 2).
- Stills of every beat at full size and at 360 px wide; 30 fps strips around frame 0, the locks at 1.0 and 3.0, the step cuts 3.53 / 4.03 / 4.53, the cut 5.03, the first placements, the lock 8.5 and PASS 8.6, the cut 9.53, the sweep end 11.15 and checks / stamp, the fold 12.5, the end lock 14.0 and the last frames. Each lock is drawn before its flash, check or PASS; no frame shows two layouts.
- `om sound`: -14.1 LUFS, peak -1.5 dBFS; energy hook -15.8, burst -14.2, engine -21.8 (the build), lock -13.2 (the drop), audit -14.0, fold -18.0 dB.
- `om render --blur`: `4x5/out/4x5-v19.mp4` (3.4 MB), `9x16/out/9x16-v21.mp4` (3.2 MB), 15.27 s, 30 fps, AAC.
- `om qa --sheet`: no ✗ in either frame (no pops, no dead second, 1 hard cut each). With `--loop` both report the seam (diff 8.79 / 4.79): the end card is not the poster (other headline, seven checks, 7 % drift, signature); the loop restarts on a cut, with motion on both sides of it.
- `framecheck --cuts 3.53,4.03,4.53,5.03,9.53`: PASS in both; no freeze.

**Open, stated plainly:** no real Solvarium screen (brand); the first 2.4 s are the lowest-energy stretch (qa 0.1-0.6 a second); the 9:16 opening peak is exactly at qa's 1.5 line.

## Round 3 review and final changes (cap reached; ships with the scores stated)

**Round 3 (fresh reviewer, 2026-11-15): RETURN.** Hook 6, readability 7, motion 5, variety 7, composition 6, accuracy 9, brand 7, sound sync 8. Full report: `review-packs/seed-r3/review-round3.md` in the lead's scratchpad. Accuracy and sound pass. This was the last review: the film ships with these scores stated, after the objective fixes below. No reviewer has scored the final cut.

| Lead's point (from the round 3 report) | Final change |
|---|---|
| 1. Pops at 3.53, 4.03, 4.53, 5.03 and 9.53 s; `--cuts` hid them | Each zoom into the finish corner is now eased over 7 frames and lands on its lock (3.5, 4.0, 4.5). The scene changes at 5.0 and 9.5 are hand-offs on the beat. The outgoing scene (chart, finish line, checks, words) fades, rises 40 px and recedes 4 % over 8 frames ending on the beat. The incoming one fades in and settles from 40 px below, starting one frame before it. No frame shows two scenes. `framecheck` with no `--cuts`: PASS on both renders ("no spikes, blinks or freezes"). |
| 2. Composition | "Exactly." is no longer a headline line. It stands in the chart's empty upper-right corner beside the finish line and never touches a bar. The checks are drawn at screen size beside the finish line, wherever the camera puts it, so none is ever clipped (7 fit at every zoom). Every chart sits in a window clipped at the side gutters: 72 px in 4:5; 64 px and x 904 in 9:16. A tick number fades as it reaches the window edge, so no half number shows. The end holds the opening scale (no drift). The leftover teal gate tick fades with the queue's label once the queue is empty (8.2-8.45 s). The stored-order strip stops at the right gutter. The finish line and its flash keep their screen width at any zoom. |
| 3. Hook | Frame 0 reads "One stored order. / Every test run must / land on 227 days." (subject and qualifier first, C04), with "PSPLIB j12051_2 / public benchmark / 120 activities, 4 resources" (C01) in the chart's corner. The poster holds 0.5 s. The first replay dims it to 40 %, never to black; later resets go to 25 %. |
| 4. Readability | "stored order" is 40 px for the whole engine scene. It rides 50 px above the queue and keeps 22 px (9:16) to 36 px (4:5) of air under the headline at every camera scale. In-flight bars are soft at 85 % instead of white, so the motion-blur trails are short and dim; a bar turns white only as it lands. |
| 5. Sound | A tick (plus the pop) on each resource check, 11.22-11.37 s. Whoosh and hit on each hand-off, a hit where each corner zoom lands, a sparkle when the at-capacity days light. |

**Also changed in this pass:**
- The end lines land on the hits at 12.5, 13.0 and 13.5. "Every test run." lands with the final lock, and the film ends 1.25 s later at 14.75 s (score and audio shortened to match).
- Beat punches (6 %, back to scale in 0.55 s) on the 1.0 and 2.0 locks and on the final lock.
- In 9:16 the corner framings go to 1.9, 2.5, 3.4 and 4.4x, so that `om qa` registers the burst in the squeezed tall frame. "200", "227 d", the last bar, the checks and "Exactly." stay inside x 900 at 4.4x.
- After the audit verdict, the days on which the replay uses a resource to its full capacity light teal on the dashed limit lines: at the limit, never over it.

**Gates on the final renders:**
- `om check`: 4:5 0 errors, 0 warnings. 9:16 0 errors, 1 warning (the two-line PASS line's box; the frame is clean).
- `om sound`: -14.1 LUFS (render: -14.2 LUFS integrated, -1.3 dBFS peak); 51 hits.
- `om render --blur`: `4x5/out/4x5-v21.mp4` (3,070,952 bytes) and `9x16/out/9x16-v23.mp4` (2,952,170 bytes), 14.77 s, 30 fps, AAC.
- `framecheck` (no `--cuts`): 4:5 PASS, 9:16 PASS, "no spikes, blinks or freezes".
- `om qa --sheet`: no ✗ in either frame; no pops; no still second; 0 hard cuts.
  - 4:5 motion per second: 0.2 0.4 0.6 1.4 1.8 0.9 0.9 0.7 0.3 1.4 0.8 0.4 2.6 0.7 0.
  - 9:16 motion per second: 0.1 0.3 0.5 1.1 1.5 0.7 0.8 0.4 0.2 0.8 0.5 0.2 1.5 0.4 0. Its opening peak (1.5) and mean (0.60) are exactly on qa's pass lines: qa squeezes the tall frame to 96x54.
- `om qa --loop`: the seam differs from frame 0 (diff 7.5 / 3.97) by design: the end card is not the poster.
- 30 fps strips stepped around the poster hold and dim, the 1.0 lock and punch, the 3.0 landing and "Exactly.", the 3.5 zoom, the 5.0 hand-off, the 8.5 lock and 8.6 PASS, the 9.5 hand-off, the resource checks and stamp, the 12.5 fold, the 13.5 end lock and the last frames. Each lock is drawn before its flash, check or PASS. Under motion blur a hand-off frame can carry a faint trace (under 10 %) of the scene leaving.

**Scores it ships with:** the round 3 scores above (hook 6, readability 7, motion 5, variety 7, composition 6, accuracy 9, brand 7, sound sync 8), not re-scored after these fixes. **Still open:**
- No real Solvarium screen; the brand is the header lockup.
- Scenes 1 and 4 share the Gantt (the loop).
- The 9:16 qa margins are nil.
