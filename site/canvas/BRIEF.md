# Landing canvas: shared brief for the style boards

Owner request (15 Nov 2026), in their words: "The design is very unique and I really like it, however you never showcasing the real app actually looks like. Please follow how https://www.affectui.com/ … analyze how they did it, we need to showing the real use case, don't just creating/showing fakes one." Then: "Use /design and create 20-25 landings style", "I mean /canvas-to-app skill".

So: 22 landing-page directions on one Design canvas (plus a Before board), every one built on **real screenshots of the real Solvarium app** working on demo data. The owner picks; the pick is then built into `site/public/` (the canvas-to-app step). Nothing ships before the owner signs off.

## What affectui.com does (analysed 15 Nov 2026 in a browser)

No iframes, no videos, almost no images: the product shown on their landing page is their real product, running.
1. Hero: one plain sentence and two buttons. The product carries the page, not hero art.
2. A tabbed gallery (Components / Screens / Blocks / Motion). Every card is the real component, live and animated, with its name and a one-line purpose under it.
3. "Whole screens": one complete real app screen in a frame, with tabs to switch screens (Chat, CRM, Analytics).
4. A real agent transcript: the tool calls the agent made, then the result it added.
5. Feature cards that each do what they say (the light/dark card really flips).
6. "Same screen, with the details done": a drag-compare slider between two versions of the same real screen.
7. FAQ, one CTA band.

Our translation (every board has all five):
- **R1 Real screen above the fold.** The first viewport shows a real Solvarium screenshot, large enough to read.
- **R2 Whole-screens viewer.** One framed real screen with tabs (Schedule, Levelling, DCMA 14, Risk, Skedy, Import …) that swap the screenshot (state + `onClick`).
- **R3 Same screen, before and after.** A drag-compare (range input → clip width in state) on the SAME framing: over-allocated histogram vs levelled, or levelled vs optimised. Only pairs captured at the same framing (see `shots/shots.json`).
- **R4 Real Skedy.** Skedy's real output as captured (first look, proposal card), quoted verbatim, with "a person approves every change".
- **R5 Every number is real**: from `shots/shots.json` (figures visible in the app) or the evidence table in `docs/handoff/public-site.md`. Label sample data as sample data.

## Hard rules

- No drawn or faked app UI anywhere. If you need a UI, use a screenshot. Diagrams (data flow, network boundary) are fine when they are clearly diagrams.
- No client data. Shots are demo samples only (Spider road demo, Riverside Depot sample, Oracle's public P6 demo projects, PSPLIB). Never rename them to look like a client.
- No customers, logos, testimonials, user counts, certifications, "PDP compliant", TKDN status, SLA or "encrypted at rest". Full never-claim list: `docs/handoff/public-site.md`.
- Prices are the live page's indicative list (`site/public/index.html` lines 354–415): Planner USD 1,200 per user / year (≈ IDR 19.8 million); Project team USD 9,000 per year, up to 10 users (≈ IDR 148.5 million); Enterprise from USD 48,000 per year, up to 40 users (≈ IDR 792 million); paid pilot 6 to 8 weeks, one live project, USD 6,000, credited to the first year if converted within 60 days. "Indicative list prices, excluding taxes."
- Primary action everywhere: "Book a private demo"; second: "Start a paid pilot". One primary action, repeated.
- Audience: project-controls managers, planning leads and IT security reviewers at Indonesian and top-tier EPCI contractors. Lead with privacy: the schedule never leaves their network (own laptop or own server, no vendor cloud; the AI is off by default and only proposes).
- English copy (06 Papan Proyek leads in Bahasa Indonesia with a short EN line beside it).
- Skedy (mascot, uploaded as an asset) at most once per board, small.

## The real shots (`shots/`, 42 webp at 2x, captured 15 Nov 2026 from the running app)

`shots/shots.json` says what each shows, how it was reached and the figures visible, verbatim. `shots/assets.json` maps each file to its canvas url and pixel size. Most shots use the app's built-in synthetic sample **"Offshore installation campaign (sample)"** (80 activities; heavy-lift vessel, anchor-handling tugs, dive support vessel, hook-up crew, commissioning, yard). The import shots use Oracle's public P6 demo file EC00610. Call it "sample data" on the page.

The honest story the shots tell, in order:
1. Import: Oracle's public P6 demo, 131 activities, 212 links, 24 resources, 3 calendars, "preview, nothing written" (08).
2. Skedy's first look, from the rules: 19 critical activities, 63 d, finish 03-Mar-20; 48 overloaded resource-days across 6 resources (01, 02b).
3. Over-allocation: heavy-lift vessel capacity 1, peak demand 5 (03). **Level now**: 48 → 0 overloaded resource-days, finish moves 63 d → 100 d (04). Drag-compare 03 against 04 (or 03b against 04b).
4. **Optimize** on the levelled plan: 100 d → 85 d, overload still 0, about 3 s, 600 solutions (05 and frames f1–f4).
5. DCMA 14: "9 pass · 0 warn · 1 fail · 3 not computable", score 90.0, PAM 200.1 defaults (06).
6. Monte Carlo, 10,000 iterations, seed 42: P50 05/04, P80 11/04 (07).
7. Skedy proposes "shorten P3J30 by 2 days": 63 d → 61 d, finish 01-Mar-20, "Nothing is written until you accept", Reject / Accept (09, frames f1–f4).
8. Also: network diagram (10), time impact analysis with a fragnet (11, the delay event was typed in for the capture), dashboard (12), scenarios (13), critical-path drag with a net-payoff what-if (14).

Do NOT claim from these shots:
- Generative AI: every Skedy answer captured is the rule-based path ("From the rules"); model answers need the customer's own key or local model. Say "Skedy works from rules out of the box; plug in a local model or your own key if you want".
- Exact or lossless P6 import on the shots shown: the Oracle demo is P6 v25.12, outside the supported v7–v23 range, and the shot shows P6 differences. Use the import shot for "preview before anything is written" and the counts; keep the 52 / 52 round-trip claim only as the evidence table words it.
- That the optimiser always gains 15 d: it is one synthetic sample at a 600-solution budget. Say "on this sample".
- Probability of finishing on time from the risk shot.
- One DCMA count across screens: quote the DCMA table (9 pass, 1 fail, 3 not computable) and say "without a baseline, 3 checks are not computable".
- "Schedule data sent to us: none" without its condition: the composer's "Use Solvarium credits" mode sends the question plus schedule facts (`server/chat/routes.mjs` body.context) to a model through Solvarium's key. Write "none, unless you turn on Solvarium credits".
- The in-app hint chips ("typically −8 % …"). Crop out the amber "Parity not passed" banner (the crops already do).

## Format: Design canvas artboards (`.dc.html`)

Rules: the saved copies of the canvas type's `SKILL.md`, `artifact-type/reference/format.md` and `artifact-type/reference/craft.md` (paths in the worker brief). The ones that bite:
- Head line `<script src="./support.js"></script>` exactly; all UI inside `<x-dc>` markup; the logic is one `class Component extends DCLogic` with `renderVals()` (state, handlers); never build DOM in script, no `innerHTML`, no `window.X`.
- A PAGE: canvas entry `"expand":"fill"`, `"is_interactive":true`; fluid root (max-width container, %, rem, fr), no root px width, no `vh` except a whole-screen root; `$preview` = {width: 1440, height: page height at 1440}. Grids: `repeat(auto-fit, minmax(min(<min>px, 100%), 1fr))` so phones get one column.
- Styling inline (`style="…"`); `<helmet><style>` only for `body{margin:0}`, link colours, `@keyframes`, a Google Fonts `css2` link and a few media queries.
- Images only by their uploaded `/_blob/…` url (see `shots/assets.json`), always with real `alt` text. No `data:` URIs, no file names, no iframes, no external hosts except Google Fonts.
- `{{hole}}` is a lookup, never an expression; precompute in `renderVals()`.
- Real `<button>`, `<a href>`, `<input>` + `<label>`; text contrast 4.5:1; touch targets 44 px; inline stroke SVG icons, never emoji.

## Directions (keep these names; one board each)

| File | Name | World, type, palette | Signature move |
|---|---|---|---|
| `Main.dc.html` | 00 Before | the current page (hero + engine lockbox), as screenshots | labelled "drawn demo, not the app" |
| `01-isolation-board.dc.html` | 01 Isolation Board | today's lock-out / tag-out world kept (safety yellow, ink, teal-indigo lock, Space Grotesk / IBM Plex) | real screens hang as tags on the steel cable; the lockbox now holds real screenshots |
| `02-window-first.dc.html` | 02 Window First | neutral light, Inter | the hero IS the real app window, near full width; its tabs swap the real screens |
| `03-control-room.dc.html` | 03 Control Room | dark operations wall, amber status lamps, mono labels | a bank of three real screens with status strips |
| `04-drawing-sheet.dc.html` | 04 Drawing Sheet | engineering drawing: sheet border, title block, revision table, blue linework on paper | real screens as numbered drawing views with callout leaders |
| `05-tender-response.dc.html` | 05 Tender Response | formal procurement document, serif, numbered clauses | compliance matrix (security requirement → evidence → screenshot exhibit, "Lampiran") |
| `06-papan-proyek.dc.html` | 06 Papan Proyek | an Indonesian site project signboard as the hero (Bahasa first, EN beside) | board fields (Pekerjaan, Lokasi, Waktu Pelaksanaan…) filled with Solvarium facts |
| `07-swiss-plates.dc.html` | 07 Swiss Plates | International Typographic Style, strict grid, black, white, one red | screens as numbered plates with figure captions, huge numerals |
| `08-before-after-lab.dc.html` | 08 Before / After Lab | graphite and cyan, technical | the page is a sequence of drag-compares on real screens |
| `09-planners-week.dc.html` | 09 A Planner's Week | warm light diary, Monday to Friday | each day one real task on one real screen (import, level, check, risk, report) |
| `10-benchmark-paper.dc.html` | 10 Benchmark Paper | academic paper, two columns, serif | abstract, Fig. 1–n real screenshots, a results table from the evidence |
| `11-annual-report.dc.html` | 11 Annual Report | report spreads, cool grey and deep green, big numerals | big real numbers beside the screen that produced them |
| `12-datasheet.dc.html` | 12 Datasheet | vendor product datasheet, white and industrial orange | spec tables, ordering information = indicative prices, annotated screens |
| `13-night-shift.dc.html` | 13 Night Shift | dark, safety-yellow accents | real screens lit on a dark page; one sharp yellow action |
| `14-gantt-page.dc.html` | 14 Gantt Page | the page laid out as a Gantt: timeline scale at top, sections are bars | a red critical-path line joins the sections; screens sit in the bars |
| `15-permit-to-work.dc.html` | 15 Permit to Work | a permit form, carbon-copy layers, stamps | Skedy's real proposal is the permit; "Approve" stamps it; screenshots attached |
| `16-calm-premium.dc.html` | 16 Calm Premium | vast white space, one large screen per section, soft shadow | slow, quiet, one idea per screen |
| `17-broadsheet.dc.html` | 17 Broadsheet | newspaper: masthead, columns, captions | screenshots as news photos; pricing as classifieds |
| `18-skedy-storyboard.dc.html` | 18 Skedy Storyboard | friendly storyboard panels, rounded, bright | Skedy walks through real screens, panel by panel |
| `19-boundary-map.dc.html` | 19 Boundary Map | security-first, deep teal, diagram | a network boundary diagram; real screens inside it; a list of what never crosses |
| `20-ledger-dense.dc.html` | 20 Ledger Dense | as dense as the app: 13 px, hairlines, tabular numbers, kbd hints | fact tables beside tight crops of real screens |
| `21-chart-room.dc.html` | 21 Chart Room | nautical chart for offshore EPCI: soundings, rhumb lines, muted sea blue | real screens as chart insets; the critical path as a plotted course |
| `22-film-strip.dc.html` | 22 Film Strip | black, sprocket strips | frame sequences of the optimiser and levelling, frame by frame |

Make each direction committed and unmistakable: if two boards could be swapped without anyone noticing, one of them failed.
