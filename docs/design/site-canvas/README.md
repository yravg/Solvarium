# Site canvas design canvas (G36)

Published: https://claude.ai/artifact/Abq7UdJZYjofiujW6DoRmG (owner review before any build).

A whiteboard on a site plan, beside the Gantt. Draft for the owner to look at before any app code. Roadmap row: `docs/roadmap/alice-parity.md` (G36). The drawing is a synthetic yard (SVG in the boards). Colours and type are the app tokens (Inter, accent `#0A7473`, the neutral and status ramps), copied from `docs/design/optimize-canvas`.

| Path | What |
|---|---|
| `build.mjs` | Writes `index.html` |
| `index.html` | The canvas |
| `render.mjs` | Renders each board at 1440, 1024 and 390 light, and 1440 dark, into `renders/` (gitignored) |
| `assets/` | Real chrome slices, copied from `optimize-canvas/assets` |

Open `index.html`. SC01 is the empty canvas and shows where this pane sits next to the BIM window. SC10 is the error. SC11 is the same pane at 390 px.

## Coverage

| Id | Behaviour | Board | NEW or PARTIAL |
|---|---|---|---|
| C-01 | Whiteboard beside the Gantt. Upload a PNG, JPG, SVG or PDF, up to 10 pages, and lock the image. | SC02 | NEW. The empty canvas is SC01. |
| C-02 | Blocks from a WBS level, a custom property, or PDF markups. | SC03 | PARTIAL BoQ zone columns (`boq.js:4`, `boq.js:26`, `boq.js:71`, `F186Window.jsx:1`) and placeholder re-zoning (`zones.js:14`, `zones.js:37`). The drawing is new. |
| C-03 | Draw blocks, change the shape, text with a size, snap on or off. | SC04 | NEW on the site plan. F72 draws a rectangle and snaps it (`F72Window.jsx:157`, `F72Window.jsx:175`). |
| C-04 | Tie tasks to one or many blocks. Right-click lists them and zooms the table. | SC05 | PARTIAL one activity per IFC element (`links.js:2`, `links.js:46`, `ifcBind.js:167`). The menu and the zoom are new. |
| C-05 | Draw the sequence between blocks. | SC06 | PARTIAL adjacency (`adjacency.js:1`, `adjacency.js:60`) and kept sequences (`recipeEdit.js:90`, `F185Window.jsx:125`, `F185Window.jsx:214`). No drawing today. |
| C-06 | Colour by crew, equipment, material or status. Working days or calendar days on each block. | SC07 | NEW on blocks. Gantt rules (`colors.js:38`, `colors.js:42`) and BIM states (`fourd.js:8`, `fourd.js:11`). |
| C-07 | Timelapse at Day, Week and Month, on the plan and per solution. | SC08 | PARTIAL Gantt play (`GanttPlay.jsx:15`, `GanttPlay.jsx:42`) and BIM 4D (`BimAnimation.jsx:1`, `BimAnimation.jsx:35`, `BimAnimation.jsx:38`). |
| C-08 | Group and filter the Gantt and analysis views by canvas block. | SC09 | NEW. |
| C-09 | 3D and 2D model, element tree, and 4D. Where the canvas sits next to it. | SC01 | BUILT. F187 BIM workspace (`F187Window.jsx:1`). |
