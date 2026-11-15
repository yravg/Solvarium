# Review · 2026-11-17 · FIDIC 2017, Sub-Clause 8.3: the first programme

## Round 1 review and round 2 changes

### Round 1 (fresh reviewer): RETURN

Scores: hook 7, readability 7, motion 6, variety 7, composition 7, accuracy 6, brand 5, sound 8.

What the reviewer found:
1. **Accuracy.** Slide 5's line "A delay still needs its own Notice" is not in `claims.md`, and as written it is wrong: it is the claim that needs the Notice. The header said "FIDIC 2017 · Sub-Clause 8.3", but the Silver Book has no Engineer. The caveat "Particular Conditions can change these periods" was missing from the teaser. POST.md had to say "Sample project" for the DCMA capture and make no claim outside `claims.md`.
2. **No payoff in the teaser.** From 6.83 to 8.9 s the Engineer's 21 cells drained and the film cut to the logo. The point of 8.3 (silence is a deemed No-objection, and your programme becomes the Programme) never appeared.
3. **Scale.** The 21 days were drawn as wide as the 28 (slide 2 and teaser 5.0 to 8.6 s). Slide 3 put "Day 21" at the left end.
4. **Is it this product?** The carousel had one product screen and the teaser had none.
5. **Motion faults in the teaser:**
   - 3.25 to 3.45 s: lines were masked mid-glyph, leaving a near-blank frame.
   - 3.5 to 4.6 s: the counter ran ahead of the bars.
   - 8.6 to 8.8 s: a muddy dissolve with a ghost mark.
   - 9.63 to 9.73 s: the CTA label was drawn before its pill.
   - The CTA said "next tender", but the 8.3 programme is due after commencement.
6. **Readability.** The teaser's second headline (15 words) plus the revision line could not be read twice.

Also suggested: lead with the surprise (silence is a deemed No-objection), not with the 28 days planners already know.

### Round 2 changes

1. **Accuracy:**
   - **Slide 5** now reads "A programme is not a Notice" (C55). Under it is C56: "A claim for time still needs its own Notice of Claim: no later than 28 days after becoming aware of the event (Sub-Clause 20.2.1)".
   - **Slide 5's stamp:** the struck-through NOTICE stamp could be read as "no Notice needed", so it is now Programme ≠ NOTICE OF CLAIM.
   - **Header:** every slide and the teaser now carry "FIDIC 2017 Red and Yellow Books · Sub-Clause 8.3".
   - **Caveat:** "Particular Conditions can change these periods" is on the teaser end card (13.0 to 16.5 s) and on slide 1 as a footnote. Slide 7's headline is the full form of it.
   - **POST.md:** it names the sample projects (slides 4 and 6, and the teaser's capture) in the LinkedIn, Instagram, Facebook, TikTok and Shorts captions. Every caption now uses C55 and C56 wording: "to give a Notice that it does not comply", not "to object". "A delay still needs its own" and "Silence = no objection" are gone.
2. **Teaser payoff.** The teaser runs 16.5 s.
   - **Clock:** from 4.1 to 6.4 s the Engineer's days fill one by one. At 6.5 s day 21 turns dashed with "Day 21 · no Notice". Then comes a 0.4 s stop.
   - **The hit:** at 7.0 s there is a camera punch, then "No Notice in 21 days?" (7.0), "Deemed No-objection." (7.35) and "Your programme becomes the Programme." (7.7), with a teal underline under "the Programme" at 7.95. The lines hold until 10.5 s: 2.8 s after the last line and 3.5 s after the hit. At 9.0 s the clocks fade and the payoff rises to the centre.
   - **Capture:** a hard cut at 10.5 s goes to the real DCMA rows #11, #13 and #14 with "Sample project", then "N/A, not a pass". This holds 2.5 s.
   - **End card:** a hard cut at 13.0 s goes to the end card.
3. **Scale.** One cell pitch for every clock: (column + 6) / 28. 28 cells fill the column, 21 cells take 75 % and 14 cells take 50 %, all left-aligned, on slides 1, 2 and 3 and in the teaser. Slide 3 now has 20 ink cells and a dashed 21st, with "Day 1" under the left end and "Day 21 · no Notice" over the dashed cell.
4. **The product:**
   - **Teaser:** it gets the slide-6 DCMA rows (real capture, "Sample project").
   - **Slide 4 (8.3(g)):** it is now the real Solvarium Gantt on the Riverside Depot sample (`riverside-gantt-lags-before-4x.png`, C22), chart only. Badges 1 to 4 sit on a logic link, a bar, its float tail and the critical chain, with "Sample project" on screen. This replaces the drawn network.
   - **Notice clock (C42):** no capture of the contract tab's notice clock exists in `materials/`, so none is shown and none was invented.
5. **Motion:**
   - **Words leave whole:** headlines go out with opacity and a short lift, never masked. The day strips stay on screen through every text change, so no frame is near-blank.
   - **Counter:** the "Day n" counter comes from the same schedule as the cells it labels.
   - **Hard cuts:** the cuts to the capture (10.5) and to the end card (13.0) land on the beat. The old scene is gone on the cut frame and the new one enters already moving, so there is no dissolve and no ghost.
   - **Ask pill:** it draws 13.25 to 13.5 s and its words fade in only at 13.5 s, on the beat.
   - **CTA:** it now reads "Save this before your next Notice of commencement" on the teaser, on slide 7 and in the captions.
6. **Readability.**
   - **Engineer sentence:** it is now "The Engineer has" / "21 days" / "to give a Notice that it does not comply" (14 words, the big number carrying two of them). It stays up from 2.3 to 6.9 s, 4.6 s.
   - **Revision clock:** it left the teaser, which had no time to read it twice; the carousel keeps it on slide 2.
7. **Hook.**
   - **Slide 1:** it now opens on "The Engineer's silence counts" over both clocks drawn to scale. The storyboard's 28-day sentence is its body line.
   - **Teaser frame 0:** the same headline and both clocks. The 28 days fill during a push-in, then the Engineer's 21 empty slots take over.

### Builder's own three notes (gate 6), round 2

Teaser:
1. **Empty top third:** once the clocks had done their job, the payoff sat low under an empty top third. Now the clocks fade at 9.0 s and the payoff lifts 150 px to the centre. This also split a 2.6 s still hold that `om qa` marked ✗.
2. **Capture flicker, then an empty panel:** the capture rows showed on the cut, vanished when their entrances began, then faded back (10.5 to 11.4 s). Fixing that with a hidden start state left an empty white panel, which read as a placeholder. Now the rows are readable from the cut frame and slide into place. The "Sample project" tag also lands with the cut, not 0.5 s after it.
3. **End card:** it mixed two centres (504 and 540 px), and the capture's creep pushed its panel past the left column. Now the end card is on the true centre and the creep is 1.5 %. The lockup lands on the music's button (14.5 to 15.0 s) after the ask, so no still stretch runs past 2 s.

Carousel:
1. **Slide 4 badges:** badges 1 and 3 floated near their items. Now 1 sits on the red link and 3 on the float tail.
2. **Slide 5 line breaks:** the body split "Notice of / Claim" and orphaned "20.2.1)". Now it is 40 px, with "Notice of Claim:" and "(Sub-Clause 20.2.1)" kept whole, in three lines.
3. **Slide 2 crowding:** the "Engineer · 21 days" label crowded the 21 (an `om check` overlap). Now the 21 is 16 px lower at 320 px.

### Checks after the changes

- `om check 9x16` and `om check slides`: 0 errors, 0 warnings.
- `om sound 9x16`: 16.50 s, -14.5 LUFS, peak -1.5 dBFS, 33 hits, drop at 7.00 s after a 0.50 s breath, energy hook -18.7 · engineer -15.1 · clock -20.2 · payoff -14.5 · capture -16.0 · end -21.9 dB RMS.
- `om render 9x16` produced `out/9x16-v12.mp4`: 1080×1920, 30 fps, 16.50 s.
- `om qa 9x16 --sheet` (v12) found no ✗:
  - ✓ no single-frame pops.
  - · still for ≥1 s: 7.87–9.07, 11.6–12.97 and 14.87–16.47 s. These are the payoff reading hold, the capture reading hold and the end card, each under 2 s.
  - · 1 hard cut at 10.5 s.
  - Motion contrast 1.11.
- Stills: every teaser beat and every slide was looked at full size and at 360 px wide. The MP4 itself was sampled at ten times.
- Carousel: seven stills at 0.5 to 6.5 s, then `tools/pdf.mjs` made a 7-page, 1080×1350 PDF.

### Open

- **Calendar captions:** the captions in `calendar.json` for 2026-11-17 still carry the round-1 wording ("A delay still needs its own", "Save this for your next tender", "Silence = no objection"). POST.md replaces them; the strategist should update the calendar, which a builder may not edit.
- **Untracked capture:** `materials/riverside-gantt-lags-before-4x.png`, used on slide 4, is untracked in git (another session's capture run). It must be committed with `materials/` for `tools/prep.sh` to restore slide 4 in a fresh session.
- **Notice clock:** no capture of the contract notice clock (C42) exists. Capturing one would need a `tools/capture.mjs` group, which is outside this builder's folder.
- **Teaser length:** 16.5 s, against the "about 15 s" asked. The extra 1.5 s holds the ask for 3.0 s and keeps every still stretch under 2 s.
