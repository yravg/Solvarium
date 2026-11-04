# IFC / BIM 3D (roadmap)

Goal: a Model viewer in Solvarium with real IFC geometry, element tree, properties, element-level links to activities
and 4D playback, laid out like the reference model-based scheduling product, built on CadCraft's IFC engine.
PRD: [../requirements/ifc-bim-3d.prd.md](../requirements/ifc-bim-3d.prd.md). Matrix:
[../requirements/ifc-bim-3d.coverage.md](../requirements/ifc-bim-3d.coverage.md). Live state:
[../handoff/ifc-bim-3d.md](../handoff/ifc-bim-3d.md). Canvas source: `docs/design/ifc3d-canvas/`.

## Gap list (from the matrix, 45 rows)

1 built, 17 partial, 25 missing, 2 out. The partial rows all start from the F12 IFC 4D tab (`ifcBind.js`, `F12Ifc.jsx`,
`F12Ifc3d.jsx`) and the ALICE baseline (`ifcModel.js`).

## How CadCraft is consumed (recommended; owner question Q1)

The GridCraft pattern in `CLAUDE.md`, with one difference: Solvarium holds this pin itself (Milestone has no CadCraft).

1. **Pin.** `app/scripts/cadcraft.pin.json`: `{ "repo": "getcadcraft/bimcraft", "tag": "v0.8.1", "commit": "<sha>" }`.
   One file says which upstream is used. A pin change is one commit with the rebuild and the suites.
2. **Build.** `app/scripts/build-cadcraft.mjs` (same shape as `scripts/build-gridcraft.mjs`): fetch the pinned commit into
   the gitignored cache `app/.cadcraft/`, copy only the engine `app/ifc/` (cc-ifc, about 0.8 MB of ES modules) and the
   manifold-3d wasm, plus LICENSE and NOTICE, into the gitignored output `app/public/cadcraft/`. Add both paths to
   `.gitignore` next to the GridCraft lines. Never commit upstream source or output.
3. **Never edit upstream.** A fix goes upstream, or into our layer, or is a named patch applied by the build and listed
   in `app/scripts/cadcraft.pin.json`.
4. **Our layer.** `app/src/bim/`: `engine.js` (loads `/cadcraft/ifc/api.js` on demand; the only file that imports
   upstream), `viewer.js` (three.js scene, camera, picking, colours, sections), `links.js` (element / set links to
   activities, migration from `ext.F12.ifc`), `sets.js`; windows in `app/src/workspace/windows/F187*.jsx`. `ifcBind.js`
   stays the source of 4D states (`stateAt`, `fourD`).
5. **Licence.** Apache-2.0: keep LICENSE and NOTICE in the output, mark changed files (none planned). Trademark: the
   CadCraft and BimCraft names and logo do not appear in the Solvarium UI; credits name them in About / licences.
6. **Copyleft check.** web-ifc (MPL-2.0) is only an upstream test oracle, not copied. The build copies `app/ifc/` and
   manifold-3d (Apache-2.0) only; a test asserts no other upstream folder lands in the output.
7. **Fallback.** If the engine fails to load, the F12 IFC tab and its box view keep working (no change to them in B1).
8. **Later option (approach B of the PRD).** "Open in full viewer": mount the unmodified BimCraft browser edition in a
   window with a host bridge, for clash and authoring features we do not rebuild. Owner decision, not planned.

Not checked yet (step 1 confirms): the full import tree of `app/ifc/` (whether it needs anything outside the folder
besides manifold-3d), and a runtime embed of `IfcAPI` in our page.

## Steps (each with observable acceptance)

| # | Step | Acceptance | Stage |
|---|---|---|---|
| 0 | Canvas, matrix, PRD, roadmap, handoff | canvas published and in the mockups INDEX; lint 11/11; owner go | B0 |
| 1 | Pin and build CadCraft engine | `npm run build:cadcraft` writes `app/public/cadcraft/ifc/api.js`, LICENSE, NOTICE; nothing new tracked by git; `test:cadcraft-pin` checks pin, output list, no MPL files | B1 |
| 2 | Engine adapter `bim/engine.js` | a synthetic IFC4 (built in the test) opens; spatial tree, property sets and meshes come back; IFC2X3 and IFC4X3 samples too; refused schema gives today's message | B1 |
| 3 | BIM workspace shell BM12 | F187 opens from Features and F12; ten ribbon tabs, groups and commands equal the ribbon list (a test compares); File menu; docks with tabs; view tabs; commands not built show disabled with their stage; 1024 px; keyboard | B1 |
| 3a | 3D view and toolbar BM01, BM16 | real geometry; orbit, pan, zoom at cursor, fit, predefined views, render mode, opacity, window select; right-click groups; loading and error states as drawn; UI check drives real mouse and keys | B1 |
| 4 | Building Explorer BM13, properties BM17, Find Elements BM14, Project Information BM18, Settings BM25 | four explorer tabs, three-state dots; tree ⇄ 3D selection in step; property tabs; 10 000-row tree virtualised; dialogs as drawn | B1 |
| 5 | Links BM05 | element and set links, link by rule with preview, both-way highlight, Elements column in the Gantt; `ext.F12.ifc` binds migrate with no loss (test on a stored project) | B1 |
| 6 | Schedule Editor palette, Schedule Viewer, Schedule Animation BM19; 4D playback BM06; status colours BM07 | task ⇄ elements; overlay week / month / completed cost / %; play / pause / step / speed, week / day, Gantt date in step, legend with counts; reduced motion steps; states equal `fourD` on the same date | B1 |
| 7 | Model tab entries BM11 | steps 1, 2 and 7 gain the entries; F12 "4D in the IFC window" kept; needs the Model tab on main | B1 |
| 8 | Sets, sections, colour by, planned vs actual | BM03, BM14, BM15, BM04, BM07 float / property, BM18 appearance / spatial, BM19 zones / methodology, BM06 baseline view as drawn | B2 |
| 9 | Quantities, 5D, federated, versions, console, add-ins, online | BM08, BM20, BM21, BM24, BM25, BM10 as drawn; model store decision Q3 first | B3 |
| 10 | Clash and BCF | BM09, BM22, BM23; only after the owner keeps it in scope (Q4) | B4 |
| 11 | Region / vendor add-ins | BM24 B5 commands; only after Q8 | B5 |

Order: 1 → 2 → 3 → 3a → 4 → 5 → 6 → 7. Steps 1 and 2 done (d0efd404a, 82b9c8708). B2 to B5 each need their own go.
Matrix after the reference parity pass (4 Nov): 108 rows, 1 built, 39 partial, 65 missing, 3 out (sections K to T added).
Scope change (owner, 2026-11-04): PRD and canvas rebuilt for full reference parity (canvas v6, boards BM12 to BM25); steps 3 to 7 replanned above.

## Open questions

Q1 to Q6 in the PRD section 8. Q1 (dependency) blocks step 1.

## Tests per step

Every step: `npm test` fast gate green, `test:ifc3d` and `test-ifc3d-ui` unchanged, a new `test:bim-*` suite listed in
`scripts/ci-suites.mjs` and `.github/workflows/test.yml` in the same commit, 1024 px, light and dark, keyboard, no project
open, reduced motion. GitHub Actions are off (billing): run the gate locally before any push.
