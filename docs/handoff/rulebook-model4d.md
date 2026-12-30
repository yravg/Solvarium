# Rule Book Model4D engine

> Continue in Solvarium on `yravg/rulebook-pr4-model4d-engine` (PR #295). Read this file, `app/src/analysis/quality/model4dFlowEngine.ts` and `engine-rs/crates/solvarium-core/src/model4d_flow.rs`. Fetch `origin/main`, confirm ancestry, and read the verification table before reviewing PR 295. Use Node 24. Build WASM, run the Model4D and F48 checks, and verify browser behavior in Aside. Keep deployment and PR merge under owner control.

| Status | Area | Evidence |
| --- | --- | --- |
| Done | Main integration | `eb811f7f9` integrates F48 via `ec7ec78e2` and preserves the original PR ancestry. |
| Done | Evidence and reconciliation | Tested implementation `9b0124752c4525d6bba6069463478cd67ec6eeb5`. Model4D bridge 24/24 and engine WASM 867/867. The Model4D Rust golden suite has 4 cases. |
| Done | F48 | Rule Book engine 35/35 and F48 integration 9/9. Aside loaded 10 books, 14 fragnets with 87 activities, 13 credit rules, 8 risk phase ranges, and 4 risk events in the preview. |
| Done | Rust | Node 24 checked 29 golden files. Rust 1.99.1 formatting, Clippy, and the full workspace test run passed with 829 passed and 2 ignored. |
| Done | Node 24.24.0 | Rules, typecheck, CPM properties, JS engine, dead-module check and build passed. Workspace 21,436/21,436. W2 374/374, C07 399/399, C09 289/289, C12 251/251, and PL3 risk 61/61. Vite emitted import and bundle-size warnings. |
| Done | Private overlay | `git apply --check` passed on the combined tree. |
| Done | Supplemental gates | Follow-up implementation `f6b37fe268ec716e7133fd184495b8f7c44463e9` restores the shell and deploy checks. Node 24 reported App.tsx at 790 lines and passed 478 local deploy assertions. |
| Done | Browser property suite | Tested code `991a121c0a460c367c7cfc195a687dd2412c7c6a` passed the full Aside suite with exit 0 on the development bundle. Entry passed, scripted Undo was reached in a 944-state run, and the randomized run recorded 839 states over the 45-second gate. There were no checked-in traces to replay. |

On `origin/main` at `ec7ec78e2`, `npm run test:shell` reported 838 lines against the 800-line shell limit. `npm run test:deploy` stopped with `ERR_MODULE_NOT_FOUND` at `app/scripts/test-deploy.mjs:165` because `hostedApi.js` moved to TypeScript in `6037a756e`. The repairs extract the app state type and preserve the Caddy hosted route coverage assertion against `hostedApi.ts`.

During rapid typing after Undo, the original random run reported a React update-depth warning. Aside CDP captured the stack through `InlineCellEditor.handleChange`. The editor now synchronizes value and focus in layout effects before the next input event. The saved original trace is `initial-random-failure.trace` in the private verification directory. The entry assertion checks rapid draft input, editing and Escape, and captures React depth warnings. Its focused scenario passed with both the old and new editor. Strict trace replay after the change diverged before the triggering input.

Vite reports 11 mixed static/dynamic import warnings and one large chunk warning. These concern bundle optimization. The separate release-profile run completed despite macOS `rust-objcopy` debug-strip warnings. The Rust runner explicitly ignores two opt-in timing benchmarks, `measure_rcpsp_rl_on_committed_j30` and `measure_wasm_rcpsp_rl_on_level_fixtures`. The engine WASM suite skipped owner-export comparisons because the fixture variables were unset. The deploy test skipped local container checks because the Docker daemon socket was unavailable.

Run the feature checks from `app/` with Node 24.

```sh
node scripts/build-engine-wasm.mjs
node scripts/test-model4d-flow-engine.mjs
node scripts/test-rulebook-engine.mjs
node scripts/test-rulebook-ui.mjs
npm run test:engine-rs
npm run test:engine-wasm
npm run test:rules
npm run typecheck
npm run test:cpm-props
npm run test:engine
```

For the browser property suite, start a dedicated Vite dev server or a preview of a development-mode bundle. Run from `app/` with Node 24 and point the harness at that server. The tests read the development-only `window.__wsApp` handle.

```sh
ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside" \
  UI_URL=http://127.0.0.1:4395 npm run test:ui-props
```

Aside runs each stage in a fresh profile. The runner waits for the Data Grid's Add activity control before attaching Bombadil. Bombadil checks the existing properties through isolated CDP with inline JS coverage instrumentation. Its trace must contain browser states to count as a run. Driver timeouts count as failures. The passing log is `aside-ui-props-debug-ready.log`, with traces `aside-final-scripted-undo.trace` and `aside-final-random.trace`.

To reproduce the bundled run, build with `NODE_ENV=development npx --no-install vite build --mode development --outDir "$debug_dist"` and start `npm run preview -- --port 4415 --strictPort --outDir "$debug_dist"` using a fresh temporary directory. Run the Aside command with `UI_URL=http://127.0.0.1:4415`. The ordinary production bundle does not expose the test handle. The isolated launch avoids interference from the active Aside profile. Empty or non-Aside executable overrides fail before any browser launch. The development build also reports the expected warning that the temporary output directory is outside the project root.

An earlier randomized run reported `noUnhandledPromiseRejections` with `[ioWasm] buildImportErrorSummary requires solvarium-wasm` after `importMalformed()`. The failure occurs in the generic import readiness path owned by the PR 296 worker in `rorqual`. Replay `aside-cold-malformed-upload.trace` and read `aside-ui-props-debug-build.log` in the private verification directory. That bundle also recorded a scripted Undo timeout with the Data Grid showing a loading skeleton. The follow-up runner confirms the grid before attach. Earlier runs recorded an Aside extension exception and a Bombadil `HistorySameDocument` timeout. A direct Aside Back check returned from Reports to Data. Neither browser-runner failure recurred in the final run.

The PR 293 worker also completed the full Aside gate on an isolated combination with the PR 295 editor and initial runner. The separate tree was `79d17e4d8360dda3ec2111c5e6bf2e47042fc182`. Its evidence is at `$HOME/handoffs/solvarium-rulebook/evidence/2026-12-30-pr3-followup-gates/combined-full-ui-props-retry.log`.

The project adapter derives checks from model element records and observable schedule fields. Pass checked source evidence for contract scope and dates, MDR, vendor data and durations, execution plans, and commissioning systems. Consumers display `checkedInputsPct` and input statuses alongside the estimated model weight and composite readiness estimate. Supply `expectedParentCount` when the source defines a work-scope total. An observed-elements reconciliation checks assignments within the supplied records.

For private overlay applicability, run `git apply --check "$HOME/.local/share/solvarium/bin/simple-private.patch"` on the PR checkout. Local QA logs, including `aside-f48-final.txt`, are under `$HOME/.local/share/solvarium/pr-295-verification/`. This PR exposes engine and bridge APIs. PR 5 owns integration with the 4D workspace and saved projects. The root `AGENTS.md` was under another worker's coordination claim.
