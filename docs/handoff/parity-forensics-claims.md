# Track 6 forensic delay and claims

> Continue in yravg/Solvarium on yravg/parity-forensics-claims. Read AGENTS.md, this handoff and app/scripts/test-parity-forensics-claims-ui.mjs. Check PR integration and rerun the commands below on the integrated revision. Preserve the Spider Gantt and sibling track boundaries. Use Aside.app exclusively. Require both viewport runs and the listed gates to pass.

| Status | Revision | Evidence |
|---|---|---|
| Done | 2c407617e, 9ddc7a7e7 | Apply only the current project's TIA proposal, discard recovery state and undo the matching edit. FS/SS/FF with lag shift milestone M by 5/2/0 days. F9 after FS moved finish July 30 to August 4 2024, M to August 2, zero warnings. |
| Done | dcaf76625, 9ddc7a7e7 | Mobile forensic navigation, date picker separation and scrollable party table. Both viewport tests check root widths and control intersections. |
| Done | 9ddc7a7e7, 4a29b0246 | Rust Windows and as-built exports, Windows WASM integration with browser fallback. F112 and packs use the existing analysis CPM. Update finish slipped 3 days. Each party had 3 tagged working days, 2 overlapped and 1 was potentially compensable. Parallel path limits 10 days to 3 at USD 500/day. |
| Done | 9ddc7a7e7 | TIA and EoT JSON match. HTML includes milestone changes and tables. Aside print popup content rendered to PDF in a separate page because its original print job was already active. CDP Page.setDownloadBehavior directs Aside downloads to temporary files. |
| Part open | 4a29b0246 | Integration and CI pending. F209 snapshots lack historical links. Reconstructed plans use current logic and matching IDs. Prefer saved versions for formal analysis. |

## Reproduce

Use Node 24 with app dependencies installed. Run from the repository root.

```sh
(cd engine-rs && cargo test --release && cargo clippy --release --all-targets -- -D warnings)
cd app
node scripts/build-engine-wasm.mjs
npm run typecheck && npm run test:ts-ratchet && npm run test:design-tokens && npm run test:rules && npm run test:dead
node scripts/test-parity-forensics-claims.mjs && node scripts/test-analysis-forensics.mjs && node scripts/test-aud2-forensic.mjs
npm run test:cpm-props && npm run test:engine && npm run build
node node_modules/vite/bin/vite.js preview --port 4376 --strictPort
# In another terminal from app/
node scripts/test-parity-forensics-claims-ui.mjs
```

All above passed locally. Rust had 399 passes and two ignored measurement benchmarks. Vite emitted mixed import and bundle size warnings. Native rust-objcopy warned about missing libLLVM during stripping. Separate repository-wide test:ui-props timed out waiting for /api/auth/me in test-property-entry.mjs. That runner launches default Playwright Chromium and was not retried under the Aside-only constraint. AGENTS.md was locked by lady214.

Use the working-day flags for review only. Potential EoT counts unique employer and neutral days, and potential compensation excludes contractor overlap. Independent TIA impacts can overlap and their sum is not observed delay. Review contractual entitlement separately. No private schedules, physical devices, native print dialog save, deployment or production data tested.
