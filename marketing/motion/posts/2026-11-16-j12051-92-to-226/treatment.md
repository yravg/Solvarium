# Treatment: 92 to 226 on j12051_2 (Monday proof film, hero of the week)

**One thing it leaves behind:** a critical path with no resource limits is a promise; the levelled finish is the date, and an honest benchmark shows how far it is from the best known answer.

**Frames:** 4:5 (1080 x 1350) for LinkedIn, X, Instagram feed, Facebook; 9:16 (1080 x 1920) for Reels, Stories, TikTok, Shorts. Same timeline, two layouts (one `L` layout object chosen by frame height; the 9:16 keeps essentials in x 56-940, y 250-1480). Length 23.0 s (calendar: 22; one extra second so every line can be read twice, see "Words").

## Material (the product is the star)

The film is the engine's own output on the public instance, not an illustration:

- `data/make-data.mjs` runs the repo engine and writes `assets/data.js`: `solveCPM` (92 d), `airl` with the LST order (267 d), `runBenchSearch` warm-started from `app/public/best-order-227.json`, seed 12, 21,000 evaluations (226 d, audit clean). It throws if any number moves.
- The four resource lanes are the real per-day usage of R1 to R4 (capacity 14, 15, 15, 15) in each of the three schedules. The critical-path schedule needs up to 49 / 55 / 57 / 57 units a day against those capacities: the white hatched overload in the hook is that real overload, day by day. Both levelled profiles sit at or under the line.
- The bar chart keeps the product's own levelling-chart vocabulary (CPM bound teal, first pass indigo-soft, solver result indigo: the token comments in `brand/brand.css`).
- No app capture: the subject is a number on a public file, and no screen shows j12051_2 (the landing captures are C51, not allowed). `captures.txt` is not needed.

## Direction

- **Language:** data-story (bars from zero, one label per landing, source line on screen) with mechanism inside it: the same lane objects transform from the CPM pile to the levelled profile (colour carries identity: teal = critical path, indigo-soft = one pass, indigo = Solvarium's search). Chart-morph with x-stretch: the pile is spread over the longer finish while the heights fall under the capacity line.
- **Personality:** precise, energetic in cut, premium, technical, new. Linear-changelog precision with a keynote stop.
- **Route:** continuous (one chart world, one camera), broken by a burst of four lane hits at 2.5-3.25 s and the 267 slam at 5.0 s. Departure from the storyboard, on purpose: the 267 bar and the 226 bar are ONE row (the search pulls the levelled bar back and leaves the one-pass length as a ghost), so the poster has two rows that read at once instead of three; every value the storyboard lists stays on screen.
- **Ground:** `--sv-ink`, white type, `--sv-muted-dark` for small lines. No gradients, no glow. `--sv-crit` not used (nothing here is the critical path drawn in a Gantt).
- **Music:** pulse minimalism (Reich): marimba eighths in two interlocking voices, piano and a held string chord, pizzicato bass, 120 BPM in 4/4, A minor to C major at the hero. No drums: the hits come from `OM.sfx`. Reason: a search that iterates is a pulse; the tracker films of the week use techno (Saturday), so the week does not sound alike.

## Rhythm sheet (120 BPM, beat = 0.5 s)

Round 1 plan, kept for the record. The round 2 build (after the fresh review) is the last section of this file and replaces the rhythm sheet, beat map and words below.

```
stretch     time        beats   energy  events/bar  moves                                                     music
hook        0.0-2.5     1-5     5       3           poster 92 on frame 0; lanes drop on beat 3 (1.5 s)        marimba motif alone, piano enters 1.5
hit/burst   2.5-5.0     5-10    8       6           R1-R4 overload flash on eighths, bar end cracks, push 1.3x  strings + pizz, hit on each lane
burst       5.0-8.5     10-17   9       4           267 slams 0->267 in 0.8 s, lanes spread under the line     full pulse, impact on 5.0
hero        8.5-12.5    17-25   7       3           bar pulled back to 226, digits wipe once, setting line     lift to C major, hit at landing
stop        12.5-13.0   25-26   1       0           nothing moves                                              band out, reverse swell
best known  13.0-15.0   26-30   6       2           220 line drops, label                                      motif back, thin
gap         15.0-17.5   30-35   6       2           push 2.4x into 220-226, "+6 d" bracket                       pulse returns
poster      17.5-20.5   35-41   4       1           pull back to the whole chart, "Rerun it" line              held chord
landing     20.5-23.0   41-46   3       1           chart exits left, mark + lockup + follow line              motif as the sonic logo, ring
```

Hook within 3 s: frame 0 already shows the 92 bar and the line; lanes land at 1.5 s, the hit at 2.5 s. Burst before 5 s: four lane hits and the crack between 2.5 and 3.25 s. Stop: 12.5-13.0. Peak: the 226 landing at about 9.6 s. Landing on the brand: 20.5 s.

## Beat map

| beat | time | what happens | move | sound |
|---|---|---|---|---|
| 1 | 0.00 | poster: headline, source line, 92 bar, huge "92", empty axis | (still, drift 1 %) | motif |
| 3 | 1.50 | four lanes drop in under the bar (CPM usage, under-cap part teal) | y 40 -> 0, power4.out 0.4 s | thud |
| 5 | 2.50 | headline -> "With 4 shared / resources, it can't"; R1 overload flashes white, hatch | flash 0.12 s, hatch stays | hit |
| 5.5-6.5 | 2.75-3.25 | R2, R3, R4 flash in turn; bar end cracks (zig-zag draws, shard drops) | camera pushes 1.3x to the bar end over 1.5 s | hit x3, glitch on the crack |
| 10 | 5.00 | headline -> "One levelling pass: / 267 days"; bar B grows 0 -> 267 in 0.8 s; lanes stretch to 267 and fall under the line; camera back to 1x; 92 shrinks to row size | power4.out | impact, whoosh |
| 11.2 | 5.60 | "267" rises in its mask at the bar end | mask wipe | pop |
| 17 | 8.50 | headline -> "Solvarium's search: / 226 days"; bar B pulled back to 226 over 1.6 s, turns indigo, leaves the 267 ghost; lanes compress to 226 | expo.out (long decelerating) | riser into the landing |
| 19.2 | 9.60 | digits wipe 267 -> 226 once, at the landing | mask wipe | hit + chime |
| 19.6 | 9.80 | setting line fades in under the headline | fade + rise | - |
| 25 | 12.50 | stop: nothing moves | - | band out, reverse swell into 13.0 |
| 26 | 13.00 | 220 dashed line drops through both rows, label "Best known 220"; headline "Best known: 220 days" | draw-on 0.3 s | thud |
| 30 | 15.00 | camera pushes 2.4x into 220-226; bracket "+6 d" draws; headline "+6 days. / We show that too" | expo.inOut 0.9 s | draw, pop |
| 35 | 17.50 | pull back to the whole chart (the poster); headline "Rerun it: PSPLIB / j12051_2 · seed 12" | expo.inOut 0.9 s | whoosh |
| 41 | 20.50 | chart slides out left; mark tile scales in whole; "Solvarium", tagline, follow line | power2.in out 0.35 s; mark spring | chime |
| 46 | 23.00 | end (signature in a free corner over the last 1.2 s) | - | ring |

## Words (on screen, with times; 0.3 s a word + 0.5 s)

| time | headline (Inter 800, 76 px, 2 lines) | small line (Inter 500, >= 32 px) | need | has |
|---|---|---|---|---|
| 0.0-2.5 | The critical path / says 92 days | PSPLIB j12051_2 · 120 activities · 4 resources | 2.3 s | 2.5 s (small line stays to 8.5) |
| 2.5-5.0 | With 4 shared / resources, it can't | (same) | 2.3 s | 2.5 s |
| 5.0-8.5 | One levelling pass: / 267 days | (same) | 2.0 s | 3.5 s |
| 8.5-13.0 | Solvarium’s search: / 226 days | warm start from the stored 227 d order / seed 12 · 21,000 evaluations (from 9.5 to 20.5) | 1.7 s + 4.4 s | 4.5 s + 11 s |
| 13.0-15.0 | Best known: / 220 days | (PSPLIB, 2020) beside the line label | 1.7 s | 2.0 s |
| 15.0-17.5 | +6 days. / We show that too | | 2.3 s | 2.5 s |
| 17.5-20.5 | Rerun it: PSPLIB / j12051_2 · seed 12 | | 2.6 s | 3.0 s |
| 20.5-23.0 | Solvarium / Scheduling & Planning Intelligence / Follow for one planning fix a day | | 2.6 s | 2.5 s + the held lockup |

Chart labels (Inter 600, 32 px): "Critical path" (row A), "One levelling pass" then "Solvarium's search" (row B), ghost tag "one pass 267", line tag "Best known 220 (PSPLIB, 2020)", axis "0 50 100 150 200 250 days", lane tags "R1 14" ... "R4 15", "capacity".

Word changes against the storyboard: "Best known (PSPLIB, 2020): 220 days" is set as the headline "Best known: 220 days" with "(PSPLIB, 2020)" on the 220 line's tag, because the full line is 35 characters and breaks badly at 76 px. Same words, split in two places.

## Claims on screen

92 (C02), 267 (C03), 226 + setting line (C05), 227 inside the setting line (C04/C05), 220 and 2020 (C06), +6 days (C06: 226 is 6 days above 220), 120 activities and 4 resources (C01), seed 12 (C05). No PlanLab figure, no P6 or Spider number, no percentage.

## Four stills

- **hook** 0.0 s: the 92 bar, huge "92", the line and the source line; the lanes not yet in (they arrive at 1.5).
- **hero** 9.8 s: the indigo 226 bar with its digits, the 267 ghost, lanes levelled, the setting line.
- **densest** 3.4 s: four overloaded lanes in white hatch, the cracked bar end, pushed in.
- **end** 22.0 s: mark, lockup, tagline, follow line; one corner free for the signature.

## Continuity chain

92 bar (frame 0) -> the lanes drop under it (same x axis) -> overload marks on the same lanes -> the camera pull-back carries into the 267 bar growing on the same axis; the lanes stretch with it -> the same bar is pulled back to 226 (one object, ghost left behind) -> the 220 line drops through the same rows -> push into the gap -> pull back to the same chart -> the chart slides out left as the mark scales in (the mark's three cascading bars answer the chart's bars).

## As built (changes against the plan above)

- The hook push snaps out of frame 0 (expo) and keeps drifting; the hit push is 0.6 s (expo) instead of 1.5 s; every hold drifts (2-6 %) about an anchor that keeps the whole chart inside the frame. Reason: `om qa` flagged a flat opening and dead holds on v1 (still 0-1.5 s, 5.8-8.3 s, 10-12.8 s).
- The 267 digits leave as the pull-back starts and 226 rises as the bar lands, so "Solvarium's search" never sits beside 267.
- The 220 tag, the six-day mark and "one pass 267" share one band under row B; the gap shot is a 1.75x push (1.6x in 9:16) that frames the tag, the hatched six days and the 226 digits together; what is out of that shot fades.
- 9:16 has its own, more compact layout and its own camera track. Holds are slow vertical pans (up to 70 px) instead of zoom drifts, and the hit push is 1.22x drifting to 1.29x, anchored so the 92 and the four lanes stay inside y 590-1478. Every word and the lanes stay above y 1480 (the Reels/TikTok caption zone) and left of x 940 at every pose; measured on 18 stills from 0 to 20.4 s (2026-11-15, after the coordinator's note). The lane labels and the lanes title clear before the push, not during it.
- The crack at 3.5 s lands with a short shake (6 px in 4:5, 9 px in 9:16, 0.3 s, a pure function of time).
- Setting line corrected to "seed 12 · 21,000 evaluations" (claim C05 as corrected 2026-11-15); it now enters at 9.5 s so the hero still at 9.8 s carries it.

## Director's notes (gate 6), after watching v3 (4:5) at speed and on the contact sheet

1. **10.4-15 s is a slide**: one layout held five seconds with only a drift. Fixed: an audit playhead walks the levelled lanes day by day (10.3-12.2 s) and lands "audit clean" (claim C05: the 226 order passes the audit), with a count tick and a ding; the 220 line then drops on the next beat.
2. **The opening second barely moves** (0.2 in `om qa`). Fixed: the hook push now snaps out of frame 0 on an expo ease; frame 0 itself is unchanged (the poster).
3. **The six-day bracket reads as a glitch**: a 15 px glyph under the bar. Fixed: no bracket; the six days are hatched on the bar (the same hatch as the overload: one mark for "more than") and the "+6 d" label points at them with a leader.

Left as is, on purpose: the end card is a still lockup for 2.5 s (a landing, `om qa` lists it as an end-card hold).

## Round 2 build (after fresh review round 1, 2026-11-15)

Same 23.0 s, same 120 BPM grid, same eight scenes. What changed is the opening, the camera, the words and the holds.

```
stretch     time        what happens                                                                 camera
hook        0.0-1.0     poster: lockup, "The critical path / says 92 days", C01 subtitle, axis,        1.000 -> 1.012 (snaps out of frame 0)
                        92 bar + "92", the CPM resource profile with its hatched overload, legend
hit         1.0-5.0     1.0 the hook whips out left and "With 4 shared / resources, it can't" in from the
                        right (readable about 1.2 s); the 92 bar breaks: crit red,  push to 1.045 (4:5) / 1.035 (9:16) about the
                        a 0.09 s recoil about the chart centre and a jolt to the right                   left margin; recoil to 0.85 and back; jolt
                        1.25-2.0 R1..R4 flash white on the eighths, each lane tag lights with it         drift right (12 / 8 px)
                        2.75 the dotted capacity lines light up left to right, "dotted line = capacity"  settles to 1.0 by 4.2
                        turns white; 3.1-3.5 the bar goes back to the clean teal rectangle
onepass     5.0-8.5     "One levelling pass:" whips in; bar B grows to 267; "267 days" whips in at 5.5   back to 1.0, then 6.4-7.2 eases out to 0.955
                        with the digits; 6.4 the capacity lines light along the levelled lanes           about the centre (the long schedule)
search      8.5-12.5    "Solvarium's search:"; bar pulled back to 226; "226 days" whips in at 9.45 with  back to 1.0, then breathes out to 0.975
                        the digits; setting line at 9.5; audit playhead 10.3-12.2 with the capacity
                        lines lit behind it; "audit clean" at 12.22, after the last day
best        13.0-15.0   "Best known on PSPLIB: / 220 days, posted 2020"; 220 line drops; tag             punch back to 1.0 (0.5 s), breathe out
                        "Best known 220 / not proven optimal" right-aligned to the line
gap         15.0-17.5   "+6 days. / We show that too"; push into 220-226 (1.4x / 1.36x), hatch, "+6 d"   expo.inOut 0.9 s, drift x1.05
poster      17.5-20.5   "Same seed, same budget: / 226 days, every run."; at 18.65 and 19.5 the 226     back to the whole chart, breathe out
                        bar is drawn again from day 0 and lands on the same day (tick, the 226 pulses)
end         20.5-23.0   chart exits left; mark, "Solvarium", tagline, "Follow: one benchmark, tip or     -
                        fix a day" (9:16: broken after the comma, left of the rail)
```

- Headlines whip in from the right and out to the left inside their band above the chart (the old vertical masks are gone); old and new never overlap (checked on the 30 fps strip at 0.93-1.27 s). The replay pulse on "226" and the over-capacity tag pulse rise over 2-3 frames, not in one, so the blurred export does not double them; the red-to-teal settle takes 0.4 s, so no muddy mid-tone sits on screen. A number in a headline arrives with its bar, never before it: the second lines of the 267 and 226 headlines wait for the bars.
- The hook number box now hugs the digits (line-height 0.76), so it no longer covers the axis labels in `om check`.
- Pushes never pass L.sMax about L.anc: 4:5 keeps the axis inside y 380 and R4 and the legend above y 1290 (measured 1286 at the deepest push); 9:16 keeps everything above y 1480 and left of x 900 between y 900 and 1500. Holds breathe out about the centre, which never crosses a margin. Bounds measured on stills every 0.25 s (0-22.75 s) in both frames; the only crossings are the deliberate ones: the gap close-up crops bar B at the left edge (15.5-17.75 s), the chart exits left at 20.25 s, the 0.2 s pull-back from the gap shot (18.0 s), and the signature in the end frame's bottom-right corner.
- Score: the hook is 4 eighths (marimba alone) and the hit 16 eighths, so the music turns at 1.0 s with the picture.

### Director's notes (gate 6), round 2, after the stills at every beat and the first no-blur renders

1. **The opening still had no burst** (`om qa`: strongest second of the first 5 s 0.5 in 4:5, 0.4 in 9:16; 9:16 still 2.6-4.8 s and the whole film at 0.48). The 1.3x push the review removed had been the only big move. Fixed without cutting anything: the break now lands with "it can't" at 1.0 s as a recoil (zooming out never cuts) and a jolt, the lanes flash whole on the eighths, and the headlines whip sideways. The hook now holds to the turn and leaves with the break, so the whole turn lands in one second. 9:16 also got a deeper recoil (0.8) and breath (0.96) for margin. Final renders (with blur): strongest opening second 2.8 (4:5 v11) and 2.0 (9:16 v14); 9:16 film mean 0.63; no ✗ in either.
2. **Two headlines stated numbers before their bars reached them** ("267 days" at 4.94 s with the bar at 0; "226 days" at 8.44 s with the bar at 267). Fixed: the second lines wait for the bars (5.5 s and 9.45 s), and "audit clean" moved from 12.15 to 12.22 s, after the playhead's last day.
3. **Three things crossed a safe line**: the scene-3 push carried "267" to x 1040 in 4:5; the 9:16 gap close-up put the bottom of "226" right of x 900 below y 900; the 9:16 follow line ran to x 929. Fixed: scene 3 eases out instead of in, the 9:16 gap shot is framed 100 px higher and 17 px further left (4:5: 14 px left), and the 9:16 follow line breaks after its comma.


## Round 3 build (after fresh review round 2, 2026-11-15; the last round)

Same 23.0 s and 120 BPM grid; the scenes are re-timed so the hook and the 220 beat can be read.

```
stretch     time        what happens
hook        0.0-2.0     poster: lockup, "The critical path / says 92 days", C01 subtitle, the 92 bar, the CPM resource
                        profile with its hatched overload; R1..R4 flash one after another (0.5-1.25 s) under the hook
hit         2.0-5.0     "With 4 shared resources, / 92 days can't hold" (92 in --sv-crit); the bar and "92" turn --sv-crit
                        and stay so until the headline leaves (4.8 s); recoil + jolt; all four lanes flash; 2.75 the
                        dotted capacity lines light up, "dotted line = capacity" turns white
level       5.0-8.0     "Solvarium's Level button," then "one pass: 267 days" with the bar (5.5 s); bar label
                        "Level (one pass)"; 6.2 the capacity lines light along the levelled lanes
search      8.0-11.5    "Solvarium's search:" then "226 days" with the digits (8.95 s); the setting line lands with the
                        226 (9.1 s); the thin 267 line is left behind with "Level, one pass 267" directly under it;
                        audit playhead 9.5-11.0, "audit clean" at 11.05
stop        11.5-12.0   nothing new
best        12.0-15.0   "Best known on PSPLIB: / 220 days, posted 2020"; the subtitle becomes the 220's own facts,
                        "PSPLIB's best-known upper bound / not proven optimal"; the 220 line drops; nothing new until the
                        tag "Best known 220" lands on its line at 13.2 s
gap         15.0-17.5   "+6 days. / We show that too"; push into 220-226; hatch and "+6 d"; the setting line is back
reprise     17.5-20.5   "Same seed, same budget: / 226 days, every run."; where the lanes were, run 1, run 2 and run 3
                        are drawn from day 0 one after another (18.25, 18.85, 19.45 s) and each lands on 226
                        ("run 1 · 226" ...) on the same dashed day line
end         20.5-23.0   mark, "Solvarium", tagline, "Follow: one benchmark, tip or fix a day"
```

- **Owner of 267 (C03):** the headline, the bar label and the marker all name Solvarium's Level button. The marker sits 7 px under the thin 267 line, at its start.
- **The setting line belongs to 226 (C05):** it is the subtitle while the headline is about 226 (search, gap, reprise). In the 220 beat the subtitle is the 220's own facts (C06).
- **Band under row B:** the Level marker is on the left. Right of the 220 line, "+6 d" is on row 1 and "Best known 220" on row 2, so the two sides never read as one label.
- **Lanes:**
  - Each lane has its own 32 px headroom above its capacity line, and an overload taller than that stops flat at the headroom, the same for all four lanes (the round 2 R2-R4 hatch was hidden by the lane above).
  - The lanes leave at the gap shot and do not come back; the three runs take their place.
- **9:16 numbers:**
  - k = 2.2 px a day (was 2.5), so every number stays at x ≤ 900: "267" at 888.
  - The close-up "226" is framed further left (camGap cx 495).
- **Camera:**
  - The chart fills its frame, so there is no push past 1.
  - The holds breathe out about the centre.
  - The whole frame (words and chart together, `#cam`) drifts right in the holds: up to 56 px, 44 px in the 9:16 reprise, 26-44 px in the 220 beat. This keeps the text margins and the 9:16 rail.
  - The gap shot slides the chart only, by 40 px.
- **Type:**
  - Proportional figures in prose lines ("227-day", no longer "227 - day").
  - `--sv-crit` is the brand token #c2410c (round 2 used #dc2626 by mistake).
- **Signature:** om pins it only to one of four corners at a fixed 38 px inset (`data-om-signature`). On 9:16 every corner sits under some platform UI: status bar and header at the top, captions bottom left, audio badge bottom right. It is left in om's automatic corner (bottom right, clear of the film's own content). It is not moved with CSS.
- **No product capture:** no app screen shows j12051_2, and a capture of another project would imply the wrong instance.

### Director's notes (gate 6), round 3

1. **The new layout lost the opening burst and the 9:16 average.** The chart now fills its frame, so the camera cannot push. Measured without blur: 9:16 film mean 0.67, a 2.4 s still in the 220 beat.
   - Fixed with motion that cuts nothing: a whole-frame lateral drift in the holds, the chart-only slide in the gap shot, a flash as each run lands, and the break's all-lane flash.
   - 9:16 without blur is now 0.88 mean, 2.3 in the break second.
2. **Labels sat on their bars in 9:16** ("Critical path", "Level (one pass)" touching the bar tops), and the shrunk 92 crowded the row-B label.
   - Labels now sit 54 px above their bars.
   - The row-size 92 sits on its bar, like 267 and 226.
3. **Two places crossed the 9:16 rail:**
   - The best-known tag reached x 903 in the 220 beat, and the reprise reached x 912.
   - Fixed: per-frame drift limits (9:16 26 px in the 220 beat, 44 px in the reprise).
   - The first whole-frame drift also pulled the headline past the left margin in the gap shot; the gap slide now moves the chart only.

## Final changes after round 3 (cap reached; objective fixes only)

- **Hook 92:** its digits start 18-19 px under the axis ticks in both frames (measured on frame 0); it no longer sits on the 9:16 axis rule or the 150 tick.
- **Camera:**
  - The sideways drift moves the chart only; the header mark, wordmark, headline and the line under it stay fixed.
  - Every return to rest eases in and out (`power2.inOut`), and the drifts end on `sine.inOut`, so no frame jumps (the 12 px lurch at 11.53 s is gone).
  - In 9:16 the 220 beat and the reprise breathe toward the rail line (scale 0.95 about x 900) instead of drifting into it.
- **The +6 close-up (15.0-17.5 s)** is a zoom of the day axis, not of the picture.
  - About 40 days fill the frame: 4:5 days 203-243 at 23.4 px a day, 9:16 days 206-245 at 23 px a day. The six days are about 140 px wide.
  - The words keep their size. The bar grows to 96 px and the group sits in the middle of the chart area.
  - "Solvarium's search" stays above the bar, "226" grows to 190 px (170 px in 9:16), and "+6 d" and "Best known 220" sit under it.
  - The 267 line is gone before the axis starts to stretch.
- **Sound:** a hit on every landing frame, 4-8 dB above the bed:
  - 267 at 5.45 s;
  - 226 at 8.62 s (the search bar now lands in 1.0 s, with its digits);
  - the 220 line at 13.5 s (it now drops with its tag);
  - the runs at 18.70, 19.30 and 19.90 s.
  The marimba pulse, piano and strings carry on softly under the 220 beat, so 12.0-15.0 s is no longer near-silent.
- **Qualifier lines** are 44 px:
  - the line under the headline (subtitle, setting line, 220 facts);
  - "Best known 220";
  - "run N · 226";
  - the legend.
  Their grey is the brand's `--sv-muted-dark` #9aabc4, about 7.5:1 on the navy.
