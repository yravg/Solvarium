# Treatment · 2026-11-17 · FIDIC 2017, Sub-Clause 8.3: the initial programme

**One takeaway:** under FIDIC 2017 the programme clock runs both ways: 28 days for you, 21 days for the Engineer, and the Engineer's silence counts.
**Audience:** planners, project-controls leads, contract and claims people; LinkedIn document readers who swipe, Instagram carousel savers; a 9:16 teaser for Reels / TikTok / Shorts / Stories.
**Deliverables:** `slides/` (one om project, 1080 x 1350, seven slides at known times → seven PNGs + one PDF); `9x16/` (1080 x 1920 motion teaser, 18.5 s).
**Claims:** C55 (every FIDIC 8.3 number and phrase: 28, 21, 14 days, deemed Notice of No-objection, the Programme, 8.3(g), a programme is not a Notice, Particular Conditions can change these periods; Red and Yellow Books only), C56 (Notice of Claim, Sub-Clause 20.2.1, no later than 28 days after becoming aware of the event), C15 (strict DCMA 14), C18 (#11, #13, #14 N/A without a baseline, never a pass), C52 (1km road #5 DCMA capture cleared), C65 (DCMA-EA PAM 200.1 in the capture header), C22 (Riverside Depot is a synthetic sample: the Gantt capture on slide 4), C48 (no availability words: "save this" only).

## Round 2 (after the round-1 review): what changes and why

The round-1 reviewer returned the post (hook 7, readability 7, motion 6, variety 7, composition 7, accuracy 6, brand 5, sound 8). The plan below replaces the round-1 plan; the round-1 notes are kept at the end.

- **Hook leads with the surprise.** Slide 1 and teaser frame 0 open on "The Engineer's silence counts" over both clocks drawn to scale; the 28-day fact stays on slide 1 as its body line (the storyboard's words), not as the headline planners already know.
- **One cell width for every clock.** Cell pitch = (column + gap) / 28. 28 cells fill the column, 21 cells take 75 % of it, 14 cells 50 %, all left-aligned, on every slide and in the teaser.
- **Header** everywhere: "FIDIC 2017 Red and Yellow Books · Sub-Clause 8.3" (the Silver Book has no Engineer).
- **Caveat** "Particular Conditions can change these periods" on slide 1 (footnote), slide 7 (headline) and the teaser end card.
- **Slide 5 accuracy:** "A delay still needs its own Notice" is gone. The line is C56: "A claim for time still needs its own Notice of Claim: no later than 28 days after becoming aware of the event (Sub-Clause 20.2.1)". The struck-through NOTICE stamp could read as "no Notice needed"; it becomes Programme ≠ Notice of Claim.
- **The product where it explains:** slide 4 (8.3(g)) shows the real Solvarium Gantt on the Riverside Depot sample (`riverside-gantt-lags-before-4x.png`, C22): its links, float tails and red critical chain are 8.3(g)'s items, numbered on the capture, "Sample project" on screen. The teaser gets the DCMA rows from slide 6 with "Sample project". No capture of the contract notice clock (C42) exists in `materials/`, so none is used.
- **CTA:** "Save this before your next Notice of commencement" (the 8.3 programme is due after commencement, not at tender).
- **Teaser payoff:** the Engineer's 21 days run out on screen, then the hit: "No Notice in 21 days? Deemed No-objection. Your programme becomes the Programme." held ≥ 2.5 s; then the DCMA capture; then the end card.
- **Motion faults fixed:** headlines leave whole (opacity + a short lift), never masked mid-glyph, while the strips stay so no frame is near-blank; scene changes to the capture and the end card are hard cuts on the beat (the old scene is gone on the cut frame, the new one enters already moving), so no dissolve ghost; the day counter is computed from the cells that have filled; the ask's label fades in only after its pill has finished drawing, on a beat.

## Direction

Language: **kinetic-type** (huashu `library/languages/kinetic-type.md`) with one device that makes it this subject: **day cells**. Each clock is a strip of day cells at one cell width: 28 teal for the Contractor, 21 ink for the Engineer, 14 outlined for a revision. Real product where it explains: the Gantt (slide 4), the strict DCMA 14 rows (slide 6, teaser).
Look: `--sv-paper` ground, `--sv-ink` type, `--sv-accent` the Contractor's clock and the one action, `--sv-ink` the Engineer's clock, `--sv-crit` only the critical path. No gradient outside the mark. Running header on every slide and the small lockup at the foot.

## Round 3 (after the round-2 review): what changed

The round-2 reviewer returned it close (hook 8, readability 7, motion 7, variety 8, composition 7, accuracy 7, brand 8, sound 8). Round 3 makes these changes and nothing else: C56 in full on slide 5; what starts each clock (slide 1, slide 2's label, the teaser labels); C18's wording on slide 6; the teaser's DCMA scene at 4 s; a fuller teaser layout with the lockup from frame 0; headers that match each slide. The page counter moved from the header to the foot so the longer headers fit.

## Final changes (after the round-3 review, the cap)

Terms: "initial programme" (FIDIC 8.3's word) everywhere; the clocks are "Contractor (you) · 28 days" and "Engineer · 21 days". Slide 2 is rebuilt on slide 1's time axis with no giant numeral. The teaser opens on the headline alone, says why the rows are N/A, and gives the two payoff lines their own hits. Drawn programme cards use the app's critical-bar colour #c2410c (`app/src/views/timelineLayout.js` CRIT), the colour of the real Gantt on slide 4.

## Slides (times are the still times in `slides/`)

| slide | t | header | visual | on screen |
|---|---|---|---|---|
| 1 | 0.5 | FIDIC 2017 Red and Yellow Books · Sub-Clause 8.3 | headline over the two clocks one after the other on one 49-day scale: "Contractor (you) · 28 days" teal from the left, "Engineer · 21 days" ink starting where yours end | The Engineer's silence counts · Your initial programme is due within 28 days after you receive the Notice of commencement · small: Particular Conditions can change these periods |
| 2 | 1.5 | (same) | the same 49-day scale: a thin teal 28-day row; a dashed "Programme received" mark where it ends; from that mark the Engineer's 21 ink cells (tall) and 14 outlined cells, labelled to their left | Contractor (you) · 28 days · Programme received · Engineer · 21 days · 14 days for a revised programme · Then the Engineer has 21 days to give a Notice that it does not comply |
| 3 | 2.5 | (same) | 21 cells at 75 %: 20 ink and a dashed last cell; "Day 1" under the left end, "Day 21 · no Notice" over the dashed cell; arrow to a Programme tile (critical bars #c2410c) | No Notice in time? · The Engineer is deemed to have given a Notice of No-objection · Your programme becomes the Programme |
| 4 | 3.5 | (same) | the real Gantt crop (Riverside Depot sample, rows A22 to A27, chart only); badges 1 to 4 beside a link, a bar, on its float tail, beside the critical chain; "Sample project" | 8.3(g) · What the programme must show · 1 Activities logically linked · 2 Earliest and latest start and finish · 3 Float · 4 The critical path(s) |
| 5 | 4.5 | FIDIC 2017 Red and Yellow Books · Sub-Clauses 8.3 and 20.2.1 | Programme tile (critical bars #c2410c) ≠ a "Notice of Claim" stamp | A programme is not a Notice · A claim for time still needs its own Notice of Claim: as soon as practicable, and no later than 28 days after becoming aware of the event (Sub-Clause 20.2.1) |
| 6 | 5.5 | Before you submit | the real capture `dcma14-checks.png`, group header and rows #11, #13, #14 with their reasons; "Sample project" | Before you send it, run the strict DCMA 14 · With no baseline yet, #11, #13 and #14 are N/A, not a pass |
| 7 | 6.5 | FIDIC 2017 Red and Yellow Books · Sub-Clause 8.3 | the caveat, the ask pill, the lockup | Read your Particular Conditions: they can change these periods · Save this before your next Notice of commencement · Solvarium |

Type: headlines 72 to 136 px, body 40 to 52 px, labels 30 to 34 px; nothing under 30 px except inside a capture (about 33 px there). Page counter at the foot, right.

## The 9:16 teaser (18.5 s, 120 BPM, one beat = 0.5 s)

Column x 72 to 936 (864 px), essentials inside y 246 to 1480. Header (steady, outside the camera): the small lockup at y 246 from frame 0 to 15.0 s, then the kicker at y 312 ("FIDIC 2017 Red and Yellow Books · Sub-Clause 8.3", or "Before you submit" over the DCMA scene). Cell pitch (864 + 6) / 28 = 31.07 px; 21 cells = 646 px.

| stretch | time | energy | moves | words (on screen) | sound |
|---|---|---|---|---|---|
| hook | 0.0-3.0 | 6 | frame 0 = poster: the headline alone, large (1.1x) and centred, creeping; 1.2 it rises into place; 1.65 the two clocks arrive under it (labels with what starts each); 1.75-2.4 the 28 days fill under a push-in; "Day 28" lands on a hit at 2.5; pull back | The Engineer's silence counts · Contractor (you) · 28 days from receiving the Notice of commencement · Engineer · 21 days from receiving your programme · Day 28 | whoosh, ticks, hit + pop |
| engineer (burst) | 3.0-5.0 | 8 | headline leaves whole; the 28 strip becomes a band at the top, the Engineer's clock rises under it; "The Engineer has" 3.3 / "21 days" slams 3.5 / "to give a Notice that it does not comply" 3.95 | The Engineer has 21 days to give a Notice that it does not comply | whip, impact on 21 |
| clock | 5.0-7.5 | 6 | 20 cells fill one by one (5.1-7.4), a "Day n" label rides under the filling cell; day 21 turns dashed at 7.5, "Day 21 · no Notice" | (sentence stays) · Day 1 … Day 21 · no Notice | tick every third day |
| stop | 7.5-7.75 | 1 | nothing moves | (same) | breath |
| payoff (drop) | 7.75-11.0 | 10 → 3 | the sentence fades out whole over 0.25 s; camera punch on the hit; "No Notice in 21 days?" 8.0 / "Deemed No-objection." 8.35 / "Your programme becomes the Programme." 8.7; underline 8.95; at 9.6 the clocks fade and the payoff lifts to the centre | No Notice in 21 days? · Deemed No-objection. · Your programme becomes the Programme. | impact + subdrop; a stamp on "Deemed No-objection."; a thud on "Your programme becomes the Programme."; draw |
| capture | 11.0-15.0 | 7 | hard cut on the beat; header "Before you submit"; headline and "Sample project" on the cut frame; the capture (group header, N/A pill and check name for #11, #13, #14, 2.2x) slides up as one piece; "No baseline yet: / N/A, not a pass" lands 11.9 (held 3.1 s); 13.0-13.5 rings round the three N/A pills, the read headline steps back to muted | Before you send it, run the strict DCMA 14 · Sample project · N/A #11 Missed tasks · N/A #13 CPLI · N/A #14 BEI · No baseline yet: N/A, not a pass | whip, pop, three ticks |
| end | 15.0-18.5 | 4 | hard cut: the caveat; the ask's pill draws 15.25-15.5, its words at 15.5 (held 3.0 s); the lockup lands: mark 16.0, wordmark 16.5, tagline 16.75; the music rings out under it (no silent tail); signature in the free bottom-right corner for the last 1.2 s | Particular Conditions can change these periods · Save this before your next Notice of commencement · Solvarium · Scheduling & Planning Intelligence | whoosh, draw, pop, chime |

Reads: the headline alone 0 to 1.2 s (then on screen to 3.0 s). The clock labels from 1.65 s, and they stay to 9.6 s. The Engineer sentence is up 3.3 to 8.0 s. The payoff holds to 11.0 s, 3.0 s after the hit. "No baseline yet: N/A, not a pass" holds 3.1 s. The caveat holds 3.5 s and the ask 3.0 s.

## Four stills (teaser)

hook 0.0 · hero 4.4 ("21 days" under the two strips) · densest 9.0 (the strips, three payoff lines) · capture 13.9 · end 17.8.

## Round-1 record (the first build, kept for the history)

Built as: teaser 11.5 s (28-day hook, 7/14/21 count, the 21 cells emptied, the lockup); slides as the round-1 table in git history. Round-1 director's notes: slide 4 links rebuilt so no line runs through a label; tabular figures on numbers only (the hyphens had gaps); slide 2's small line made one full line; teaser push-in added to a flat opening; the burst's empty frame filled by the 7 / 14 / 21 count; the hook headline re-broken. Open at the time: no product screen in the teaser (now fixed).
