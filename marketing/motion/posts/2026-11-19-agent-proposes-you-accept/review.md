# Review · 2026-11-19 · Skedy proposes, you accept

## Round 1 review and round 2 changes

**Round 1 (fresh reviewer, 2026-11-15): RETURN.** Hook 5, composition 5, readability 6, motion 6, variety 7, brand 7, accuracy 8, sound 8. Full report: the coordinator's review pack (`review-round1.md`).

What changed for round 2, in both frames (`4x5/out/4x5-v12.mp4`, `9x16/out/9x16-v12.mp4`, 21.8 s each):

1. **Hook.**
   - Frame 0 is now the proposal itself:
     - the request in its bubble;
     - the before/after rows "A7 Piling — zone A 9wd 11wd" and "A8 Piling — zone B 8wd 10wd";
     - Finish 93wd → 95wd (+2);
     - Accept / Reject, with the cursor on Accept.
   - The poster headline is "Skedy proposes. / You press Accept."
   - At 1.45 s a rewind (reverse swoosh) sends the cards back. 0.95 s of typing follows ("…#Pil" → "…#Piling activities"), then Send at 2.88 s.
   - "Ask in plain words" is gone; the line is now "Type the change".
2. **The proof reads on a phone.**
   - New capture `skedy-card-4x.png`: the same proposal on the full Agent page, where names show in full.
   - Each piece is its own rounded card cut from the plates. The empty Field column is cut from the table; the date line, cost and overload cells are left out.
   - Card sizes:
     - Table: durations 46 px.
     - Gantt rows (ID, name, DUR): durations 48 px.
     - Bars: labels 35 to 36 px.
     - DUR chip: cropped inside the status bar's own dividers, so there is no double edge; 1.2x (4:5) / 1.5x (9:16).
     - Finish, Accept and Undo: larger in 9:16.
   - Bubble and reply are masked to their own rounded shapes, with no lighter backing rectangle.
   - Every card sits inside a 64 px side margin.
   - The 10.3–12.5 s and 13.1–15.5 s holds push in on the durations and the DUR chip (8 % in 4:5, 10 % in 9:16).
3. **Pops.**
   - 3.0 s: the box closes in 0.18 s, then the bubble springs up from it (0.3 s, `back.out`) with no overlap.
   - 6.0 s: "It finds the activities first" leaves as "Piling — zone A 9 → 11" lands on the cut. The table springs in. The bubble and reply are gone 0.04 s before the cut.
   - 9.6 s: the proposal cards fade out in 0.32 s while the Gantt cards spring in, staggered, with a hit. No scale jump.
   - 19.0 s: everything fades out in 0.35 s before the end card starts.
   - Reply: it streams 3.4–4.7 s and is held to 5.7 s. Line reveals now sit between the real lines, so no descender is cut ("by" stays "by").
4. **9:16.**
   - The "Sample project" pill sits beside the Skedy descriptor (y 254).
   - Nothing sits right of x 900 between y 900 and 1500, and nothing below y 1480. The toast is lower (y 1340–1440), the bars card is 0.8x, and the cursor parks off-frame.
   - The extra height goes to larger Finish (1.2x), Accept (1.0x), DUR (1.5x) and Undo (1.5x) cards.
5. **Sound.**
   - A hit on the 9.6 s change.
   - The Undo click (sound, plus the rows, bars and DUR going back) lands on frame 510 = 17.0 s.
   - A soft sparkle on Skedy's end-card entrance (19.6 s).
   - −14.1 LUFS, peak −1.5 dBFS.

**Gates after round 2:**
- `om check`: 0 errors on both frames.
- `om qa`, 4:5: ✓ no pops; one still stretch, 7.8–9.5 s (a reading hold, '·').
- `om qa`, 9:16: ✓ no pops; ✓ no still stretch.
- No ✗ on either frame.
- Every beat looked at full size and at 360 px wide.
- The qa no longer counts any hard cut: every change is now eased.

**Open for the round-2 reviewer:**
- The Gantt bars slice still crosses link lines at its left edge, as the app draws them.
- The reply card is cropped below Skedy's first reply line ("Earlier on similar projects: 3 edits"), because that count is not a claim.
