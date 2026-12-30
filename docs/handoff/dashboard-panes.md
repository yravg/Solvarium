# Dashboard panes regression

> Continue in `yravg/Solvarium` on `yravg/fix-dashboard-panes`. Read this file, `app/src/state/ganttLayouts.ts`, and `app/scripts/test-dashboard-panes.mjs`. In `app/` with Node 24, install dependencies and build WASM with `npm ci` and `node scripts/build-engine-wasm.mjs`. Run `npm run test:dashboard-panes`, `npm run test:rules`, and `npm run typecheck`. Verify the fixture from PR #298 in Aside when checking both changes together. Keep merge and deployment on hold.

| Status | Item | Evidence |
| --- | --- | --- |
| Done | Reproduce on `origin/main` | On `647e273d0`, Node 24 stops with `ERR_MODULE_NOT_FOUND` at `ganttLayouts.ts` importing `projects/account.js`. `role` and `useRevisions` also have only `.ts` modules. |
| Done | Point Gantt layout actions at the migrated modules | `64697b940` extracts the three matching import changes from the Spider branch at `8e65e9aff`. The regression imports the real actions under Node and checks filed project scope. |
| Done | Verify the existing pane suite | 1,679 passing assertions on `64697b940`, including the original value equality, pane rendering, Spider modes, Dashboard placement and undo coverage. Rules and typecheck passed. |
| Done | Verify panes and print together | The isolated pane repair passed all 1,679 checks paired with the exact PR #298 fixture (`400a91017`). Aside rendered four plots on one sheet and 12 on four sheets with 1.6 seconds of WASM delay. Both print modes asserted histogram bars and at least two line paths. |
| Done | Share with Bowhead | The exact regression suite passed 1,679 checks on Bowhead's combined probe with the equivalent existing Spider imports. |
| Done | Verify private overlay applicability | `git apply --check "$HOME/.local/share/solvarium/bin/simple-private.patch"` passed on the isolated repair. |
| Open | Review and integrate | Use the isolated commit where the imports still point to `.js`. When Spider's import changes are already present, use the exact regression file from `64697b940`. |

Local sanitized evidence is under `$HOME/handoffs/solvarium-dashboard-panes/evidence/`, including `paired-panes.log` and `paired-print-aside.log`. The combined probe log is `conch-dashboard-panes-probe.log` under `$HOME/handoffs/solvarium-rulebook/evidence/pr5-planner/production-smoke/`. The shared fast sweep remains with Bowhead. Main advanced to `8ed159bba` during verification by changing two unrelated suite scripts. The pane and print test inputs still match the tested base.
