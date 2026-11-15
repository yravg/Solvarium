# Review · 2026-11-22 · Poll: which DCMA check fails most?

## Round 1 (fresh reviewer): RETURN

Scores: hook 7, composition 7, brand 7, accuracy 10, readability 8.

### The reviewer's three problems

1. **The poll is drawn but cannot be tapped.** Image posts on LinkedIn, X and the Instagram and Facebook feeds carry no native poll, so the radio circles promised a tap that does not exist. The vote has to happen in the comments.
2. **The 9:16 was the 4:5 squeezed:** a 72 px left gutter, 145 px on the right, 430 px empty at the bottom, and jammed two-digit numbers in the 1 to 14 strip.
3. **Brand and hierarchy:** there was no product line, and teal was spent on every card border.

Also asked:
- On 1:1, break the question as "Which DCMA check fails most / on the schedules you review?", with no lone "review?".
- Leave at least 72 px between the cards and the ask.

### Round 1 changes

1. **The tap:**
   - The four radio circles are gone.
   - The ask is now "Comment 1, 3, 5 or 6, or your own number": Inter 700 at 48 px, `--sv-accent`, on two lines. It is the one strong teal element, and no arrow points at the lockup.
   - POST.md now says the vote is in the comments, and how to use a native poll instead: a LinkedIn or X text poll with the caption and no image, or the Stories poll sticker over the 9:16's option rows.
   - The X and LinkedIn captions now ask for a reply with the number.
2. **9:16 recomposed for 1080 x 1920:**
   - Gutters are 72 px on both sides.
   - The strip spans the full 936 px with 6 px gaps, so the cells are 61 px wide and "10" to "14" sit clear.
   - The question is 104 px on four balanced lines ("Which DCMA / check fails most / on the schedules / you review?"). At 110 px "on the schedules" would not fit beside the safe band.
   - The options are one column of four full-width rows (116 px each).
   - Everything sits between y 250 and 1664.
3. **Brand and hierarchy:**
   - Under the options is one line in Inter 500, `--sv-muted`, 36 px on 1:1 and 9:16 and 38 px on 4:5: "Solvarium's default schedule check is the strict DCMA 14: 14 checks, numbered 1 to 14 in DCMA order." This is C15's allowed wording with "read-only (an edit makes a custom copy)" dropped; the meaning is unchanged.
   - Card borders are now 2 px `--sv-line`.
   - Teal is left only on the "#n" numbers, the four lit strip cells and the ask.

Smaller:
- **1:1 break:** the question breaks exactly as asked, at 72 px. Line 1 overflowed the gutter by 22 px at -0.035em tracking, so the 1:1 headline uses -0.047em; its right edge measures x 1007 against the 1008 gutter.
- **1:1 cards:** they are now rows (number, then name) so "#n" no longer sits on top of its name.
- **Space before the ask:** 1:1 has 200 px between the cards and the ask, 4:5 has 228 px. The 9:16 has 166 px, with the product line between them.

### Checks after the changes

- `om check`: 0 errors and 0 warnings on all three.
- I looked at every PNG at full size, and at 360 px wide (`/tmp` scratch sheet): everything reads, and nothing is cut or collides.
- **Files:**
  - `1x1/out/poll-1x1.png` (1080 x 1080, 157 KB)
  - `4x5/out/poll-4x5.png` (1080 x 1350, 181 KB)
  - `9x16/out/poll-9x16.png` (1080 x 1920, 207 KB)

## Round 2 review and changes

Fresh reviewer, round 2: RETURN. Scores: hook 7, readability 7; composition 8, accuracy 10, brand 8.

### What the reviewer asked

1. Take the grey C15 sentence off the image and into the captions. In its place, one line in ink, Inter 600, 40 px or more, that gives something back: "The top answer gets its own Wednesday fix."
2. On 4:5 and 9:16, give each option its DCMA limit as a second line in C16's words, muted, 32 px or more.
3. The 1 to 14 strip read as "these failed": make it a neutral index, with the eyebrow "DCMA 14 · 14 checks · pick one", or drop it on 1:1.
4. 1:1: headline 76 px or more, card labels 40 px or more, a 72 px top margin. On every frame nothing under 32 px, and the "Solvarium" wordmark at about 36 px. Keep the comment ask as it is.

### Changes

1. **The C15 sentence:**
   - It is off the image and now sits in the LinkedIn and Facebook captions (POST.md).
   - In its place, "The top answer gets its own Wednesday fix." in ink, Inter 600, 40 px on 1:1 and 4:5 and 42 px on 9:16. It is the variable `giveback`.
2. **Limits on 4:5 and 9:16:**
   - The options are now four full-width rows, with the "#n" large at the left and two stacked lines beside it: the name (44 / 46 px, 700) and the limit (33 / 34 px, 500, `--sv-muted`).
   - The limits use C16's words, "at most" rather than "≤":
     - #1 "At most 5 % of incomplete activities"
     - #3 "At most 5 % of relationships"
     - #5 "At most 5 %"
     - #6 "TF over 44 working days on at most 5 %"
   - On #6, C16 says "total float"; "TF" is the brand's unit and keeps the line to one row.
   - All four are checks C16 allows to be called "the DCMA limit".
   - 1:1 keeps 2 x 2 cards without limits; there is no room for them.
3. **The strip:**
   - On 4:5 and 9:16 every chip is now outlined in `--sv-line`, unfilled, with muted 32 px numbers.
   - The eyebrow reads "DCMA 14 · 14 checks · pick one" (32 / 34 / 36 px).
   - On 1:1 the strip is gone, which freed the room for item 4.
4. **Sizes:**
   - 1:1: the eyebrow starts at y 72, so the top margin matches the sides. The headline is 76 px on three lines ("Which DCMA check / fails most on the / schedules you review?"). Card labels are 40 px and the numbers 52 px.
   - The smallest text anywhere is 32 px (the strip numbers and the 1:1 eyebrow). The wordmark is 36 px on all three.
   - The comment ask is unchanged.

### Checks

- `om check`: 0 errors and 0 warnings on all three.
- I looked at each PNG at full size and at 360 px wide.
- Measured content extents:

| Frame | x | y |
|---|---|---|
| 1:1 | 73-1006 | 80-945 |
| 4:5 | 73-1006 | 91-1231 |
| 9:16 | 73-1006 | 279-1665 (inside the 250-1670 band) |

- **Files:**
  - `1x1/out/poll-1x1.png` (1080 x 1080, 143 KB)
  - `4x5/out/poll-4x5.png` (1080 x 1350, 204 KB)
  - `9x16/out/poll-9x16.png` (1080 x 1920, 238 KB)

## Round 3 review and final changes (cap reached; ships with hook 7 stated)

Fresh reviewer, round 3: RETURN on hook only. Scores: hook 7; readability 8, composition 8, accuracy 9, brand 8. Three rounds is the cap, so there is no further review. Only the coordinator's objective fixes were applied. **The post ships with its hook scored 7, below the bar of 8.**

### Fixes

1. **Stories ask (9:16 only):** "Reply 1, 3, 5 or 6, or your own number", because Stories are answered by reply. The 1:1 and 4:5 keep "Comment …".
2. **Sizes (4:5 and 9:16):**
   - The limit lines are now 40 px (were 33 to 34). The rows grew to 128 px (4:5) and 130 px (9:16), and the text column moved 28 px left.
   - The longest limit line ends at x 917, 90 px inside the card edge at 1007 (measured on both).
   - The eyebrow is 36 px on both.
   - 9:16 content still ends at y 1664, inside the 1670 band.
3. **#5's limit:** "At most 5 % of incomplete activities". That is C16's "at most 5 %" for #5 with C17's counting base (incomplete work).
4. **POST.md:**
   - The LinkedIn caption lists all 14 check names in C15's words, so "your own number" can be answered.
   - The claims line records the #5 wording.
   - The "how people vote" note separates comments (feed) from replies (Stories).

The strip and the Wednesday line are unchanged, as instructed.

### Checks

- `om check`: 0 errors and 0 warnings on all three.
- I looked at all three PNGs at full size.
- **Files:**
  - `1x1/out/poll-1x1.png` (1080 x 1080, 143 KB; unchanged from round 2, because the round 3 fixes apply only to 4:5 and 9:16)
  - `4x5/out/poll-4x5.png` (1080 x 1350, 219 KB)
  - `9x16/out/poll-9x16.png` (1080 x 1920, 250 KB)
