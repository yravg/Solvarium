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

## Round 2 review and round 3 changes

**Round 2 (fresh reviewer): RETURN.** Motion 5, composition 6, hook 7, readability 7, variety 7, brand 8, sound 8, accuracy 9. Report: the coordinator's `review-round2.md`.

Round 3 renders: `4x5/out/4x5-v19.mp4` and `9x16/out/9x16-v20.mp4`, 22.3 s each. The timeline after the reply moved 0.5 s later, because the reply now holds 2.5 s.

1. **End card (was 19.0–19.8 s, now 19.5 s).**
   - Cause of the blink: the end-card elements were drawn before their tweens started.
   - Every end-card element now starts at opacity 0 from the first frame, set at build time.
   - The Undo scene, the headline, the lockup and the "Sample project" pill fade out 19.2–19.5 s and are gone when the mark lands.
   - The pill is no longer on the end card.
   - Then each element enters once, on springs:
     - mark at 19.5 s, with a hit and a chime;
     - wordmark 19.65 s;
     - tagline 19.8 s;
     - Skedy 19.95 s, with a soft sparkle;
     - the rule 20.1 s;
     - the ask 20.25 s.
2. **Input jump (was 2.27 s).**
   - Cause: a scale drift on the composer changed its transform origin mid-film.
   - The drift is gone. The input springs in once (0.45 s, `back.out`) and keeps its framing.
   - The input and the send button stay inside x 64–1016.
   - In 9:16 the input sits at y 640–850, above the button rail.
3. **Capture jump into the headline (was 5.70 s, now 6.3–6.8 s).**
   - Cause: the bubble's exit started from its poster position, 16 px higher, and a camera reset moved the capture up.
   - The capture now drifts downward, away from the headline, and leaves downward from where it really is.
   - The headline masks out first (6.3–6.5 s). The number line lands at 6.5 s with a hit, then the table springs in.
4. **Hook.**
   - The poster cursor presses Accept at 0.75 s (click).
   - The Finish card lands on a hit at 0.85 s, with a teal ring.
   - The 9:16 poster shows the table's Activity / Before / After header: smaller hook headline, bubble at 0.72, table above y 900.
5. **Composition and readability.**
   - 4:5 cards are larger and the stack is centred lower:
     - Finish 1.15 (poster) and 1.35 (proposal);
     - Accept 1.0;
     - Gantt rows 0.97, durations 50 px;
     - bars 0.92, labels about 36 px;
     - DUR chip 1.4.
   - "11wd / 10wd" have blank After-cell air at the card edge.
   - The bars crop starts below the cut link lines.
   - The toast is cut to "Accepted · 93 → 95 wd [Undo]" at 0.75–0.9, so its text is at least 39 px.
   - The descriptor strip is 36 px.
   - The full trace streams in 0.6 s and is held 2.55 s (3.95–6.5 s), with two reading highlights ("Found 2 …" at 4.1 s, "Increasing … by 20%" at 5.25 s).
6. **Variety.**
   - Every hold now has a highlight and a move:
     - stop and accept: a teal ring on the durations column, then on the DUR chip; the cards sink slowly; the DUR chip and the toast push in;
     - undo: the ring marks the reverted values, and the Undo card pushes in.
   - The proposal beat no longer repeats the poster framing: rows only, at 0.84, row highlights, Finish at 1.35, with a push.
   - 9:16 uses its height: Finish 1.4, Accept 1.2, DUR 1.5, Undo 1.5. Below y 900 everything stays left of x 900, and the toast takes the Accept panel's place.
7. **Signature (9:16).** Not movable. `om-engine.js` only lets you pick a corner (`data-om-signature="bottom-right"` and so on), with a fixed 3.5 % padding, so it stays at y ≈ 1870 in 9:16. It is left on (owner decision).

**Gates after round 3:**
- `om check`: 0 errors on both frames.
- `om qa --sheet`: no ✗ on either frame.
  - 4:5: ✓ no pops, ✓ no still stretch, 0 hard cuts.
  - 9:16: ✓ no pops, ✓ no still stretch, 0 hard cuts.
- `node tools/framecheck.mjs` with no `--cuts`: PASS on both renders ("no spikes, blinks or freezes").
- 30 fps strips checked by eye at 1.9–2.5 s, 6.2–6.9 s and 19.4–20.2 s, plus 360 px strips of every beat.

**Known limits:**
- The plates are upscaled at most 1.5x (Finish, DUR and Undo in 9:16), so they are slightly soft there.
- The signature stays in the 9:16 caption zone.
