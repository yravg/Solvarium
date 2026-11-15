# Solvarium film brand pack

Every post, film and caption follows this page. Sources: `app/public/favicon.svg` (mark), `app/src/styles.css` (type, accent), `docs/brand/solvarium-brand.html` (copy), the go-to-market canvas (positioning). When this page and the product disagree, the product wins: fix this page.

## The product, in one breath
Solvarium is scheduling and planning software for construction and offshore projects. It opens the P6 XER and Spider Project files planners already have, checks them against strict DCMA 14, levels resources with AIRL search, and helps defend the programme in a claim. Position: **the second opinion beside P6**, not a replacement. Audience: planners, project-controls leads, claims consultants, owners' representatives.

## Mark and lockup
- The mark is the real file `brand/logo/solvarium-mark.svg` (teal-to-indigo tile, three cascading bars, a link curve, an end dot). Never redraw, recolour, stretch or animate its inner shapes apart; animate the whole tile (scale, fade, position).
- Lockup: mark + the word "Solvarium" in Inter 700, ink on light, white on dark. Tagline when room allows: "Scheduling & Planning Intelligence".
- Module names keep their form: SolvaCPM, SolvaLevel (AIRL), SolvaOpt, SolvaSpider (RSC), SolvaRisk, SolvaForensic, SolvaHealth, SolvaCost, SolvaDrag. The AI assistant is **Skedy** in posts (owner decision 2026-11-15). First mention carries the descriptor ("SolvaRisk, schedule risk analysis"; "Skedy, Solvarium's planning assistant").

## Skedy, the mascot
- Skedy is Solvarium's assistant and mascot. The real files are `brand/logo/skedy.svg` (full figure) and `brand/logo/skedy-head.svg`, copied from the public site (`site/public/assets/`; pose sheet `docs/brand/skedy-sheet.html`). Use them as they are; never redraw Skedy or invent poses. Animate the whole figure (position, scale, a small tilt), not its parts.
- Skedy appears when the post is about the assistant, and as a sign-off at most; the product's screens stay the star.

## The public site (site/, another session, 2026-11-15)
The landing site is privacy-led for Indonesian and EPCI buyers, in a lock-out / tag-out world, set in Space Grotesk + IBM Plex with a tag yellow `#ffc61a`. Films keep the app's Inter until the owner chooses one type system for both. Claims on the site are listed in `docs/handoff/public-site.md`; where it and `claims.md` disagree, `claims.md` and the owner's decisions win for posts (2026-11-15: client-file counts stay internal; PlanLab's figures are not used).

## Colour (tokens in `brand/brand.css`)
- Light films: `--sv-paper` ground, `--sv-ink` text, `--sv-accent` for the one action. Dark films: `--sv-ink` ground, white text, `--sv-teal` / `--sv-indigo` for solver results.
- `--sv-grad` lives in the mark only. No gradient washes, no glow fields, no colours from outside this list.
- `--sv-crit` red is the critical path and nothing else (a failed check may use it).

## Type
- Inter only (the app's own typeface; `tools/prep.sh` adds it). Weight contrast does the work: 800 to 900 for headlines, 500 to 600 for labels, 400 for body. Numbers `font-variant-numeric: tabular-nums`.
- Phone legibility (1080 px wide frame): headline 72 px or more, body 40 px or more, nothing under 30 px. One read at a time; a line is on screen long enough to read twice.

## Voice: proof, not promises
- Plain, specific, a planner talking to planners. Real units: days, working days, TF, data date, n / N (%).
- Yes: "Critical path 92 days. One levelling pass 267. Solvarium's search 226. Best known 220: we show the gap." · "14 checks. 3 failed. Here is the fix for each."
- Never PlanLab's "P6 312 · Spider 249" figures or any "P6 is X % longer" line: they are not reproduced (claims C07, C11).
- No: "revolutionary", "AI-powered", "game-changer", "unlock", "seamless", "supercharge", rocket or fire emoji, any claim not in `claims.md`.

## Claims and names
- Every number, feature and contract reference comes from `claims.md`, with its source. A sample project on screen says "Sample project" on screen.
- Third-party names (Primavera P6, Oracle, Spider Project, Acumen, Deltek, Microsoft Project, Excel) only to say which files Solvarium opens or writes. No logos, no "certified", no "replaces". A benchmark names the setting and how to rerun it. Rules: `docs/brand/README-rebrand.md`, "Third-party names".
- No web address on any visual until the owner picks the domain; captions say "link in comments" only when the owner gives the link.
- Never client data: captures come only from the demo and sample projects listed in `materials/materials.md`. The 1km road #5 demo and the bundled P6 demo files are cleared for posts (owner, 2026-11-15). Counts measured on client files (the 52 round-tripped schedules, the 62 date-matched projects) stay internal.

## Formats
| Where | Frame | Length |
|---|---|---|
| LinkedIn feed video or image | 1080 x 1350 (4:5) | 12 to 30 s |
| LinkedIn document carousel | 1080 x 1350 slides, one PDF | 5 to 8 slides |
| X / YouTube / LinkedIn wide | 1920 x 1080 (16:9) | 10 to 30 s |
| Reels, TikTok, Shorts, Stories | 1080 x 1920 (9:16) | 10 to 25 s |
| Square (X, Facebook, Instagram feed) | 1080 x 1080 | 8 to 20 s |
A 9:16 version is a recompose, not a crop (take-one `references/vertical.md`). Frame 0 is the poster: the subject is already in it. Burnt-in words carry the film for a muted viewer.

## Signature
huashu-motion ends films of 4 s or more with "Made with huashu-motion" for the last 1.2 s. Owner decision 2026-11-15: keep it on. Leave one corner of the end frame clear for it; never set `data-om-signature="off"` unless the owner changes this line.

## Schedule (owner decision 2026-11-15)
One post every day, ready by 07:30 Asia/Jakarta (WIB). Built in a weekly batch every Sunday for the next seven days; a short task each morning delivers that day's files and captions. Platforms: LinkedIn, X, Instagram + Facebook, TikTok + YouTube Shorts.
