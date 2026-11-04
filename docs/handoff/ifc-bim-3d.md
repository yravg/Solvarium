# IFC / BIM 3D (handoff)

Roadmap: [../roadmap/ifc-bim-3d.md](../roadmap/ifc-bim-3d.md). PRD: [../requirements/ifc-bim-3d.prd.md](../requirements/ifc-bim-3d.prd.md).
Matrix: [../requirements/ifc-bim-3d.coverage.md](../requirements/ifc-bim-3d.coverage.md).
Canvas: https://claude.ai/artifact/PKGSYTJazLbpz5T6dFNpBy (source `docs/design/ifc3d-canvas/`, listed in `E:/devSchedule/mockups/INDEX.md`).
Rewritten after every finished step. Updated 2026-11-04 (session bim-b1), branch `main`.

## Status

| Step | State | Evidence |
|---|---|---|
| 0 Canvas, matrix, PRD, roadmap, handoff | done, waiting for the owner's go | canvas v5 (link above): cover, index, BM01 to BM11, 33 stories (0 built, 13 partial, 20 new); lint_boards 11/11; render_boards: no console errors, no broken images; matrix 45 rows (1 built, 17 partial, 25 missing, 2 out); published copy carries a reference strip per board (REFS=1 build) |
| 1 Pin and build CadCraft engine | blocked | owner question Q1 (new dependency) |
| 2 to 7 (B1) | open | after step 1 |
| B2, B3, B4 | open | each needs its own go |

## How the canvas was made

- `node docs/design/ifc3d-canvas/capture.mjs` (dev server on :33033): Before shots of the F12 IFC 4D tab (empty, schematic
  tiles, 3D boxes) with a synthetic two-storey frame IFC built in the script; dumps the app's component CSS (`c7-*`,
  `imx-*`, `:root` tokens) to `project/app.css`. Chrome slices and the Assure ribbon are copied from `../is-canvas/project/img`.
- `node docs/design/ifc3d-canvas/build.mjs`: boards through `../dash-canvas/kit.mjs`; Model tab entries from
  `../is-canvas/gtab.mjs`; icons from `app/src/workspace/logic/p6Icons.js`.
- Check: `node E:/dev/canvas-to-app/skills/canvas-to-app/scripts/lint_boards.mjs docs/design/ifc3d-canvas/project` and
  `node docs/design/dash-canvas/render.mjs <abs project> <abs renders>` (renders are not committed).
- Publish: Design type, files under `project/`. The published boards are the `REFS=1 node build.mjs <scratchpad>/project` build: a
  "Reference: the original UI" strip under each board with webinar frames (0:10:10, 0:13:02, 0:16:40, 0:35:36) that live only in the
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

Q1 CadCraft + three.js as dependencies (recommended: yes, engine only, pinned) · Q2 B1 scope · Q3 where model files live ·
Q4 clash in scope · Q5 BIM edition flag · Q6 accept a pre-1.0 engine with a pin. Details: PRD section 8.

## Known gaps

- Boards draw the model as an isometric sketch of boxes, not real geometry; the real look comes with step 3.
- BM04, BM09, BM10 have no reference frame: none of the recorded frames shows sections, clash or federated models.
- The frames show reference features not yet in the matrix: Systems and Workset trees, Move to building / storey, an orthographic and a colour-coded view tab. Add as matrix rows when B2 is planned.
- BM11 depends on the Model tab, which is designed and parked (not on main).
- `docs/requirements/README.md` does not list this PRD yet: the file is claimed by claude-dashboard; the orchestrator was asked to add the row.

## Next step

This session (bim-b1) stopped after step 2 on the owner's scope change. Steps 3 to 7 (viewer BM01, tree BM02, links BM05,
4D BM06 / BM07, Model tab BM11) belong to the session rebuilding the PRD and canvas for full reference parity. Before the
first screen: add three.js (Q1), the Apache-2.0 credits, the production CSP and the deploy copy listed under step 1 findings.
