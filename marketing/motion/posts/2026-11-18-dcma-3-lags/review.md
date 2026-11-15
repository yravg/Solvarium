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
