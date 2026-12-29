# Track 12 · Review links, draft recovery and collaboration

## Continue prompt

> In yravg/Solvarium, check out `yravg/parity-persistence-recovery-gaps` and read this handoff, then `docs/handoff/parity-accounts-collab.md`. Start with the result of the PR checks and confirm the branch still merges with main. Use Node 24 and the exact commands below to reproduce failures. Use Aside.app for the built-app checks. Preserve the frozen files and claim ownership from Track 12.

| Status | Revision | Symptom, repair and verification |
| --- | --- | --- |
| Done | `be3446487` | F65 links returned 404 after restarting the server. Both servers now store the page, expiry, comments and revocation state in the account database through migration 051. The guest page and its thread survived three real restarts at each viewport. Revocation still returned 404 after restart. The Rust route test reopened SQLite and verified the seven-day expiry boundary. |
| Done | `be3446487` | Browser reload lost edits that had yet to flush. The working schedule and pending Data inputs now checkpoint on edit. The banner restores them in one Undo step or discards the stored draft. Aside recovered applied and unapplied duration edits while the test intercepted live writes. The server still reported the live draft missing. |
| Done | `be3446487` | F23 required a project API and could lose its window after creating a local project. The fallback uses the existing browser store, keeps the chosen first-version label and opens F23 after the new project layout loads. Aside verified creation and reload at both widths. The projects unit suite also supplied a host without a project API. |
| Done | `be3446487` | The welcome dialog competed for focus on first-run Settings. Settings now owns focus while open. Aside changed the locale on a fresh account at both widths. |
| Done | `be3446487` | F74 could mount before the account project and its workspace layout settled. Linked windows now open after their project layout is applied. Collaboration refreshes presence when its stream opens, including the first connection. Aside verified presence, mention, reply, remote-save warning and Inbox at both widths. |
| Open | — | PR CI and merge. An extra `test:ws-c08` run failed on the existing F46 Baseline Slot tooltip check. F46 belongs outside Track 12. |

## Run the checks

```sh
(cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release)
(cd engine-rs && cargo build --release -p solvarium-server)
(cd app && npm ci && npm run typecheck && npm run test:ts-ratchet && npm run test:design-tokens && npm run test:rules && npm run test:dead && npm run build)
(cd app && npm run test:server-rs && node scripts/test-client-link.mjs && node scripts/test-nfr-journal.mjs && node scripts/test-projects.mjs)
node app/scripts/test-parity-persistence-recovery-ui.mjs
```

The local run passed 410 Rust tests with 2 ignored benchmarks, 1,518 parity comparisons across 233 routes, 16 Node client-link checks and 26 journal checks. The built app passed all five journeys at 1440×900 and 390×844. Both runs reported zero console errors, page errors, horizontal document overflow and overlap among the measured controls. Vite retained its existing mixed-import and chunk-size warnings. The Rust toolchain warned that it could not load LLVM for debug-symbol stripping.

The persistent guest service is `server/clientLink.mjs` and Rust’s `routes/clientlink.rs`. The What-If presentation service in `server/reviewLinks.mjs` already uses its own database tables. Links issued by the previous in-memory guest service need to be recreated after upgrading. Expired snapshots and comments are cleared on a later successful link creation. Hosted draft keys include the organization, user and version. Legacy unscoped keys remain available to browser-local projects.

The browser test uses temporary SQLite databases, synthetic accounts and Aside.app. It covers a browser reload after proving the checkpoint exists. Physical devices, PostgreSQL lifecycle behavior and a deployment were outside this run.
