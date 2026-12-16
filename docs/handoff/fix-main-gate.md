# Fast gate red on main: 15 suites fixed (2026-12-13)

## Continue prompt

```
Repo yravgSolvarium, branch yravg/fix-failing-test-suites (PR to main, not merged).
Read first: docs/handoff/fix-main-gate.md, then STATE.md.
Next step: owner review and merge of PR #39 (do not merge as an agent).
Use Node 24: nvm use (reads .nvmrc), then in app/: npm ci and npm run build.
Checks that must pass (from app/): npm run test:fast (707/707 on Node 24 at main bfa14159f), node scripts/test-engine-rs.mjs, npm run test:design-tokens,
npm run typecheck, npm run test:rules, npm run bench:gate; in engine-rs/: cargo test --release --workspace,
cargo clippy --release --workspace --all-targets -- -D warnings.
```

## Status

| Suite | Cause | Kind | Fix | Commit |
|---|---|---|---|---|
| analysis-i18n | `/orchestration` written as raw JSX text in settings/aiPages.jsx | real (i18n rule) | `ORCH_CMD` constant; jsx-literals baseline drops the entry | d059c07dd |
| engine-rs (finance, risk) | newer V8 (Node 24.24, 26) rounds `Math.exp` differently from fdlibm; Rust port follows fdlibm | real (JS lost bit parity) | `app/src/util/fdlibm.js` used by npvIrr dpow, riskCurves, risk/sample.js | 464335ce9 |
| engine-rs (cargo doc) | private intra-doc links in people.rs, pageagent.rs | real | plain code spans | 4a900d761 |
| engine-rs (airl RND) | RND key drawn per comparison of V8's sort; Node 26 changed the sort | environment (Node 26; CI pins 24) | owner decision: pin Node 24 (`.nvmrc`, app `engines` >=22 <25); golden check SKIPs on another Node, `gen-engine-golden.mjs` refuses; golden unchanged | be56027e4 |
| ws-c11-server | 828c69aab added POST /api/admin/people and PUT .../password, not in OpenAPI ROUTES | real | ROUTES rows + regenerated Rust openapi.json | 4a900d761 |
| bridge-rs | Node bridge 1.7.0 (dcb263e75); Rust const still 1.6.0. Tools run in the Node worker, so behaviour already matches | real (stale const) | `BRIDGE_VERSION = "1.7.0"` | 4a900d761 |
| (cargo test) pipeline.rs | /api/auth/config carries `mail` since 828c69aab | stale test | expected bodies | 4a900d761 |
| p6-dates | Change column shown only with a change baseline (84c631444), export rows still got its cell | real bug (CSV/XLSX one cell too many) | cell only when the column is on; test covers both | 148b5ad35 |
| surface | header-lang-toggle, rb-overflow(-pop) removed on purpose (3b1e3b240, 4b6c7be9c) | stale map | moved to `removed` with reasons | 3375fe6af |
| shell-map | committed shell.json older than the modules | stale generated file | `node tools/shell-map.mjs` | 3375fe6af |
| pl3-tia | intent table moved to agent/analysisIntents.js (bb849b82c) | stale test | reads the new file | 3375fe6af |
| ws-c07 | PRODID brand SchedMate -> Solvarium (8b50dab9a) | stale test | new PRODID | 3375fe6af |
| pl2-reports | Accept passes a rationale (4a7550d03) | stale test | new call strings | 3375fe6af |
| key-storage | card rev also carries p.email (541b1d75d) | stale test | regex: keyStore inside rev | 3375fe6af |
| plg-schema | engine.solve uses a new `engineApi.*` backing (#34) | stale test | knows engineApi | 3375fe6af |
| ws-w2 | FeedbackButton / HeaderNav / HeaderNew add their own ws.* strings | stale test | counts the modules a shell file imports and adds | 3375fe6af |
| run-tests | test:licences (generator, rewrites THIRD-PARTY-NOTICES.md) and test:ui-props (Bombadil e2e) are not runner suites | stale test | listed with bench / probe | 3375fe6af |
| built-app-smoke | no `dist/` | environment | `npm run build` first | none |
| ws-c11-server (after rebase) | EXT-009 (849c6f2df..7fbf67e04) added 7 /api/admin/users, log, parts routes, not in OpenAPI ROUTES | real | ROUTES rows + regenerated Rust openapi.json | 3540ffafa |
| engine-rs cargo doc (after rebase) | private intra-doc link in shared_access.rs | real | plain code span | 3540ffafa |
| simple-mode-e (after #38) | board E browser walk (needs APP_URL) named without -ui, so the runner put it in the fast groups | runner config | run-tests OVERRIDE -> ui-browser (ci-suites already lists it as UI) | ad051f7a2 |
| ws-w2 (after #38) | header store gained simple / simpleSample (e8cd61382) | stale test | expected defaults | ad051f7a2 |
| shell-map (after #38) | committed shell.json older than the Simple mode modules | stale generated file | `node tools/shell-map.mjs` | ad051f7a2 |
| (bench:gate) | `nproc` missing on macOS | real (script) | `os.availableParallelism()` | 3375fe6af |

Worktree note: a fresh worktree has no `app/node_modules`; run `npm ci` in `app/` first, or ~500 suites fail on missing packages.

## Decision (owner, 2026-12-13): pin Node 24

`makeOrder('RND')` sorts with a comparator that draws a random key per comparison, so its order follows V8's sort internals; Node 26 changed them and golden `airl.json` (and the Rust port) match Node 24. The owner chose to pin Node 24 as CI does: `.nvmrc` (24), `app/package.json` `engines` `>=22 <25` (22 stays for the CI determinism matrix), `test-engine-rs.mjs` skips the golden check on another Node with the reason, and `gen-engine-golden.mjs` refuses to run so goldens are never regenerated on the wrong Node. The golden files and `engine.js` are unchanged.

## Known, not fixed here

- ws-c01 has an 80 ms timing assertion that can fail under the parallel runner (passes 3/3 alone).
- A test:fast run rewrites `docs/snapshots/skills-map.{html,json}` (some suite writes it); revert before committing.
- licence-list lists the gitignored `app/public/ocr/LICENSE` when it exists after a build.
- test:server-rs: "not ported: 2 of 221 routes" (informational, not from this change).
- Overlap with yravg/adopt-shared-people-access: this PR touches hostedApi.js (People routes in ROUTES), people.rs line 13 (doc link only) and the ws-w2 test for FeedbackButton strings. That branch changes mail.mjs / mail.rs only; no file in common.

## Not checked

- No browser walk: the Gantt export fix is proven by the model test only; the `/orchestration` change is a text-identical render.
- The CI `test` workflow has not run on GitHub since 2026-11-03, so PR checks may not report (PR #39 shows no checks).
