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
| Open | Browser property suite | The checked-in Bombadil suite launches Chromium. Local browser verification used Aside for F48. The general CI workflow is disabled and the Poteto gate is manual. |

Supplemental shell and deploy failures trace to source shared with `origin/main`. `test:shell` reports the 838-line `App.tsx` against its 800-line limit. `test:deploy` imports `hostedApi.js` after that source moved to TypeScript. The engine WASM suite skipped owner-export comparisons because the fixture variables were unset.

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

The project adapter derives checks from model element records and observable schedule fields. Pass checked source evidence for contract scope and dates, MDR, vendor data and durations, execution plans, and commissioning systems. Consumers display `checkedInputsPct` and input statuses alongside the estimated model weight and composite readiness estimate. Supply `expectedParentCount` when the source defines a work-scope total. An observed-elements reconciliation checks assignments within the supplied records.

For private overlay applicability, run `git apply --check "$HOME/.local/share/solvarium/bin/simple-private.patch"` on the PR checkout. Local QA logs, including `aside-f48-final.txt`, are under `$HOME/.local/share/solvarium/pr-295-verification/`. This PR exposes engine and bridge APIs. PR 5 owns integration with the 4D workspace and saved projects. The root `AGENTS.md` was under another worker's coordination claim.
