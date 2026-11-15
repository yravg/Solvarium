# Treatment · 2026-11-18 · DCMA #3: name the wait

**One idea:** a lag is a wait with no name; turn the FS +2 after plastering into a 2-day "Plaster drying" activity and DCMA #3 passes, finish unchanged.
**Audience:** planners and project-controls leads, phone, muted first. **Frames:** 1080x1920 (Reels, Stories, TikTok, Shorts) and 1080x1350 (feed), one timeline, two layouts (`PV`).
**Claims on screen:** C15, C16 (#3 limit 5 %), C17 (n / N (%)), C22 (Riverside Depot, 93 wd), C23 (3 / 41 (7.3%), the three lags), C24 (Plaster drying, 2 / 42 (4.8%), finish 93 wd), C34 (Cleanse rule: caption only), C64 (numbers inside the real captures). "Sample project" on screen for the whole film: one header row ("DCMA #3 Lags · Sample project", with a small Solvarium lockup at its right end) stays fixed from frame 0 to 18.3 s, over every count and every Gantt shot.

## Material (all real, Riverside Depot inside the app, captured by `tools/capture.mjs riverside-dcma3`)
- `riverside-dcma3-row-before-4x.png` / `-row-after-4x.png`: the Validation row "#3 Lags": Fail 3 / 41 (7.3%) → Pass 2 / 42 (4.8%). Shown as a tightened crop: Result + Check, and Count. The Activities column (A6, A25, A27) is no longer shown (round 2: those ids are not in claims.md; the Gantt shows the links).
- `riverside-gantt-excavation-4x.png` (A4 → A6, SS +3), `riverside-gantt-lags-before-4x.png` (A23 → A25 SS +3, A24 → A27 FS +2), `riverside-gantt-lags-after-4x.png` (A31 Plaster drying in place). Only the chart part is shown (bars with their own name labels; dates, durations and ids stay off frame). Bar boxes from `riverside-gantt-bars.json` place the code overlays exactly. Every camera view is cut so each bar label in view is whole (measured on the plates: "MEP second fix" ends at x 849.5 css, "Drainage trenching" at 731.8).
- `riverside-kpi-dur-93-4x.png`: the status-bar chip DUR 93 wd after the edit (shown at 84 px tall: its text is about 40 px).
- `brand/logo/solvarium-mark.svg`: the header lockup and the end card.
- The edit itself was typed to Skedy in the app (recording `materials/riverside-dcma3.mp4`); the film does not show how it was made: the tip is the planner's edit (C24).
- Code adds: the big counter, the gauge, the teal lag brackets and chips, the row slide that opens the new row, the ring on the real bar, the camera, words and sound.

## Language and route
`mechanism` (3Blue1Brown): the same objects transform; the lag keeps teal from first glow to the bar it becomes and the ring on the real bar. Dark film (`--sv-ink`), the app's light Gantt as cards in it. Route: hybrid, hard cuts at 11.5 and 14.5 (each placed half a frame after its beat so motion blur never mixes two scenes). 120 BPM, `OM.music({ product: 'data' })`, drop on the fix.

Personality: precise, calm, technical, established → hard ease-out on moves, no springs except the chip pops.

## Rhythm sheet (120 BPM, bar = 2 s)
```
stretch   time        energy  moves                                                                      music
hook      0–2.5       6       push-out on frame 0, share overshoots, limit SLAMS 1.0, marker 1.25, lean-in   pulse, impact on the tick
burst     2.5–5.5     8       whip 2.45, two cards in fixed slots (top first, lower +5 frames), headline 2.8,  hits on each bracket
                              brackets land 3.0 / 3.5 / 4.0
ask       5.5–8.0     4       push into A24 → A27 (k 3.8–4.3), question 5.6, FS +2 pulse 7.0,                 half energy, 0.5 s breath,
                              the gap lights 7.3 and breathes                                               reverse swell into 8.0
fix/peak  8.0–11.5    10      rows open on the drop, gap rises into the bar, links snap 9.3,                 drop 8.0, thud on the snap
                              real plate 10.2, teal ring on the real bar 10.75
pass      11.5–14.5   7       cut to the counter, share slides from 12.0; on the frame it crosses 5 %         hit on the cut, ding on the flip
                              (12.42) count, chip, bar and real row flip together; Finish + DUR 12.5
keep      14.5–18.3   5       cut to a loupe on "Plaster drying" (6.4x), the name unrolls, the window opens   settle
                              into the whole chart (0.9 s pull-out), kept SS +3 lands 15.45, chip pulses
resolve   18.3–20.8   3       mark, word, tagline, CTA 18.7; signature last 1.2 s                            ring
```
Hook within 3 s (the slam at 1.0). Burst before 5 s. One stop (a 0.5 s musical breath before the drop while the picture keeps moving: no frozen frame). Peak on the drop. Landing on the brand. `om sound`: hook −17.3 · lags −16.3 · ask −19.9 · fix −15.5 (loudest) · pass −15.8 · keep −20.7 · end −16.5 dB RMS.

## Words with times (muted viewer; take-one words.md: 0.3 s a word + 0.5 s)
| t (s) | on screen | size (px) | holds |
|---|---|---|---|
| 0.0–18.3 | DCMA #3 Lags · **Sample project** · [mark] Solvarium (header row) | 40 / 34 / 34 | whole film |
| 0.0–2.5 | **3 / 41 (7.3%)** · Fail · **3 of 41 links carry a lag** · Limit: 5% (from 1.0) | 236 / 100 / 46 / 76 / 40 | 2.5 s (poster from frame 0) |
| 2.8–5.45 | **Each lag is a wait with no name** · chips SS +3, SS +3, FS +2 (3.0 / 3.5 / 4.0) | 76 / 32–36 | 2.6 s |
| 5.6–7.9 | **What are we waiting 2 days for?** · "Plastering & linings → Decorations · FS +2" (from 6.2) | 76 / 40 | 2.3 s |
| 8.25–11.5 | **Name the wait: Plaster drying, 2 days** · chip "Plaster drying · 2 d" (9.15–10.0) | 76 / 40 | 3.2 s |
| 11.5–14.5 | **3 / 41 → 2 / 42 (4.8%)** · Fail → Pass (12.43) · **Finish: 93 wd, unchanged** + DUR 93 wd (12.5) | 236 / 46 / 60 | Pass state 2.1 s |
| 14.6–18.3 | **Keep a lag only when you can say why** · "SS +3: real overlap. Keep, with a reason" (15.2) | 76 / 38 | tag 2.9 s |
| 18.45–20.8 | Solvarium · Scheduling & Planning Intelligence · **Follow for one planning fix a day** (18.7) | 104 / 40 / 48 | CTA 2.1 s |

Gantt bar labels (the app's own, 10 css px) read at about 30 px in the 9:16 overview (2.5–5.5, 15.4–18.3), 38–42 px in the ask and fix shots, 64 px in the keep loupe; 4:5 is about 10 % larger throughout.

## Four stills (`om.sh still --at 0,4.4,10.9,19.6`)
hook 0.0 (counter + track + real row) · densest 4.4 (two cards, three brackets, chips, headline) · hero 10.9 (the real Plaster drying bar with its teal ring, links in place) · end 19.6.

## Continuity chain
counter → (whip; the count clips under the fixed header) → Gantt cards → teal bracket on FS +2 → camera into it, the gap lights → the gap rises into the teal bar → real orange bar (crossfade, same box) → teal ring on the real bar → cut on the beat back to the counter (the dot crosses the same white 5 % tick as frame 1.0) → loupe on the real "Plaster drying" → the window opens to the whole chart and the SS +3 that stays → mark.

## Departures from the storyboard (and why)
- "Macro 2x" is a 1.5x push in the ask and fix, and a 6.4x loupe in the keep: the plates are native at 4x css.
- The new bar opens its own row (rows below slide down one), because that is where the app puts A31; the code bar is teal, and the real plate that replaces it shows it orange (it is critical in the app).
- 9:16 overview cards stay at about 2.95x: with the cards inside x 56–940 (clear of the button rail), that is the largest scale at which "MEP second fix" stays whole. The 1.3x larger crops land in the ask, fix and keep shots instead.
- Signature ON; bottom-right corner of the end card kept clear.

## Gates
See `review.md` (round 2) for the gate results, the director's notes and what changed.
