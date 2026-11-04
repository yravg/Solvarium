# IFC / BIM 3D: view the model, link it to the schedule, play it in 4D (BIM)

Date: 2026-11-04. Owner: Enrico. Status: DRAFT, canvas only; the build waits for the owner's go.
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

### B1: viewer, tree, linking, 4D (first build)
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
- BIM-020 to BIM-022 (BM03), BIM-030 to BIM-032 (BM04), BIM-051 (BM06), BIM-061 to BIM-063 (BM07), BIM-005 (BM01).

### B3: quantities, 5D, federated
- BIM-070 to BIM-072 (BM08), BIM-090, BIM-092, BIM-093 (BM10), BIM-015, BIM-016, BIM-023, BIM-053.

### B4: clash
- BIM-080, BIM-081 (BM09).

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

## 9. Code map (today)

- `app/src/workspace/logic/ifcBind.js`: readIfc (STEP text, groups, boxes), autoBind, bindRows, stateAt, fourD.
- `app/src/workspace/windows/F12Ifc.jsx`, `F12Ifc3d.jsx`, `app/src/workspace/logic/ifcView.js`: the F12 IFC 4D tab.
- `app/src/analysis/alice/ifcModel.js`: ALICE baseline elements from readIfc boxes.
- Suites: `test:ifc3d`, `scripts/test-ifc3d-ui.mjs`, `scripts/test-alice-ifc.mjs`, `scripts/test-imex-ui.mjs`.
