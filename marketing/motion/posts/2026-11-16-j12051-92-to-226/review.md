# Review: 2026-11-16-j12051-92-to-226

## Round 1 review and round 2 changes

**Round 1 (fresh reviewer, 2026-11-15): RETURN.** Hook 6, readability 7, motion 7, variety 7, composition 6, accuracy 8, brand 6, sound sync 8. Full report: `review-packs/proof/review-round1.md` in the lead's scratchpad. The three worst problems:
1. A planner who has never heard of PSPLIB cannot follow it, and the hook arrives late (no conflict on frame 0, "best known" unexplained, "the stored 227 d order" is jargon, "Rerun it" asks for something a viewer cannot do).
2. A slanted chip on the critical-path bar from 3.4 s to 20.25 s.
3. The 4:5 push-in (1.3x) cut R4 and hid the legend in the one scene about capacity.

**Round 2 changes (builder A), both frames:**

| Review point | Change |
|---|---|
| 1. Planner without PSPLIB | Frame 0 shows the CPM resource profile of R1-R4 with its hatched overload, "over capacity", the lane tags and the legend, in both frames. "With 4 shared / resources, it can't" whips in at 0.94 s and is in place by 1.2 s. Subtitle (C01): "PSPLIB j12051_2 · a public benchmark schedule" / "120 activities · 4 shared resources", 40 px, from frame 0 to 8.3 s. At 13.0 s the tag reads "Best known 220" / "not proven optimal" (C06), the headline "Best known on PSPLIB: / 220 days, posted 2020". At 17.5 s: "Same seed, same budget: / 226 days, every run." (C13), with C05's setting line kept under it. "The stored 227 d order" is said in plain words: "warm start from a saved 227-day schedule" / "seed 12 · 21,000 evaluations". |
| 2. The 92 bar | The chip is gone: bar A is a clean rectangle that ends exactly at X(92) on every frame. The break is one event: at 1.0 s the bar and "92" turn `--sv-crit` red, the chart recoils (0.09 s pull-back about its centre) and jolts right; they are clean teal again by 3.5 s. |
| 3. 4:5 push-in | Pushes stop at 1.045 (4:5) and 1.035 (9:16) about an anchor that keeps the axis inside the frame and R4 and the legend above y 1290 (4:5; deepest push measured at y 1286) or above y 1480 (9:16). "dotted line = capacity" and "over capacity" stay on screen for the whole scene. Holds breathe out about the centre instead of pushing in. |
| 4. Readability | Setting line, subtitle, axis, legend, lane tags, "Best known 220 / not proven optimal", "one pass 267" and "audit clean" are all 40 px; "+6 d" 48 px; headlines 76 px. "PSPLIB, 2020" is now in the headline ("220 days, posted 2020"). Lane tags "R1 14", "R2 15" ... (capacities as registered in C01). |
| 5. Brand | The real mark and "Solvarium" sit in the header from frame 0 to 20.2 s; the end card has the mark, wordmark, tagline and follow line. No capture: none in `materials/` shows j12051_2, and a Level-result capture would show another project, so it could imply the wrong instance. |
| 6. 9:16 | Lanes 58 px high on an 80 px pitch with a 2.5 px/day axis; everything that matters stays above y 1480 and, between y 900 and 1500, left of x 900 (checked on stills every 0.25 s). End line "Follow: one benchmark, tip or fix a day" (the review's wording, a variant of C48's "follow for one planning fix a day"); in 9:16 it breaks after the comma so it stays left of the rail. |
| 7. Separation | "Best known 220 / not proven optimal" sits right-aligned to the 220 line in the band under the bars; "audit clean" sits in the legend row under the lanes, about 350 px lower (4:5). |

**Also changed (cause before effect, holds):**
- A number in a headline arrives with its bar: "267 days" enters at 5.5 s (the bar reaches 267 at about 5.5 s, its digits at 5.55 s); "226 days" enters at 9.45 s with the 226 digits (9.42 s). "audit clean" lands at 12.22 s, after the playhead's last day (12.2 s).
- Holds now carry an event, not only a drift: the dotted capacity lines light up under the overload (2.75 s), under the levelled one-pass lanes (6.4 s) and behind the audit playhead (10.3-12.2 s); in the last scene the 226 bar is drawn again from day 0 twice (18.65 and 19.5 s) and lands on the same day, with a tick and a pulse on "226".
- Headlines whip in from the right and out to the left inside their own band.
- Score: the music turns at 1.0 s with the picture (hook 4 eighths, hit 16 eighths).

**Not changed, for the lead:**
- The captions in `POST.md` still come from `calendar.json`. Three of them repeat what the review flagged on screen: X "Seed 12, rerun it.", TikTok and YouTube Shorts "Rerun it yourself.", and "Follow for one planning fix a day" (LinkedIn, Instagram, Facebook, TikTok, Shorts) against the new end line. Suggested: drop the "rerun" sentences, or replace them with "Same seed, same budget: the same 226 every run." (C13).

**Gates on the round 2 renders:** see below.
