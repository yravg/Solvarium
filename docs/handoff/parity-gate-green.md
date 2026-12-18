# Rust-vs-Node Parity Gate Green (2026-12-18)

## Continue prompt

> Repo `yravg/Solvarium`, branch `main`. Read `docs/handoff/parity-gate-green.md` first. The Rust-vs-Node parity gate (`npm run test:server-rs`, strict by default) is 100% green (`1518/1518` steps, `0` GAP, `0` failed, `0` of `228` routes unported), and `npm run test:server-rs-data` is wired into `FAST` (`app/scripts/ci-suites.mjs`), `.github/workflows/test.yml`, and `app/scripts/test-whatsnew.mjs`. Next step: whenever `whatsNew.js`, `hostedApi.js`, `community.mjs`, or `challenge.js` changes, run `node app/scripts/gen-server-rs-data.mjs` before committing. Checks: `cargo test --release`, `cargo clippy --release --all-targets -- -D warnings`, `cd app && npm run test:server-rs-data && npm run test:server-rs && npm run test:server-ai && npm run test:whatsnew && npm run test:ci-suites && npm run test:rules && npm run typecheck && npm run test:design-tokens && npm run test:engine && npm run build`.

## Status

| Item | State | Evidence |
|---|---|---|
| Regenerate stale `engine-rs/crates/solvarium-server/data/releases.json` | done | `node app/scripts/gen-server-rs-data.mjs` synced 96 releases (was 93) from `app/src/workspace/logic/whatsNew.js`; cleared 4/8 parity diffs (`gen-server-rs-data`, release notes sync count, channel posts, member notifications) |
| Node/Rust parity for keyless non-secret AI setup (`plain:`) | done | `server/ai.mjs` now matches `engine-rs/crates/solvarium-server/src/routes/ai.rs`: stores non-secret setup with `plain:` prefix when `SCHEDMATE_AI_SECRET` is unset, while refusing API keys with `503`; updated `app/scripts/server-rs/09-ai-chat.mjs` and `app/scripts/test-server-ai.mjs` to assert both `503` (with `apiKey`) and `200` + cross-DB read (without `apiKey`) |
| Deterministic harness env & strict default | done | `app/scripts/test-server-rs.mjs` strips `SCHEDMATE_AI_SECRET` from inherited env and defaults `STRICT` to true (`SERVER_RS_STRICT !== '0'`) |
| Wire data-sync regression gate into `npm test` / CI / `test:whatsnew` | done | Added `test:server-rs-data` to `app/package.json`, `FAST` (`app/scripts/ci-suites.mjs`), `.github/workflows/test.yml`, and `app/scripts/test-whatsnew.mjs` |
| Full verification gates | done | `cargo test --release` PASS, `cargo clippy --release --all-targets -- -D warnings` PASS, `npm run test:server-rs` PASS (`1518/1518`, `0` GAP, `0` failed, `0/228` unported), `test:server-rs-data`, `test:server-ai`, `test:whatsnew`, `test:ci-suites`, `test:rules`, `typecheck`, `test:design-tokens`, `test:engine`, `build` PASS |
| PR, merge, live desk deploy & verification | in_progress | Deploying to `https://solvarium.tail314bf8.ts.net/` and verifying live endpoints + Playwright (`1440×900` & `390×844`) |

## Open / Not checked

- None.
