# Treatment · 2026-11-17 · FIDIC 2017, Sub-Clause 8.3: the first programme

**One takeaway:** under FIDIC 2017 the programme clock runs both ways: 28 days for you, 21 days for the Engineer, and the Engineer's silence counts.
**Audience:** planners, project-controls leads, contract and claims people; LinkedIn document readers who swipe, Instagram carousel savers; a 9:16 teaser for Reels / TikTok / Shorts / Stories.
**Deliverables:** `slides/` (one om project, 1080 x 1350, seven slides at known times → seven PNGs + one PDF); `9x16/` (1080 x 1920 motion teaser, about 16 s).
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

## Slides (times are the still times in `slides/`)

| slide | t | visual | on screen |
|---|---|---|---|
| 1 | 0.5 | headline over the two clocks to scale: "You · 28 days" 28 teal cells full width, "Engineer · 21 days" 21 ink cells at 75 % | The Engineer's silence counts · Your first programme is due 28 days after the Notice of commencement · small: Particular Conditions can change these periods |
| 2 | 1.5 | thin 28 band on top; 21 ink cells at 75 %; "21 days" 340 px; 14 outlined cells at 50 % with "Revision · 14" | Then the Engineer has 21 days to give a Notice that it does not comply · 14 days for a revised programme |
| 3 | 2.5 | 21 cells at 75 %: 20 ink and a dashed last cell; "Day 1" under the left end, "Day 21 · no Notice" over the dashed cell; arrow to a Programme tile | No Notice in time? · The Engineer is deemed to have given a Notice of No-objection · Your programme becomes the Programme |
| 4 | 3.5 | the real Gantt crop (Riverside Depot sample, rows A21 to A27, chart only) on a white panel; badges 1 to 4 on a link, a bar's ES and its float tail's LF, the float tail, the critical chain; "Sample project" | 8.3(g) · What the programme must show · 1 Activities logically linked · 2 Earliest and latest start and finish · 3 Float · 4 The critical path(s) |
| 5 | 4.5 | Programme tile ≠ a "Notice of Claim" stamp | A programme is not a Notice · A claim for time still needs its own Notice of Claim: no later than 28 days after becoming aware of the event (Sub-Clause 20.2.1) |
| 6 | 5.5 | the real capture `dcma14-checks.png`, group header and rows #11, #13, #14 only; "Sample project" | Before you send it, run the strict DCMA 14 · On a first programme, #11, #13 and #14 are N/A, not a pass |
| 7 | 6.5 | the caveat, the ask pill, the lockup | Read your Particular Conditions: they can change these periods · Save this before your next Notice of commencement · Solvarium |

Type: headlines 72 to 120 px, body 42 to 52 px, labels 30 to 34 px; nothing under 30 px except inside a capture (about 33 px there).

## The 9:16 teaser (16.5 s, 120 BPM, one beat = 0.5 s)

Column x 72 to 936 (864 px), essentials inside y 250 to 1480. Cell pitch (864 + 6) / 28 = 31.07 px; 21 cells = 646 px.

| stretch | time | energy | moves | words (on screen) | sound |
|---|---|---|---|---|---|
| hook | 0.0-2.0 | 6 | frame 0 = poster: headline, the 28 strip a third filled, the 21 empty slots under it at 75 %; push in 1.0 → 1.08 (0.05-1.35) while the 28 days fill day by day, "Day 28" pops at 1.35, pull back 1.45-1.95 | The Engineer's silence counts · You · 28 days · Engineer · 21 days · Two clocks on your first programme | ticks, pop |
| engineer (burst) | 2.0-4.0 | 8 | headline and sub leave whole (0.22 s, a 24 px lift); the 28 strip becomes a thin band at the top, the 21 slots rise under it; "The Engineer has" 2.3 / "21 days" slams 2.5 / "to give a Notice that it does not comply" 2.95 | The Engineer has 21 days to give a Notice that it does not comply | whip, impact on 21 |
| clock | 4.0-6.5 | 6 | the Engineer's days pass: 20 cells fill one by one (4.1-6.4), a "Day n" label rides under the filling cell (computed from the same schedule as the cells); day 21 turns dashed at 6.5, "Day 21 · no Notice" | (sentence stays) · Day 1 … Day 21 · no Notice | tick every third day |
| stop | 6.5-6.9 | 1 | nothing moves | (same) | breath |
| payoff (drop) | 6.9-10.5 | 10 → 3 | the sentence leaves whole in 0.1 s (the strips stay, so no frame is empty); a 1.05 → 1 camera punch on the hit; three lines land 7.0 / 7.35 / 7.7; teal underline draws under "the Programme" at 7.95; at 9.0 the clocks fade out and the payoff lifts 150 px to the centre | No Notice in 21 days? · Deemed No-objection. · Your programme becomes the Programme. | impact + subdrop, hits, draw |
| capture | 10.5-13.0 | 7 | hard cut on the beat: headline, "Sample project" and the real DCMA rows #11, #13, #14, readable from the cut frame, the rows sliding into place one after another; "N/A, not a pass" 11.5 | Before you send it, run the strict DCMA 14 · Sample project · N/A, not a pass | whip, ticks, pop |
| end | 13.0-16.5 | 4 | hard cut: the caveat; the ask's pill draws 13.25-13.5 and its words fade in at 13.5 (held 3.0 s); the lockup lands on the button: mark 14.5, wordmark 14.75, tagline 15.0; signature in the free bottom-right corner for the last 1.2 s | Particular Conditions can change these periods · Save this before your next Notice of commencement · Solvarium · Scheduling & Planning Intelligence | whoosh, draw, pop, chime |

Reads: the Engineer sentence (14 words) is up 2.3 to 6.9 s (4.6 s, twice at 0.3 s a word). The payoff (12 words) is fully up from 7.7 s and holds to 10.5 s (2.8 s; 3.5 s after the hit). The caveat holds 3.5 s, the ask 3.0 s. The revision clock (14 days) is left to the carousel: the teaser has no time to read it twice.

## Four stills (teaser)

hook 0.0 · hero 3.4 ("21 days" under the two strips) · densest 8.5 (the strips, three payoff lines) · end 15.0.

## Round-1 record (the first build, kept for the history)

Built as: teaser 11.5 s (28-day hook, 7/14/21 count, the 21 cells emptied, the lockup); slides as the round-1 table in git history. Round-1 director's notes: slide 4 links rebuilt so no line runs through a label; tabular figures on numbers only (the hyphens had gaps); slide 2's small line made one full line; teaser push-in added to a flat opening; the burst's empty frame filled by the 7 / 14 / 21 count; the hook headline re-broken. Open at the time: no product screen in the teaser (now fixed).
