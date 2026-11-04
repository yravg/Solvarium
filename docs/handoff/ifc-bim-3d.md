# IFC / BIM 3D (handoff)

Roadmap: [../roadmap/ifc-bim-3d.md](../roadmap/ifc-bim-3d.md). PRD: [../requirements/ifc-bim-3d.prd.md](../requirements/ifc-bim-3d.prd.md).
Matrix: [../requirements/ifc-bim-3d.coverage.md](../requirements/ifc-bim-3d.coverage.md).
Canvas: https://claude.ai/artifact/PKGSYTJazLbpz5T6dFNpBy (source `docs/design/ifc3d-canvas/`, listed in `E:/devSchedule/mockups/INDEX.md`).
Rewritten after every finished step. Updated 2026-11-04, branch `main`.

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

Owner, 2026-11-04, to this session: "Do what not done, once finish, inform main session to build". Taken as the go for B1
with the recommended answers to Q1 (CadCraft cc-ifc engine + three.js, pinned) and Q2 (B1 scope as in the PRD); Q3 to Q6
keep their recommendations until the owner says otherwise. Build starts at roadmap step 1 (pin + `build-cadcraft.mjs` +
`test:cadcraft-pin`), with this handoff and the roadmap as the brief.
