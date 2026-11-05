# IFC / BIM 3D (handoff)

Roadmap: [../roadmap/ifc-bim-3d.md](../roadmap/ifc-bim-3d.md). PRD: [../requirements/ifc-bim-3d.prd.md](../requirements/ifc-bim-3d.prd.md).
Matrix: [../requirements/ifc-bim-3d.coverage.md](../requirements/ifc-bim-3d.coverage.md).
Canvas: https://claude.ai/artifact/PKGSYTJazLbpz5T6dFNpBy (source `docs/design/ifc3d-canvas/`, listed in `E:/devSchedule/mockups/INDEX.md`).
Rewritten after every finished step. Updated 2026-11-04 (session bim-b1), branch `main`.

## Status

| Step | State | Evidence |
|---|---|---|
| 0 Canvas, matrix, PRD, roadmap, handoff | done | canvas v6 (link above), 4 Nov: cover, index, BM01 to BM25, 95 stories (0 built, 35 partial, 60 new); lint_boards 25/25; render_boards: no console errors, no broken images; matrix 108 rows (1 built, 39 partial, 65 missing, 3 out) |
| 0b Reference parity pass (owner: "all features & icons used by BexelManager, 100% same") | done | matrix sections K to T (BIM-110 to BIM-210), PRD parity rule and Q7 to Q9, ribbon list `docs/design/ifc3d-canvas/ribbon.mjs` (10 tabs, 96 commands, palette toolbars), boards BM12 to BM25 |
| 1 Pin and build CadCraft engine | done | d0efd404a (claim bim-b1, orchestrator session) |
| 2 Engine adapter `app/src/bim/engine.js` | done | 82b9c8708 (bim-b1) |
| 3 BIM workspace shell F187 (BM12) | done | 4e5fbdfd9: ten-tab ribbon (96 commands, stage tooltips), File menu + Exchange, docks, view tabs; View > Workspace built (Windows, Export / Import / Reset Layout); test:bim-ribbon 14/14, test-f187-ui light + dark |
| 3a 3D view and toolbar (BM01, BM16) | done, part open | aa2f95f10: File > New from IFC, three.js 0.170.0 view, modes, Fit, 7 views, render mode, opacity, click pick; test:bim-scene, test-f187-ui (WebGL). Open: window select (BIM-151), right-click menu (BIM-153), Set Rotate Type, view cube; production CSP + deploy copy (owner) |
| 3b Engine in a worker + production policy + deploy copy | done | 8c0eabb08: owner chose "Engine in a worker"; src/bim/ifc.worker.js under IFC_WORKER_CSP, page CSP unchanged, deploy.sh cadcraft_output; checked on dist served by serve.mjs |
| 4 Building Explorer + Properties (BM13, BM14, BM17, BM18, BM25) | done, part open | 0a90182e8: four explorer tabs, three-state dots, show / hide / isolate / expand / collapse / filter, virtualised tree, tree to 3D selection both ways, Properties tab (attributes, psets, qsets). Step 4 rest (commit after 7fdf3365c): title, Project Information, Rename Project, Find Elements (worker find op), explorer right-click and Shift+F10 menu, Lock, hover tooltip, General / Viewport / Units settings; test:bim-panes, test-f187-ui. Open: the other three property tabs (they come with step 5 and stage B3) |
| 5 Links (BM05) | done, part open | Schedule Editor bottom dock (task table, Selection, Link Selection, Unlink, Link by Rule with preview, Find In), links by GlobalId in ext.F187.links, F12 group binds read through unchanged until the first edit, stale and deleted-activity lists, both-way highlight (task to elements, elements to tasks and the Gantt selection), Gantt Elements column (settings elmCol) and table field bimEl (F24 filter Elements = 0); test:bim-panes, test-f187-ui. Open: link from a selection set (sets come in B2, BM14) |
| 6 4D (BM06, BM07, BM19) | done, part open | Schedule Animation dock on the app's one playback clock (an.timecost via views/GanttPlay.jsx playState: the Gantt date line follows), play / pause / step day-week-month / scrub / reset, Space and arrows, legend counts, Display Tasks or Selection; 4D colours in 3D (scene3d setStates under the selection; states from ifcBind stateAt, tested equal to fourD); View > Schedule = Schedule Viewer overlay (week, month, planned completed %); Schedule Settings (in-progress colour, done colour or own, not started / not linked Transparent, Hidden or Shown); test:bim-scene, test:bim-panes, test-f187-ui. Open: Completed Cost (B3, BIM-190), Schedule Editor toolbar commands New Schedule / Task Editor / Task Report (no B1 row; Task Report is B3 BIM-185), element fade-in (we step without fades) |
| 7 Model tab entries (BM11) | done, part open | the Model tab is on main (9df8d659b). logic/ribbon.js MODEL gains Model viewer (step 1), Zones from levels (step 2, grey B2: it writes ALICE zones, claude-alice area), Model viewer: 4D, Link schedule to elements and Colour by (step 7); appended, nothing moved; F187 takes props.tab (viewer / 4d / link / colour) like F185 and F12; test-model-ui covers it |
| 3a leftovers (BM16) | done, part open | Perspective / Ortho (BIM-114), window select + Selection Modes (BIM-151), Set Rotate Type (choices are ours: target, model centre, selection), viewport right-click and Shift+F10 menu (BIM-153: Select, Visibility incl. Isolate With Dim and Undo Visibility, Appearance, Viewport Options); test:bim-scene, test-f187-ui. Open: view cube, Element Colour and Grid (B2), Appearance colour per element (B2) |
| B1 rows BIM-111, 115, 116, 003 | done, part open | File menu Open / Close Project / Save (a version of the schedule project) / Quit; unsaved mark; Keyboard Shortcuts dialog and ribbon tabs as one tab stop (arrows); Cancel an open (worker stopped, next open restarts it); test-f187-ui. Open: New, Save As, Projects and Versions, Online Projects, Export to IFC (B3: model store / IFC writer, owner question Q3); version label in the title (the file name shows) |
| B2 Selection tab (BIM-137) | done | Select Previous / Next, Invert, By Type, By Color, Entire Family / Category, Copy GUIDs / Source IDs; AI Assistant: src/bim/assist.js offline rule reader (classes, storeys, named, family, linked, critical, except; English and Indonesian), AskDialog previews understood words and count. A language-model path stays open (needs a provider key; src/agent is another area); test:bim-ribbon built list, test-f187-ui |
| B2 Selection Sets (BIM-020, 021, 130, 131, 132, 134) | done, part open | src/bim/sets.js (ext.F187.sets by GlobalId, rules, sig), BimSets.jsx pane / set dialog / Manage window, ribbon Selection Sets tab, Find > Create Selection Set; test:bim-panes, test-f187-ui. Open: Templates, Excel import / export, app-made folders (BIM-135, 136: B3); right-click menu on the set tree (not in the reference help) |
| B2 Custom Breakdowns, colour-coded views (BIM-140, 141, 061, 063) | done, part open | src/bim/breakdowns.js, BimBreakdowns.jsx (pane, breakdown dialog, Edit Legend, view legend), scene3d setColours, worker op values (engine propValues), view tabs 3D / Orthographic Color Coded; tests test:bim-panes, test:bim-scene, test-f187-ui. Open: Templates (B3), Viewer Mode Quantity Takeoffs / Classification (B3), colour by float or zone (BIM-061 partial) |
| B2 sections and measure (BIM-030, 031, 032) | done, part open | src/bim/section.js (clip planes, padded box, plane from a face, hitAt skips the cut, corner snap), Bim3dView overlay scene (handles, measure line, label), F187 section panel; tests test:bim-scene, test-f187-ui. Open: handle drag is not covered by the UI test (sliders are); multi-box volumes; area measure; snapping to edges (corners only) |
| B2 view tools, Element Colors (BIM-150 FOV / Background / Grid / Aspect, BIM-154, BIM-171) | done | Bim3dView fov, grid, aspect, own colours, shot() with a Level Map overlay inset (footprints, camera dot and look line, BIM-154); scene3d setOwnColours; BimDialogs ShotDialog, ColoursDialog; ext.F187.colours by GlobalId. Texture Editor: src/bim/textures.js (six procedural patterns, box UVs in world metres), scene3d setOwnColours textures, TextureDialog, ext.F187.textures by GlobalId. Walk Mode and Animation Viewpoint / Scene are done in their own rows |
| B2 right dock (BIM-161, BIM-163) | done, part open | BimProps (property menu, Favorite Properties from the worker values, View Values dialog), BimSelInfo (family, storey, set, system groups; Select Structure); favourites in api.prefs; QuickCore lets bim-props own Shift+F10. Open: Relations and Sub-element Properties (B1 rows, need the engine relations), materials (B3), Level Map (BIM-166) |
| Canvas v10 (5 Nov, by solvarium-ff) | done | states on every board, status computed from the matrix; 107 stories, 39 built / 31 partial / 37 new (e99183dac, 9c22a0070). Rerun `node docs/design/ifc3d-canvas/build.mjs` after B2 commits so the matrix counts them |
| B2 Level Map and Walk Mode (BIM-166, BIM-005) | done, part open | BimLevelMap (building / storey pick, footprints from Bim3dView `plan(ids)`, camera dot drag or arrow keys, outside camera drawn hollow on the edge; `storeysOf` in src/bim/panes.js), Bim3dView camera API (`onCamera`, `cam()`, `setCam()`), Walk Mode (W A S D / arrows, Q E, Shift, drag to look). Open: Show clashes on the plan (B3). Same commit: about 100 hard-coded labels in the B2 windows moved to ws.bim.t_* (EN / ID); command names that drive dispatch stay English in jsx-literals.baseline.json, like the ribbon |
| B2 viewpoints and scenes (BIM-062) | done | src/bim/views.js (cleanViews trust boundary, add / remove / rename / move, camAt eased walkthrough), BimViews.jsx popovers Animation Viewpoint (camera + field of view, Play walkthrough in list order, reduced motion jumps) and Animation Scene (camera, view tab, hidden / dimmed, section, colour scheme); kept in ext.F187.views, one undo step each; read-only without a project or for a viewer. Rename is a button, not F2 (F2 is the app-wide Project Window key) |
| B2 Assignment and Baseline views (BIM-186, BIM-051) | done | src/bim/schemes.js (assignmentOf; baselineOf compares the CPM state with the state from blStart / blFinish on the 4D date: ahead / as baseline / behind / no baseline / not linked), View > Assignment and Baseline Schedule toggle a paint scheme with the view legend; off in the colour-coded tabs (their breakdown wins). Planned vs actual in the Gantt sense (actual dates) is the CPM state, which already carries progress |
| B2 spatial edits (BIM-173) | done | src/bim/spatial.js (cleanSpatial, applySpatial: storey layout per building + element moves by GlobalId over the IFC tree, nothing ever dropped; stepStorey), BimSpatial.jsx (Edit Spatial Structure, Move to Building/Storey, Move Above/Below Storey); kept in ext.F187.spatial, one undo step each, IFC file unchanged; F187 feeds the effective tree to the Explorer, Level Map, Selection Info and levels without changing the model object (a new one would close the worker). Storeys are taken lowest first in list order; Auto Distribute Elements stays B3 |
| B2 zone and methodology editors (BIM-181) | done, part open | Schedule > Zone Editor and Methodology Editor open ALICE (F185) on zones / recipes, the one store the Model tab steps 2 and 3 use (no second zone model). Open: Creation Template moved to B3 (it waits for the IS generate template, Model tab "template" S3); zones from model sets / levels needs a write into ALICE zones (claude-alice area) |
| B2 colour by float (BIM-061) | done, part open | Custom Breakdowns group by Total Float: bands of the linked activity float (LS - ES from the CPM), critical first. Open: colour by zone: ALICE zones are level x section placeholders, not tied to IFC elements, so there is nothing to map yet. Same commit: the ws harness window sits at z-index 150 (was 9999, above the modal scrim 200), so dialogs no longer hide under the window in UI tests |
| B2 rest | in progress | owner said keep going (2026-11-04); order: Assignment / Baseline views (051, 186), spatial edits (173), zone editors (181), Texture Editor |
| Samples (owner rule: features ship with samples) | done, part open | 2026-11-05: sample building / recipes / BoQ from `app/scripts/gen-model-sample.mjs`, "Open sample" on F185, F185 Zones, F186, F187 empty states; test-model-samples in test:demo-files; browser-checked (F187 draws 31 elements). 2026-11-06: demo project SMP-MDL "Model demo building" (src/projects/modelSample.js) with ALICE schedule, BoQ zones and all 31 elements linked; the BIM workspace auto-opens its sample model; Open sample asks this project / demo project (SampleChoice.jsx). Open from the ag-bim brief: docs/guides/bim-quickstart.md, openly licensed second IFC, B2 leftovers (ag-bim worker died 10:52 on a denied shell permission, built nothing) |
| B3, B4, B5 | open | each needs its own go |

## How the canvas was made

- `node docs/design/ifc3d-canvas/capture.mjs` (dev server on :33033): Before shots of the F12 IFC 4D tab (empty, schematic
  tiles, 3D boxes) with a synthetic two-storey frame IFC built in the script; dumps the app's component CSS (`c7-*`,
  `imx-*`, `:root` tokens) to `project/app.css`. Chrome slices and the Assure ribbon are copied from `../is-canvas/project/img`.
- `node docs/design/ifc3d-canvas/build.mjs`: boards through `../dash-canvas/kit.mjs`; Model tab entries from
  `../is-canvas/gtab.mjs`; icons from `app/src/workspace/logic/p6Icons.js`.
- Check: `node E:/dev/canvas-to-app/skills/canvas-to-app/scripts/lint_boards.mjs docs/design/ifc3d-canvas/project` and
  `node docs/design/dash-canvas/render.mjs <abs project> <abs renders>` (renders are not committed).
- Publish: Design type, files under `project/`. The published boards are the `REFS=1 node build.mjs <scratchpad>/project` build: a
  "Reference: the original UI" strip under each board with webinar frames (24 frames, 0:09:30 to 1:05:20; caption per frame in build.mjs `F`) that live only in the
  canvas's private asset store (copied from the IS canvas). The committed `project/` has no frames.

## CadCraft findings (2026-11-04, read-only; nothing run)

- github.com/getcadcraft: 17 repos, all Apache-2.0, pre-1.0 (v0.8.1, 2026-11-02), org 3.5 weeks old; names are trademarks
  (a fork renames).
- BimCraft has its own IFC engine cc-ifc (`app/ifc/`, about 0.8 MB, IFC2X3 / IFC4 / IFC4X3, web-ifc-shaped API) and a
  three.js 0.186.1 viewer. Booleans via manifold-3d wasm (Apache-2.0). web-ifc (MPL-2.0) only as a test oracle.
- No npm package, no build step, no monorepo: pin a bimcraft commit and copy `app/ifc/` + manifold-3d (the smallest pin;
  its full import tree is not checked yet).
- Embed calls (from headers): `IfcModel.create`, `ifc.load(arrayBuffer)`, `new Viewer3D(canvas, { onPick })`, `setModel`,
  `setColors`, `setSection`, `vis.isolate`. The viewer is about 9 app modules; the engine is the clean part.

## Step 1 findings (2026-11-04)

- Pin: tag `bimcraft-v0.8.1` = commit a538e4330319a2ee4d371a58c68b149d372762b1. Cache `app/.cadcraft/src` (shallow git fetch of that sha).
- Import tree: `app/ifc/` is 24 flat ES modules; the only import from outside the folder is `manifold-3d` (optional, by bare name; we
  pass the module to `IfcAPI.Init({ manifold })` instead of an import map). `open-async.js` builds a Worker from `step.js` via
  `import.meta.resolve` + blob URLs.
- manifold-3d 3.5.4 is not in the repo: upstream fetches it from getcadcraft.com/assets/vendor/ by the sizes and sha256 in its
  `devshell/vendor.json`. The build does the same (LICENSE, SOURCE.txt, manifold.js, manifold.wasm only) and refuses any mismatch.
  The `oracles` list (web-ifc, opencascade) is never read.
- Output allow-list: LICENSE, NOTICE, `cadcraft.build.json`, `ifc/*.js`, `manifold-3d/{LICENSE,SOURCE.txt,manifold.js,manifold.wasm}`;
  anything else or any MPL / GPL text fails `checkOutput`.
- Not done here (for the UI session): three.js is not added yet (no user of it before the viewer); there is no in-app About /
  licences page, so the Apache-2.0 credit (CadCraft cc-ifc, manifold-3d) must be added with the first screen that uses the engine;
  production CSP (`deploy/serve.mjs`) gives the app page no `'wasm-unsafe-eval'` and no `worker-src blob:`, which the engine needs;
  `deploy/deploy.sh` does not copy `app/public/cadcraft/` yet (GridCraft has `gridcraft_output`).

## Engine adapter (step 2) for the UI session

- `app/src/bim/engine.js` is the only file that imports `/cadcraft/` (`test:bim-engine` asserts it). `loadEngine(base = '/cadcraft/')`
  resolves the base to a full URL first: Vite dev rewrites a root-relative `import()` with `?import` and refuses files in `public/`.
  A missing or broken engine throws `{ code: 'engine' }`: show the F12 box view instead.
- `openModel(api, bytes)` runs readIfc's schema gate first (upstream would guess IFC4 for any schema) and throws `{ code: 'schema' }`
  with today's message, or `{ code: 'broken' }`. `spatialTree` is async (upstream API); `properties` and `meshes` are sync.
- `meshes` returns positions / normals / indices per part with a column-major matrix in metres, Y up; nothing is stored.
- The engine is on the main thread here; `open-async.js` (Worker scan) is available for the background load of BM01.
- `src/bim/engine.js` is on `KEEP` in `scripts/check-dead.mjs` until the viewer imports it; drop that line then.

## Open questions (owner)

Q1, Q2 answered (go, 4 Nov). Open: Q3 where model files live · Q4 clash in scope · Q5 BIM edition flag · Q6 pre-1.0 engine ·
Q7 BIM workspace as its own screen (recommended) or a top tab · Q8 region / vendor add-ins (B5) · Q9 icons: same place, name
and meaning in our own p6Icons set, never the reference's artwork. Details: PRD section 8.

## Known gaps

- Boards draw the model as an isometric sketch of boxes, not real geometry; the real look comes with step 3.
- BM04, BM09, BM10, BM17, BM22 have no reference frame: they follow the public help only.
- No public source shows the contents of the Cost, Selection Sets and Clash Detection ribbon tabs, the Selection Sets lock and
  right dot, or the Building Explorer right-click menu: boards draw our best fit and say so; a trial install would confirm.
- BM11 depends on the Model tab (on main since 9df8d659b).
- `docs/requirements/README.md` does not list this PRD yet: the file is claimed by claude-dashboard; the orchestrator was asked to add the row.

## Next step

B2 is done (2026-11-05, head d4c0e97cc): every B2 command in bimRibbon.js is built. Last commits: 791035ac5 Level Map + Walk,
661f0941b viewpoints / scenes (BIM-062), 75484ff4e Assignment / Baseline (BIM-186, BIM-051), b6fec1919 spatial edits (BIM-173),
8683bf562 Model tab entries (BIM-100), 75cb7ae21 Zone / Methodology Editor (BIM-181), bb08b4286 colour by total float (BIM-061),
728c76c38 screenshot Level Map overlay (BIM-154), 908b73bf7 Texture Editor (BIM-171), d4c0e97cc AI Assistant (BIM-137).

What B2 rows still miss, and why it is not B2 work:
- BIM-061 colour by zone: ALICE zones are level x section placeholders, not tied to IFC elements (needs a zone-from-model write in
  the claude-alice area; owner or that session decides).
- BIM-181 zones from model sets or levels: same write into the ALICE zones; Creation Template is B3.
- BIM-137 AI Assistant is an offline rule reader; a language-model path needs a provider key and the src/agent area.
- Templates (BIM-130, BIM-140), Quantity Takeoffs / Classification (BIM-141), materials (BIM-163), clashes on the plan (BIM-166): B3.

Next: B3, B4 and B5 wait for a go from the owner or the manager. Do not start them without it.
Known gate failures not from this work: test-imex-ui fails 2 checks ("ticking it again restores them", "the error is a pink
box...") with the old harness z-index too; the shared :33033 dev server answered 504 on every source file during this wave, so the
UI suites ran on a private Vite on :33187 (config copy in .checkpoints/ifc3d-scratch/vite.private.mjs).
Shared files touched on purpose in earlier steps: src/workspace/logic/tableEngine.js, src/state/ganttView.js, ganttLayouts.js,
analysis/gantt/settings.js, spiderCols.js, i18n/ws/first.js, src/workspace/quick/QuickCore.jsx, src/workspace/dev/harness.jsx
(window z-index 150, bb08b4286). Links suite lives in test:bim-panes (package.json and test.yml claimed by skedy-agentic).
