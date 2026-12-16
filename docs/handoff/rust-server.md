# Handoff: the Node API in Rust (RS-SVC, live state)

## Continue prompt

```
Repo: SchedMate_AIRLSchedulingEngine (Solvarium). Branch: main (all slices 0 through 14 + RS-SVC.8 Wave 1 landed; 228 of 228 API routes ported, 0 unported).
Read first: CLAUDE.md, server/CLAUDE.md, docs/roadmap/rust-server.md, docs/handoff/full-rust-runtime.md, this file, .claude/skills/rust-dev/SKILL.md,
engine-rs/crates/solvarium-server/src/pipeline.rs, src/handlers.rs, src/routes.rs, src/db.rs, src/bridge.rs,
app/scripts/test-server-rs.mjs, app/scripts/test-server-rs-pg.mjs, app/scripts/test-bridge-rs.mjs.
Next step:
1) Before VPS cut-over, re-run `DATABASE_URL=postgres://... node --no-warnings scripts/test-server-rs-pg.mjs` against the VPS PostgreSQL version (gate green on postgres:16-alpine).
2) Proceed to Wave 2 (`RSF-W2` in `docs/roadmap/full-rust-runtime.md`) and Wave 3 (`RSF-W3`: static `app/dist` + CSP + Tauri sidecar cut-over).
3) Owner approval before switching VPS deploy (`npm run api:rs`) or the Tauri sidecar binary.
```

Plain-tool note: every step above is shell / cargo / node; nothing needs a Claude-only tool. The work was coordinated as an
Orca run (run_941209dfd51e); the run is a convenience, the repo holds every fact.

## Status

All slices 0 through 14 plus `RS-SVC.8` (Wave 1 `RSF-W1`) are implemented (**228 of 228** API routes ported, **0** unported; `SERVER_RS_STRICT=1` 1,507/1,507 PASS, `test-bridge-rs` 21/21 PASS; live PostgreSQL gate green on `postgres:16-alpine`, 2026-12-03).

| Slice | State | Commit | Evidence |
|---|---|---|---|
| 0 foundation (RS-SVC.2): pipeline, db layer, shared migrations, GET /health, GET /api/auth/config, parity gate, api:rs | done, on main | 1152f31f, 94a8f1d9 | test:server-rs 55 PASS / 0 FAIL / 5 GAP (3 runs); cargo test 30 passed; clippy and doc clean |
| 1 auth, sessions, orgs, members, invites, signoff (RS-SVC.3): 22 routes on a port of auth.mjs, passwordRule, mail (console / unset), audit systemAdd, usage.track, demoUsers | done, on main | 7a28b528, 10ed62a7 | test:server-rs 190 of 190 compared equal, 0 GAP, 0 FAIL, also with SERVER_RS_STRICT=1; not ported 180 of 204; cross check both ways 4 PASS; cargo test 37 passed |
| 1b outbound HTTPS (RS-SVC.3b): outbound.rs (tokio + rustls/ring, Mozilla roots, hyper http1; fetch with redirects and 10 s / 300 s / 300 s timeouts, pinnedFetch without), publicUrlGuard / isPrivateAddress, Google token exchange, resend and postmark mail | done, on main | 406cab95 | gate 17 outbound PASS against app/scripts/server-rs/outbound.json (Node's real code and Rust against the same fake); TLS to a local private CA; 190 of 190 compared; cargo test 47 |
| 3 account + usage + audit (RS-SVC.4): export ZIP, delete member, usage report, ops usage JSON / CSV, audit list / add | done, on main | 0e23f3f9 | test:server-rs 277 of 277 compared, 0 FAIL, also strict; crossRead 4 PASS; not ported 173 of 204 |
| 5 operator + releases + licence + ops (RS-SVC.5): operator read, support GET / PUT, licence status / check (ed25519-dalek), release feed, GET /api/ops/security, GET /ops (usage page through ops::html_reply) | done, on main | c2f9d59b | test:server-rs 403 of 403 compared, 0 FAIL, also strict; not ported 165 of 204; cargo test 62; Node suites server, operator, releases (26), licence (32), usage, audit, account green |
| 2 records + project access + folders (RS-SVC.6): 13 routes; Fail::Refused keeps 402 / 409 refusals out of usage_daily (a parity bug the combined gate found) | done, on main | 40d5e9a0 | test:server-rs 544 steps, 599 PASS, 0 FAIL, also strict; 10 records cross reads; not ported 152 of 204; cargo test 66 |
| JSON fold (RS-SVC.7): ojson.rs, jsval.rs and routes/jsvalue.rs folded into src/jsvalue.rs | done, on main | 0d61e620 | gate unchanged (544 steps, 599 PASS, 0 FAIL); cargo test 67 |
| 4 plans + billing (12 routes) and the Node guard fix for IPv4-compatible / -mapped IPv6 (::7f00:1) | done, on main | 37ea61e9, 001bdbdd | gate 686 steps, 0 FAIL, 1 GAP (Xendit chat credit-pack callback, closes with slice 9); not ported 140; cargo test 76; dev pay sandbox (SOLV_PAY_SANDBOX) off in Rust; test:security VIEWER_SCRIPT_HASH fails as on main |
| 6 sso + inbound + connector setup + triggers + public API (/api/v1, API tokens) + webhooks.around (23 of 26) | done, on main | 481d5399 | gate 845 steps, 0 FAIL, only GAP the slice 4 callback; not ported 117 of 204; cargo test 84; connector runs / run now / tick stay 501 (need the sandbox and extension policy) |
| 7 collab + community + challenge (36 of 38; community sync routes stay 501, see Open decisions) | done, on main | 782073c1f | gate 999 steps, 0 FAIL, only GAP the slice 4 callback; not ported 81 of 204; cargo test 88 passed, clippy/doc/fmt clean; SSE stream + 25 s ping + live record/audit/change/comment/presence events verified; `gen-server-rs-data.mjs --check` in gate; crossRead jar-label collision fixed in `03-account.mjs` and `05-operator.mjs` |
| 8 share + clientLink + extensions + publicStore + tenantHost (38 routes) | done, on main | 0b5f68ce4 | gate 1,117 steps, 1,116 compared, 0 FAIL, only GAP the slice 4 callback; not ported 43 of 204; cargo test 96 passed, clippy/doc/fmt clean; Node suites `test:server-tenants`, `test:server-ext`, `test:client-link`, `test:plg-public-store`, `test:plg-store-public`, `test:server-isolation` all green |
| 9 ai + chat + chat ledger + recreate, and the pay sandbox (16 routes) | done, on main | 5bf16f30c | `SERVER_RS_STRICT=1` gate 1,189 steps, 1,189 compared, 0 GAP, 0 FAIL (closed slice 4 Xendit credit-pack GAP); not ported 27 of 204; cargo test 99 passed, clippy/doc/fmt clean; Node suites `test:server-ai`, `test:server-chat` (147/147), `test:server-isolation` green |
| 10 pdf (1 route) | done, on main | ecb99e39d | `SERVER_RS_STRICT=1` gate 1,194 steps, 1,194 compared, 0 GAP, 0 FAIL; not ported 26 of 204; cargo test 100 passed, clippy/doc/fmt clean; `test:ci-suites` + `test:server-isolation` green |
| 11 scripts, tokens, openapi, sandbox + 3 connector run routes (9 routes) | done, on main | 7030959ad | `SERVER_RS_STRICT=1` gate 1,245 steps, 1,245 compared, 0 GAP, 0 FAIL; not ported 17 of 204; `gen-server-rs-data.mjs --check` PASS (`openapi.json` synced); cargo test 101 passed, clippy/doc/fmt clean; `test:plg-connectors` (55/55) green |
| 12 cli local-only + transport + engine + spider + mcp (15 routes) | done, on main | b451df552 | `SERVER_RS_STRICT=1` gate 1,307 steps, 1,307 compared, 0 GAP, 0 FAIL; not ported 2 of 204 (owner-decision community sync routes only); cargo test 103 passed, clippy/doc/fmt clean; `test-spider-server` & `test-mcp` (83/83) green |
| 13 PostgreSQL backend (`db.rs`, `.pg.sql` twins, advisory lock, `test-server-rs-pg.mjs`) | done; live PG gate green after the startup fix | ef17e2a86, see below | cargo test 105 passed (unit tests for `to_pg`, `database_target`, `is_unique`, `.pg.sql` twin selection); clippy/doc/fmt clean; `SERVER_RS_STRICT=1` SQLite gate 1,307/1,307 PASS; `test-server-rs-pg.mjs` skips cleanly without `DATABASE_URL` (not run against a live PostgreSQL instance because Docker/Postgres was not running locally) |
| 14 bridge/ (`src/bridge.rs`, `solvarium-bridge`, `test-bridge-rs.mjs`) | done, on main | next | `test-bridge-rs.mjs` 21/21 PASS (HTTP security/auth/rate-limit/body-cap/quota/metrics/tenant-isolation, `keys.json` Node<->Rust interop, stdio MCP framing); `test-bridge.mjs` 85/85 PASS; `SERVER_RS_STRICT=1 test:server-rs` 1,307/1,307 PASS; cargo test 107 passed, clippy/doc/fmt clean |
| 15 Wave 1 `RS-SVC.8` (`POST /api/community/sync`, `POST /api/community/release-notes/sync`, `data/releases.json`) | done (`feat/rsf-w1-server-228-routes`) | PR pending | `SERVER_RS_STRICT=1 test:server-rs` 1,507/1,507 PASS, 0 GAP, 0 FAIL, not ported: 0 of 228 routes; `gen-server-rs-data.mjs --check` PASS (4/4 files); `test-bridge-rs.mjs` 21/21 PASS; `cargo test --release -p solvarium-server` 145 passed (127 unit + 18 integration), clippy `-D warnings` and fmt clean |

## Live PostgreSQL run (2026-12-03)

- First live run (docker `postgres:16-alpine`, 127.0.0.1 only) failed: the Rust server panicked at startup with
  "Cannot start a runtime from within a runtime". `Db::open` (blocking `postgres::Client::connect`) ran straight inside async
  `serve`; every query already went through `spawn_blocking`. Fix: `main.rs` opens the database in `tokio::task::block_in_place`.
- After the fix: `test-server-rs-pg.mjs` 9/9 PASS (78 tables and 39 schema_migrations identical, signup, record PUT,
  subdomain, 23505 -> 409 parity); `SERVER_RS_STRICT=1 test-server-rs.mjs` 1307/1307, 0 GAP, 0 FAIL; cargo test, clippy
  `-D warnings`, fmt clean. Re-run it: `docker run -d --rm --name solv-pg-gate -e POSTGRES_USER=schedmate -e POSTGRES_PASSWORD=<pw>
  -e POSTGRES_DB=schedmate -p 127.0.0.1:55432:5432 postgres:16-alpine`, then the command in the continue prompt.

## Open decisions (owner)

- Community sync routes (POST /api/community/sync, POST /api/community/release-notes/sync) read RELEASES from
  app/src/workspace/logic/whatsNew.js. Options: keep them on Node; a generated, git-ignored JSON exported from whatsNew.js at
  build time that both servers read; or move the data to JSON (the What's-new commit hook stages whatsNew.js today).
  Recommendation from the lead: the generated JSON, no change to the What's-new workflow.
- Cut-over: the desktop app's Tauri sidecar is already called solvarium-server and runs the Node server
  (engine-rs/crates/solvarium-desktop/sidecar); swapping it for this binary is the owner's call, after the VPS cut-over.

## Known differences added by slices 1b to 7 (by design, each tested)

- outbound: Rust judges the hex IPv4-compatible loopback (::7f00:1) private; Node judged it public. A Node fix is in slice 4.
  Pinned requests send header names in lower case.
- account export ZIP: deflate bytes differ from fflate; the gate compares entries. Audit stream events and webhook deliveries
  wait for slices 6 and 7 (answers unchanged).
- Dates: Date.parse legacy forms and times without an offset are read as UTC. JSON: a lone surrogate in a stored record reads
  as U+FFFD; nesting above 512 is refused (request bodies stop at 128). Ed25519 edge encodings follow ed25519-dalek.

Gate output of slice 1 (about 15 s): `00-pipeline.mjs` 40 steps and `01-auth.mjs` 115 steps (every route of the slice: success
and each refusal reachable under open sign-up: 400 / 401 / 403 / 404 / 409 / 429 and the 500 of a `null` body), 4 mail texts equal
(codes and tokens masked), the audit trail (6 rows) and usage_daily equal, then after the run: the Rust binary opens Node's file and
accepts the session and the password Node made, and the reverse (`cross` export of the scenario); a second pair with
`SCHEDMATE_SIGNUP=invite` and an admin address (9 steps: the invite-only refusals, no mail to an address that may not join,
`x-solv-admin: 1`); demo users with `SOLV_DEMO_USERS=1` seeded the same, refused the same under NODE_ENV=production and a
non-local APP_URL. New gate features: `{mail:code|signin|reset|invite:<address>}`, `{uid:<address>}`, `{org:<name>}`,
`{session:<label>}` fills (each server its own secrets and ids), `{ name, mail }` and `{ name, query }` steps.

Gate output of slice 0 (`node scripts/test-server-rs.mjs` from app/, about 2 s after the release build):
47 of 47 compared steps equal (`00-pipeline.mjs`: 40 steps, 52 requests each side), 5 GAP (the five `POST /api/auth/link`
before the per-e-mail 429; Node answers them, Rust has no handler yet), route table 204 / 204 rows equal, `not ported: 202 of 204
routes`, 127 schema objects equal, 39 of 39 migration names recorded on both, 0 re-applied Node -> Rust and Rust -> Node,
`node server/db/migrate.mjs` on the Rust file says `applied: nothing (up to date)`. `SERVER_RS_STRICT=1` fails on the 5 GAPs, as meant.

## Decisions slice 2 must know

- Handlers live in `src/handlers.rs` (`answer(app, port, ctx, m)`, `m` = the pattern's capture groups as in JS). A handler returns
  `Reply { status, body: Some(json) | None, headers }`; `None` is a bodyless reply with the security headers only (the 302).
  `AuthError::Http(status, sentence)` and `Fail::Http` map to `{ error }`; DB / random failures to 500.
- Body access: `handlers::field(body, "x")` is JS `body.x` (500 TypeError on a `null` body, `None` = undefined on anything not an
  object). `js::string_opt` / `js::string_or_empty` are `String(v)` / `String(v || '')`.
- Org ids: bind exactly what Node binds. `auth::num(id)` is `Number(id)` (NaN binds NULL); some Node queries bind the raw path
  string (members list, invite insert): keep `text(id)` there.
- `Db::call` runs statements on the connection without a transaction (Node's `db.get` / `db.run`), `Db::tx` is `db.tx` and is
  generic over the error type, so a refusal inside it rolls back. `Row::json` writes a row like `JSON.stringify` of node:sqlite.
- `usage.track` already runs after every signed-in success (pipeline.rs); slice 3 only adds the usage routes.
- `HttpError` with `extra` is still not needed (no ported route throws one); add `extra` to `Fail::Http` with the first.
- The plan-preview owner list of plans.mjs is kept in Rust as SHA-256 hashes only (`handlers::OWNER_PLAN_PREVIEW_SHA256`): if
  plans.mjs changes the list, recompute the hashes (`node -e` over `OWNER_PLAN_PREVIEW_EMAILS`).

## Decisions slice 1 had (kept for reference)

- Session lookup hook: `session::user_for(&Db, Option<&str>) -> Result<Option<User>, DbError>` is the one place to fill. The
  pipeline already calls `session_of` (Bearer first, then the `sm_session` cookie through a `decodeURIComponent` port that
  fails like JS: a malformed cookie answers 500 on every route, as Node does) and answers 401 `Sign in first.` when it gets `None`.
  `Ctx` carries `body`, `user`, `session`, `tenant` (the tenant host's org id, `req.tenant`) and `secure_cookie`
  (`res.secureCookie`, from `pipeline::secure_for`) to the handlers; `answer()` gets it.
- How scenarios log in: a step with `as: '<label>'` keeps a cookie jar per label and per server; the Set-Cookie of an answer
  updates it (empty value or `Max-Age=0` removes the cookie), the next step with the same label sends it. The gate runs with
  `SCHEDMATE_SIGNUP=open`, so a `POST /api/auth/signup` step with `as` gives each server its own session; Bearer tokens can go
  in `headers.authorization`. Set-Cookie is compared by attribute set (values masked).
- Mail: the gate sets `MAIL_PROVIDER=console`; Node prints each mail (`mail to <address>`, the sign-in code and link) to its
  stdout, which the gate keeps per server in `s.log`. A code / link step in slice 1 needs a way to read it from there (add a
  step field such as `fromMail`); Rust must print the same console format when it ports `server/mail.mjs`.
- Rate limits: the gate runs with `SCHEDMATE_TRUST_PROXY=1` and gives every request its own `X-Forwarded-For`, so the
  per-address limits (auth 10 a minute) never trip by accident; a step that means to test a limit sets the header itself.
  The per-e-mail limits (link 5, code 10, reset 5, login 10 per 15 min; signup 6 per hour) key on the e-mail: use a fresh
  address per scenario.
- Responses are built with `js::object` (key order as written, like a JS object literal). serde_json's `preserve_order` stays
  off on purpose: features unify across the workspace and would change `Map` order in the engine crates. f64 output must print
  like JS `String(n)` (`1` not `1.0`); slice 1 has integer ids only, but check every number a handler returns.
- `HttpError` with `extra` (`{ error, ...extra }`): `Fail::Http` has no `extra` yet; add it when the first ported route needs it
  (`js::object` already keeps the first position of a repeated key).
- The tenant host and the per-e-mail limit are fully ported (they need only the accounts table and the body), not stubs.

## Known differences and failures

- Google callback with Google configured, a matching state and a code: Node exchanges the code with Google; Rust has no outbound
  HTTPS client yet and goes back to `/login?gerr=token` (logged). The gate has no Google credentials, so it proves only the
  not-configured answers (start 501, callback 302 to `/login` / `?gerr=config`, the cleared state cookie). Google start with
  credentials builds the same consent URL and state cookie (not compared: needs credentials).
- `MAIL_PROVIDER=resend` / `postmark`: Node sends over HTTPS; Rust refuses to start with a sentence (outbound slice). Unset and
  `console` print exactly Node's lines; an unknown provider and missing keys fail with Node's sentences.
- The `ORG_WRITE` change event of member / invite writes is not published in Rust (no event streams until slice 7); it only
  reaches open SSE streams, so no answer differs.
- `server/signin-ticket.mjs` is not mounted by index.mjs (0 of the 204 routes), so its ticket format is not ported yet.

- JSON bodies Node accepts and serde_json refuses with 400 `Body must be JSON.`: a lone UTF-16 surrogate escape (`"\ud800"`),
  a number beyond f64 (`1e400`, Node reads Infinity), nesting deeper than 128. Node answers these through the route; no test
  client sends them. Documented in the `pipeline.rs` header.
- HTTP-level edge cases answered by the HTTP library before the pipeline (a request line Node's parser refuses, a method name
  outside Node's list) are not compared.
- The gzip branch over 1024 characters is proven by the Rust unit test `send_gzips_over_1024_utf16_units` only: no slice-0 route
  answers that much. The first large ported route (records list) should get a gzip step in its scenario.
- `cargo fmt --all --check` passes again since deeb9572 (rcpsp formatted on main). `test-run-tests.mjs` still fails on main with
  1 check (`test:ui-props` is not a runner suite), outside this work.
- Name clash: the desktop app's Tauri sidecar is already called `solvarium-server` and runs the Node server
  (`engine-rs/crates/solvarium-desktop/sidecar`: `server.mjs`, `build.mjs`; a Node single executable, RS-DESK.2, built to
  `crates/solvarium-desktop/binaries/solvarium-server-<triple>`). No file collision (the desktop crate is outside the workspace
  and builds into its own target dir). Cut-over later swaps that sidecar for this binary; the owner's call, not an agent's.

## Not checked

- Windows and Linux: built and run on macOS only. The dual-stack bind (`IPV6_V6ONLY` off) matters most on Windows, where it is
  on by default; CI (ubuntu) runs the gate.
- PostgreSQL: refused by design (slices 0 and 1); no `test:server-pg` parity yet. `lock_account` is called where Node calls
  `t.lockAccount` (a no-op on SQLite) so the PostgreSQL backend can fill it.
- The Docker / VPS deploy is unchanged and does not build this crate; `api:rs` was run locally only (health 200).
- The workspace-wide `cargo test --workspace` and the wasm build were not run;
  `cargo metadata --locked` passes, so `--locked` builds see a complete Cargo.lock.

## Files

- Crate: `engine-rs/crates/solvarium-server/` (`src/`: auth, config, crypto, db, guard, handlers, hardening, js, mail, migrate,
  pipeline, routes, session, tenant, main; `tests/`: pipeline, migrate). Workspace member appended after `crates/solvarium-rcpsp`.
- Gate: `app/scripts/test-server-rs.mjs`, scenarios `app/scripts/server-rs/*.mjs`. Scripts: `test:server-rs`, `api:rs`
  (`app/package.json`), FAST entry in `app/scripts/ci-suites.mjs`, step in `.github/workflows/test.yml`.
- Run it: `cd engine-rs && cargo build --release -p solvarium-server`, then `cd app && npm run api:rs` (port 33034, `api.local.db`,
  `api.local.env` if present) or `node --no-warnings scripts/test-server-rs.mjs`. `KEEP=1` keeps the gate's temp folder.
