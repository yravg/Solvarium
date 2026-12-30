# Connected 4D planner workflow

> Continue in Solvarium on `yravg/feat-neon-quota-planner`. Read this handoff first, then `docs/handoff/rulebook-model4d.md`. Fetch main and confirm PRs 293 and 296 are both merged. Check `node tools/coord.mjs status` before claiming F187 and AGENTS.md. Rebase onto main and apply `docs/handoff/rulebook-planner-f187.patch` after its apply check passes. Run the Node 24 trust ladder, the Aside planner and reschedule suites, the IFC/IFCX archive suite and the private overlay apply check. Keep the PR open for review. Merge and deployment remain with the coordinator.

[Draft PR 297](https://github.com/yravg/Solvarium/pull/297) targets main.

| Status | Area | Evidence |
| --- | --- | --- |
| Done | Engine dependency | PR 295 merged at `647e273d0`. |
| Done | Planner adapter and scene layer | Node tests use Model4D Rust/WASM. Exercises scope reconciliation, six schedule evidence inputs, exact and ambiguous ID matches, late and critical states, schedule mutation, and playback translucency with a colour overlay. |
| Done in preview | All five demos on Aside | Ten runs at 1440×900 and 390×844. All 76 model elements were linked. Both sizes preserved the original IFC payload, model snapshot, link map and planner settings across offline reopen. Real F66 runs coloured the FPU demo at both sizes and their results remained available on reopen. |
| Done in preview | Camera and reschedule | PR 293's five-demo Aside suite passed on the combined build, with camera motion, selection, start/middle/finish, play/pause, restart and edited predecessor boundaries. |
| Done in preview | Baseline variance | FPU desktop created an F209 baseline and extended the equipment-setting activity from 15 to 27 days. F187 painted one linked element red at the finish. The fresh archive reopened with the same model, activities, F48 books, risk setup, baseline and planner edits. |
| Done in preview | IFC and IFCX | F12 import, invalid-version rejection, painted geometry, IFC/IFCX/SLV exports and independent offline reopen passed. A direct IFCX upload in F187 showed painted geometry and two elements in the Rust inventory. |
| Part open | Aside property gate | Entry and scripted Undo ran. Both 45-second randomized runs stopped at Bombadil's driver deadline. Replaying the first run diverged during the second invocation. The strict harness returned exit 1. The PR 296 worker has the shared runner and regression-test claim. |
| Open | F187 host on main | PR 293 `7594526a` remains open and its worker claims F187. The tested host patch is in this directory. |
| Open | IFC/IFCX archive dependency | PR 296 `7b3b65f1` is still a draft. The preview combined its `37738008` code with PR 293. The follow-up commits changed its handoff only and reproduce the same Bombadil deadline on a standalone page. |
| Open | Root handoff pointer | Item 214 claims `AGENTS.md`. Add the link to this handoff after that claim is released. |

## Integration sequence

1. After the dependency merges and claim release, run `git apply --check docs/handoff/rulebook-planner-f187.patch` and apply it to F187. The patch is against PR 293's checkout and imports PR 296's exchange helpers. Verify it against the merged source, then remove the reference patch from the working tree within the same PR.
2. Build with Node 24. In `app/`, run `npm ci`, `node scripts/build-engine-wasm.mjs` and `npm run build:cadcraft`. The development build used for property tests needs `NODE_ENV=development npx --no-install vite build --mode development`.
3. Run `npm run test:rules`, `npm run typecheck`, `npm run test:cpm-props`, `npm run test:engine` and `npm run test:ui-props` in that order. Check the Node planner and scene tests and the full Aside feature runs below.
4. Run `git apply --check "$HOME/.local/share/solvarium/bin/simple-private.patch"` from the repo root. It passed on the base and temporary integration. Keep the private patch outside git.

For the browser checks, set `ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside"` and point `UI_URL` at a dedicated preview of the development bundle. The source import and archive checks run with the preview origin allowed and external network requests blocked.

```sh
node scripts/test-bim-planner-flow.mjs
node scripts/test-bim-scene.mjs
node scripts/test-model4d-flow-engine.mjs
node scripts/test-bim-planner-flow-ui.mjs
node scripts/test-rulebook-4d-ui.mjs
SOLV_IFC_UI_URL="$UI_URL" node scripts/test-ifc-ifcx-slv-ui.mjs
```

Private logs and screenshots are under `$HOME/handoffs/solvarium-rulebook/evidence/pr5-planner/`. The verified preview combines PR 293, PR 295, PR 296 and the F187 host patch. It used an isolated route to the patched F187 copy so the claimed source files stayed untouched. It was built with Node 24 and the matching combined Rust/WASM exports. Vite reported the existing mixed-import and large-chunk warnings. There is no deployment evidence for this PR.

Read `aside-baseline-fpu.log` and the trust ladder, property gate and IFCX logs in `latest/`. The IFCX probe uses the synthetic PR 296 fixture and opens it through File > Open in F187. The first failed property trace is saved in `latest/aside-driver-timeout.trace.jsonl`. Re-run the property gate with an isolated Aside profile on the final branch base and compare any failure against PR 295's recorded run.
