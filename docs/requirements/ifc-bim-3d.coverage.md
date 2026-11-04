# IFC / BIM 3D: coverage matrix (BIM)

Date: 2026-11-04. PRD: [ifc-bim-3d.prd.md](ifc-bim-3d.prd.md). Roadmap: [../roadmap/ifc-bim-3d.md](../roadmap/ifc-bim-3d.md).
Handoff: [../handoff/ifc-bim-3d.md](../handoff/ifc-bim-3d.md). Canvas: see the handoff (source `docs/design/ifc3d-canvas/`).

Every 3D / BIM capability of the reference model-based scheduling product (BEXEL Manager), mapped against the CadCraft
project (github.com/getcadcraft, mainly BimCraft v0.8.1) and Solvarium today.

## Sources

- **W**: the reference webinar (youtube ZVbCkgO2hOE), as recorded in
  [intelligent-scheduling.coverage.md](intelligent-scheduling.coverage.md) sections F (V rows) and G (B rows). Times are
  the ones recorded there.
- **H**: the reference product's public help centre and release notes, read 2026-11-04 (inventory with every URL: shared session notes bexel-ui-inventory.md, outside the repo). Command names only; no text, icons or images copied.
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
| BIM-001 | Open an IFC model and draw its real geometry | P | yes: cc-ifc engine (STEP + IFC2X3/4/4X3 schemas, extrusions, breps, NURBS, booleans via manifold-3d wasm), three.js WebGL | Built: real geometry from the CadCraft engine in the F187 3D view (src/bim/engine.js, ifc.worker.js, scene3d.js; aa2f95f10) | built | BM01 | B1 |
| BIM-002 | Orbit, pan, zoom | P | yes (OrbitControls) | Built: orbit, pan, zoom to cursor (Bim3dView.jsx zoomToCursor), test:bim-scene | built | BM01 | B1 |
| BIM-004 | Fit, home and standard views (top, front, side) | P | yes (Fit, Top / Front / Side) | Exists: Fit and the predefined views (scene3d.js, F187 toolbar). Missing: view cube | partial | BM01 | B1 |
| BIM-005 | Walk / first-person mode | P | yes | Built: Walk Mode with W A S D / arrows, Q and E, Shift for speed, drag to look (791035ac5) | built | BM01 | B2 |
| BIM-003 | Large models: background load, progress, cancel | P | partial: scan in a Worker (`open-async.js`, header: about 2 s for 200 MB); cancel unverified | Built: geometry in a worker with progress and Cancel (ifc.worker.js, ifcClient.js; 8c0eabb08) | built | BM01 | B1 |
| BIM-062 | Saved viewpoints | P | yes (saved views) | Built: Animation Viewpoint save / go to / rename / reorder / delete, Play walkthrough, Animation Scene with Apply (src/bim/views.js, BimViews.jsx; 661f0941b) | built | BM07 | B2 |
| BIM-053 | Record or export the 4D run / a walkthrough as video | P | partial: recorded walkthroughs; 4D video unverified | missing | missing | BM06 | B3 |

## B. Element tree and properties

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-010 | Spatial tree: project, site, building, storey, element | P | yes (`properties.getSpatialStructure`) | Built: Spatial Structure tab, building > storey > element (bim/explorer.js; 0a90182e8) | built | BM02 | B1 |
| BIM-011 | Tree by IFC class / type with counts | P | unverified (spatial tree confirmed) | Built: Elements tab, category > family (count) > element (bim/explorer.js; 0a90182e8) | built | BM02 | B1 |
| BIM-012 | Properties panel: attributes, property sets | P | yes (`getPropertySets`, `getTypeProperties`, classifications) | Built: Properties tab with attributes and property sets (BimProps.jsx, engine.js) | built | BM02 | B1 |
| BIM-014 | Quantity sets (IfcElementQuantity) in properties | P | yes (quantity totals to CSV) | Built: quantity sets in the Properties tab (engine.js qsets, panes.js) | built | BM02, BM08 | B1 |
| BIM-013 | Find elements by name, GlobalId or property | P | yes (rule-based Find) | Built: Find Elements dialog on the worker find op (engine.js, ifc.worker.js) | built | BM02 | B1 |
| BIM-015 | Custom breakdown structure over the model | W B041 | unverified | missing | missing | BM02 | B3 |
| BIM-016 | Add or edit custom properties on elements (data enrichment) | P | unverified (BimCraft authors IFC; property editing not confirmed) | missing | missing | BM02 | B3 |

## C. Selection sets, visibility

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-020 | Smart selection sets by property rules | W V13 0:21:26, B040 | yes (saved search sets) | Built: smart sets by rule (src/bim/sets.js, BimSets.jsx), test:bim-panes, test-f187-ui (f74c28e69) | built | BM03 | B2 |
| BIM-021 | Manual selection sets | W B040 | unverified | Built: manual sets by GlobalId (src/bim/sets.js), test:bim-panes (f74c28e69) | built | BM03 | B2 |
| BIM-022 | Isolate, hide, x-ray (ghost), show all | P | yes (`vis.isolate(keys, {ghost})`, see-through) | Built: show, hide, isolate, Isolate With Dim, undo visibility (scene3d.js, BimExplorer.jsx) | built | BM03 | B2 |
| BIM-023 | Auto distribute mis-levelled elements to the right storey | W V04 0:13:02 | unverified | missing | missing | BM03 | B3 |

## D. Sections and measuring

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-030 | Section box | P | yes (also multi-box volumes) | Built: section box with face handles, sliders, Reset, Fit to selection (src/bim/section.js; 0925855f3) | built | BM04 | B2 |
| BIM-031 | Section planes | P | yes | Built: splitting planes on a clicked face, move, flip, remove, up to six (src/bim/section.js; 0925855f3) | built | BM04 | B2 |
| BIM-032 | Measure distance with snapping | P | yes (also face area) | Built: Measure Distance with corner snapping, metres or feet (src/bim/section.js; 0925855f3) | built | BM04 | B2 |

## E. Colouring

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-060 | Colour elements by schedule status | W V09 0:16:20 | yes as a mechanism (`setColors(Map key → hex)`); the status itself comes from our schedule | Built: 4D state colours in the 3D view (scene3d setStates; 33160d25b) | built | BM07 | B1 |
| BIM-061 | Colour by float, zone or any property | P | yes (colour by property) | Exists: colour by any property through Custom Breakdowns, and by Total Float band of the linked activity (breakdowns.js; bb08b4286). Missing: colour by zone (ALICE zones are not tied to IFC elements) | partial | BM07 | B2 |
| BIM-063 | Legend in the view | W V09 | unverified | Built: view legend of the colour-coded views (BimBreakdowns.jsx) | built | BM07 | B2 |

## F. 4D: link to activities, playback

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-040 | Link activities to model elements | W (4D is a by-product of scope, IS matrix lesson 10) | partial: 4D CSV (Task, Start, Finish, Field, Value) links each task to elements matching a field | Built: Link Selection / Unlink by GlobalId in ext.F187.links (bim/links.js, BimSchedule.jsx) | built | BM05 | B1 |
| BIM-041 | Automatic linking by rule | W V13, V22 | partial: CSV Field / Value match | Built: Link by Rule with a preview (BimSchedule.jsx) | built | BM05 | B1 |
| BIM-042 | Elements column and filter in the Gantt | P | no (no Gantt) | Built: Gantt Elements column and table field bimEl (state/ganttView.js, analysis/gantt/settings.js) | built | BM05 | B1 |
| BIM-043 | Links survive a model update | P | unverified | Exists: links by GlobalId, stale and deleted-activity lists (bim/links.js). Missing: replace the model with a new version (BM10, B3) | partial | BM05, BM10 | B1 |
| BIM-050 | 4D simulation: play the schedule on the model | W V09 0:16:20, B033 | yes (date slider and play) | Built: Schedule Animation play / pause / step / scrub on the app playback clock (BimAnimation.jsx; 33160d25b) | built | BM06 | B1 |
| BIM-051 | Planned vs actual / baseline colouring | P | unverified | Built: View > Baseline Schedule colours each element ahead of, as or behind its baseline on the 4D date, counts in the legend (src/bim/schemes.js; 75484ff4e) | built | BM06 | B2 |
| BIM-052 | 4D date in step with the Gantt | P | no | Built: the Gantt date line follows the 4D date (views/GanttPlay.jsx playState; 33160d25b) | built | BM06 | B1 |
| BIM-054 | Animation settings (step, speed, colours) | W B023 | unverified | Exists: step by day / week / month, speed, Schedule Settings colours (BimAnimation.jsx, BimDialogs.jsx). Missing: element fade-in | partial | BM06 | B1 |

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
| BIM-100 | BIM entries in the Model tab steps 1, 2 and 7 | owner (Model tab, IS21 to IS28) | n/a | Exists: Model tab step 1 Model viewer, step 7 Model viewer: 4D, Link schedule to elements, Colour by (8683bf562). Missing: step 2 Zones from levels (needs ALICE zones) | partial | BM11 | B1 |
| BIM-101 | Viewer runs in the browser with no server | P | yes: plain ES modules, no build step | Exists: F12 3D is pure canvas, no library | built | BM01 | — |

## K. Workspace shell, ribbon, docks (reference parity, added 2026-11-04)

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-110 | BIM workspace screen: inner ribbon with the ten reference tabs Manage, Selection, Clash Detection, Cost, Schedule, View, Settings, Online, Add-ins, Selection Sets, each command in the same group, order and name, with our own coloured icon of the same meaning | W 0:13:02, 0:16:40; H ribbon-view | no (own toolbar) | Built: F187 BIM workspace with the ten-tab ribbon (bimRibbon.js, F187Window.jsx; 4e5fbdfd9), test:bim-ribbon | built | BM12 | B1 |
| BIM-111 | Application menu: New Project, Open, Save, Save As, Export to IFC, Exchange (import / export project data) | H create-and-open-project | partial (open / save IFC) | Exists: project open / save in File. Missing: BIM project commands | partial | BM12 | B1 |
| BIM-112 | Dock layout: left (Building Explorer, Selection Sets, Custom Breakdowns), right (Properties, Selection Info, Materials, Documents, Level Map), bottom (Schedule Editor, Schedule Animation, Quantity Takeoff, Assigned Items, Cost Editor, Clash, BCF Manager, Console); drag, group, float | W 0:16:40, 0:10:10; H ribbon-view | unverified | Exists: left, right and bottom docks with the B1 / B2 panes incl. Selection Info and Level Map (F187Window.jsx). Missing: the B3 / B4 palettes (takeoff, cost, clash, BCF) and Materials, Documents | partial | BM12 | B1 |
| BIM-113 | View > Workspace: Windows check list, Export Layout, Import Layout, Reset Layout | H ribbon-view | no | Built: View > Workspace Windows, Export / Import / Reset Layout (bimRibbon.js, F187Window.jsx) | built | BM12 | B1 |
| BIM-114 | Centre view tabs: Perspective, Ortho, Schedule, Perspective Color Coded, Ortho Color Coded, Level Map, Assignment, Baseline Schedule; drag to reorder, split into tab groups | W 0:16:40; H 3d-viewport | partial (perspective / ortho) | Exists: 3D, Orthographic, Schedule Viewer and the two colour-coded view tabs (Bim3dView.jsx, fourd.js). Missing: Level Map, Assignment, Baseline Schedule tabs, drag to reorder | partial | BM12 | B1 |
| BIM-115 | Title shows project : version and an unsaved mark; Auto-Save covers schedules, templates, cost | H ribbon-view; W 2026-07 | no | Exists: title with project and version, unsaved mark (F187Window.jsx). Missing: Auto-Save of templates and cost (B3) | partial | BM12 | B1 |
| BIM-116 | Shortcut list and keyboard access to every ribbon command | H shortcuts | unverified | Built: Keyboard Shortcuts dialog, ribbon tabs as one tab stop with arrows (BimDialogs.jsx, F187Window.jsx) | built | BM12 | B1 |

## L. Building Explorer (left dock)

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-120 | Building Explorer with four tabs: Elements (category > family (count) > element), Spatial Structure (building > storey), Systems, Workset Structure | W 0:16:40; H quick-review | partial (spatial tree) | Built: four Building Explorer tabs, virtualised tree (BimExplorer.jsx, 0a90182e8) | built | BM13 | B1 |
| BIM-121 | Three-state visibility dot per node: hidden, visible, partly visible; click toggles | W 0:16:40; H quick-review | partial (visibility) | Built: three-state dots, show / hide / isolate (BimExplorer.jsx, 0a90182e8) | built | BM13 | B1 |
| BIM-122 | Toolbar: show, hide, lock, isolate, expand all, collapse all, filter | W 0:16:40 | partial | Built: explorer toolbar show, hide, lock, isolate, expand, collapse, filter (BimExplorer.jsx; 0a90182e8) | built | BM13 | B1 |
| BIM-123 | Select a node: selects in every view; root selects all; right-click Select, Add to Selection, Isolate, Hide, Show, Zoom To | H quick-review | partial | Built: node select in every view, right-click and Shift+F10 menu with Add to Selection, Isolate, Hide (BimExplorer.jsx) | built | BM13 | B1 |

## M. Selection Sets and Find Elements

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-130 | Selection Sets pane: tree Structure > folders > sets with counts, visibility dot, lock, status dot; toolbar New Set, New Smart Set, New Folder, Templates, Filter, Manage, selection mode, Settings | W 0:35:36, 0:10:10; H selection-sets | partial (saved search sets) | Exists: Selection Sets pane, folders, counts, lock, status dot, toolbar (BimSets.jsx, f74c28e69). Missing: Templates, Excel import / export (B3) | partial | BM14 | B2 |
| BIM-131 | Smart set rule dialog: path, name, description, rules (Inclusive / Intersect / Exclude; Buildings, Category, property query with condition) | H selection-sets | partial | Built: set dialog with Inclusive / Intersect / Exclude rules and live count (BimSets.jsx, f74c28e69) | built | BM14 | B2 |
| BIM-132 | Manage Selection Sets window: New Set, New Folder, Edit, Delete, Copy, Paste, search, allow moving, element count | H selection-sets | no | Built: Manage window (BimSets.jsx, f74c28e69) | built | BM14 | B2 |
| BIM-133 | Find Elements dialog: source, category, property conditions; Find; Create Selection Set | H selection-sets | yes (rule-based Find) | Built: Find Elements dialog with Create Selection Set (BimDialogs.jsx, worker find op) | built | BM14 | B1 |
| BIM-134 | Update All / Update Selected smart sets (by hand; auto refresh off by default) | H selection-sets; W 2025-08 | unverified | Built: Update All / Update Selected (src/bim/sets.js sig, f74c28e69) | built | BM14 | B2 |
| BIM-135 | App-made set folders: model update (added / missing / changed), clash groups, check results, assistant selections | W 0:35:36 | no | missing | missing | BM14 | B3 |
| BIM-136 | Selection Sets import / export Excel; set templates | H selection-sets | no | missing | missing | BM14 | B3 |
| BIM-137 | Selection tab: Copy GUIDs, Copy Source IDs, Select Previous / Next, Invert, by Type, by Colour, Entire Family / Category, assistant selection | H release notes; context-menu | unverified | Built: Selection tab commands (bimRibbon.js, 0fe00d370) and AI Assistant selection by a sentence, offline rule reader in English or Indonesian (d4c0e97cc); language-model path open (needs provider key) | built | BM14 | B2 |

## N. Custom Breakdowns and colour-coded views

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-140 | Custom Breakdowns pane: New, Edit, Edit Legend, Templates; rules group by source, property (substring), level, property range | W 0:16:40; H custom-breakdown | unverified | Exists: Custom Breakdowns pane, breakdown dialog, Edit Legend (BimBreakdowns.jsx, src/bim/breakdowns.js). Missing: Templates (B3) | partial | BM15 | B2 |
| BIM-141 | Colour-coded views (perspective, ortho) by breakdown, takeoff or classification; legend; show only coloured elements | W 0:35:36; H custom-breakdown | yes (colour by property) | Exists: 3D / Orthographic Color Coded view tabs with legend (scene3d setColours). Missing: Viewer Mode Quantity Takeoffs / Classification (B3) | partial | BM15 | B2 |

## O. 3D view toolbar and viewport menu

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-150 | 3D toolbar in reference order: Navigation, Selection (window), Selection modes, Pan, Zoom, Fit, Rotate, Rotate type, Walk, Aspect ratio, Render mode, Predefined views, Opacity, Field of view, Measure, Background, Grid, Screenshot, Animation viewpoint, Animation scene, Spot elevation, Rotate model, Translate model | W 0:13:02; H 3d-view-tools | partial (orbit, fit, views, measure, walk) | Exists: 3D toolbar with selection modes, pan, zoom, fit, rotate type, views, render mode, opacity, field of view, background, grid, aspect ratio, measure, screenshot, Animation Viewpoint / Scene (Bim3dView.jsx, BimViews.jsx). Missing: view cube | partial | BM16 | B1 |
| BIM-151 | Window select: left-to-right inside, right-to-left touching; new / add / intersect / subtract | H 3d-view-tools | unverified | Built: window select and Selection Modes (Bim3dView.jsx), test:bim-scene, test-f187-ui | built | BM16 | B1 |
| BIM-152 | Render mode wireframe / shaded / shaded with edges; opacity 10 to 100 % | H 3d-view-tools | yes (see-through) | Built: render modes and opacity (scene3d.js, Bim3dView.jsx), test:bim-scene | built | BM16 | B1 |
| BIM-153 | Viewport right-click: Select (family, category, previous, next, visible, invisible, type, colour, invert), Visibility (show, hide, isolate, isolate with dim, undo), Appearance (colour, opacity, render type), Viewport options (background, grid, tooltip) | H context-menu | partial (isolate, ghost) | Built: viewport right-click and Shift+F10 menu (Bim3dView.jsx), test-f187-ui | built | BM16 | B1 |
| BIM-154 | Screenshot to PNG / JPG with resolution, background, level-map overlay | H 3d-view-tools | yes (snapshot) | Built: Screenshot PNG / JPG at 1, 2 or 4 times, background choice, Level Map overlay inset (3ea3590e7, 728c76c38) | built | BM16 | B2 |
| BIM-155 | Spot elevation; rotate / translate a source model | H 3d-view-tools | partial (measure) | missing | missing | BM16 | B3 |

## P. Right dock: properties, selection info, materials, documents, level map

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-160 | Properties tabs: Properties, Favorite Properties, Relations, Sub-element Properties | W 0:16:40; H quick-review | partial (property sets) | Exists: Properties and Favorite Properties tabs (BimProps.jsx; e90047935). Missing: Relations, Sub-element Properties (need engine relations) | partial | BM17 | B1 |
| BIM-161 | Property right-click: add to favourites (sum, avg), select elements with the property / by value, view values, copy value (avg, min, max, sum), create a selection set or rule | H quick-review | no | Built: property right-click and Shift+F10 menu: favourites, select with property / by value, view values, copy value / sum / average / min / max, create selection set (e90047935) | built | BM17 | B2 |
| BIM-162 | New / edit / delete a custom property, with a formula builder | H quick-review | no | missing | missing | BM17 | B3 |
| BIM-163 | Selection Info: count; select structure by family, spatial, sets, systems, worksets, materials | H quick-review | no | Exists: Selection Info count, split by family, storey, set and system, Select Structure (e90047935). Missing: worksets (IFC has none), materials (B3) | partial | BM17 | B2 |
| BIM-164 | Materials palette (layers, select by material) | H quick-review | unverified | missing | missing | BM17 | B3 |
| BIM-165 | Documents palette: link a file or web page to elements; document registry | H quick-review | no | Exists: project reference documents (P6 refdocs import). Missing: element links | partial | BM17 | B3 |
| BIM-166 | Level Map: storey plan with a camera dot; navigate; show clashes | H quick-review | no | Exists: Level Map tab with the storey from above, camera dot to drag or move by arrow keys (791035ac5). Missing: show clashes on the plan (B3) | partial | BM17 | B2 |

## Q. Manage tab

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-170 | Information: Project Information (general, statistics, cost), Rename Project | W 0:13:02; H quick-review | unverified | Built: Project Information and Rename Project (BimDialogs.jsx, panes.js) | built | BM18 | B1 |
| BIM-171 | Appearance: Element Colors (reset to saved, default, source), Texture Editor | W 0:13:02; H visual-processing | partial (colours) | Built: Element Colors (colour, default, source, reset all) and Texture Editor (six procedural textures, tile size, remove), by GlobalId with undo (3ea3590e7, 908b73bf7) | built | BM18 | B2 |
| BIM-172 | Modify: Sources, Families (rename, merge), Properties (reevaluate), Tools, Delete Elements, Set Relation, Systems (add / remove elements) | W 0:13:02; H quick-review | unverified | missing | missing | BM18 | B3 |
| BIM-173 | Spatial: Edit Spatial Structure, Move to Building / Storey, Move Above / Below Storey | W 0:13:02; H quick-review | no | Built: Manage > Edit Spatial Structure (rename, add, reorder, remove empty storeys), Move to Building / Storey, Move Above / Below Storey, kept on the project, IFC unchanged (b6fec1919) | built | BM18 | B2 |
| BIM-174 | Knowledge Base: Manage Templates (sets, breakdowns, takeoffs, clash, methodology) | H ribbon-view | no | Exists: task presets and templates (`src/agent/` presets). Missing: BIM templates | partial | BM18 | B3 |

## R. Schedule tab, Schedule Viewer, Schedule Animation

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-180 | Schedule Editor palette (the Schedule tab itself holds Zone Editor, Methodology Editor, Creation Template): New Schedule, Edit, Delete, Duplicate, Export, Report, Import (XER, MPP / XML, Excel); New Task, New Relation, Creation Wizard, Task Editor, Task Report; Schedule Settings (time, animation, colours) | W 0:16:40; H schedule | no | Exists: XER / XML / Excel import, Gantt, schedule settings (`src/io/`). Missing: BIM tab entries | partial | BM19 | B1 |
| BIM-181 | Zone Editor, Methodology Editor, Creation Template, Smart Scheduling (generate the schedule from the model) | W 0:13:02, 0:24:55 | no | Exists: Zone Editor and Methodology Editor in the BIM Schedule tab open the ALICE zones and recipes (F185; 75cb7ae21). Missing: zones from model sets or levels, Creation Template (B3) | partial | BM19 | B2 |
| BIM-182 | Schedule Editor palette linked to the model (select a task: its elements highlight) | W 0:16:40 | no | Built: select a task and its elements highlight, both ways (BimSchedule.jsx, links.js) | built | BM19 | B1 |
| BIM-183 | Schedule Viewer overlay: week, month, completed cost, completed % | W 0:16:40, 0:35:36 | no | Exists: Schedule Viewer overlay by week and month, planned completed % (fourd.js). Missing: completed cost (B3, BIM-190) | partial | BM19 | B1 |
| BIM-184 | Schedule Animation pane: display tasks, selection, task tree | W 0:16:40 | partial (4D slider) | Built: Schedule Animation pane, Display Tasks or Selection (BimAnimation.jsx; 33160d25b) | built | BM19 | B1 |
| BIM-185 | Task Report: period, compare, cost / cumulative / material / labour / equipment / activity with chart | W 0:46:50 | no | Exists: cost and resource curves in Reports. Missing: per-period task report | partial | BM19 | B3 |
| BIM-186 | Assignment and Baseline Schedule views (assigned / unassigned elements; planned vs actual) | H release notes | no | Built: View > Assignment (linked / not linked) and Baseline Schedule colour views (src/bim/schemes.js; 75484ff4e) | built | BM19 | B2 |

## S. Quantity Takeoff and Cost

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-190 | Quantity Takeoff palette: New, New Folder, Edit, Delete, Duplicate, Selection, Templates; one tab per takeoff; columns Structure, Count, Volume (Sum) and others | W 0:13:02; H quantity-takeoff | partial (quantity totals CSV) | missing | missing | BM20 | B3 |
| BIM-191 | Takeoff editor: scope, breakdown rules, quantities (sum, count, discrete), multi-position options | H quantity-takeoff | no | missing | missing | BM20 | B3 |
| BIM-192 | Takeoff reports XLSX: flat, breakdown, styled | H quantity-takeoff | no | Exists: XLSX writer (`src/io/`). Missing: takeoff report | partial | BM20 | B3 |
| BIM-193 | Cost Editor: Classification Editor, Cost Item Definitions, Resources; New Classification, Define Code, Import / Export, Creation Wizard, Auto Assign, Check Applicable Elements | W 0:10:10; H cost-editor | no | Exists: BoQ items and rates (F186). Missing: model classification | partial | BM21 | B3 |
| BIM-194 | Assigned Items: cost versions (new, edit, delete, duplicate, export, import, report), mappings, filter by selection; cost assignment new / edit / delete / select elements | W 0:10:10 | no | missing | missing | BM21 | B3 |
| BIM-195 | Cost tab on the ribbon with the same commands | W ribbon | no | missing | missing | BM21 | B3 |

## T. Clash palette, BCF, reports, scripting, add-ins, settings, online

| ID | Capability | Src | CadCraft (BimCraft) | Solvarium today | Status | Board | Stage |
|---|---|---|---|---|---|---|---|
| BIM-200 | Clash palette: job list (Name, Total, High, Medium, Low, New, Active, Solved); New Job, Rename, Delete, Duplicate, Update, Update All, Overview, Export, Clash Report; types hard, hard conservative, clearance, duplicate, containment | H clash-detection | yes (clash checks) | missing | missing | BM22 | B4 |
| BIM-201 | Clash results: group, filter, view mode (others hidden / dimmed), details, viewpoint, statuses and priorities, PDF / HTML report | H clash-detection | partial | missing | missing | BM22 | B4 |
| BIM-202 | BCF Manager palette and Import Issues (BCF from set folders); drag a set to make an issue | W 1:05:20; H bcf | yes (BCF 2.1) | missing | missing | BM23 | B4 |
| BIM-203 | Report: publish reports (reference: Power BI) as Solvarium Reports / Dashboard pages: schedule analysis, DCMA 14 check, look-ahead, clash | H power-bi | no | Exists: Reports, Dashboard, DCMA 14 (built). Missing: BIM data in them | partial | BM24 | B3 |
| BIM-204 | API Console: scripts list, editor, Execute, Output | W 1:02:20 | no | Exists: Skedy agent in Assist. Missing: model API console | partial | BM24 | B3 |
| BIM-205 | Add-ins: Import properties from Excel, IFC Model Checker, Property Checker (IDS 1.0), Download More Add-ins, Quick Start, API docs | H data-enrichment | partial (IDS unverified) | Exists: Add-ins tab, community add-ins. Missing: BIM add-ins | partial | BM24 | B3 |
| BIM-206 | Region / vendor add-ins: Unreal export, GAEB, NATSPEC checker, Portfolio publish | H data-enrichment | no | missing | missing | BM24 | B5 |
| BIM-207 | Settings tab: General Settings, Viewport Settings, Units (metric / imperial per quantity) | H settings | partial | Built: General, Viewport and Units settings (BimDialogs.jsx, panes.js) | built | BM25 | B1 |
| BIM-208 | Online tab: commit changes, get latest, revisions history, manage users; publish a version, import from the cloud, launch the web portal | H teamworks, cde | no | Exists: server project store, versions, users (`server/`). Missing: model versions in it | partial | BM25 | B3 |
| BIM-209 | Export to IFC with filter and split; project data exchange file | H export-ifc | yes (IFC write) | missing | missing | BM25 | B3 |
| BIM-210 | Open the reference's native formats (project file, exchange file from authoring-tool publishers) | H environment | no | out: proprietary formats; IFC is the open route | out | — | — |

## Counts

108 rows (counted from the Status column with awk, 2026-11-04 after the reference-parity pass): **1 built, 39 partial, 65 missing, 3 out.**
Sections A to J (45 rows) are the first pass; K to T (63 rows, BIM-110 to BIM-210) add every screen, pane and ribbon command of
the reference product found in its webinar frames and public help centre. Stage B5 holds region / vendor add-ins (owner question Q8).

CadCraft column over the 108 rows: **yes 30, partial 23, unverified 22, no 32, n/a 1.** The "no" rows (ribbon shell, docks, Gantt link,
schedule tab, cost, reports, online) stay in our own layer whatever engine is chosen.

Not found in any public source, drawn as ours and marked so on the boards: the contents of the Cost and Selection Sets ribbon tabs and
of the Clash Detection ribbon tab (the palette is documented), the meaning of the lock and right-hand dot in Selection Sets, the
Building Explorer right-click menu.
