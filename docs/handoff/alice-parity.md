# ALICE parity: handoff (live state)

Roadmap: [docs/roadmap/alice-parity.md](../roadmap/alice-parity.md). Existing generative layer: [docs/references/generative-scheduling.md](../references/generative-scheduling.md).
Owner request (2026-11-03): cover every gap, including the sources not read yet, then build all gaps.

## Source capture (2026-11-03)

- 11 ALICE videos transcribed with faster-whisper (medium, GPU) and filmed into contact sheets with the `/reanimate` skill (`frames.ts` one frame per 5 s, ETH talk one per 20 s; `sheet.ts filmstrip`). Transcripts, sheets and per-topic notes stay in the session scratchpad, outside the repo (thesis material).
- Reading zips: academic background only. Relevant: RCPSP with Alternative Subgraphs (a recipe = an alternative branch of several activities), feeds G2.
- `/reanimate` installed at `~/.claude/skills/reanimate` from github.com/NiazMorshed2007/reanimate (3f7a55a), Windows patch for `ffmpeg.exe`, notes in its SKILL.md.

## Status

| Step | Rows | State | Evidence |
|---|---|---|---|
| 0 | capture videos + zips | done | three notes (recipes, constraints, ETH talk); roadmap rows G8, G9, G16 corrected, G18-G30 added |
| 1 | G1 + G6 Recipe Matrix import / export, G18 formulas | done (logic + import routing) | `analysis/alice/recipeMatrix.js`, `formula.js`; CSV and XLSX open through `readSchedule` (layout `recipes`); the 4 ALICE sample books open, round trip identical (ALICE_RECIPE_DIR) |
| 2 | G4 crews as modes, G24 trickle down | done (logic) | Min..Max crews -> `ext.OPT.cfg.modes`; `crews.js` `minCrews` |
| 3 | G10 ranked objectives, G13 cost report | done (logic) | `objective.js` `rank` / `preset` / `budgetMs`, `compareScores`; `costReport.js` |
| 4 | UI: ranked objectives, crew sweep, cost report as PlanLab-parity (F90) rows; Recipe Matrix export button, G12 scatter, G25 What If card | done | F90 rows `alice-ranked`, `alice-crews`, `alice-cost`; export in F185; F185 What if tab (`windows/F185WhatIf.jsx`, logic `whatIf.js`, `test-alice-whatif.mjs` 9/9): levers labor / equipment / materials / rates / saturate, scenario list with deltas, generated solutions re-scored on one cost, working days vs cost scatter, card with Apply; checked in the browser on :33033 |
| 5 | G8 adjacency, G9 too-long check, G7 materials, G19 calendar override, G14 overtime | done (logic + F90 rows) | `adjacency.js` (forest search, soft links run `adj`), `materials.js` (stock repair, run `mat`), `operations.js`; F90 rows `alice-adjacency`, `alice-materials`, `alice-continuity` |
| 6 | G2 + G3 + G22 + G23 recipe library and editor window (draws adjacency groups too) | done | F185 Recipes window (`windows/F185Window.jsx`, logic `recipeEdit.js`): status, Copy / Delete / library, op edits incl. G9 continuity and G19 calendar, hours per op, recipe graph, Apply via `api.commit`, export, selective import, adjacency groups typed + solved; checked in the browser on :33033 (edit, Apply, export 2.5 KB xlsx, library, solve F1>F2>F3 fronts) |
| 7 | G15 4D / IFC, G17 .mpp, G26, G27 | done except G17 (parked) | G15 done: IFC reading and 4D playback already existed (F12, `workspace/logic/ifcBind.js`, no dependency); added the baseline generated from the model, `ifcModel.js` (recipe per IFC class, L / W / H / volume / level from the element box, supports from what each element stands on) and "From a BIM model (IFC)" in the F185 Zones tab (`test-alice-ifc.mjs` 5/5, checked on :33033). G26 done: `zones.js` placeholder model (levels x sections x recipes, quantities split, level on level) + re-zoning sweep, F185 Zones tab (`test-alice-zones.mjs` 10/10, checked on :33033). G27 done: `rebuild` keeps status, actual dates, remaining days and the data date (`test-alice-update.mjs` 5/5; What If and the generator already keep them) |
| 8 | G16 kept sequences; gate and smoke | done | 8b3fa0332 (setSequences, F185 Adjacency tab, test-alice-sequence 13/13); gate `test:alice` 4e9d81c50 + 5f75f7f7d; browser smoke `test:f185-ui` 60a645996 + 6f1735be9 (18/18 light + dark) |
| 9 | G11 auto crew ranges, G5 rate-driven durations on any schedule | done | G11 d8a3d5ddf (autoParam.js 8/8); G5 rateDur.js (test-alice-rates 8/8), F185 empty-state buttons, smoke green |

Tests: `npm run test:alice` (16 suites, fast gate and CI); `UI_URL=http://localhost:33033 npm run test:f185-ui` (browser, not in CI). Real ALICE sample books: set `ALICE_RECIPE_DIR` (thesis folder, never copied into the repo).

## Open questions

- Owner: G17 binary .mpp import: add a dependency or a server converter (MPXJ), or keep the MS Project XML route (GEN-001). See "Parked for the owner".
- Owner: G20 subcontractors: crews of one subcontractor sharing its "# Available" is a pooled capacity across resources; the AIRL levelling checks each resource on its own, so it needs an engine change (parked; crews keep `subcontractor` from the pool today).
- Owner: G28 exact ties (FaS / SaS / FaF / SaF) need an engine change to force a zero gap; today they read as FS / SS / FF / SF flagged `exact`.

## Parked for the owner

- G17 binary .mpp import. An .mpp file is an OLE compound file whose project streams (Props, FixedData, Var2Data) are undocumented and change between Project versions; the only complete readers are MPXJ (Java / .NET) and commercial libraries. A pure-JS reader means writing the compound-file layer plus reverse-engineering those streams, with no reference files in this repo. Today the import refuses .mpp with a message (`uploadGuard.js` IMP-004) and MS Project XML (MSPXML) is read in full, so users can save as XML from Project. Owner's call (GEN-001): add a dependency or a server-side converter (MPXJ), or keep the XML route.

## Close-out (2026-11-04)

ALICE parity is built in the ALICE layer (`app/src/analysis/alice/`, F90 rows, F185 Recipes window); `engine.js` was not changed. Gate: `npm run test:alice` (16 suites), in the fast gate and CI (5f75f7f7d).

| Rows | Commit |
|---|---|
| G1 G6 G18 Recipe Matrix import / export, formulas | a2cb1c7e2 |
| G4 G24 crews as modes, trickle down; G10 ranked objectives; G13 cost report | a2cb1c7e2 |
| G7 materials, G8 adjacency, G9 continuity, G14 overtime, G19 calendar override | 569d5895f |
| G2 G3 G22 G23 Recipes window, library, selective import, export | 9a6ea47d1 |
| G12 solutions scatter, G25 What If card, G27 manage update | 06bcba547 |
| G26 placeholder model, re-zoning | 9dc193e91 |
| G15 baseline from an IFC model (4D playback was F12) | b3d317f72 |
| G16 kept sequences: every search keeps them, best order replays through `airl` | 8b3fa0332 |
| G29 generated schedules keep their own snapshot | existing (scenarios are copies) |
| G11 auto crew ranges (half to double crew per task) | d8a3d5ddf |
| G5 durations from production rates on any schedule | 7b3e3851f |
| runner, gate, smoke | 4e9d81c50, 5f75f7f7d, 60a645996, 6f1735be9; csv check 230e9d61e |

Not built, with reasons:
- G17 binary .mpp: parked for the owner (above): needs a compound-file reader plus the undocumented MPP streams, or a dependency / server converter (GEN-001). MS Project XML is read.
- G28 exact ties FaS / SaS / FaF / SaF: read as FS / SS / FF / SF flagged `exact`; the integer day grid cannot force a zero gap, and forcing it needs an engine change (engine.js is trusted math, change only with a failing test and owner reason).
- G20 pooled subcontractor capacity: parked; crews of one subcontractor sharing one "# Available" needs pooled capacity in levelling (engine change).
- G21 crane rules: partial; fields kept on the resource, no behaviour, because no source shows how they act.
- G30 "Elastic Min" / "Elastic Max": no source explains them (blocked, no source).

## App gap list status (session end, 2026-11-04)

G1-G30: 25 done, G21 partial (no source), G17 G20 G28 parked for the owner (dependency or engine change), G30 blocked (no source). All built rows are on origin/main; `npm run test:alice` 16/16 suites green, `test:f185-ui` green light and dark. A reuse map for the Intelligent Scheduling generator (docs/roadmap/intelligent-scheduling.md) was sent to its session: S1 reuses `findCycle`, `setSequences` validation, `rateDurations`, `autoParametrize`; S4 reuses the `rebuild` progress carry; S6 reuses `ifcElements`; methodology expansion, template rules, % DUR lag and gen_key are new.

## Placement canvas (2026-11-04)

Canvas https://claude.ai/artifact/JAaMKWfTBe1xbVh4yFhTon (source `docs/design/alice-canvas`, `node build.mjs && node render.mjs`; lint 11/11 with `--after-only`). After only: the owner did not answer the Before / After question, so the skill default applies. A00 maps every G row to the traditional screen it keeps and the ALICE version beside it. 42 stories: 26 built, 9 partial, 7 new.

Build list from the canvas (open, not built; each a NEW or PARTIAL mark):
- A01 / A04: Schedule ribbon gets a `method` cluster (Recipes F185, Continuity F69, What if); palette and Features submenu stay.
- A03: F185 Export "Edit in GridCraft" (bytes into F182 props), F182 "Use as Recipe Matrix" for a book that passes `isRecipeMatrix`, into F185 selective import; the diff names recipe and operation. Upstream GridCraft untouched.
- A04: Activities grid column Continuous (same flag as F69), CONT mark on the Gantt bar, Validation extras row "Continuity fits its calendar", three fixes (Overtime Calendar, Allow split, Show in Recipes).
- A02 formula autocomplete; A05 overtime date range; A06 lever ranges in Optimize; A08 Ranked / Weighted switch in Optimize.

### Canvas version 2 (2026-11-04): every ALICE screen, A2 Ledger

Owner: "still far from what ALICE have, make it 100% identical using template A2 (ledger) from UIUX". Redrawn as one board per ALICE screen, matched in function, panels, field labels, order and states from the training-video notes: A01 Project Recipes list, A02 Import Recipes (3 steps), A03 recipe graph, A04 task card INFO..RATES, A05 DURATION tab + Operation Continuity, A06 Recipe Matrix in GridCraft, A07 Project Resources (7 tabs), A08 plan view / supports / Choose A Recipe, A09 Adjacent Groups, A10 What If, A11 Optimization + Solutions. Style is the uiux A2 Ledger direction (32 px rows, hairlines, radius 4 / 6, toolbar with count and kbd, one accent #0A7473) on Solvarium tokens; ALICE's brand and visual skin are not copied. 47 stories: 24 built, 12 partial, 11 new. Lint 11/11 `--after-only`. Old v1 board files removed. The v1 build list above still holds; v2 adds: tabbed task card (A04), Import summary (A02-2), Recipe Link / LOE nodes (A03-2), plan view with tree and element dashboard (A08), drawing tools for adjacency (A09).

### Canvas version 3 (2026-11-04)

Owner: "A08-A11 still terrible" and "add snapshot capture of what is originally the UI from ALICE ... in the bottom of each canvas". A08-A11 now draw the ALICE pages themselves: Create Your Plan (top bar with support-group stepper, build-up slider, Recipes / Resources / Solutions; left tree Family / Level / Recipe / Properties; isometric model with yellow = has recipe; bottom counter and tool row; element card), Adjacent Groups panel with red links and star starts on the model, Explore Scenarios (Plot / Hide dots, Cost x $1000 vs Time in Calendar Days, scenario cards, What If card), Solutions and Compare Solutions (Compare contents drawn, no source). Ranked objectives stay a Solvarium screen (no ALICE frame shows them). Every board ends with a "Reference: the original UI" strip of cropped training-video frames: `docs/design/alice-canvas/refs.py <frames dir>` writes `project/ref/` (gitignored, private canvas only; browser bars, user names and taskbars cropped). Kit gained `board({ refs })`; canvas rows size to the tallest board. canvas-to-app plugin 0.3.2 asks the reference-snapshot question (source E:/dev/canvas-to-app, not in this repo). 48 stories: 24 built, 13 partial, 11 new.

### Canvas version 4 (2026-11-04)

Owner: "still far from the actual, please make it much more same like 100% however with our UIUX". A01-A07 rebuilt on `docs/design/alice-canvas/alice-ui.mjs`: ALICE screen geometry (drawer pages over the faded model, × / ‹ round tab, illustration header, icon tabs with ringed active icon and filled label, pill fields, outlined Copy / red Delete, floating task card with − and ⚙ ▾, recipe graph nodes with crew icon and status dot, two-cell link labels, three-step dialog) in Solvarium tokens (Inter, neutral greys, teal for ALICE blue, ok-green for ALICE green). Own icons and illustrations; no ALICE artwork. A08-A11 kept from v3. Lint 11/11.

## Next step

Nothing open for ALICE parity until the owner answers the two open questions. Resume a session from `.checkpoints/resume-alice.md` (untracked) or from this file: read the close-out table, run `npm run test:alice` from app/, then act on the owner's G17 / G20 / G28 answer.

## Gap audit, second source (2026-11-08)

Owner request: check the two Drive folders and list what ALICE does that Solvarium lacks or lacks examples for. Folder "ALICE" was already captured (G1-G30). Folder "alice" (ALICE rebuild PRD, 177 feature IDs, W01-W21, 93 help articles) was audited read-only by four Sonnet agents, then spot-checked and recounted by the lead. Result: 63 built, 88 partial, 4 need an example, 20 missing, 2 maybe out of scope. New roadmap rows G31-G46 (every missing ID is in a row). Agent tables, brief and corrections stay in the session scratchpad (ALICE material, never in the repo).

| Rows | State | Evidence |
|---|---|---|
| G31-G46 recorded | done | this commit |
| G45 example pack | done | 391df24f2 + vps/g45-ui merge: W04 resource load by code (F11), W19 area density (F14), sample + Help en / id |
| G31 Schedule Sync | done | 8d5de603a + e67936d44 (`xerSync.js`, F16 card, opt-in when >= half matches), `test:xer-sync` |
| G32 Optimize screen | done | merge 56c2cff4a, vps/g32-tests, vps/g36-pdf (F192 registry done, views 1440 / 1024 / 390 light and dark on the dev harness) |
| G33 Targeted Optimization | done | dc19bef53 (`accel.js` goal + group caps, Acceleration panel), `test:accel` |
| G34 quality preset | done, owner check | 5ab009379; ASSUMED: M06 rule, M11 rule, severity x2 on M09 / M13 |
| G35 Saturate with locks | done | c76a806bc (Explore), d7172f984 (What If card), `analysis/saturateLock.js` |
| G36 site canvas | done (partial) | merges 26912298c, vps/g36-gaps, vps/g36-pdf: code / field / PDF markup sources, per-solution timelapse, Gantt by block, AA labels; open: labels too small at 390 px (pan and zoom not built) |
| G37 logic tools | done | 4f9f51b7c, vps/g37-soft merge (Suggest soft links from M06, accept one or all), `test:logic-review` |
| G38 resource details | done | 72e1f32b5 (`resourceLevel.js`, default units, amount formulas, `roundUp.js`); level rules ASSUMED, owner check |
| G40 difference report | done | f7f8da9b8 (`forensics/diffReport.js`, Report on Compare and Explore), `test:diff-report` |
| G43 admin and platform | done | a61a0907f, cbcf2d9b5 (last sign-in, resend, deactivate, OIDC setup, password rule ASSUMED, IT guide) |
| G44 export keeps levelled dates | done | e570605ac (CS_MSOA option, XER + P6 XML); TILOS guide registered |
| G39 cash constraint, scenario description | done | bd8465dab (cash balance limit, describe from settings; two rules ASSUMED) |
| G41 BIM element milestones | done | 99bb6677e (bim/milestones.js, BimMilestones panel, FNLT lock) |
| G42 project folders | done | d84fb043b (local + server, migration 040, folder share) |
| G46 support access, trial folder, P6 export | done | c62a176a0, 5bdd2bf74, e1285eb02, 4bfb5da02 |

Cross-check with the New schedule wizard (F190, answered by the Skedy principal session from main 89bdc0e36, confirmed by grep): D-04 start date + currency is built (`questions.js:32,35,53`); Schedule Sync is not on the F190 roadmap; W02 has a DCMA card only on the wizard path (`Panels.jsx:135` `ns-dcma-card`), a plain Home drop shows none.

Owner answers (2026-11-08): Q4 keep all of G46; Q5 build in the proposed order with Cursor workers. Not checked: no app run, no browser, no tests; help-article depth judged from text only.
Build run (2026-11-09): Cursor workers through Orca, coordinator checkpoint `.checkpoints/coord-alice-build.md` (gitignored). What's new entries ALI-31..ALI-45 recorded (owner approved the whatsNew.js takeover 2026-11-09).
Next step (2026-11-09, VPS team 3 merged: acumen-golden, g36-pdf, g37-soft, g45-ui): every G31-G46 row is done except G36 (one 390 px gap). Acumen risk golden: floor fixed; 8 P80 driver cells (evTotal x3, actRisk x5) stay red, because the Acumen exports hold no per-iteration samples and the contribution rule is undocumented; seeds 1-32 show a systematic difference, not noise. Owner decides: keep red, or record a documented known-gap list (never loosen the band); a real fix needs Acumen output for a small known network. Also open: views were on the dev harness, not the built preview; initial JS over the perf budget (owner).


## Assumed rules, owner approved (2026-11-09)

ALICE does not publish these rules. The owner approved all of them on 2026-11-09 on one condition: each keeps its `ASSUMED:` note in the code (and in the UI text where it already shows), so a later source can replace it.

| Row | Rule | Where the note is |
|---|---|---|
| G34 | M06 preferential logic, M11 path convergence, severity x2 on M09 and M13 | `app/src/analysis/quality/metrics.js` (M06 and M11 descriptions show "ASSUMED" on screen) |
| G38 | Resource-loading levels L1-L4, placeholder names, equipment counts as a trade | `app/src/analysis/alice/resourceLevel.js` |
| G38 | Default units are units per day | `app/src/analysis/alice/assignDefault.js` |
| G39 | Same-day deliveries count before draws; one delivery funds a draw only when its own amount covers it | `app/src/analysis/alice/materials.js` |
| G43 | Password: 10 characters with 3 of 4 classes, or a 16+ passphrase; existing passwords still sign in | `server/passwordRule.mjs` (`PASSWORD_RULE`) |
