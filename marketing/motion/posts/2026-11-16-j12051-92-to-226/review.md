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
