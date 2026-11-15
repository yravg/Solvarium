# Treatment · 2026-11-18 · DCMA #3: name the wait

**One idea:** a lag is a wait with no name; turn the FS +2 after plastering into a 2-day "Plaster drying" activity and DCMA #3 passes, finish unchanged.
**Audience:** planners and project-controls leads, phone, muted first. **Frames:** 1080x1920 (Reels, Stories, TikTok, Shorts) and 1080x1350 (feed), one timeline, two layouts (`PV`).
**Claims on screen:** C15, C16 (#3 limit 5 %), C17 (n / N (%)), C22 (Riverside Depot, 93 wd), C23 (3 / 41 (7.3%), the three lags), C24 (Plaster drying, 2 / 42 (4.8%), finish 93 wd), C34 (Cleanse rule: caption only). "Sample project" on screen from frame 0.

## Material (all real, Riverside Depot inside the app, captured by `tools/capture.mjs riverside-dcma3`)
- `riverside-dcma3-row-before-4x.png` / `-row-after-4x.png`: the Validation row "#3 Lags": Fail 3 / 41 (7.3%) A6, A25, A27 → Pass 2 / 42 (4.8%). Shown as a tightened crop: Result + Check, Count, Activities (the empty run between the columns is cut, nothing else).
- `riverside-gantt-excavation-4x.png` (A4 → A6, SS +3), `riverside-gantt-lags-before-4x.png` (A23 → A25 SS +3, A24 → A27 FS +2), `riverside-gantt-lags-after-4x.png` (A31 Plaster drying in place). Only the chart part is shown (bars with their own name labels; dates and durations stay off frame). Bar boxes from `riverside-gantt-bars.json` place the code overlays exactly.
- `riverside-kpi-dur-93-4x.png`: the status-bar chip DUR 93 wd after the edit.
- The edit itself was typed to Skedy in the app (recording `materials/riverside-dcma3.mp4`); the film does not show how it was made: the tip is the planner's edit (C24).
- Code adds: the big counter, the gauge, the teal lag brackets and chips, the row slide that opens the new row, the camera, words and sound.

## Language and route
`mechanism` (3Blue1Brown): the same objects transform; the lag keeps teal from first glow to the bar it becomes. Dark film (`--sv-ink`), the app's light Gantt as cards in it. Route: hybrid, one cut back to the counter at 13.0 s. 120 BPM, `OM.music({ product: 'data' })`, drop on the fix.

Personality: precise, calm, technical, established → hard ease-out on moves, no springs except the chip flip.

## Rhythm sheet (120 BPM, bar = 2 s)
```
stretch   bars    energy  events/bar  moves                                                       music
hook      1–1.25  7       4           counter on frame 0, gauge draws, limit tick SLAMS 1.5, marker 1.75   pulse from bar 1, impact on the tick
burst     2–3     8       5           whip up 2.5, two Gantt cards enter moving, 3 brackets land 3.0/3.5/4.0, words 2.8   hits on each bracket
ask       3.75–5  4       2           push into A24 → A27 (1.4x), question, "+2" pulses 7.0               half energy
stop      5       1       0           8.5–9.0 nothing moves                                          breath before the drop
fix/peak  5.5–7   9       4           rows slide, new row opens, bracket stretches into the bar, links snap 10.0, real plate 11.0   drop 9.0, thud on the snap
pass      7.5–8   7       4           cut to counter 13.0, digits wipe 13.3, chip flips 13.5, marker slides, DUR chip 14.2     ding on the pass
keep      9–9.5   4       2           cards again, SS +3 brackets glow, tag                           settle
resolve   9.5–10.5 2      1           mark tile scales in 18.2, lockup, follow line; signature last 1.2 s    ring
```
Hook within 3 s: the counter is the poster, the tick slams at 1.5 s. Burst before 5 s: whip + three landings + words between 2.5 and 4.0. One stop (8.5–9.0). Peak on the drop (9.0–11.0). Landing on the brand.

## Words with times (muted viewer; take-one words.md: 0.3 s a word + 0.5 s)
| t (s) | on screen | size | holds |
|---|---|---|---|
| 0.0–2.5 | DCMA #3 Lags · Sample project (label) · **3 / 41 (7.3%)** · Fail · **3 of 41 links carry a lag** · Limit: 5% | 40 / 220 / 76 / 44 | 2.5 s (poster from frame 0) |
| 2.8–5.5 | **Each lag is a wait with no name** · chips SS +3, SS +3, FS +2 | 76 / 44 | 2.7 s |
| 6.0–9.0 | **What are we waiting 2 days for?** · chip "Plastering & linings → Decorations · FS +2" | 76 / 40 | 3.0 s |
| 9.3–13.0 | **Name the wait: Plaster drying, 2 days** · chip "Plaster drying · 2 d" | 76 / 44 | 3.7 s |
| 13.3–16.0 | **2 / 42 (4.8%)** · Pass · **Finish: 93 wd, unchanged** | 220 / 44 / 60 | 2.7 s |
| 16.3–18.2 | **Keep a lag only when you can say why** · tag "real overlap: keep, with a reason" | 76 / 36 | 1.9 s |
| 18.4–21.0 | Solvarium · Scheduling & Planning Intelligence · **Follow for one planning fix a day** | 84 / 36 / 48 | 2.6 s |

## Four stills (render with `om.sh still --at 0,4.2,10.6,19.5`)
hook 0.0 (counter + gauge track + real row) · densest 4.2 (two cards, three brackets, chips, headline) · hero 10.6 (Plaster drying bar in the opened row, links snapped) · end 19.5.

## Continuity chain
counter → (whip, the row strip leaves last) → Gantt cards → teal bracket on FS +2 → camera into it → the bracket stretches into the teal bar → real orange bar (crossfade, same box) → cut on the beat back to the counter (the gauge marker crosses the white 5 % tick, the same tick as frame 1.5) → cards with the two kept SS +3 → mark.

## Departures from the storyboard (and why)
- "Macro 2x" is a 1.35x push: the plate is native at 4x css; past that it softens.
- The new bar opens its own row (rows below slide down one), because that is where the app puts A31; the code bar is teal, and the real plate that replaces it shows it orange (it is critical in the app).
- "3 of 41 links carry a lag · Limit: 5%" kept; "Finish: 93 wd, unchanged" carries the real DUR chip beside it.
- Signature ON; bottom-right corner of the end card kept clear.

## Gates (2026-11-15)
- `om check`: 0 errors, both frames (warnings left: no top-level materials list (it is in `materials.md`), masked lines waiting to rise).
- Stills looked at full size at 0, 1.9, 4.2, 7.2, 10.0, 10.6, 12.4, 14.5, 17.2, 19.8 (9:16) and 0, 4.2, 7.2, 10.6, 14.5, 17.2, 19.8 (4:5). Fixed from them: glyph tails of parked headlines peeking above the active one; the real row strip and the DUR chip running past x 940; labels cut at card edges; a sliver of the next Gantt row under card 1.
- `om qa` first render: ✗ flat opening (still 3.17–5.5 s) and ✗ dead time (seven still stretches, the end card 2.9 s). Fixed: a push-out on frame 0, slow drifts through every reading hold, a camera chain on the Plastering card, a shorter end hold. Final qa: no ✗ (9:16 `out/9x16-v4.mp4`, 4:5 `out/4x5-v2.mp4`).
- Sound: `OM.music({ product: 'data', variant: 0 })` pulse, A major, 120 BPM, drop on the fix, 15 hits, −14.2 LUFS.

## Director's notes (own, after a full render) and what changed
1. **The whip at 2.5 s catches the count and the Gantt cards on top of each other for three frames** (a frame caught half-way). → The count leaves 0.12 s earlier and faster; the cards enter from further down, so they never share the frame.
2. **At the hero (11.3 s) the teal "Plaster drying · 2 d" chip and the app's own grey "Plaster drying" label print over each other during the crossfade.** → The chip leaves first (11.0), then the real plate fades in under the teal bar, which sits exactly on the app's bar.
3. **The pass beat smears "3 / 41" into "2 / 42"** (both rolling through the mask at 13.6 s). → The new count enters only after the old one has left; the Pass chip lands with it.
Open: the 9:16 keeps a dark band under the cards (y 1300 to 1480) in the Gantt scenes; the platform's caption sits there anyway.
