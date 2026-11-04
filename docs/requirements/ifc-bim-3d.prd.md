# IFC / BIM 3D: view the model, link it to the schedule, play it in 4D (BIM)

Date: 2026-11-04. Owner: Enrico. Status: B1 go given 2026-11-04; revised the same day for full reference parity (sections K to T of the matrix).
Matrix: [ifc-bim-3d.coverage.md](ifc-bim-3d.coverage.md). Roadmap: [../roadmap/ifc-bim-3d.md](../roadmap/ifc-bim-3d.md).
Live state: [../handoff/ifc-bim-3d.md](../handoff/ifc-bim-3d.md). Canvas: link in the handoff (source `docs/design/ifc3d-canvas/`).

## 1. Problem

Planners who schedule from a building model want to see the model, pick elements, link them to activities and play the
schedule on the model (4D), the way model-based scheduling tools (the reference is BEXEL Manager) do. Solvarium today
has only the IFC 4D binding tab of Export (F12): it reads STEP text, draws one box per element (extruded rectangles,
circles and bounding boxes only), binds whole element groups to activities by hand or by name words, and colours the
boxes at one 4D date. There is no element tree, no properties, no sets, no sections, no play, no quantities and no
second model. Users go back to a separate BIM tool, and the link between model and schedule is lost on the way.

## 2. Evidence

- Owner, 2026-11-04: "I still think that we need to add 3D IFC BIM support in our app. Build the canvas for now, and
  create new session working on the IFC BIM support like bexelmanager through using https://github.com/getcadcraft".
  Then: "Don't forget to create PRD".
- Owner, 2026-11-04 (relayed by the Intelligent Scheduling session): "align / add PRD and features so that it's really same
  like Bexelmanager? It have \"Building explorer\" or \"Selection pane\" as well. The thing is, I want all features & icons used by
  BexelManager, 100% same to be there in our app. Please revisit the PRD, rebuilt canvas, then start implementation".
- The reference's public help centre and release notes (about 110 pages, read 2026-11-04) give the full ribbon, every pane and its
  commands; 24 webinar frames show the layout. Inventory outside the repo (shared session notes `bexel-ui-inventory.md`).
- The Intelligent Scheduling matrix records the reference webinar's model features: 4D / 5D view with legend and
  animation (V09), smart selection sets (V13, B040), auto distribute to storeys (V04), custom breakdown (B041), 5D
  simulation (V27), animation settings and play (B023, B033). Its lesson 10: "the 4D link is a by-product" of scope.
- The Model tab design (IS21 to IS28) already gives step 7 "4D / Dashboard" an entry "4D in the IFC window" (F12).
- CadCraft (github.com/getcadcraft, Apache-2.0, v0.8.1 of 2026-11-02) ships BimCraft, a browser BIM viewer with its
  own IFC engine (cc-ifc: IFC2X3, IFC4, IFC4X3, real geometry) and most viewer features of the reference (matrix:
  23 of 45 rows "yes").
- Usage evidence (how many projects open an IFC in F12 today, model sizes): **TBD — needs validation via analytics**.

## 3. Users

- **Primary: the planner** who schedules from a model. Trigger: a design model arrives or changes. Wants to link
  activities to elements once and play the plan to check sequence and site logic.
- **Primary: the project manager** in a weekly review. Wants a 4D picture of planned against actual at the data date.
- **Secondary: the client or site viewer** (read-only role). Wants to orbit, find an element and see when it is built.
- **Not for:** model authoring or editing geometry, design coordination as a main job (clash is a later stage),
  hosting models for other companies.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **CadCraft's cc-ifc engine pinned upstream, our own viewer layer.** Pin a BimCraft tag, build `app/ifc/` (cc-ifc) and manifold-3d wasm into a gitignored output, never edit them. Our own thin three.js viewer, tree, properties, sets and 4D in Solvarium windows, wired to the schedule. | Real geometry and properties for all three schemas at once; Solvarium UI and schedule link stay ours; we write the viewer UI. three.js becomes a dependency. | **Recommended** |
| B | Mount the whole BimCraft browser edition (about 49 MB) in a window with a host bridge, as the full GridCraft is mounted. | Every BimCraft feature on day one; UI and words are BimCraft's (trademark rule: a fork must rename), no Gantt link without patches, 49 MB. | Kept as a later option ("open in full viewer") |
| C | Grow today's own reader (`readIfc`) to real geometry. | No dependency; years of geometry work (breps, NURBS, booleans) that cc-ifc already has. | Rejected |
| D | web-ifc / That Open Engine. | Mature; MPL-2.0 copyleft on web-ifc; not what the owner named. | Rejected |

Adding CadCraft (and three.js) is a new dependency: owner question Q1.

## 5. Hypothesis and success metrics

We believe **a Model viewer with real geometry, element-level links and 4D playback inside Solvarium** will **let
planners link and check a model-based schedule without a second tool**.
- Leading: share of projects with an IFC open that have at least 80 % of elements linked; median time from opening a
  model to the first 4D play. Targets: **TBD — needs validation via analytics** (no baseline yet).
- Lagging: projects that keep their model links across a model update (stale links below 5 %).
- Guardrails: the F12 IFC tab, `test:ifc3d` and `test-ifc3d-ui` stay green; app start time unchanged when no model is
  opened (the engine loads only on demand); no model geometry stored in the project.

## 6. Requirements

Stories are the matrix IDs; boards are the canvas boards.

### Parity rule (owner, 2026-11-04)
Every reference screen, pane and ribbon command has a matrix row and a board, in the reference's place, order and name. Icons have
the same place, name and meaning, drawn with our own coloured set (`logic/p6Icons.js`), not the reference's artwork (copyright and
trademark: owner question Q9). Where no public source shows a tab's contents (Cost, Selection Sets, Clash Detection ribbon), the
board draws our best fit and says so.

### B1: workspace shell, viewer, Building Explorer, properties, linking, 4D (first build)
- BIM-110 to BIM-116 (BM12): the BIM workspace with the ten-tab inner ribbon, application menu, docks, view tabs, layout export /
  import / reset, title and shortcuts. Ribbon commands not built yet show disabled with their stage, never hidden.
- BIM-120 to BIM-123 (BM13): Building Explorer (Elements, Spatial Structure, Systems, Workset Structure), three-state dot, toolbar.
- BIM-133 (BM14): Find Elements. BIM-150 to BIM-153 (BM16): 3D toolbar in reference order, window select, render mode,
  viewport right-click menu. BIM-160 (BM17): properties tabs. BIM-170 (BM18): project information.
- BIM-180, BIM-182 to BIM-184 (BM19): Schedule tab entries, Schedule Editor linked to the model, Schedule Viewer overlay,
  Schedule Animation pane. BIM-207 (BM25): Settings tab (general, viewport, units).
- BIM-001 to BIM-003 (BM01): Model viewer window, real geometry, orbit / pan / zoom at cursor / fit / view cube, background
  load with progress and cancel, clear errors (schema, broken, size), keyboard, 1024 px, light and dark.
- BIM-010 to BIM-014 (BM02): spatial tree and class tree with visibility, properties with property sets and quantities, find.
- BIM-040 to BIM-043 (BM05): element and set links to activities, both-way highlight, link by rule with a preview, GlobalId
  links with a stale list, Elements column in the Gantt. Today's `ext.F12.ifc` group binds migrate, none lost.
- BIM-050, BIM-052, BIM-054 (BM06): play / pause / step / speed, week or day, date in step with the Gantt, states from
  `stateAt` (CPM dates).
- BIM-060 (BM07): status colours with legend and counts, non-colour cues kept.
- BIM-091 (BM10): IFC2X3, IFC4, IFC4X3 with real geometry.
- BIM-100 (BM11): entries in the Model tab steps 1, 2 and 7 (needs the Model tab on main).

### B2: sets, sections, colour by
- BIM-130 to BIM-132, BIM-134, BIM-137 (BM14), BIM-140, BIM-141 (BM15), BIM-154 (BM16), BIM-161, BIM-163, BIM-166 (BM17),
  BIM-171, BIM-173 (BM18), BIM-181, BIM-186 (BM19).
- BIM-020 to BIM-022 (BM03), BIM-030 to BIM-032 (BM04), BIM-051 (BM06), BIM-061 to BIM-063 (BM07), BIM-005 (BM01).

### B3: quantities, 5D, federated
- BIM-135, BIM-136, BIM-155, BIM-162, BIM-164, BIM-165, BIM-172, BIM-174, BIM-185, BIM-190 to BIM-195 (BM20, BM21),
  BIM-203 to BIM-205 (BM24), BIM-208, BIM-209 (BM25).
- BIM-070 to BIM-072 (BM08), BIM-090, BIM-092, BIM-093 (BM10), BIM-015, BIM-016, BIM-023, BIM-053.

### B4: clash
- BIM-080, BIM-081 (BM09), BIM-200, BIM-201 (BM22), BIM-202 (BM23).

### B5: region / vendor add-ins
- BIM-206 (BM24): only after owner question Q8.

### Rules for every stage
- Nothing in the viewer changes dates; link edits go through the normal undo path (one step per action).
- Model geometry is never stored in the project or committed; the project keeps links (GlobalIds, set rules), views and
  colours only.
- No client model files or names in the repo; test models are synthetic, built by the test.
- Upstream CadCraft is never edited; tailoring lives in our layer (see the roadmap).
- Coloured toolbar icons from `logic/p6Icons.js`; strings in i18n; testids `bim-*`.

## 7. Non-goals

Model authoring, geometry editing, IFC export of edits, native design-tool plugins (BIM-094), cloud model hosting
(BIM-095), real-time multi-user model review.

## 8. Open questions

| ID | Question | Recommendation | Who |
|---|---|---|---|
| Q1 | Take CadCraft (cc-ifc engine, Apache-2.0) and three.js as new dependencies? | Yes: approach A, pin BimCraft tag v0.8.1, build into gitignored `app/public/cadcraft/` | owner |
| Q2 | B1 scope as listed first? | Yes: viewer, tree, linking, 4D, Model tab entries | owner |
| Q3 | Where model files live: browser session only, or the project server file store? | Session first (as F12 today), server store in B3 with federated models | owner |
| Q4 | Clash detection in scope at all? | Keep drawn (BM09, B4); decide after B3 | owner |
| Q5 | Is the Model viewer gated by the BIM edition flag like the F12 IFC pane? | Yes, same flag | owner |
| Q6 | The engine is pre-1.0 and 3.5 weeks old; accept the risk? | Yes with a pin and our own tests on synthetic models; re-pin on purpose only | owner |
| Q7 | Where the BIM workspace lives: its own full-page screen opened from a Model tab entry and Features, or a new top tab "BIM" after Model | Own screen (window F187 maximised by default) with the ten-tab inner ribbon, so the app ribbon keeps its tabs; a top tab later if wanted | owner |
| Q8 | Region / vendor add-ins (Unreal export, GAEB, NATSPEC checker, Portfolio publish) in scope? | Drawn, stage B5, built only on request | owner |
| Q9 | "Icons 100% same": the reference's icon artwork is its copyright. Accept same place, name, meaning and colour family drawn in our own set? | Yes; copying the artwork is not offered | owner |

## 9. Code map (today)

- `app/src/workspace/logic/ifcBind.js`: readIfc (STEP text, groups, boxes), autoBind, bindRows, stateAt, fourD.
- `app/src/workspace/windows/F12Ifc.jsx`, `F12Ifc3d.jsx`, `app/src/workspace/logic/ifcView.js`: the F12 IFC 4D tab.
- `app/src/analysis/alice/ifcModel.js`: ALICE baseline elements from readIfc boxes.
- Suites: `test:ifc3d`, `scripts/test-ifc3d-ui.mjs`, `scripts/test-alice-ifc.mjs`, `scripts/test-imex-ui.mjs`.
