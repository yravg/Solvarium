# Track 20 · Restore the fast gate

> Continue in `yravg/Solvarium` on `yravg/parity-fix-17-testfast`. Read this file and `docs/qa/rust-binaries-storage-2026-12-29.md` first. Keep the package manifest, AGENTS.md, the CPM correctness matrix and the Gantt Spider views frozen. Use Node 24. Build the release binaries, browser WASM and production bundle before running the gates below. Run browser suites with Aside and use a disposable PostgreSQL database.

The baseline in the Track 18 QA report was 803/820 passing. The following changes address every reported failure.

| Suites | Repair and evidence |
| --- | --- |
| `engine-rs` | Regenerated seven Fuse and XLG fixtures with the Node 24 oracle. Rust now counts custom gasket codes, normalizes blank vessel downtime groups and unknown report codes, and emits explicit nulls for absent report signing methods and Rules Apply counts. The golden equality assertions exercise these cases. |
| `analysis-i18n`, `help-i18n` | Updated ten localized lesson steps to follow the F9 / Calculate / F19 workflow and retain the locked `CPM` term. |
| `contract`, `pl4-io-server`, `surface`, `ws-planlab`, `safe`, `did-update` | Scoped the EoT writer guard to EoT storage and imports, checked the open cutoff ID in Team, scanned TS/TSX for surface IDs, repaired PlanLab evidence paths, and matched the storage-ready and draft-checkpoint hooks. |
| `security` | Included TypeScript in the security scan, fixed moved report paths, and routed Site Progress Sheet imports through the shared bounded ZIP reader. `ops-pack1` verified a real workbook export and reimport. |
| `jsx-literals`, `css-raw-ratchet` | Reconciled the JSX allowlist with merged code. Replaced raw font sizes with the shared typography scale, using the existing 11 px token for two former 11.5 px declarations. |
| `grid-undo-modal`, `plg-sandbox` | Sent the grid probe edit through the same input event path as its paste probe. Verified the mode dialog preserves the draft and Undo restores every row. Set an inline favicon on both sandbox fixture host pages to prevent incidental host requests from entering the sandbox request assertions. |
| `delay-events`, `claims-chat`, `ops-pack4` | Supplied the real history action with its required date, verified the renamed Compare source and DCMA citation, and asserted the canonical internal activity state `Active`. |
| `planner-workflows` | Fixed an additional fixture regression on the merged Track 18 base. The LLM test uses an executable stage and counts invocations for that stage. Separate assertions exercise approval, rework and rejection on the human-gated stage. |
| `ws-c09`, `p6mode`, `p6mode-m5`, `pl2-shell`, `pl2-schedule`, `xlg-hostview` | Updated the static and server-rendered checks for window paths migrated in Phase 28. |
| `benchmark`, `bridge` | Run the existing benchmark in the serial phase with the same budgets. The bridge test now always supplies a different token to the negative authorization check, even when the generated token starts with `x`. |

The submission uses Phase 28 (`4613e2ced`). A separate integration run on Phase 29 (`f23b1f885`) returned 799/820. For example, directly running the tests exposed retired `projects/role.js`, `projects/account.js`, `projects/store.js` and `util/csv.js` references. Several remaining call sites are in the reserved Spider and workspace areas. That run also captured the bridge fixture collision, which is repaired on the submission branch.

The next integration step is to coordinate the owner fixes for the Phase 29 callers and rerun the full gate against the merged tree. The compatibility issues seen in the Phase 29 run are recorded in the local diagnostic branch `codex/track20-phase29-diagnostics` and its test log `/tmp/solv-track20/fast-final.log`.

## Verification

| Gate | Result |
| --- | --- |
| Full fast gate at `84d215f60` | **820/820**, 114.1 seconds on Node 24.24.0 with eight workers. The 17 originally reported suites passed. |
| Rust and database coverage | Rust formatting, Clippy, golden equality, docs and the rule-priority WASM fixture passed. Browser WASM passed 867/867. Strict server parity compared 1,518 steps with zero gaps. PostgreSQL 16.16 passed 22 Node suites with 1,380 checks and the Rust parity suite. |
| Browser and benchmark | Aside passed the grid modal and the complete 22-check plugin sandbox. The serialized benchmark passed 102 checks with WASM verified. The bridge passed 95 checks. |
| Frontend build gates | Typecheck, TS ratchet with zero `@ts-ignore`, design tokens, rules, dead-code and production build passed. Vite emitted the existing mixed-import and chunk-size warnings. |

The main repair commits are `40499a51f` for the gate and goldens, `911eccd5e` for native XLG parity, `223906b98` for bounded workbook extraction and `80c63f066` for the grid probe. Optional private fixture corpora and platform-specific cases followed the suites' existing environment checks.

## Reproduce

```sh
nvm use
cargo build --release --manifest-path engine-rs/Cargo.toml -p solvarium-server -p solvarium-mcp -p solvarium-bridge
cd app
npm ci
node scripts/build-engine-wasm.mjs
npm run typecheck
npm run test:ts-ratchet
npm run test:design-tokens
npm run test:rules
npm run test:dead
npm run build
npm run test:fast -- -j 8
```

On macOS, configure Playwright's temporary executable registry to launch Aside for the existing browser suites. Supply a disposable `DATABASE_URL` to the two PostgreSQL entry points and set `PG_BIN_DIR` if needed. See [Track 18](rust-binaries-storage.md) for the runtime setup.
