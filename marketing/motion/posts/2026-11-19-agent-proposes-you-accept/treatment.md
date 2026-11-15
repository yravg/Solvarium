# Treatment · 2026-11-19 · Skedy proposes, you accept

**One idea:** the planner asks Skedy in plain words; Skedy finds the activities, shows before and after and the finish impact, changes nothing until Accept, and one Undo takes it back.
**Audience:** planners, project-controls leads; phone, muted first. **Frames:** 1080x1350 (LinkedIn, X, Instagram / Facebook feed) and 1080x1920 (Reels, Stories, TikTok, Shorts): one timeline, two layouts (`PV`). 16:9 not built (time; the brief made it optional).
**Claims on screen:** C22 (Riverside Depot sample, 93 wd), C26 (the request, 2 activities, 9 → 11 and 8 → 10, 93 → 95 wd, nothing changes before Accept, "Accepted · 93 → 95 wd", one step on the undo list), C30 (proposes, Accept, Undo), C31 (built-in rules), C48 (early access line), C50 (crops), C54 (the name Skedy). "Sample project" on screen throughout.

## Material (all real: Riverside Depot inside the app, Skedy docked beside the Gantt, `tools/capture.mjs skedy-piling`, deviceScaleFactor 4)
- `skedy-composer-typed-4x.png`: traced for the code composer (same box, radius, border, 12 px Inter at 4x, the same line break "… all #Piling / activities", the teal send button). Typing must move, so the composer is rebuilt; everything after Send is a real plate.
- `skedy-thread-4x.png`: the request bubble with its **#Piling** pill (the app turns the typed #Piling into a pill on Send); Skedy's reply, cropped below its first line ("Earlier on similar projects: 3 edits (see references)": that count is not a claim); the Proposal card's **Accept / Reject** row (cropped below the line that prints a calendar date).
- `skedy-edits-4x.png`: "2 Edits proposed", rows A7 9wd → 11wd and A8 8wd → 10wd, and the **Finish 93wd → 95wd (+2)** cell. Cost and overload cells are outside every crop (not claims).
- `skedy-gantt-piling-before-4x.png` / `-after-` / `-undone-`: rows A7 and A8 of the Gantt (ID, name, code, DUR; then their bars); after Accept 11wd / 10wd and longer bars, names in red (the app's "changed since the last accept"); after Undo back.
- `skedy-kpi-dur-93-4x.png`, `skedy-kpi-dur-95-4x.png`: the status-bar DUR chip. `skedy-toast-accepted-4x.png`: the toast. `skedy-ribbon-undo-4x.png`: the ribbon's Undo.
- Skedy's mascot `assets/brand/skedy-head.svg` (the introduction) and `skedy.svg` (sign-off), as they are.
- Code adds: the composer and its typing, the cursor, the camera, the words, highlights, sound.

## Language and route
`cursor-demo`: the product, used for real, a cursor with intent, short moves and long reads. Light ground (`--sv-paper`), the app's white cards. Route: continuous spine (the same request travels: composer → bubble → proposal → Gantt), cuts only between beats. 120 BPM, `OM.music({ product: 'devtool' })`, drop on Accept.

## Rhythm sheet (120 BPM)
```
stretch   time       energy  events                                                          music
hook      0–2.5      6       frame 0 = composer half typed; typing; lockup; cursor enters 1.6  light pulse from bar 1, key clicks
send      2.5–5.5    7       click Send 2.4; bubble rises with #Piling pill 2.6; reply streams 3.1–4.4; "Found 2" lit 4.6   hits on send and on "Found 2"
proposal  5.5–9.5    8       card rows slide in 5.6; row A7 lit 6.2, A8 6.9; Finish cell lifts 7.8; words land on each   build
stop      9.5–12.5   2       cursor glides to Accept and rests; Gantt rows and DUR chip unchanged; nothing else moves   breath (near silence 12.0–12.5)
accept    12.5–15.5  9       click 12.5 (drop); toast pops; DUR 93 → 95; bars grow; rows 9 → 11, 8 → 10            full band, impact
undo      15.5–19.0  6       cursor up to Undo 16.2; click 16.9; everything back to 93 / 9 / 8                       settles
end       19.0–22.0  3       mark, lockup, "Skedy proposes. You decide.", early access line; signature last 1.2 s   ring
```

## Words with times
| t (s) | on screen | size |
|---|---|---|
| 0.0–5.4 | **Ask in plain words** · small: Skedy, Solvarium's planning assistant · Sample project | 84 / 34 |
| 3.0–5.4 | **It finds the activities first** (replaces line 1 at 2.9) | 84 |
| 5.6–9.4 | **Piling — zone A 9 → 11** · **Piling — zone B 8 → 10** · **Finish 93 → 95 wd** (land 6.2, 6.9, 7.8) | 64 |
| 9.6–12.4 | **Nothing changes until you press Accept** | 76 |
| 12.6–15.4 | **Accepted · 93 → 95 wd** | 84 |
| 15.6–18.8 | **One step to take it back** | 84 |
| 19.2–22.0 | Solvarium · Scheduling & Planning Intelligence · **Skedy proposes. You decide.** · Comment or DM for early access | 96 / 36 / 60 / 40 |

Word change: "The agent proposes. You decide." → "**Skedy** proposes. You decide." (brand rule C54: one name for the assistant in a post).

## Four stills (`om.sh still --at 0,4.6,7.9,13.4,20.5`)
hook 0.0 (composer half typed, poster) · densest 7.9 (rows lit, Finish cell, three lines of numbers) · hero 13.4 (just accepted: toast, DUR 95, rows 11 / 10, bars longer) · end 20.5.

## Continuity chain
composer text → (Send) the same words as the dark bubble → reply lines under it → the proposal rows (same activities) → the cursor carries the eye to Accept while the Gantt rows of the same two activities sit unchanged above it → click: the rows change in place → cursor up to Undo → rows change back → mark.

## Gates (2026-11-15)
- `om check`: 0 errors, both frames (warnings: one low-contrast reading of a number line mid-rise, the materials list).
- Stills looked at full size: 0, 1.5, 3.9, 4.9, 8.4, 11.5, 13.4, 17.6, 20.5 (4:5) and 0, 4.9, 8.4, 11.5, 13.4, 17.6, 20.5 (9:16), then frames pulled from each render. Fixed from them: the caret sat on line 2 in the poster; the "Found 2 activities" highlight was one line low; the double space in the number lines collapsed; the cursor covered "Undo"; the end card sat high; in 9:16 the reply, the edit rows and the toast ran under the platform's right-hand buttons and the toast sat on the sample tag.
- `om qa` first render: ✗ dead time (0–2.4 s and four holds), ✗ flat opening, ✗ "the whole film barely moves" (mean 0.57, one cut). Fixed: frame 0 is a macro of the composer that pulls out; a camera (`#cam`, the cursor inside it) pushes onto the rows, the Finish cell, Accept and Undo; a hard cut on the beat into the proposal (5.5 s). Final qa: no ✗ (4:5 `out/4x5-v7.mp4`, 9:16 `out/9x16-v7.mp4`).
- Sound: `OM.music({ product: 'devtool' })` lofi, E♭ major, 120 BPM, drop on Accept, −14.1 LUFS.

## Director's notes (own, after a full render) and what changed
1. **"Finish 93 → 95 wd" hides under the rows card for most of its hold** (the third number line sat across the camera's clip line). → Number lines set at 56 px so all three end above the clip; the clip moved to 345 px (4:5).
2. **The rows macro cut the activity column off, so "9wd → 11wd" floated without its row.** → A gentler push centred on the card (1.12 → 1.15); the push to the Finish cell is centred too, so the AFTER column stays in frame.
3. **During the push to Accept the unchanged DUR column (9wd / 8wd), the one proof that nothing changed, slid out of frame and under the headline.** → The Gantt rows crop is narrower (0.6), and every push in the stop, accept and undo beats is anchored on the Gantt rows' top edge, so they never leave the frame.
Open: the hook is quieter than the DCMA film (the composer is the only object); the reviewer may ask for more in the first 2 s.

## Round 2 (after the fresh review, 2026-11-15)
Structure now:
- 0–1.9 s: the proposal is the poster. Request bubble, before/after rows, Finish 93 → 95 wd, Accept with the cursor on it, under "Skedy proposes. You press Accept.". It ends in a rewind.
- 1.9–3.0 s: "Type the change", under a second of typing, Send.
- 3.0–6.0 s: the bubble springs out of the closing box; the reply streams and holds.
- 6.0–9.6 s: the number lines land with the table and the Finish card.
- 9.6–12.6 s: stop.
- 12.6–15.6 s: Accept.
- 15.6–19.0 s: Undo.
- 19.0–21.8 s: end.

Every proof piece is its own rounded card cut from the real plates, with durations at 46 px or more. The new plate is `skedy-card-4x.png`, from the full Agent page. Details and gates are in `review.md`.

## Round 3 (2026-11-15)
Same structure, retimed after the reply:
- hook 0–1.9 s: Accept is pressed on the poster at 0.75 s and the Finish lands at 0.85 s;
- type 1.9–3.0 s;
- reply 3.0–6.5 s: the full trace held 2.55 s;
- proposal 6.5–10.1 s;
- stop 10.1–13.1 s;
- accept 13.1–16.1 s;
- undo 16.1–19.5 s;
- end 19.5–22.3 s.

There are no hard cuts and no camera snaps. Every move is a card's own eased move, or a highlight ring, and nothing moves toward a headline. Gates and the round-3 list are in `review.md`.

## Final (after round 3, 2026-11-15)
Retimed:
- hook 0–1.8 s: After column lights up on the 0.5 s beat; Finish ring at 1.0 s;
- hard cut on the beat to "Type the change" at 1.8 s;
- send 2.9 s; one reply line held 2.85 s;
- proposal 6.6–9.0 s;
- stop 9.0–12.0 s;
- Accept press at 12.00 s (frame 360): values change on frame 363, toast from frame 366;
- undo 15.0–18.4 s: press at 16.50 s (frame 495), values back on frame 498;
- end 18.4–21.2 s.
