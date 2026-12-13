# Fast gate red on main: 15 suites fixed (2026-12-13)

## Continue prompt

```
Repo yravgSolvarium, branch yravg/fix-failing-test-suites (PR to main, not merged).
Read first: docs/handoff/fix-main-gate.md, then STATE.md.
Next step: the owner picks an option for the engine-rs RND golden on Node 26 (section "Open decision").
Checks that must pass (from app/, after npm ci and npm run build): npm run test:fast (702/703 on Node 26, 703/703 on Node 24),
node scripts/test-engine-rs.mjs on Node 24 (npx -y node@24 scripts/test-engine-rs.mjs), npm run test:design-tokens,
npm run typecheck, npm run test:rules, npm run bench:gate; in engine-rs/: cargo test --release --workspace,
cargo clippy --release --workspace --all-targets -- -D warnings.
```

## Status

| Suite | Cause | Kind | Fix | Commit |
|---|---|---|---|---|
| analysis-i18n | `/orchestration` written as raw JSX text in settings/aiPages.jsx | real (i18n rule) | `ORCH_CMD` constant; jsx-literals baseline drops the entry | 15b20d038 |
| engine-rs (finance, risk) | newer V8 (Node 24.24, 26) rounds `Math.exp` differently from fdlibm; Rust port follows fdlibm | real (JS lost bit parity) | `app/src/util/fdlibm.js` used by npvIrr dpow, riskCurves, risk/sample.js | 185d3d0e8 |
| engine-rs (cargo doc) | private intra-doc links in people.rs, pageagent.rs | real | plain code spans | 9f4c4cbc7 |
| engine-rs (airl RND) | RND key drawn per comparison of V8's sort; Node 26 changed the sort | environment (Node 26; CI pins 24) | none: owner decision below | open |
| ws-c11-server | 828c69aab added POST /api/admin/people and PUT .../password, not in OpenAPI ROUTES | real | ROUTES rows + regenerated Rust openapi.json | 9f4c4cbc7 |
| bridge-rs | Node bridge 1.7.0 (dcb263e75); Rust const still 1.6.0. Tools run in the Node worker, so behaviour already matches | real (stale const) | `BRIDGE_VERSION = "1.7.0"` | 9f4c4cbc7 |
| (cargo test) pipeline.rs | /api/auth/config carries `mail` since 828c69aab | stale test | expected bodies | 9f4c4cbc7 |
| p6-dates | Change column shown only with a change baseline (84c631444), export rows still got its cell | real bug (CSV/XLSX one cell too many) | cell only when the column is on; test covers both | 81d7e5940 |
| surface | header-lang-toggle, rb-overflow(-pop) removed on purpose (3b1e3b240, 4b6c7be9c) | stale map | moved to `removed` with reasons | 4bb45d0fd |
| shell-map | committed shell.json older than the modules | stale generated file | `node tools/shell-map.mjs` | 4bb45d0fd |
| pl3-tia | intent table moved to agent/analysisIntents.js (bb849b82c) | stale test | reads the new file | 4bb45d0fd |
| ws-c07 | PRODID brand SchedMate -> Solvarium (8b50dab9a) | stale test | new PRODID | 4bb45d0fd |
| pl2-reports | Accept passes a rationale (4a7550d03) | stale test | new call strings | 4bb45d0fd |
| key-storage | card rev also carries p.email (541b1d75d) | stale test | regex: keyStore inside rev | 4bb45d0fd |
| plg-schema | engine.solve uses a new `engineApi.*` backing (#34) | stale test | knows engineApi | 4bb45d0fd |
| ws-w2 | FeedbackButton / HeaderNav / HeaderNew add their own ws.* strings | stale test | counts the modules a shell file imports and adds | 4bb45d0fd |
| run-tests | test:licences (generator, rewrites THIRD-PARTY-NOTICES.md) and test:ui-props (Bombadil e2e) are not runner suites | stale test | listed with bench / probe | 4bb45d0fd |
| built-app-smoke | no `dist/` | environment | `npm run build` first | none |
| (bench:gate) | `nproc` missing on macOS | real (script) | `os.availableParallelism()` | 4bb45d0fd |

Worktree note: a fresh worktree has no `app/node_modules`; run `npm ci` in `app/` first, or ~500 suites fail on missing packages.

## Open decision (owner): engine-rs RND golden on Node 26

`makeOrder('RND')` sorts with a comparator that draws a random key on each comparison, so the order depends on V8's sort internals. Node 26 changed them; golden `airl.json` (and the Rust port, which replays V8's comparison sequence) match Node 24. Options:
1. **Recommended: pin Node 24 for development** (add `.nvmrc` 24 and `engines`); no engine change, CI already pins 24. Cost: laptops on Node 26 must switch.
2. Draw one key per activity before sorting (sort-independent), then regenerate goldens and port to Rust. Changes RND schedules and touches `engine.js` (trusted math) and the Rust airl port.
3. Leave it; treat engine-rs as Node 24 only (today's state).

## Known, not fixed here

- ws-c01 has an 80 ms timing assertion that can fail under the parallel runner (passes 3/3 alone).
- A test:fast run rewrites `docs/snapshots/skills-map.{html,json}` (some suite writes it); revert before committing.
- licence-list lists the gitignored `app/public/ocr/LICENSE` when it exists after a build.
- test:server-rs: "not ported: 2 of 221 routes" (informational, not from this change).
- Overlap with yravg/adopt-shared-people-access: this PR touches hostedApi.js (People routes in ROUTES), people.rs line 13 (doc link only) and the ws-w2 test for FeedbackButton strings. That branch changes mail.mjs / mail.rs only; no file in common.

## Not checked

- No browser walk: the Gantt export fix is proven by the model test only; the `/orchestration` change is a text-identical render.
- The CI `test` workflow has not run on GitHub since 2026-11-03, so PR checks may not report.
