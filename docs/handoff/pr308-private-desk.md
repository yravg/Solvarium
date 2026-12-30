# PR 308 private desk ribbon regression

> Continue in `yravg/Solvarium` on `yravg/fix-pr308-private-desk`. Read this handoff and `docs/handoff/menu-toolbar-placement.md`. Review the diff against landed shell PR #310 (`61b679839`). Run the non-browser replay and the Node 24 rules, typecheck, CPM properties and engine gates. Home owns merge and any desk rollout. Check the deployed commit through the private desk health endpoint after the approved rollout.

| Status | Area | Evidence |
| --- | --- | --- |
| Done | Full ribbon on workspace pages | `b60396e2c` decouples the selected full ribbon from the legacy Home and focus-page exclusion. At the original desk revision `783d5d608`, the fixture reproduced the compact Schedule toolbar with the full ribbon absent on Home. The same render gate also covered Settings, Models, Add-ins and Tutorials. The reported screenshot is cropped above the active document, so it cannot establish the exact page open at the time. |
| Done | Fold and document state | Menu labels peek while folded without modifying the saved setting. Outside click and Escape close the peek. Document and panel changes refresh the command context even with the same app reference. The replay exercised ten full command sets on ten workspace pages, 110 individual selections and 200 further clicks in batches, all ten arrows, a resource command, a document replacement, saved compact customization and Icons mode. It also covered tree navigation, P6 Classic, both SDPM layouts and Old UI. |
| Done | Scroll work during selection | Split selection defers scroll reset and overflow measurement to the animation frame. The deterministic fixture checks zero immediate geometry reads, cancellation when a newer menu commits, and two reads for the final frame. The existing scroll listener and resize observer continue to track overflow. |
| Done | PR 310 and overlay source compatibility | The patch rebased cleanly over `61b679839`. Desk health returned `61b6798`. The installed overlay at `~/.local/share/solvarium/bin/simple-private.patch` has SHA-256 `211d2d21c0c63941ae0d3b9ae42fe8199d8b86b1ee6d743defd1d86ad931e585`. It changes none of the three ribbon source files. It applied to an isolated candidate export and the replay passed against that source. |
| Done | Node 24 gates | Rules, typecheck, CPM properties, engine tests, the 34-assertion Option E model test and the ribbon model test passed on the rebased candidate. |
| Open for Home | Candidate merge and rollout | The health check verified PR #310 on the desk. This candidate is separate. Browser verification was waived. The React replay substitutes a synthetic document and DOM without layout, so live paint, native click responsiveness and signed-in project behavior remain unmeasured. |

## Timing

Two interleaved Node 24 runs per revision measured 150 warm Gantt clicks each, from synthetic dispatch through React's committed update. The two baseline runs on `783d5d608` measured p50 2.79/2.65 ms and p95 5.74/5.66 ms. The two candidate runs measured p50 2.70/2.61 ms and p95 5.47/5.73 ms. These samples show comparable React commit cost. The geometry assertions identify the specific synchronous work removed from the selection. The 18-logical-CPU host had initial load averages of 28.52/107.15/109.00 and 13.82/36.31/71.36 at the start of the interleaved runs. Browser input-to-paint latency remains unmeasured.

## Replay

Use Node 24 and the project's installed app dependencies. Install the DOM fixture dependency outside the repo. Use an engine WASM package built from the current engine sources for the rules and engine gates.

```sh
fixture_dir=$(mktemp -d)
npm install --prefix "$fixture_dir" --no-audit --no-fund --ignore-scripts jsdom@26.1.0
export SOLV_JSDOM="$fixture_dir/node_modules/jsdom"
cd app
node scripts/test-nav-option-e-shell.mjs
node scripts/test-nav-option-e-shell.mjs --timing-only
node scripts/test-nav-option-e.mjs
node scripts/test-ribbon-model.mjs
npm run test:rules
npm run typecheck
npm run test:cpm-props
npm run test:engine
```

For overlay source verification, export `app/src`, `app/vendor`, `app/autoresearch`, `app/package.json` and both `app/scripts/{test-nav-option-e-shell,lib-workspace}.mjs` from the candidate to an isolated directory. Supply the app dependencies, apply the installed overlay to the export and rerun the same React test. The patch and private project data stay outside git. The first rules run lacked WASM and failed `model-dates`; supplying the locally built package restored the gate.
