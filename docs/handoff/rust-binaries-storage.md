# Track 18 · Rust binaries and Storage

## Continue prompt

> In yravg/Solvarium, check out `yravg/parity-rust-binaries-storage`. Read this handoff and `docs/qa/rust-binaries-storage-2026-12-29.md`. Reconcile the remaining fast-gate failures with main and the owning tracks. Keep `AGENTS.md`, `app/package.json`, the CPM correctness matrix, Spider Gantt and sibling-owned areas untouched. Use Node 24, compiled Rust and WASM, and Aside.app for browser checks. Require the focused Storage and binary checks, strict server parity and an exact `test:fast` count before marking the track green.

| Status | Revision | Evidence |
| --- | --- | --- |
| Done | `33d2f65b9`, `9ef7ac943`, `8eab0cc33` | F46 baseline slot tooltip in English and Indonesian. Aside checks its control attributes, changes the slot, saves the version and verifies the selection on reload at both widths. |
| Done | `9da5ab0ec`, `27f23192c` | OpenAPI advertises the client-link revocation route already implemented by both servers. SQLite and PostgreSQL route catalog tests passed. |
| Done | `b80eaaa60`, `a5a9bedcc`, `a50a39dc4`, `633b0b226` | Recovered baseline parity by passing scheduled snapshots to WASM. Updated stale paths and TypeScript source assertions without dropping coverage. |
| Done | `d4e094210` | The DSV workbook suite finishes by assigning the exit code and allowing Node to shut down naturally. Four concurrent copies passed after a forced-exit hang. |
| Done | `3f06f847d` | Upstream Spider fix clears both TypeScript diagnostics in frozen `GanttSplitOverlay.tsx`. |
| Open | `d4e094210` | Final fast run passed 803/820. The QA report lists the 17 open failures. Reconcile current JS and Rust golden outputs before changing committed expectations. Private fixture cases require the authorized source files. |

## Reproduce

Use Node 24. Commands run from the repository root.

```sh
(cd app && npm ci)
(cd engine-rs && cargo build --release -p solvarium-server -p solvarium-mcp -p solvarium-bridge)
node app/scripts/build-engine-wasm.mjs
(cd app && npm run build)
(cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release)
(cd app && node scripts/run-tests.mjs ws-c08 storage-dlg storage-targets key-storage help-e4-storage nfr-journal projects project-folders clausarium-strip)
node app/scripts/test-parity-persistence-recovery-ui.mjs
(cd app && SERVER_RS_STRICT=1 node scripts/run-tests.mjs server-rs rsf-w3-static desktop-mcp desktop-update bridge-rs)
```

For the direct browser smoke, run the compiled front server with an isolated data directory. Run the second command in another terminal.

```sh
HOST=127.0.0.1 PORT=35419 SCHEDMATE_FRONT_AUTH=standalone \
  SCHEDMATE_DATA_DIR="$(mktemp -d)" SCHEDMATE_DOCS_DIR="$PWD/site/docs-dist" \
  SCHEDMATE_SITE_DIR="$PWD/site/public" engine-rs/target/release/solvarium-server --dist app/dist
BASE_URL=http://127.0.0.1:35419 node app/scripts/test-rust-binaries-smoke.ts
```

The existing Playwright suites may launch the executable found in Playwright's browser registry. For the Mac verification, executable wrappers in a temporary `PLAYWRIGHT_BROWSERS_PATH` pointed the Chromium and headless-shell entries to `~/Applications/Aside.app/Contents/MacOS/Aside`. The focused TypeScript smoke selects Aside directly. For the two PostgreSQL gates, supply a disposable PostgreSQL URL with a synthetic password and use `PG_BIN_DIR` when the installed `pg_dump` and `pg_restore` are outside PATH.
