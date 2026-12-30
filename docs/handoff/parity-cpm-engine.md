# Track 9 CPM parity

> Continue prompt
>
> Resume yravg/Solvarium branch yravg/parity-cpm-engine. Read AGENTS.md, docs/handoff/parity-cpm-engine.md and docs/qa/cpm-correctness-matrix-2026-12-29.md. Next obtain a public MSP reference with actual dates and a status date, then compare recorded endpoints with progress preserved. Coordinate with interchange before parser changes. Run all checks below on Node 24 and Aside only. Keep Gantt Spider files untouched.

| Status | Work | Evidence |
|---|---|---|
| Done | b0a4666b7 rustfmt only, bd69722e1 missing sample progress initializer | Rust fmt, release clippy and 405 tests passed. Two benchmark measurements ignored. Local rust-objcopy emitted libLLVM stripping warnings. |
| Done | fcd2f90e5 lag routing, 807d090 F10 spanning LOE dates, 1612d0296 solver fixes and regression gates | 45 networks on three engines, 20 Aside runs and six public XERs. See the matrix for expected and actual values. |
| Part open | MSP reference coverage | Four planned dates matched. Three progressed endpoints differ with missing actuals. Recommend a complete public fixture before changing progress semantics. |
| Open | Extra UI property sweep | Default Playwright launcher timed out awaiting the auth response. The entry test passed with Aside on isolated Vite port 43739. Bombadil was not run. |

The required build succeeded with existing Vite mixed-import warnings. The extra property command used its default headless browser before its timeout. All Track 9 browser checks used Aside. AGENTS.md was held by another worker. No deployment.

```sh
nvm use
(cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release)
cd app
npm ci
node scripts/build-engine-wasm.mjs
node scripts/test-parity-cpm-engine.mjs
npm run test:engine && npm run test:cpm-props && npm run typecheck
npm run test:ts-ratchet && npm run test:design-tokens && npm run test:rules
npm run test:p6-parity-gaps && node scripts/test-analysis-parity.mjs
AIRL_P6_DIR="$PWD/public/uploads/demo-files/solvarium-p6" node scripts/test-p6-golden.mjs
AIRL_P6_DIR="$PWD/public/uploads/demo-files/solvarium-p6" node scripts/test-p6-golden.mjs --js
npm run build && node scripts/test-parity-cpm-engine-ui.mjs
```

Run the public comparisons with no additional local fixture directories configured. The direct matrix command requires a built WASM package. The general engine suite also runs the fallback matrix on JS-only installations.
