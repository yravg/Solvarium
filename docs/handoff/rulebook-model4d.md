# Rule Book Model4D engine

> Continue in Solvarium on `yravg/rulebook-pr4-model4d-engine` (PR #295). Read this file, `app/src/analysis/quality/model4dFlowEngine.ts` and `engine-rs/crates/solvarium-core/src/model4d_flow.rs`. Fetch `origin/main`, confirm ancestry, and read the verification table before reviewing PR 295. Use Node 24. Build WASM, run the Model4D and F48 checks, and verify browser behavior in Aside. Keep deployment and PR merge under owner control.

| Status | Area | Evidence |
| --- | --- | --- |
| Done | Main integration | `eb811f7f9` integrates F48 via `ec7ec78e2` and preserves the original PR ancestry. |
| Done | Evidence and reconciliation | Model4D Rust golden tests and Node-to-WASM bridge regressions exercise missing and partial evidence, the authoritative parent count, duplicate assignments, review candidates, and CI threshold overrides. |
| Done | F48 smoke | Aside loaded 10 reference books, 14 fragnets with 87 activities, 13 credit rules, 8 risk phase ranges, and 4 risk events in the local demo. |
| Open | Release checks | Review the remaining verification results before merging. |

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

For private overlay applicability, run `git apply --check "$HOME/.local/share/solvarium/bin/simple-private.patch"` on the PR checkout. The patch and local QA logs live outside git. This PR exposes engine and bridge APIs. PR 5 owns integration with the 4D workspace and saved projects.
