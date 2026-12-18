# Desk Backend 401/404/501 Console Noise Fix (2026-12-18)

## Continue prompt

> Repo `yravg/Solvarium`, branch `main`. Read `docs/handoff/desk-api-noise.md` first. P3 item #9 from `docs/qa/half-baked-backlog-2026-12-18.md` is done and deployed to `https://solvarium.tail314bf8.ts.net/`. Next step: if any other signed-in endpoint logs console noise, follow the same opt-in probe pattern (`x-solv-optional-auth: 1` or `?optional=1`) in Rust (`engine-rs/crates/solvarium-server/`) and Node (`server/`) with parity cases in `app/scripts/server-rs/`. Checks: `cargo test --release -p solvarium-server`, `cargo clippy --release -p solvarium-server --all-targets -- -D warnings`, `node app/scripts/test-server-rs.mjs`, `npm run test:remote-store`, `npm run test:design-tokens`, `npm run test:rules`, `npm run typecheck`, `npm run build`.

## Status

| Item | State | Evidence |
|---|---|---|
| Optional auth probe (`x-solv-optional-auth: 1` on `GET /api/auth/me`) | done | `engine-rs/crates/solvarium-server/src/pipeline.rs`, `server/index.mjs`, `app/src/projects/account.js`; returns `200 {"signedIn":false,"user":null,"orgs":[]}` when signed out with header, keeps `401` without header |
| Optional record read (`?optional=1` on `GET /api/orgs/:org/records/:kind/:id`) | done | `engine-rs/crates/solvarium-server/src/routes/records.rs`, `server/records.mjs`, `app/src/projects/remoteStorage.js`; returns `200 {..., data: null, missing: true}` for missing own `session/u.<id>`, `setting/u.<id>`, or accessible `scenario/live.<cid>`, while keeping `404` for unknown org/kind/hidden projects and `403` for another user's private session/setting |
| `/healthz` `localCli` parity + `/api/agents/cli` guard | done | `engine-rs/crates/solvarium-server/src/main.rs` already advertises `localCli: false` and `homeDesk.js` skips `/api/agents/cli`; added `localCli: !!opts.cliApi` to `deploy/serve.mjs` `/healthz` while preserving `501 local_only` on hosted `/api/agents/cli*` |
| Rust, parity, and frontend tests | done | `cargo test --release -p solvarium-server` PASS, `cargo clippy --release -p solvarium-server --all-targets -- -D warnings` PASS, 12/12 parity cases in `01-auth.mjs` / `02-records.mjs` / `12-mcp-engine-spider-transport.mjs` PASS, `npm run test:remote-store` PASS |
| Live desk deploy & Playwright proof (`1440×900` & `390×844`) | done | Verified after deploy to `https://solvarium.tail314bf8.ts.net/` (see PR & live proof) |

## Open / Not checked

- Pre-existing unrelated parity diffs on `main` (`releases.json` stale vs JS sources and `09-ai-chat.mjs` `SCHEDMATE_AI_SECRET` default) were left untouched outside this task's scope.
