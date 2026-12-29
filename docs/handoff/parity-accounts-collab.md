# Track 10 · Accounts and collaboration

## Continue prompt

> In yravg/Solvarium on yravg/parity-accounts-collab read this file and docs/qa/accounts-collab-2026-12-29.md. Check coordination status before edits. Start with the open coverage in that report. Run the Node 24 and Rust checks below and use only Aside.app for live tests. Keep the existing Spider and other workers' claims untouched.

| Status | Revision | Evidence |
| --- | --- | --- |
| Done | 14ac81ad0 | Pending diff authorization, client-link expiry and revocation, bridge import. Rust tests and parity passed. |
| Part open | 6dc6cbb41 | Built app, Viewer controls, F74, F65, preference switching, deletion and regression tests. See the QA matrix for limits. |

Run from the repository root with Node 24 and Aside installed in ~/Applications.

```sh
(cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release && cargo build --release -p solvarium-server)
cd app
npm ci
npm run typecheck && npm run test:ts-ratchet && npm run test:design-tokens && npm run test:rules && npm run test:dead
npm run test:server-rs && npm run build
node scripts/test-parity-accounts-collab-ui.mjs
```

The test runs two Rust processes on ephemeral loopback ports. No existing account or production data is needed. The test does not install a browser. Do not log cookies, passwords or review tokens. Run the Node compatibility check with npm run test:client-link.

Next, keep the guest controls available across reload by adding a creator-only link list and deciding whether to persist snapshots. The current server store is process-local. Prefer persistent, tenant-scoped storage with scheduled expiry cleanup if the product needs availability across a restart. Verify two concurrently running servers before selecting that design.
