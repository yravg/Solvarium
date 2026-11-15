# Review · 2026-11-18 · DCMA #3: name the wait

## Round 1 review and round 2 changes

**Round 1 (fresh reviewer, 2026-11-15): RETURN.** Hook 7, readability 6, motion 4, variety 6, composition 6, accuracy 6, brand 7, sound 8. Reviewed files: `9x16-v4.mp4`, `4x5-v2.mp4`. Worst problems: pops at 2.43–2.57, 13.47–13.67, 16.00–16.07 and 18.40 s; sample data unlabelled in every Gantt shot, unlisted "A6, A25" on screen; dead air at 7.4–9.0 and 11.9–13.0 s.

**Round 2 (builder E, 2026-11-15):** both frames rebuilt from one composition (`9x16/index.html`; `4x5/index.html` differs only in `data-height`). Renders: `9x16/out/9x16-v9.mp4`, `4x5/out/4x5-v3.mp4`, 20.80 s, 30 fps, `--blur`.

### What changed, by the lead's numbered points
1. **Pops.**
   - Gantt cards: fixed slots, both set below the frame on the scene's first frame. The top card (Bulk excavation) enters first, the lower one 5 frames later; they never cross or swap.
   - The 16.0 s two-panel repeat is gone (see 6), so there is no lone-panel flash.
   - End card: every element starts at opacity 0 and has one entrance that never returns to 0. The keep scene finishes fading before the end card starts, so the wordmark no longer prints over the cards.
   - Count roll: each count rolls inside its own clip band. All of scene A sits inside a fixed clip that ends under the header (y 314 in 9:16, y 120 in 4:5), so digits never cross "DCMA #3 Lags". The flip is computed to the frame: the share dot crosses 5 % at 12.42 s, and the count change, the Pass chip, the teal bar and dot, and the real row all switch on that frame.
   - Hairlines: the old "(7.3%)" now leaves to −150 % and is hidden. The remnant came from the glyph tails of the parentheses.
   - Frame 0: the hook's start state is set at load. The old render had a jump on frame 1 (qa "cut" at 0.03 s), which is gone.
   - Motion blur: the two hard cuts and the flip are placed half a frame after their beat, so blur subframes never mix two scenes. v8 showed a double-exposure frame at 11.50 s.
2. **Accuracy.**
   - One header row stays on screen from 0 to 18.3 s: "DCMA #3 Lags · Sample project". Every Gantt shot is labelled.
   - The Activities column ("A6, A25, A27") is removed from the real row strip.
   - The gauge axis has no numbers; only "Limit: 5%" (C16) remains.
   - Every number on screen checked against claims.md: 3 / 41 (7.3%), 41 links, 5 %, SS +3 / SS +3 / FS +2 (C23); 2 days, 2 / 42 (4.8%), 93 wd unchanged (C24); DUR 93 wd and the row values are inside real captures (C64).
3. **Dead air.**
   - The question now holds 5.6–7.9 s, and "Name the wait" starts at 8.25 s on the drop (8.0). The picture keeps moving through the question: the camera pushes, the FS +2 chip pulses at 7.0, and the gap itself lights and breathes from 7.3 s. The music keeps a 0.5 s breath before the drop, but no frame is frozen.
   - The 3 / 41 → 2 / 42 roll starts at 12.0 s.
   - The saved time goes to the keep scene: the tag "SS +3: real overlap. Keep, with a reason" is on screen 15.2–18.1 s (2.9 s).
   - qa: no still stretch except the end card (18.8–20.77 s). framecheck: no FREEZE in 9:16 except the end card.
4. **Readability and composition.**
   - 9:16 Gantt cards sit in x 56–940 and every bar label in view is whole: "MEP second fix" and "Drainage trenching" were measured on the plates.
   - The ask and fix crops are 1.3–1.45x the old scale (labels about 40 px), and the keep loupe is 6.4x.
   - The overview cards stay at about 2.95x: that is the largest scale that keeps "MEP second fix" whole inside the button-rail limit. A 1.3x overview would cut that label or put it under the rail.
   - The lag chips are 11 css px: 32 px on the 9:16 overview, larger everywhere else.
   - The real row strip is now 3.2x (text about 36 px; it was 28). The DUR 93 wd chip is 84 px tall (text about 40 px).
   - The 13 s hole is closed: "3 of 41 links carry a lag" stays at the cut, leaves with the old count, and "Finish: 93 wd, unchanged" takes its slot.
   - All type and cards sit above y 1480 in 9:16 (the lowest is the 9:16 fix card, at 1387).
5. **Brand.**
   - Fail is a filled `--sv-crit` chip with white text. Pass is a filled `--sv-teal` chip with ink text. The gauge fill and dot use the same two tokens, and the track uses `--sv-ink-2` with a `--sv-muted` rim.
   - `cv11` is removed, so Inter's default double-storey "a" is used everywhere.
6. **Variety.** The 14.5–18.3 s shot is new. It opens on a 6.4x loupe on the real "Plaster drying" bar; the name unrolls beside it, then the window opens into the whole after-chart (one card, 0.9 s pull-out), where the kept SS +3 lands. The film now has five looks: stat card, two-card overview, single-card push (ask/fix), loupe-to-wide, end card.

### Builder's own three director's notes (after watching the v7 render frame by frame) and the fixes
1. **The keep loupe opened on a still window for half a second.** It now opens on the bar alone, and the name "Plaster drying" unrolls beside it in 0.42 s before the pull-out. It moves from its first frame.
2. **At the flip, the hook line left 0.4 s before the finish line arrived, leaving a hole mid-roll.** The line now leaves with the old count (tc − 0.22 s), and "Finish: 93 wd, unchanged" rises into the same slot 0.08 s after the flip.
3. **Nothing said Solvarium until 18.3 s.** A small lockup (the real mark plus "Solvarium" in Inter 700, 34 px) now sits at the right end of the header row for the whole film. It is the round-1 brand note: a viewer who scrolls away at 10 s still knows whose screen this is. With it, the CTA comes in 0.1 s earlier (18.7 s): it holds 2.1 s, the most it can have without the end card failing qa's 2 s still limit.
   Also fixed from the same pass: hold motions that qa flagged as still (1–2.27, 10.27–11.47 and 15.7–17.1 s):
   - a lean-in on the failing dot in the hook
   - a teal ring that settles on the real "Plaster drying" bar (the wait keeps its colour)
   - the kept SS +3 chip pulsing while the tag is read

### Gates (round 2)
- `om check`: 0 errors, 0 warnings (9:16 and 4:5).
- Stills looked at full size and at 360 px (9:16: 0, 1.4, 2.55, 3.2, 4.4, 6.2, 7.45, 8.6, 9.6, 10.9, 11.6, 12.2–12.8, 13.2, 14.55–16.5, 18.4, 19.5; 4:5: 0, 1.4, 2.55, 4.4, 6.2, 7.45, 9.6, 10.9, 11.6, 12.3, 12.45, 12.7, 13.2, 14.55–16.5, 19.6). Every transition was also stepped frame by frame in the render: 2.3–2.9, 5.4–6.1, 7.9–8.6, 11.4–11.6, 12.1–12.7, 14.4–15.6 and 18.0–18.6.
- `om sound`: pulse (data), A major, 120 BPM, drop at 8.00 s after a 0.50 s breath, ring ending, 19 hits, −14.2 LUFS, true peak −1.2 dBFS.
- `om qa --sheet`, 9:16 `9x16-v9.mp4`: ✓ no single-frame pops; · still 18.8–20.77 s (end card); hard cuts at 11.53, 14.53, 18.27 and 18.3 s (the last two are the fade into the end card); motion contrast 1.94.
- `om qa --sheet`, 4:5 `4x5-v3.mp4`: ✓ no single-frame pops; · still 18.83–20.77 s (end card); hard cuts at 8.03 s (the rows snap open on the drop, a 0.45 s expo move, checked frame by frame), 11.53, 14.53 and 18.23–18.3 s (the end fade); contrast 1.63.
- `framecheck --cuts 11.53,14.53`: 9:16 PASS (cuts listed; FREEZE 19.03–20.80 s, the end card); 4:5 PASS (cuts listed, no freeze).

### Open
- In the 9:16 two-card overview (2.5–5.5 s) and the keep wide shot (15.4–18.3 s), the app's grey bar labels are about 30 px: roughly 10 px on a 360 px phone. That is geometry: the cards must stay clear of the button rail and keep every label whole. The story in those shots is carried by the 76 px headline and the teal SS +3 / FS +2 chips; the ask, fix and loupe shots carry the names large.
- The end card holds 2.1 s for the CTA; a longer hold needs a moving end card (qa fails an end card still for more than 2 s).
- Not yet seen by a fresh reviewer (round 2 of 3).

## Round 2 review and round 3 changes

**Round 2 (fresh reviewer): RETURN.** Hook 8, readability 7, motion 7, variety 8, composition 8, accuracy 9, brand 8, sound 8. Reviewed files: `9x16-v9.mp4`, `4x5-v3.mp4`. Worst problems: the 11.53 s hard cut back to an unchanged copy of the poster (it reads as the loop restarting); the pass screen settled only about 1.8 s, with a duplicate DUR chip and 41 → 42 unexplained; the 14.53 s hard cut to a near-empty frame with a half-wiped "Plast…" chip. Smaller: the Fail red was not the Gantt's critical red, "MEP second fix" reached x 931 in 9:16, and the dot sat at the limit while Fail still showed.

**Round 3 (builder E, the last round):** `9x16/out/9x16-v11.mp4`, `4x5/out/4x5-v5.mp4`, 20.80 s, 30 fps, `--blur`. One composition, as before.

### What changed, by the lead's numbered points
1. **11.53 s.** No hard cut: the Gantt whips up and out inside a clip band under the fixed header (the same move as at 2.5 s), and the count rises from below already rolling. The pass state has its own layout, with "After: Plaster drying added" (teal, 44 px) on top, so it never looks like the poster.
   - The share dot starts on the 11.5 s whip and accelerates into 4.8 % (power3.in, 0.4 s).
   - On the frame it lands (11.92 s), everything flips together: count, Pass chip, teal bar and dot, real row. One frame earlier it is 30 px clear of the limit tick and still red, with Fail.
   - The old count leaves only in the 0.2 s before the flip, and the new count starts rising one frame early, so no frame is without a count.
2. **Payoff.**
   - The DUR chip is dropped.
   - The subline now reads "+1 activity, +1 link / Finish: 93 wd, unchanged". C24: the FS +2 link becomes two FS 0 links through the new activity (41 → 42 links, 30 → 31 activities).
   - The keep scene starts at 15.1 s (it was 14.5) and the subline rises with the count. Measured on the 9:16 render, the settled pass screen runs 12.27–14.90 s (2.63 s).
3. **14.53 s.** No hard cut: the count whips up and out, and the after-chart rises from below in the same eased move, close on the real "Plaster drying" bar with its teal ring carried over from the fix. "Keep a lag only when you can say why" rises with it. Then the camera pulls out to the whole chart (15.65–16.55 s) and the kept SS +3 lands (16.05 s). The empty loupe window is gone.
4. **Colour.**
   - `prep.sh` was run on both frames; `--sv-crit` is now #c2410c, the app's own critical colour.
   - The Fail pill, the gauge fill and the dot use the token (`var(--sv-crit)`), not a literal, so they match the Gantt's critical bars.
5. **9:16 right edge.**
   - Cards now span x 44–904 (scale 2.87x in the overview), and every bar label in view ends left of x 900. Measured on stills: callouts end at x 892; card edges at 903–904 (the light panel, not text).
   - The slider dot moves only with the digits and never rests at the limit while Fail shows (see 1).
6. **Readability, 2.5–5.5 s.**
   - The overview cannot be enlarged without cutting "MEP second fix" or crossing x 900. Instead, each lagged link is named in teal under the cards as its bracket lands (3.0 / 3.4 / 3.8 s): "Bulk excavation — zone A → Drainage trenching", "Internal partitions → MEP second fix", "Plastering & linings → Decorations".
   - The callouts are 40 px in 4:5. In 9:16 they are 38 px from x 60: at 40 px the first name ends at x 948, inside the rail.
   - The Internals card now shows A23–A27 (one row fewer) to make room.

### Builder's own three director's notes (round 3) and the fixes
1. **At 11.80 s the dot rested on the limit tick in red while Fail showed and the count was nearly blank** (the round-2 complaint in a new place). An ease-out creeps through the last 0.3 % before 4.8 %. Fixed with the accelerating roll and the frame-exact flip described in 1.
2. **The first callout ran to x 948 in 9:16.** Now 38 px from x 60, ending at x 892.
3. **In the pass layout the "After" label sat on the band the rolling digits pass through** (the two touched at 11.75 s). The pass layout now leaves a 40 px gap between the label and the count's clip band.

Also: the settled pass screen first measured about 2.45 s; moving keep to 15.1 s and the subline brought it to 2.63 s, and the keep caption still holds 2.5 s (15.55–18.05).

### Gates (round 3)
- `om check`: 0 errors, 0 warnings (9:16 and 4:5).
- Stills looked at full size and at 360 px:
  - 9:16: 0, 1.4, 4.4, 5.2, 7.45, 10.9, 11.45–12.6, 14.0, 14.85–16.6, 19.6.
  - 4:5: 0, 1.4, 4.4, 5.2, 7.45, 10.9, 11.45–12.6, 14.0, 14.85–16.6, 19.6.
  - The two new transitions were stepped frame by frame in both renders: 11.2–12.1 and 14.7–15.6 s.
- `om sound`: drop at 8.00 s after a 0.5 s breath, 20 hits (whip on each of the three scene changes, ding plus pop on the flip), −14.2 LUFS, true peak −1.3 dBFS.
- `om qa --sheet`, 9:16 v11: ✓ no single-frame pops; · still 13.57–14.9 s (the pass reading hold) and 18.8–20.77 s (end card); hard cuts at 18.27 and 18.3 s only (the fade into the end card); contrast 1.76.
- `om qa --sheet`, 4:5 v5: ✓ no single-frame pops; · still 18.83–20.77 s (end card); hard cuts at 8.03 s (the rows snapping open on the drop) and 18.27–18.3 s (the end fade); contrast 1.59.
- `framecheck` with no `--cuts`:
  - 9:16 v11: `FREEZE 19.03-20.80 s (1.8 s)` (the end card) → PASS.
  - 4:5 v5: `no spikes, blinks or freezes` → PASS.

### Open
- In the 9:16 overview, the app's grey bar labels are still about 29 px (2.5–5.5 s and 16.5–18.3 s). The named-link callouts carry the 2.5–5.5 s scene; the keep wide shot is read through its headline, the SS +3 chip and the caption.
- The first callout is 38 px in 9:16 (40 px asked) to stay left of x 900.
- The follow line holds 2.1 s on the end card; a longer hold needs a moving end card (qa fails an end card that is still for more than 2 s).

## Round 3 review and final changes (cap reached; ships with the scores stated)

**Round 3 (fresh reviewer, the cap): RETURN.** Hook 8, readability 7, motion 8, variety 8, composition 8, accuracy 7, brand 9, sound 7. Reviewed files: `9x16-v11.mp4`, `4x5-v5.mp4`. It found:
- two accuracy faults: "After: Plaster drying added" over "3 / 41 (7.3%) Fail" at 11.70–11.87 s, and the old orange FS +2 link still drawn after the teal links at 9.2–10.3 s
- 29 px Gantt labels in the 9:16 wide shots
- 36–37 px lag list and caption
- no accent when Plaster drying enters (9.17 s), and late hits on a static card (14.46 / 14.71 s)
- stepped ghost copies in the whips

**Final changes (builder E):** `9x16/out/9x16-v14.mp4`, `4x5/out/4x5-v8.mp4`. No further review; the film ships with the round-3 scores stated.

1. **"After" label (accuracy).** The count card now rises with no label.
   - The share slides 7.3 → 4.8 % in exactly 11.5 frames (it starts half a frame after the beat), and the flip sits half a frame before the first frame at or under 5 %.
   - At 30 fps: frames 345–347 (11.500–11.567 s) show 3 / 41 leaving, Fail, the red dot at 5.4 % (clear of the tick) and no label.
   - From frame 348 (11.600 s), these appear on the same frame: "After: Plaster drying added", the Pass chip, the teal bar and dot, the real row reading Pass, the new count rising, and "+1 activity, +1 link / Finish: 93 wd, unchanged".
   - Checked in both renders (`select=between(n,345,349)`).
2. **Old FS +2 link (accuracy).** As the teal links snap (9.3 s), the app's own after-plate fades in under the overlay (9.25–9.45 s). Once the rows have slid, it matches the before-plate everywhere except the edited links, so the old Plastering & linings → Decorations link is gone from 9.45 s.
   - The teal links are re-traced onto the app's new links: A24 → (698.5, 106.5) → ▼ into the bar at 707, and the bar's end → x 726 → ▼ at 721 into Decorations.
   - The chip "Plaster drying · 2 d" is enlarged to cover the app's own label until it steps aside at 9.9 s. The teal bar covers the app's orange bar until 10.05 s.
3. **Readability (9:16).**
   - The cards bleed off the left edge (x 0–900, square where they leave the frame). Overview labels go from 29 to 30 px; ask and fix 39–41 px; keep start 52 px.
   - ≥ 34 px in the wide shots was **not reached**. "MEP second fix" ends 296 css px right of the SS +3 bracket, so with every label whole and left of x 900, 3.0x is the limit of these plates. 34 px needs a new capture at a narrower Gantt time scale and every overlay re-traced; that is not done.
   - The lag list is now 40 px (weight 600, −0.03 em; it ends at x 895), and "SS +3: real overlap. Keep, with a reason" is 40 px.
   - All three lags land by 3.4 s (3.0 / 3.2 / 3.4), so the third lag line is on screen 2.0 s.
4. **Sound.**
   - A hit plus a tick land at 9.15 s with the "Plaster drying · 2 d" chip; measured onset at 9.13 s.
   - The pass scene now starts at 11.2 s and the keep scene at 15.0 s. The count lifts off on the score's fill: the exit starts at 14.18 s (power3.in over 0.84 s, readable until about 14.5 s), so the fill hits (measured at 14.18 / 14.43 / 14.68 s) land on its motion, and the whip lands at 14.95 s.
5. **Whips.**
   - Travel is shorter (460 / 580 px in 9:16), with a 12 px blur ramp on the leaving and the entering scene.
   - The leaving scene is gone after 60 % of its move, and the next one starts on that frame (2.417 s, 11.117 s). At 14.92 s the chart rises from below while the count leaves above.
   - No stepped copies, no double exposure and no empty frame, stepped frame by frame in both renders.

### Gates (final)
- `om check`: 0 errors, 0 warnings (9:16 and 4:5).
- Stills at full size and at 360 px: 2.4–2.5, 3.5–3.6, 9.2–10.6, 11.1–11.63, 12.4, 14.6, 15.2, 16.6 s. Frames stepped: 345–349 (the flip) and 276–312 (the fix) in both renders.
- `om sound`: drop at 8.00 s after a 0.5 s breath, 22 hits, −14.2 LUFS, true peak −1.5 dBFS. Energy: hook −17.3 · lags −16.3 · ask −19.9 · fix −15.2 (loudest) · pass −16.3 · keep −20.2 · end −16.5 dB RMS.
- `om qa --sheet`, 9:16 v14: ✓ no single-frame pops; · still 18.8–20.77 s (end card); "hard cuts" at 2.43 and 14.93 s (the two whips: the new scene starts on the frame the old one is gone) and 18.27–18.3 s (the fade into the end card); contrast 1.62.
- `om qa --sheet`, 4:5 v8: ✓ no single-frame pops; · still 18.83–20.77 s (end card); "hard cuts" at 2.43, 8.03 (the rows snap open on the drop), 14.93 and 18.27–18.3 s; contrast 1.45.
- `framecheck`, with no `--cuts` listed: 9:16 v14 `FREEZE 19.03-20.80 s (1.8 s)` (the end card) → PASS; 4:5 v8 `no spikes, blinks or freezes` → PASS.

### Open at ship
- 9:16 wide-shot Gantt labels are 30 px, not 34 (see 3).
- The 9:16 end card is still for 1.8 s at the end (the end hold, under qa's 2 s line).
- "SS +3: real overlap. Keep, with a reason" is the film's advice about the sample, not a claims row (round 3 accepted it as advice).
