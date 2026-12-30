# Rule Book 3D and 4D demos

> Continue in Solvarium on branch `yravg/rulebook-pr3-demos` (PR #293). Read `AGENTS.md`, this file, and `app/scripts/test-rulebook-4d-ui.mjs`. Run the five demo data checks under Node 24, then run the browser regression against this branch in Aside. Read the results and open the linked-component and timeline captures before deciding merge readiness. Keep merge and deployment on hold.

| Status | Scope | Evidence |
| --- | --- | --- |
| Done | Five shelf projects, authored IFC4 geometry and exact schedule bindings | `76b153ede`, `app/src/demos/rulebookDemoGeometry.ts`, and `app/scripts/test-rulebook-demos.mjs` |
| Done | Generic demo enrichment no longer replaces authored Rule Book data on reopen | `4de63494b`. An Aside trace identified the material-pane crash during private overlay reopen. |
| Done | Shelf navigation, model selection, orbit, zoom, animation and rescheduling on both the public build and the isolated private overlay | `5f1c6b015`, `app/scripts/test-rulebook-4d-ui.mjs`, and five passing results in each dated evidence folder |
| Open | Randomized UI gate and PR review | Two Aside random runs reported a maximum-update-depth warning on the generic demo workflow. The replay diverged on main, and a separate main run reported a duplicate key in the toast stack. |

The models use Solvarium’s existing CadCraft (Apache-2.0), Three.js (MIT), F187 and CPM. Solvarium generates the demo files on demand from authored shapes with a stable GlobalId and business Tag for each component. Missing schedule activity IDs are errors. Each demo opens as an editable synthetic project copy.

| Reuse candidate | License | Decision |
| --- | --- | --- |
| [Open BIM Studio](https://github.com/OpenAEC-Foundation/open-bim-studio) | MPL-2.0 | Native DynLex modelling and IFC/IFCX authoring are outside the browser path. No dependency or assets used. |
| [Open Planner Studio](https://github.com/OpenAEC-Foundation/open-planner-studio) | LGPL-3.0 | CPM and P6/MS Project interchange overlap with Solvarium. No scheduler or assets used. |
| [IFClite](https://github.com/LTplus-AG/ifc-lite) | MPL-2.0 | Rust/WASM geometry and WebGPU viewer overlap with the current browser stack. No runtime or assets used. |
| [IfcOpenShell](https://github.com/IfcOpenShell/IfcOpenShell) | LGPL-3.0 repository license | Native C++/Python authoring, validation and geometry are viable for offline work. No runtime or assets used. |

The comber lane owns analytical 4D in Rust/WASM. The rorqual lane owns IFC STEP, IFCX and SLV interchange. PR #293 keeps the F187 playback and project contracts independent of those branches. PR5 interchange testing should verify business Tags, GlobalIds and activity references survive conversion.

```sh
nvm use
node app/scripts/test-rulebook-demos.mjs
cd app
SOLV_ACCOUNTS_TAILNET=1 npm run dev -- --host 0.0.0.0 --port 4193 --strictPort
```

From another shell at the repo root, use the installed Aside executable and a fresh synthetic browser context per demo.

```sh
EVIDENCE_DIR="$HOME/handoffs/solvarium-rulebook/evidence" node app/scripts/test-rulebook-4d-ui.mjs
```

The regression can run a single demo with `DEMO_KEY` and takes an optional `ASIDE_EXECUTABLE` override for installations outside `~/Applications`. It edits an upstream duration through the Gantt Activity Inspector and verifies the successor is still pending at its old start and active at its revised start. The full run writes dated per-demo screenshots and one result file to `/Users/ricodmarlon/handoffs/solvarium-rulebook/evidence/`.

The private desk overlay remains under `~/.local/share/solvarium/bin/simple-private.patch`. Use `git apply --check` and build in an isolated copy of the PR head with the generated Rust/WASM package and fetched CadCraft assets available. The captures are from isolated local profiles with synthetic data.

The 30 December run covered 76 linked IFC elements and 71,932 triangles across all five models. The public build handed off from `origin/main` at `ec7ec78e2`. The desktop evidence folders are `2026-12-30-pr3-public` and `2026-12-30-pr3-desk-overlay` under the local path above. Each has its own results JSON and 25 screenshots. Both production builds emitted Vite's chunk-size warning. No live desk or production verification was requested.

Rule checks, typecheck, CPM properties, engine, CadCraft pin, and the targeted Aside demo suite passed. The Aside property entry and scripted Undo run exited successfully. The randomized trace and the main comparison are under `2026-12-30-pr3-ui-properties` in the evidence folder. Resolve the generic UI gate before merge, using the saved trace as a starting point. The warning occurred in a generic project workflow, and the main comparison did not establish a common cause.

`AGENTS.md` is under the Spider lane's active claim. Resume PR #293 from this handoff.
