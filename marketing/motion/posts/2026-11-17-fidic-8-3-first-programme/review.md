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

## Round 2 review and round 3 changes

### Round 2 (fresh reviewer): RETURN, close

Scores: hook 8, readability 7, motion 7, variety 8, composition 7, accuracy 7, brand 8, sound 8. The reviewer said "the carousel alone would pass" once the wording was fixed.

The reviewer's three worst problems:
1. **Slide 5 left out the main duty in C56.** "no later than 28 days after becoming aware of the event" drops "as soon as practicable".
2. **What starts the clocks.** Slide 1 said "due 28 days after the Notice of commencement"; C55 says "within 28 days after receiving" it. The teaser never said what starts either clock. On slide 1 both bars started at the same x, as if the periods ran at the same time.
3. **The teaser's DCMA scene (10.5 to 13.0 s) could not be read.**
   - About 30 words in 2.5 s.
   - The reason lines were 10 px at 360 px wide.
   - "N/A, not a pass" was up only 1.5 s.
   - The entrance sliced the capture and clipped its right edge.

Also asked for:
- **Slide 6:** C18's wording ("need a baseline"), not "On a first programme".
- **Teaser fade at 6.97 s:** fade the outgoing "21 days" block over at least 6 frames.
- **Teaser layout:** scale the Engineer clock and the DCMA panel up toward y 1480, and put the small lockup in the header from frame 0.
- **Headers:** the 8.3 header sat over the 20.2.1 slide and over the DCMA slide.

### Round 3 changes (exactly these, nothing else)

1. **C56 in full.**
   - **Slide 5:** "A claim for time still needs its own Notice of Claim: as soon as practicable, and no later than 28 days after becoming aware of the event (Sub-Clause 20.2.1)".
   - **Slide 5 header:** "FIDIC 2017 Red and Yellow Books · Sub-Clauses 8.3 and 20.2.1".
   - **POST.md:** the LinkedIn and Facebook captions carry the same wording.
2. **What starts the clocks.**
   - **Slide 1 body:** "Your first programme is due within 28 days after you receive the Notice of commencement".
   - **Slide 1 clocks:** they now run one after the other on one 49-day scale. Your 28 teal cells start at the left; the Engineer's 21 ink cells start where yours end. Slide 1's cells are therefore narrower than those on slides 2 and 3, which keep the 28-cell scale.
   - **Teaser labels** (34 px plus a 31 px second line): "You · 28 days / from receiving the Notice of commencement" and "Engineer · 21 days / from receiving your programme".
   - **Slide 2's label:** "Engineer · 21 days from receiving your programme".
   - **Captions:** they now say "after receiving" for both clocks.
3. **Slide 6:** "With no baseline yet, #11, #13 and #14 are N/A, not a pass" (C18). Its header is now "Before you submit".
4. **The teaser's DCMA scene now runs 4.0 s (10.0 to 14.0).**
   - **Where the time came from:** 0.5 s from the payoff hold, which ends at 10.0 instead of 10.5 so the cut stays on the beat. About 0.7 s from the end card's still frame: the lockup now lands 0.5 s after the ask's words, not 1.0 s, so that frame lasts about 0.3 s. That still frame was 13.55 to 14.57 s in the round-2 cut.
   - **Crop:** only the group header and, for rows #11, #13 and #14, the N/A pill and the check name, at 2.2x (check names about 48 px). The grey reason lines are gone.
   - **Entrance:** the capture slides up as one piece, with no offset slices and no clipped edge.
   - **The line:** "N/A, not a pass" lands at 10.9 s and holds 3.1 s.
   - **Over the scene:** the teaser's header reads "Before you submit".
5. **Teaser motion and layout.**
   - **The fade:** the outgoing "The Engineer has / 21 days / to give a Notice…" block fades over 0.25 s (6.75 to 7.0 s, 7.5 frames).
   - **Engineer clock:** now 260 px tall (strip 630 to 890 after its move), with the sentence down to y 1450.
   - **DCMA panel:** 668 to 1173, with "N/A, not a pass" at 100 px down to about 1340.
   - **Lockup:** the small lockup (mark and "Solvarium") sits in the header from frame 0. It hides at the end card, where the large lockup lands. The signature corner (bottom right) stays clear.
6. **Headers.**
   - Slides 1 to 4 and 7: "FIDIC 2017 Red and Yellow Books · Sub-Clause 8.3".
   - Slide 5: "… · Sub-Clauses 8.3 and 20.2.1".
   - Slide 6, and the teaser's DCMA scene: "Before you submit".
   - The page counter moved to the foot (right), so the longer header fits on one line.

### Builder's own three notes (round 3)

1. **The teal rings drawn round the N/A pills sat off-centre** (10 px air on one side, 21 on the other). Now they are set from the render: 10 px air all round.
2. **`om qa` marked two still stretches over 2 s:** the DCMA reading hold (11.0 to 13.97 s; the first rings were too thin to count as motion) and the end card (15.37 to 17.47 s). The rings now draw in from 1.9x. At 12.0 s the headline, already read, steps back to muted so the eye stays on "N/A, not a pass". The wordmark lands on 15.5 s.
3. **The small header lockup doubled the large one on the end card.** It now hides on the end-card cut.

### Checks after the changes

- `om check 9x16` and `om check slides`: 0 errors, 0 warnings.
- `om sound 9x16`:
  - 17.50 s, -14.5 LUFS, peak -1.5 dBFS.
  - Drop at 7.00 s after a 0.50 s breath; ending button at 14.00 s.
  - Energy: hook -18.6 · engineer -15.0 · clock -20.0 · payoff -14.4 · capture -16.1 · end -21.9 dB RMS.
  - 34 hits.
- `om render 9x16` produced `out/9x16-v15.mp4`: 1080×1920, 30 fps, 17.50 s, 3,039,890 bytes.
- `om qa 9x16 --sheet` (v15) found no ✗:
  - ✓ no single-frame pops.
  - · still for ≥1 s: 11–12, 12.6–13.97 and 15.63–17.47 s. Each is a reading hold or the end card, and each is under 2 s.
  - · 1 hard cut at 10 s.
  - Motion contrast 1.2.
- The MP4 itself was sampled at 30 fps around 6.7 to 7.0 s (the fade spans 7 frames) and around 10.0 s (the capture enters whole). Every beat and every slide was read at full size and at 360 px wide.
- Carousel: 7 stills (byte-identical to the stills reviewed), then `tools/pdf.mjs` made a 7-page, 1080×1350 PDF of 751,899 bytes. I read every page.

### Open

- **C55 needs the Engineer's start:** C55 should spell out "within 21 days after receiving a programme". It is now on screen ("Engineer · 21 days from receiving your programme") at the coordinator's request. A builder may not edit `claims.md`.
- **Teaser length:** 17.5 s. The 4 s DCMA scene and a 3.0 s ask hold set the length.
- **Still open from round 2:**
  - The `calendar.json` captions carry round-1 wording.
  - `materials/riverside-gantt-lags-before-4x.png` is untracked in git.
  - No capture of the C42 notice clock exists.

## Round 3 review and final changes (cap reached; ships with readability 7 / variety 7 stated)

### Round 3 (fresh reviewer): RETURN

Scores: hook 8, readability 7, motion 8, variety 7, composition 8, accuracy 8, brand 8, sound 8. On the carousel alone only variety missed.

The reviewer's three worst problems:
1. **The teaser's hook (0.0 to 2.1 s) left before it could be read.** About 25 words were on screen at once and all cleared at 2.1 s.
2. **The teaser's DCMA scene showed "N/A" with no reason** (C18's point is "N/A with the reason").
3. **Slide 2 repeated slide 1's clocks**, printed "21 days" three times, and drew the Engineer's 21 days under yours from the same left edge.

Smaller notes:
- FIDIC 8.3 says "initial programme".
- "You" and "Engineer" name one side by pronoun and the other by role.
- Slide 4's marker 1 hid the link it labels.
- The two payoff lines had no hit of their own.
- There were two reds: the drawn cards used #dc2626, while the product's critical bars are #c2410c.

### Final changes (only the coordinator's objective list; no further review)

1. **Terms.**
   - "Initial programme" replaces "first programme" in this post's slides, teaser and captions. The teaser's only use was its cut sub-line.
   - The clocks are labelled "Contractor (you) · 28 days" and "Engineer · 21 days" on slides 1 and 2 and in the teaser. The teaser keeps its second lines: "from receiving the Notice of commencement" and "from receiving your programme".
2. **Slide 2, rebuilt on slide 1's 49-day time axis.**
   - A thin teal row for your 28 days.
   - A dashed "Programme received" mark where it ends.
   - From that mark: the Engineer's 21 ink cells (tall), and the 14 outlined cells for a revised programme. Each row is labelled to its left: "Engineer · 21 days" and "14 days for a revised programme".
   - The giant "21 days" numeral is gone, and the headline stays. "21 days" now appears twice on the slide (the row label and the headline), not three times.
3. **Teaser DCMA scene.** The line is now "No baseline yet: / N/A, not a pass" (C18's reason). It lands at 11.9 s and holds 3.1 s; the panel stays cropped large.
4. **Teaser opening.**
   - The line "Two clocks on your first programme" is cut.
   - Frame 0 is the headline alone, large and centred (the poster). It rises into place at 1.2 s.
   - The two clocks arrive at 1.65 s, and the 28 days fill from 1.75 to 2.4 s.
   - "Day 28" lands on a hit at 2.5 s, and the scene changes at 3.0 s. That is on the beat, a little earlier than the suggested 3.3 s, so the film stays inside 18.7 s without shortening the ask.
   - Everything after moves 1.0 s later.
   - The film is 18.5 s. The ask still holds 3.0 s.
   - The music now rings out under the end card (`ending: 'ring'`), so the silent tail is gone.
5. **Cheap ones.**
   - **Slide 4:** marker 1 moved beside the red link, which is now visible.
   - **Payoff hits:** "Deemed No-objection." gets a stamp (8.36 s) and "Your programme becomes the Programme." a thud (8.71 s).
   - **Critical red:** I picked the product's colour. The drawn programme cards on slides 3 and 5 use #c2410c, the app's critical-bar colour (`app/src/views/timelineLayout.js` CRIT), the same as the real Gantt on slide 4. The brand token `--sv-crit` is #dc2626, which differs from the app. brand.md says "when this page and the product disagree, the product wins: fix this page", so the owner should update the token. I did not edit brand.css.

### Checks after the changes

- `om check 9x16` and `om check slides`: 0 errors, 0 warnings.
- `om sound 9x16`:
  - 18.50 s, -14.4 LUFS, peak -1.5 dBFS.
  - Drop at 8.00 s after a 0.50 s breath; ending ring.
  - Energy: hook -19.4 · engineer -15.0 · clock -19.9 · payoff -14.1 · capture -16.5 · end -18.6 dB RMS.
  - 35 hits, including stamp ×1 and thud ×1.
- `om render 9x16` produced `out/9x16-v16.mp4`: 1080×1920, 30 fps, 18.50 s, 3,054,717 bytes.
- `om qa 9x16 --sheet` (v16) found no ✗:
  - ✓ no single-frame pops.
  - · still for ≥1 s: 0–1.27 s (the headline-alone read asked for), 13.6–14.97 s (the capture reading hold) and 16.63–18.47 s (the end card), each under 2 s.
  - · 1 hard cut at 11 s.
  - Motion contrast 1.18.
- Stills: the new opening (0 to 3.2 s) and every later beat, at full size and at 360 px; both contact sheets.
- Carousel: 7 stills, byte-identical to those reviewed at full size and 360 px. `tools/pdf.mjs` made a 7-page PDF of 748,061 bytes. I read pages 1 and 2, the changed ones; the other pages are the same reviewed stills.

### Ships with

- **Scores as reviewed:** readability 7 and variety 7, from the round-3 review. These final changes were not re-scored: the cap was reached.
- **Still open:**
  - C55 should spell out "within 21 days after receiving a programme".
  - The `calendar.json` captions carry round-1 wording.
  - `materials/riverside-gantt-lags-before-4x.png` is untracked in git.
  - `--sv-crit` differs from the app's #c2410c.
  - No capture of the C42 notice clock exists.
