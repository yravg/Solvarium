# IFC / BIM 3D: coverage matrix (BIM)

Date: 2026-11-04. PRD: [ifc-bim-3d.prd.md](ifc-bim-3d.prd.md). Roadmap: [../roadmap/ifc-bim-3d.md](../roadmap/ifc-bim-3d.md).
Handoff: [../handoff/ifc-bim-3d.md](../handoff/ifc-bim-3d.md). Canvas: see the handoff (source `docs/design/ifc3d-canvas/`).

Every 3D / BIM capability of the reference model-based scheduling product (BEXEL Manager), mapped against the CadCraft
project (github.com/getcadcraft, mainly BimCraft v0.8.1) and Solvarium today.

## Sources

- **W**: the reference webinar (youtube ZVbCkgO2hOE), as recorded in
  [intelligent-scheduling.coverage.md](intelligent-scheduling.coverage.md) sections F (V rows) and G (B rows). Times are
  the ones recorded there.
- **P**: the reference product's public description of its model features. Not seen in the webinar; the capability is
  recorded, its exact screen is not. Clean room: no vendor text, frames or icons in the repo.
- **CadCraft column**: read from the org's repos on 2026-11-04 (README, help pages, file headers, `PROVENANCE.md`,
  `THIRD_PARTY.md`); nothing was run. Full study with source URLs: the shared session notes `cadcraft-study.md`
  (outside the repo). "yes" = documented in BimCraft help or headers; "unverified" = not found in what was read.
- **Solvarium column**: read from the code on main: `app/src/workspace/logic/ifcBind.js` (readIfc, autoBind, bindRows,
  stateAt, fourD), `app/src/workspace/windows/F12Ifc.jsx` and `F12Ifc3d.jsx`, `app/src/workspace/logic/ifcView.js`,
  `app/src/analysis/alice/ifcModel.js`; and screenshots of the F12 IFC 4D tab on :33033 (canvas Before views).

Status words (Solvarium today): **built** = does the job as the reference does; **partial** = part exists (Exists /
Missing in the row); **missing** = nothing; **out** = out of scope, with the reason.

## A. Viewer navigation

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-001 | Open an IFC model and draw its real geometry | P | yes: cc-ifc engine (STEP + IFC2X3/4/4X3 schemas, extrusions, breps, NURBS, booleans via manifold-3d wasm), three.js WebGL | Exists: one box per element, only extruded rectangles / circles and bounding boxes (`readIfc` extents, max 4,000 boxes). Missing: every other body type, real meshes | partial | BM01 | B1 |
| BIM-002 | Orbit, pan, zoom | P | yes (OrbitControls) | Exists: orbit, wheel zoom, keyboard orbit (`ifcView.js`). Missing: pan, zoom at cursor | partial | BM01 | B1 |
| BIM-004 | Fit, home and standard views (top, front, side) | P | yes (Fit, Top / Front / Side) | Exists: isometric home camera only. Missing: fit, standard views, view cube | partial | BM01 | B1 |
| BIM-005 | Walk / first-person mode | P | yes | missing | missing | BM01 | B2 |
| BIM-003 | Large models: background load, progress, cancel | P | partial: scan in a Worker (`open-async.js`, header: about 2 s for 200 MB); cancel unverified | Exists: read progress bar, 100 MB cap. Missing: background geometry, cancel, tree first | partial | BM01 | B1 |
| BIM-062 | Saved viewpoints | P | yes (saved views) | missing | missing | BM07 | B2 |
| BIM-053 | Record or export the 4D run / a walkthrough as video | P | partial: recorded walkthroughs; 4D video unverified | missing | missing | BM06 | B3 |

## B. Element tree and properties

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-010 | Spatial tree: project, site, building, storey, element | P | yes (`properties.getSpatialStructure`) | Exists: flat table of class + name groups with counts. Missing: hierarchy, element rows, visibility ticks | partial | BM02 | B1 |
| BIM-011 | Tree by IFC class / type with counts | P | unverified (spatial tree confirmed) | Exists: groups carry their class. Missing: class tree | partial | BM02 | B1 |
| BIM-012 | Properties panel: attributes, property sets | P | yes (`getPropertySets`, `getTypeProperties`, classifications) | Exists: name and class only; ALICE derives box Length / Width / Height / Volume / Level (`ifcModel.js`). Missing: property sets | partial | BM02 | B1 |
| BIM-014 | Quantity sets (IfcElementQuantity) in properties | P | yes (quantity totals to CSV) | Exists: box volume (ALICE). Missing: model quantity sets | partial | BM02, BM08 | B1 |
| BIM-013 | Find elements by name, GlobalId or property | P | yes (rule-based Find) | missing | missing | BM02 | B1 |
| BIM-015 | Custom breakdown structure over the model | W B041 | unverified | missing | missing | BM02 | B3 |
| BIM-016 | Add or edit custom properties on elements (data enrichment) | P | unverified (BimCraft authors IFC; property editing not confirmed) | missing | missing | BM02 | B3 |

## C. Selection sets, visibility

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-020 | Smart selection sets by property rules | W V13 0:21:26, B040 | yes (saved search sets) | missing | missing | BM03 | B2 |
| BIM-021 | Manual selection sets | W B040 | unverified | missing | missing | BM03 | B2 |
| BIM-022 | Isolate, hide, x-ray (ghost), show all | P | yes (`vis.isolate(keys, {ghost})`, see-through) | missing | missing | BM03 | B2 |
| BIM-023 | Auto distribute mis-levelled elements to the right storey | W V04 0:13:02 | unverified | missing | missing | BM03 | B3 |

## D. Sections and measuring

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-030 | Section box | P | yes (also multi-box volumes) | missing | missing | BM04 | B2 |
| BIM-031 | Section planes | P | yes | missing | missing | BM04 | B2 |
| BIM-032 | Measure distance with snapping | P | yes (also face area) | missing | missing | BM04 | B2 |

## E. Colouring

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-060 | Colour elements by schedule status | W V09 0:16:20 | yes as a mechanism (`setColors(Map key → hex)`); the status itself comes from our schedule | Exists: done / in progress / not started / unbound looks with non-colour cues (`F12Ifc3d.jsx`). Missing: legend with counts, click to select | partial | BM07 | B1 |
| BIM-061 | Colour by float, zone or any property | P | yes (colour by property) | missing | missing | BM07 | B2 |
| BIM-063 | Legend in the view | W V09 | unverified | missing (counts are chips outside the view) | missing | BM07 | B2 |

## F. 4D: link to activities, playback

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-040 | Link activities to model elements | W (4D is a by-product of scope, IS matrix lesson 10) | partial: 4D CSV (Task, Start, Finish, Field, Value) links each task to elements matching a field | Exists: group-to-activity binding by hand (`bindRows`, `ext.F12.ifc`). Missing: element and set links, both-way highlight | partial | BM05 | B1 |
| BIM-041 | Automatic linking by rule | W V13, V22 | partial: CSV Field / Value match | Exists: "Auto-bind by name" word match (`autoBind`). Missing: property / level rules with a preview | partial | BM05 | B1 |
| BIM-042 | Elements column and filter in the Gantt | P | no (no Gantt) | missing | missing | BM05 | B1 |
| BIM-043 | Links survive a model update | P | unverified | Exists: stale state for groups that vanished. Missing: GlobalId links | partial | BM05, BM10 | B1 |
| BIM-050 | 4D simulation: play the schedule on the model | W V09 0:16:20, B033 | yes (date slider and play) | Exists: 4D date slider and counts, boxes coloured (`stateAt`, `fourD`). Missing: play / pause / step / speed, real geometry | partial | BM06 | B1 |
| BIM-051 | Planned vs actual / baseline colouring | P | unverified | missing | missing | BM06 | B2 |
| BIM-052 | 4D date in step with the Gantt | P | no | missing | missing | BM06 | B1 |
| BIM-054 | Animation settings (step, speed, colours) | W B023 | unverified | missing | missing | BM06 | B1 |

## G. 5D, quantities

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-070 | Quantity takeoff from the model | P, IS SOLIS-003 | yes (quantity totals to CSV); TakeoffCraft carries the same engine | Exists: box Volume per element (ALICE). Missing: quantity sets, area, grouping, table, export | partial | BM08 | B3 |
| BIM-071 | Link quantities to cost items (auto-assign) | W B035, V41 | unverified | Exists: BoQ items with quantities and unit rates (F186, `gen/boq.js`). Missing: model class / set to cost item | partial | BM08 | B3 |
| BIM-072 | 5D simulation: cost to date and cash flow during 4D | W V27 0:36:40 | unverified | missing (cost curves only in Reports) | missing | BM08 | B3 |

## H. Clash

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-080 | Clash detection between sets / models | P | yes (clash checks across models) | missing | missing | BM09 | B4 |
| BIM-081 | Clash statuses and BCF issues | P | yes (BCF 2.1) | missing | missing | BM09 | B4 |

## I. Federated models, IFC versions

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-090 | Several models in one view (federation) | P | yes (`setModel(m2, {add: true})`) | missing (one model per project) | missing | BM10 | B3 |
| BIM-091 | IFC2X3, IFC4, IFC4X3 | P | yes (three schema files) | Exists: all three accepted, STEP text, boxes only (`schemaSupported`). Missing: geometry for most bodies | partial | BM10 | B1 |
| BIM-093 | .ifczip and ifcXML | P | unverified | missing (refused) | missing | BM10 | B3 |
| BIM-092 | Model version compare and update keeps links | W V39, V40 (scope update) | unverified | Exists: stale binds after a new file. Missing: added / changed / removed by GlobalId | partial | BM10 | B3 |
| BIM-094 | Native authoring-tool plugins (export from design tools) | P | partial: Archicad exporter (`bim-project-bundle`) | out: Solvarium reads IFC only | out | — | — |
| BIM-095 | Cloud model hosting / publish | W B044 | no (desktop shell, browser edition) | out: model storage is owner question Q3 | out | — | — |

## J. Placement in Solvarium

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-100 | BIM entries in the Model tab steps 1, 2 and 7 | owner (Model tab, IS21 to IS28) | n/a | missing: Model tab designed and parked; BIM only in Export (F12) tab IFC 4D binding | missing | BM11 | B1 |
| BIM-101 | Viewer runs in the browser with no server | P | yes: plain ES modules, no build step | Exists: F12 3D is pure canvas, no library | built | BM01 | — |

## Counts

45 rows (counted from the Status column with awk): **1 built, 17 partial, 25 missing, 2 out.**
Canvas stories: 33, one per board story; the other rows are drawn inside their boards' views (BM01, BM02, BM06, BM07,
BM10) or are out / built.

CadCraft column over the 45 rows: **yes 23, partial 5, unverified 13, no 3, n/a 1.** The "no" rows (Gantt column, 4D
date in step with the Gantt, cloud) and the unverified 5D / cost / planned-vs-actual rows stay in our own layer whatever
engine is chosen.
