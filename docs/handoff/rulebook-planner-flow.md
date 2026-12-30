# Connected 4D planner workflow

> Continue in Solvarium on `yravg/feat-neon-quota-planner`. Read this handoff and `docs/handoff/rulebook-model4d.md`. Fetch main and confirm PRs 293 and 296 are merged. Check `node tools/coord.mjs status` before claiming files. Rebase PR 297 onto main, retain PR 293's procedural model opener alongside PR 297's saved model handling, and verify the archive exchange imports. Run the Node 24 trust ladder, the Aside production smoke and reschedule suites, the IFC/IFCX archive suite and the private overlay apply check on that merged base. Keep the PR draft until those gates pass. Merge and deployment remain with the coordinator.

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
| Done in PR 297 | F187 host | Melusine transferred the F187 claim after testing the rebased PR 293 candidate `78ff3085`. The tracked F187 window now contains the planner wiring. The temporary patch is superseded. |
| Open | IFC/IFCX archive dependency | PR 296 `7b3b65f1` is still a draft. The preview combined its `37738008` code with PR 293. The follow-up commits changed its handoff only and reproduce the same Bombadil deadline on a standalone page. |
| Open | Root handoff pointer | Item 214 claims `AGENTS.md`. Add the link to this handoff after that claim is released. |

## Integration sequence

1. After merging the dependencies into main, rebase PR 297. If F187 conflicts, retain PR 293's procedural model load and its Schedule Viewer preservation. Keep PR 297's project identity guard, saved snapshot precedence over demo geometry, single playback clock and visibility-aware overlays. The conditional exchange module lets the draft compile against main before PR 296 lands. Once PR 296 is present, use its typed exchange contract directly and verify both model formats.
2. Build with Node 24. In `app/`, run `npm ci`, `node scripts/build-engine-wasm.mjs` and `npm run build:cadcraft`. The development build used for property tests needs `NODE_ENV=development npx --no-install vite build --mode development`.
3. Run `npm run test:rules`, `npm run typecheck`, `npm run test:cpm-props`, `npm run test:engine` and `npm run test:ui-props` in that order. Check the Node planner and scene tests and the full Aside feature runs below.
4. Run `git apply --check "$HOME/.local/share/solvarium/bin/simple-private.patch"` from the repo root. It passed on the base and temporary integration. Keep the private patch outside git.

For the browser checks, set `ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside"` and `UI_URL` to the dedicated preview. Use the development bundle for the property and reschedule suites and the production bundle for the planner smoke. The source import and archive checks run with the preview origin allowed and external network requests blocked.

```sh
node scripts/test-bim-planner-flow.mjs
node scripts/test-bim-scene.mjs
node scripts/test-model4d-flow-engine.mjs
node scripts/test-bim-planner-flow-ui.mjs
node scripts/test-rulebook-4d-ui.mjs
SOLV_IFC_UI_URL="$UI_URL" node scripts/test-ifc-ifcx-slv-ui.mjs
```

### Production smoke in Aside

Run `node scripts/test-bim-planner-flow-ui.mjs` against a production preview using Node 24, `UI_URL` and the Aside executable. It uses the public controls, Playwright locators and exported archive contents. Set `EVIDENCE_DIR` to a private writable directory. The default run covers all five demos at 1440×900 and 390×844.

For a future authorized authenticated desk run, set `UI_URL` to the desk HTTPS origin and set `SOLV_DESK_STORAGE_STATE` to a session-state file from a disposable Aside login, kept outside Git. The smoke imports only cookies scoped to the desk hostname into fresh contexts. It blocks API calls, cross-origin requests, WebSockets and HTTP write methods, and confirms browser-local storage before opening a demo. Cookies supply access to the served build. All project edits stay in the disposable contexts. A fresh archive context blocks original model routes and procedural geometry chunks before loading the archive. It compares a second export with the first, including original bytes, model, links, activities, evidence, Rule Book, risk and baseline.

Private logs and screenshots are under `$HOME/handoffs/solvarium-rulebook/evidence/pr5-planner/`. The production preview uses the normal F187 feature entry on an isolated combination of the rebased PR 293 candidate, PR 295, PR 296 and PR 297. The sibling commits remain outside the PR 297 diff. Vite reported the existing mixed-import and large-chunk warnings. The desk remains untested in this task.

### Shared integration gate

The single Node 24 fast sweep on integration commit `1d47934cd` finished with 835 of 851 suites passing. See `production-smoke/shared-verification.md` in the private evidence directory for the pinned inputs, targeted replay results and remaining failures. Six failures have passing targeted repairs. The ten outstanding suites import obsolete JavaScript paths for project storage, account, role or locale modules. These also appeared in PR 211's sweep. The two shared assertion repairs are on `yravg/shared-fast-guard-fixes` and are available for the coordinator to integrate.

The current combined candidate passed rules, typecheck, design tokens, the production build and the common overlay check. The original combined build passed all ten Aside planner smoke cases. The patched strict runner also passed signed-out entry and drained the final action with zero violations. Final verification still requires the merged dependency base.

Read `aside-baseline-fpu.log` and the trust ladder, property gate and IFCX logs in `latest/`. The IFCX probe uses the synthetic PR 296 fixture and opens it through File > Open in F187. The first failed property trace is saved in `latest/aside-driver-timeout.trace.jsonl`. Re-run the property gate with an isolated Aside profile on the final branch base and compare any failure against PR 295's recorded run.
