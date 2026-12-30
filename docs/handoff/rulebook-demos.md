# Rule Book 3D and 4D demos

> Continue in Solvarium on branch `yravg/rulebook-pr3-demos` (PR #293). Read `AGENTS.md`, this file, and `app/scripts/test-rulebook-4d-ui.mjs`. Read the latest verification report below and coordinate the shared Aside property runner with the rorqual lane. Run the strict entry, scripted and randomized phases on the branch with the verified runner fix. Confirm the Node 24 checks, five desktop and phone cases on both builds, and private patch apply check before updating merge readiness. Keep merge and deployment on hold.

| Status | Scope | Evidence |
| --- | --- | --- |
| Done | Five shelf projects, authored IFC4 geometry and exact schedule bindings | `4c9bbcfc2`, `app/src/demos/rulebookDemoGeometry.ts`, and `app/scripts/test-rulebook-demos.mjs` |
| Done | Generic demo enrichment no longer replaces authored Rule Book data on reopen | `406a13c8a`. An Aside trace identified the material-pane crash during private overlay reopen. |
| Done | Shelf navigation, model selection, orbit, zoom, animation and rescheduling on both the public build and the isolated private overlay | `cc73868c8`, `app/scripts/test-rulebook-4d-ui.mjs`, and five passing results in each dated evidence folder |
| Done | Same-millisecond toast IDs, direct 4D entry and narrow viewer layout | `dbafe196d` and `3d567ff3a`. All five projects passed playback, rescheduling and 390 px layout checks on both builds. |
| Open | Standalone randomized UI gate and PR review | After rebasing onto merged PR #295, entry and scripted Undo pass. Random could not complete through the fresh Data Grid fixture, bundled extension error and strict driver deadline attempts. No update-depth warning recurred in the recorded runs. |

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

The regression can run a single demo with `DEMO_KEY` and takes an optional `ASIDE_EXECUTABLE` override for installations outside `~/Applications`. It edits an upstream duration through the Activity Inspector and verifies the successor is still pending at its old start and active at its revised start. It then resizes the same project to 390 × 844, repeats playback, changes the duration again through the phone Inspector, and reopens 4D from the phone menu to verify the later transition. The full run writes dated per-demo screenshots and one result file to `/Users/ricodmarlon/handoffs/solvarium-rulebook/evidence/`.

The private desk overlay remains under `~/.local/share/solvarium/bin/simple-private.patch`. Use `git apply --check` and build in an isolated copy of the PR head with the generated Rust/WASM package and fetched CadCraft assets available. The captures are from isolated local profiles with synthetic data.

The 30 December run covered 76 linked IFC elements and 71,932 triangles across all five models. The original public build used `origin/main` at `ec7ec78e2`. The desktop evidence folders are `2026-12-30-pr3-public` and `2026-12-30-pr3-desk-overlay` under the local path above. Each has its own results JSON and 25 screenshots. Both production builds emitted Vite's chunk-size warning. No live desk or production verification was requested.

Rule checks, typecheck, CPM properties, engine, workspace regression and CadCraft pin passed. The follow-up screenshots and logs are in `2026-12-30-pr3-followup-public`, `2026-12-30-pr3-followup-overlay` and `2026-12-30-pr3-followup-gates`. The 4D step opens F187 directly for Rule Book projects, and the shelf loads its small metadata module separately from the IFC and schedule builders.

The two original PR #293 traces did not save React component frames. Strict replay on the combined tree diverged before the triggering input in each trace. The standalone follow-up again hit the same maximum-update-depth warning in a generic Data Grid and import session. The fresh combined run passed entry, scripted Undo and 45 seconds of randomized actions. Its isolated tree is `79d17e4d8360dda3ec2111c5e6bf2e47042fc182` and includes the PR #295 editor fix `f6b37fe268ec716e7133fd184495b8f7c44463e9` and stricter Aside harness `4497d34284c96cd8f3a3db1fdab2f26dfd2ad6eb`. The difference supports testing with that editor fix and does not prove the same component triggered both saved traces. PR #295 merged into main at `647e273d0`, and PR #293 was rebased onto that commit. Keep both the saved branch trace and main's distinct toast-key trace for comparison.

## Verification on merged PR #295 base

PR #293 was rebased onto `647e273d0c835378718c9d19a6358fdd286e780f`. Both production bundles used the application source from `980d9c4acc35f5efef8c739bfdd65145f098d2b1`. The mobile regression change is `5cb960d061e58da1558573b722869a1b089a5481`. Five projects passed on each build, with 76 linked IFC elements, 71,932 triangles, 35 dated screenshots per build and 390 × 170 px phone canvases. The Node 24.24.0 gates and isolated private patch check passed. Vite emitted mixed import and chunk-size warnings on each build. The paired public profile measured first IFC geometry at 1.55–2.43 s cold and 1.10–1.98 s warm. With the window maximized the same runs took 2.11–3.37 s cold and 1.17–2.46 s warm.

The strict property run is still open. One stock run reached random and caught the bundled Aside Agent Manager exception. An extension-isolated run completed 676 random states with zero property violations, but a native typing action was pending at the driver deadline and the gate exited 1. The next unchanged isolated retry booted a blank unsaved project and timed out on the Data Grid readiness probe. Rorqual has the shared runner claim and received the logs. Validate the Demo Grid fixture and strict driver completion on the merged base, then rerun the complete gate for PR #293. Keep merge on hold for that result.

Full commands, gate output, calendar dates, timing phases and captures are in `/Users/ricodmarlon/handoffs/solvarium-rulebook/evidence/2026-12-30-pr3-on-295/verification.md`.


## Fresh Data Grid fixture

Aside reproduced the unsaved three-row starter on both main and PR #293 with the direct `/demo#tab=data` route. The blank project follows the public demo boot contract, and Add activity can already be visible with the starter rows. For each new property profile seed the existing Riverside demo preference, open `/demo?demo#tab=data`, and wait for the `DEMO-RIV` project and Data route, the toolbar, 30 editable duration inputs, and the enabled Add activity control. Rorqual owns the shared runner change. The standalone contract regression is `UI_URL=http://127.0.0.1:4195 node app/scripts/test-property-grid-fixture-ui.mjs`. The two builds and local storage comparison are in `/Users/ricodmarlon/handoffs/solvarium-rulebook/evidence/2026-12-30-pr3-fixture/verification.md`.

Bowhead has the F187 claim and can use the rebased demo branch for isolated PR #297 integration. The push is for integration and review while the strict randomized gate remains pending.

`AGENTS.md` is under the Spider lane's active claim. Resume PR #293 from this handoff.
