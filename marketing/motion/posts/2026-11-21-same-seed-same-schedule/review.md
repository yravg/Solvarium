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
