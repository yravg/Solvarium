# Review: 2026-11-16-j12051-92-to-226

## Round 1 review and round 2 changes

**Round 1 (fresh reviewer, 2026-11-15): RETURN.** Hook 6, readability 7, motion 7, variety 7, composition 6, accuracy 8, brand 6, sound sync 8. Full report: `review-packs/proof/review-round1.md` in the lead's scratchpad. The three worst problems:
1. A planner who has never heard of PSPLIB cannot follow it, and the hook arrives late (no conflict on frame 0, "best known" unexplained, "the stored 227 d order" is jargon, "Rerun it" asks for something a viewer cannot do).
2. A slanted chip on the critical-path bar from 3.4 s to 20.25 s.
3. The 4:5 push-in (1.3x) cut R4 and hid the legend in the one scene about capacity.

**Round 2 changes (builder A), both frames:**

| Review point | Change |
|---|---|
| 1. Planner without PSPLIB | Frame 0 shows the CPM resource profile of R1-R4 with its hatched overload, "over capacity", the lane tags and the legend, in both frames. The hook holds to the turn; at 1.0 s it whips out left and "With 4 shared / resources, it can't" whips in from the right, readable from about 1.2 s and settled by 1.4 s. Subtitle (C01): "PSPLIB j12051_2 · a public benchmark schedule" / "120 activities · 4 shared resources", 40 px, from frame 0 to 8.3 s. At 13.0 s the tag reads "Best known 220" / "not proven optimal" (C06), the headline "Best known on PSPLIB: / 220 days, posted 2020". At 17.5 s: "Same seed, same budget: / 226 days, every run." (C13), with C05's setting line kept under it. "The stored 227 d order" is said in plain words: "warm start from a saved 227-day schedule" / "seed 12 · 21,000 evaluations". |
| 2. The 92 bar | The chip is gone: bar A is a clean rectangle that ends exactly at X(92) on every frame. The break is one event: at 1.0 s the bar and "92" turn `--sv-crit` red, the chart recoils (0.09 s pull-back about its centre) and jolts right; they go back to clean teal from 3.1 to 3.5 s. |
| 3. 4:5 push-in | Pushes stop at 1.045 (4:5) and 1.035 (9:16) about an anchor that keeps the axis inside the frame and R4 and the legend above y 1290 (4:5; deepest push measured at y 1286) or above y 1480 (9:16). "dotted line = capacity" and "over capacity" stay on screen for the whole scene. Holds breathe out about the centre instead of pushing in. |
| 4. Readability | Setting line, subtitle, axis, legend, lane tags, "Best known 220 / not proven optimal", "one pass 267" and "audit clean" are all 40 px; "+6 d" 48 px; headlines 76 px. "PSPLIB, 2020" is now in the headline ("220 days, posted 2020"). Lane tags "R1 14", "R2 15" ... (capacities as registered in C01). |
| 5. Brand | The real mark and "Solvarium" sit in the header from frame 0 to 20.2 s; the end card has the mark, wordmark, tagline and follow line. No capture: none in `materials/` shows j12051_2, and a Level-result capture would show another project, so it could imply the wrong instance. |
| 6. 9:16 | Lanes 58 px high on an 80 px pitch with a 2.5 px/day axis; everything that matters stays above y 1480 and, between y 900 and 1500, left of x 900 (checked on stills every 0.25 s). End line "Follow: one benchmark, tip or fix a day" (the review's wording, a variant of C48's "follow for one planning fix a day"); in 9:16 it breaks after the comma so it stays left of the rail. |
| 7. Separation | "Best known 220 / not proven optimal" sits right-aligned to the 220 line in the band under the bars; "audit clean" sits in the legend row under the lanes, about 350 px lower (4:5). |

**Also changed (cause before effect, holds):**
- A number in a headline arrives with its bar: "267 days" enters at 5.5 s, when the bar is at 98 % of its length and still easing (within 1 px of 267 from 5.62 s); the line is a blurred streak until about 5.6 s, the bar's digits rise from 5.55 s. "226 days" enters at 9.45 s with the 226 digits (9.42 s), the bar within 2 px of 226. "audit clean" lands at 12.22 s, after the playhead's last day (12.2 s).
- Holds now carry an event, not only a drift: the dotted capacity lines light up under the overload (2.75 s), under the levelled one-pass lanes (6.4 s) and behind the audit playhead (10.3-12.2 s); in the last scene the 226 bar is drawn again from day 0 twice (18.65 and 19.5 s) and lands on the same day, with a tick and a pulse on "226".
- Headlines whip in from the right and out to the left inside their own band.
- Score: the music turns at 1.0 s with the picture (hook 4 eighths, hit 16 eighths).

**Not changed, for the lead:**
- The captions in `POST.md` still come from `calendar.json`. Three of them repeat what the review flagged on screen: X "Seed 12, rerun it.", TikTok and YouTube Shorts "Rerun it yourself.", and "Follow for one planning fix a day" (LinkedIn, Instagram, Facebook, TikTok, Shorts) against the new end line. Suggested: drop the "rerun" sentences, or replace them with "Same seed, same budget: the same 226 every run." (C13).

**Gates on the round 2 renders** (`4x5/out/4x5-v11.mp4`, `9x16/out/9x16-v14.mp4`, both 1080 wide, 30 fps, 23.0 s, rendered with `--blur`):
- `om check`: 0 errors, 0 warnings in both frames.
- `om sound`: -14.0 LUFS, peak -1.7 dBFS. Its only warning is "same music as recent films": the matches are this film's other frame and my scratch test copies.
- `om qa --sheet`: no ✗ in either frame. 4:5 motion per second 0.1 2.8 0.2 0.5 0.6 2.2 0.5 0.1 1.8 0.8 0.2 0.3 0.7 1.3 0.8 2.6 0.2 3.3 0.8 0.4 2.8 0.1 0; stills ≥1 s only 7.0-8.1 (one-pass reading hold), 13.43-14.8 (best-known reading hold), 21.17-22.97 (end card). 9:16 motion 0.1 2 0.1 0.3 0.4 1.6 0.3 0.1 1.2 0.5 0.2 0.2 0.5 0.9 0.6 1.2 0.1 1.6 0.5 0.3 1.8 0.1 0 (mean 0.63); stills ≥1 s 6.97-8.3, 13.43-14.8, 15.7-17.3 (gap reading hold), 21.13-22.97, none over 2 s.
- `framecheck` (no intended hard cuts, so no `--cuts`): PASS in both, "no spikes, blinks or freezes".
- 30 fps strips looked at around 0.95-1.35 (turn), 3.05-3.55 (settle), 4.75-5.2 (one pass), 8.35-8.75 (search), 9.35-9.75 (226 landing), 12.1-12.4 (audit clean), 12.9-13.3 (best known), 14.9-15.3 (gap), 17.4-17.8 (poster), 19.05-19.3 (replay landing), 20.1-20.6 (end): old and new headlines never overlap, no label before its state.
- Bounds on stills every 0.25 s (0-22.75 s): 4:5 chart content inside x 64-1016 and above y 1290; 9:16 above y 1480 and clear of x 900 between y 900 and 1500. Deliberate crossings only: the gap close-up crops bar B at the left edge (15.5-17.75 s), the 0.2 s pull-back (18.0 s), the chart's exit left (20.25 s) and the signature in the end frame's bottom-right corner.

## Round 2 review and round 3 changes

**Round 2 (fresh reviewer, 2026-11-15): RETURN.** Hook 8, readability 7, motion 8, variety 8, composition 7, accuracy 7, brand 7, sound sync 8. Full report: `review-packs/proof-r2/review-round2.md` in the lead's scratchpad. The three worst problems:
1. The 267 had no owner ("One levelling pass" reads as the planner's own tool; C03 forbids that).
2. The 226's setting line sat under the 220 headline.
3. The hook headline and the 220 beat left before they could be read.

**Round 3 changes (builder A), both frames.** Same 23.0 s; re-timed: hook 0-2.0, hit 2.0-5.0, Level 5.0-8.0, search 8.0-11.5, stop 11.5-12.0, best 12.0-15.0, gap 15.0-17.5, reprise 17.5-20.5, end 20.5-23.0 (`treatment.md`, "Round 3 build").

| Point | Change |
|---|---|
| 1. 267 owner (C03) | Headline "Solvarium's Level button, / one pass: 267 days" (second line arrives with the bar, 5.5 s). Bar label "Level (one pass)". Marker "Level, one pass 267" sits 7 px under the thin 267 line, at its start, from 8.3 s to the end. |
| 2. 220 beat (C06, C05) | Under "Best known on PSPLIB: / 220 days, posted 2020" the subtitle is "PSPLIB's best-known upper bound / not proven optimal" (12.0-14.8 s). The setting line is the subtitle only while the headline is about 226: search (from the 226 landing, 9.1 s), gap and reprise. |
| 3. Hook readability | "The critical path / says 92 days" holds alone 0-2.0 s while R1-R4 flash one after another (0.5-1.25 s) and the frame drifts. The break, the all-lane flash, the recoil and the music turn land at 2.0 s. The second line stands alone: "With 4 shared resources, / 92 days can't hold" ("92" in `--sv-crit`). The bar and "92" stay `--sv-crit` while that headline is on screen (to 4.8 s), then return to teal with the Level bar. |
| 4. 220 beat time | 3.0 s (12.0-15.0), taken from the search scene and the stop. Headline, subtitle and line arrive together at 12.0 s; nothing new until the tag "Best known 220" lands on its line at 13.2 s. The headline is sharp from about 12.3 to 14.8 s. |
| 5. "Every run" with proof (C13) | The shimmer is gone. Where the lanes were, three runs are drawn from day 0 one after another (18.25, 18.85, 19.45 s). Each flashes and gets its label as it lands: "run 1 · 226", "run 2 · 226", "run 3 · 226", on one dashed day line from the 226 bar. The end card follows at 20.5 s. |
| 6. 9:16 safe zones | 9:16 axis is 2.2 px a day, so the number column moved left: "267" now ends at x 888 and the close-up "226" at x 887. The largest x of any chart pixel in the 9:16 film, transitions included, is 889. Nothing below y 1480 but the signature. Signature: om pins it only to one of four corners at a fixed 38 px inset, and on 9:16 every corner sits under some platform UI, so it stays in om's automatic corner (bottom right, clear of the film's content). I did not move it with CSS. |
| "227 - day" | Prose lines use proportional figures: "227-day". |
| R2-R4 hatch clipped | Each lane has its own 32 px headroom above its capacity line; an overload taller than that stops flat at the headroom, the same for all four lanes, so no lane's overload hides behind the lane above. |
| Captions | Rewritten from the export: the Level button is named wherever 267 appears (LinkedIn, X, Instagram, Facebook, TikTok, Shorts). The three-run proof is in every caption. No "rerun it", no P6 or Spider number, no percentage. |
| Product capture | Still none: no app screen shows j12051_2, and a capture of another project would imply the wrong instance. |

**Also changed:**
- `--sv-crit` is now the brand token #c2410c. Round 2 used #dc2626 by mistake.
- Row labels sit 54 px above their bars (they touched the bars in 9:16). The row-size 92 sits on its bar.
- The camera never pushes past 1 (the chart fills its frame). Holds breathe out about the centre, and the whole frame (words and chart together) drifts right inside the margins. The gap shot slides the chart only.

**Gates on the round 3 renders** (`4x5/out/4x5-v12.mp4`, `9x16/out/9x16-v15.mp4`, 1080 wide, 30 fps, 23.0 s, `--blur`):
- `om check`: 0 errors, 0 warnings in both frames.
- `om sound`: -14.0 LUFS, peak -1.5 dBFS.
- `om qa --sheet`: no ✗ in either frame.
  - 4:5: motion per second 0.5 0.6 2.9 0.7 1.7 2.3 0.5 0.8 1.4 1 1 2.2 1.3 1.2 1.1 3.2 0.5 3.4 0.9 1.1 2.8 0.1 0. The only still is the end card (21.17-22.97 s).
  - 9:16: motion per second 0.3 0.4 1.9 0.5 1.1 1.4 0.2 0.5 0.8 0.7 0.7 1.4 0.8 0.5 0.7 1.5 0.2 1.6 0.5 0.7 1.7 0.1 0 (mean 0.79). Stills (· only): 6.73-7.8, 12.43-13.43, 13.77-14.8, 15.7-17.3 and 21.13-22.97 s, none over 2 s.
- `framecheck` (no --cuts): PASS in both, "690 frames at 30 fps / no spikes, blinks or freezes".
- 30 fps strips: 1.9-2.3, 4.75-5.15, 7.85-8.25, 8.85-9.25, 10.95-11.15, 11.95-12.35, 13.1-13.3, 14.9-15.3, 17.4-17.8, 18.6-18.8, 19.8-20.0 and 20.1-20.6 s (4:5); 1.95-2.25, 8.9-9.2 and 19.3-19.55 s (9:16).
  - Old and new headlines never overlap.
  - "226" and its headline line arrive with the bar, the setting line after the landing, "audit clean" after the playhead's last day, and each run label as its bar lands.
- Bounds on stills every 0.25 s (0-22.75 s), both frames.
  - Text inside the 64/72 px margins at every hold.
  - 4:5 chart above y 1290.
  - 9:16 above y 1480, and nothing right of x 900 between y 900 and 1500.
  - The only crossings are deliberate: the gap close-up crops the bar at the left edge (15.5-17.75 s), the 0.2 s pull-back at 18.0 s, and the signature on the end frame.

## Round 3 review and final changes (cap reached; ships with the scores stated)

**Round 3 (fresh reviewer, 2026-11-15): RETURN at the cap.** Composition 6, sound sync 6, hook 7, readability 7, motion 7, brand 7, variety 8, accuracy 9 (every number checks out). Full report: `review-packs/proof-r3/review-round3.md` in the lead's scratchpad. There are no more reviews: the film ships with these scores stated, after the lead's objective fixes below. Not changed, on the lead's instruction:
- The review's "headline words under the rail" point (its brief gave x > 900 without the y 900-1500 band; the 9:16 headlines sit above that band, and the band rule is kept).
- The taste points (an earlier conflict in the hook, a product capture).

| Fix | Change |
|---|---|
| 1. The 92 on the axis rule | The hook 92's digits now start below the axis ticks in both frames: 19 px in 4:5 and 18 px in 9:16, measured on frame 0. It no longer covers the 9:16 axis rule or the 150 tick. |
| 2. Camera lurch at 11.53 s | Every return to rest now eases in and out (`power2.inOut`), and the drifts end on `sine.inOut`. Per-frame difference at 11.40-11.73 s in 4:5 goes 0.12 to 0.52 smoothly (was a 7.25 jump at 11.533 s). The sideways drift now moves the chart only: the header mark, wordmark, headline and the line under it stay fixed. In 9:16 the 220 beat and the reprise breathe toward the rail line (scale 0.95 about x 900) instead of drifting into it. |
| 3. The +6 close-up | The close-up is now a zoom of the day axis, not of the picture. About 40 days fill the frame: 4:5 days 203-243 at 23.4 px a day, 9:16 days 206-245 at 23 px a day. The six hatched days are about 140 px wide. "Solvarium's search", the 190 px "226" (170 px in 9:16), "+6 d" and "Best known 220" keep readable sizes. The group sits in the middle of the chart area on a 96 px bar. The 267 line is gone before the axis starts to stretch. |
| 4. Sound | A hit on every landing frame, measured on the final `sound.wav` over the median of the 0.15-0.6 s before it: 267 at 5.45 s (+4.1 dB); 226 at 8.62 s (+4.9 dB; the search bar now lands in 1.0 s, with its digits); the 220 line at 13.5 s (+6.2 dB; it now drops with its tag); runs at 18.70, 19.30 and 19.90 s (+6.9, +5.1, +7.7 dB). The pulse, piano and strings carry on softly under the 220 beat: 13.0-14.9 s now reads -16.8 to -20.7 dB RMS (was -23 to -31). `om sound`: -14.0 LUFS, peak -1.5 dBFS. |
| 5. Readability | The qualifier lines are now 44 px: the line under the headline (C01 subtitle, setting line, the 220's facts), "Best known 220", "run 1 · 226" to "run 3 · 226" and the legend. Their grey is the brand's `--sv-muted-dark` #9aabc4, 7.65:1 on the navy #0f172a (it already was; the brand token is the lightest muted grey). |

**Gates on the final renders** (`4x5/out/4x5-v15.mp4` 7,587,012 bytes, `9x16/out/9x16-v17.mp4` 7,578,476 bytes; 1080 wide, 30 fps, 23.0 s, `--blur`):
- `om check`: 0 errors, 0 warnings in both frames.
- `om qa --sheet`: no ✗ in either frame.
  - 4:5: motion per second 0.4 0.4 2.7 0.3 1.1 2.3 0.5 0.9 1.9 0.4 0.9 1.1 1.7 0.6 0.9 2.2 0.2 2.2 0.7 0.9 2.7 0.1 0; only the end card is still.
  - 9:16: 0.2 0.3 1.8 0.2 0.7 1.5 0.2 0.5 1.1 0.2 0.6 0.7 1.1 0.3 0.6 1.5 0.1 1.6 0.4 0.4 1.6 0.1 0 (mean 0.68, opening peak 1.8). Stills (·) 6.73-7.8, 12.43-13.47, 15.67-17.3 and 21.13-22.97 s, none over 2 s.
- `framecheck` (no --cuts), both: "690 frames at 30 fps / no spikes, blinks or freezes / PASS framecheck".
- 30 fps strips at 11.40-11.67 s and 14.95-15.95 s in both frames: no jump at 11.5 s; the axis stretches into the close-up with no overlapping layouts.
- Bounds on stills every 0.25 s, both frames:
  - Text stays inside the margins.
  - 4:5 chart stays above y 1290.
  - 9:16 chart content stays at x ≤ 893 and above y 1480.
  - Only deliberate crossings remain: the close-up's bar runs off the left edge, the 0.2 s returns from it, and the signature on the end frame.
- An interrupted render left an empty `4x5/out/4x5-v13.mp4`; it was deleted.
