# Handoff: the Node API in Rust (RS-SVC, live state)

## Continue prompt

```
Repo: SchedMate_AIRLSchedulingEngine (Solvarium). Branch: yravg/rust-server (slice 0 is commit 1152f31f; merge it to main
first, or branch from main once it is merged).
Read first: CLAUDE.md, server/CLAUDE.md, docs/roadmap/rust-server.md, this file, .claude/skills/rust-dev/SKILL.md,
.claude/skills/rust-test-compile/SKILL.md, engine-rs/crates/solvarium-server/src/pipeline.rs and src/routes.rs,
app/scripts/test-server-rs.mjs, app/scripts/server-rs/00-pipeline.mjs.
Next step: slice 1 (card: the next free RS-SVC.<n>, RS-SVC.3 unless taken): auth, sessions, orgs, members, invites, signoff,
the 22 routes listed under "Slice 1" below. Replace the session::user_for stub with the sessions lookup of server/auth.mjs,
give each route a Port in routes.rs, add app/scripts/server-rs/01-auth.mjs covering every route (success and every refusal).
Checks that must pass: from engine-rs/: cargo fmt -p solvarium-server --check, cargo clippy -p solvarium-server
--all-targets -- -D warnings, cargo test -p solvarium-server; from app/: node scripts/test-server-rs.mjs (0 FAIL, no GAP on the
slice's routes, "not ported" down by 22 to 180 of 204), node scripts/test-ci-suites.mjs, node scripts/test-server.mjs.
```

Plain-tool note: every step above is shell / cargo / node; nothing needs a Claude-only tool.

## Status

| Slice | State | Commit | Evidence |
|---|---|---|---|
| 0 foundation (RS-SVC.2): pipeline, db layer, shared migrations, GET /health, GET /api/auth/config, parity gate, api:rs | done, on branch yravg/rust-server, not pushed | 1152f31f | test:server-rs 55 PASS / 0 FAIL / 5 GAP (3 runs); cargo test 30 passed; clippy and doc clean |
| 1 auth, sessions, orgs, members, invites, signoff | open | | |
| 2 to 14 | open | | docs/roadmap/rust-server.md |

Gate output of slice 0 (`node scripts/test-server-rs.mjs` from app/, about 2 s after the release build):
47 of 47 compared steps equal (`00-pipeline.mjs`: 40 steps, 52 requests each side), 5 GAP (the five `POST /api/auth/link`
before the per-e-mail 429; Node answers them, Rust has no handler yet), route table 204 / 204 rows equal, `not ported: 202 of 204
routes`, 127 schema objects equal, 39 of 39 migration names recorded on both, 0 re-applied Node -> Rust and Rust -> Node,
`node server/db/migrate.mjs` on the Rust file says `applied: nothing (up to date)`. `SERVER_RS_STRICT=1` fails on the 5 GAPs, as meant.

## Decisions slice 1 must know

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

- JSON bodies Node accepts and serde_json refuses with 400 `Body must be JSON.`: a lone UTF-16 surrogate escape (`"\ud800"`),
  a number beyond f64 (`1e400`, Node reads Infinity), nesting deeper than 128. Node answers these through the route; no test
  client sends them. Documented in the `pipeline.rs` header.
- HTTP-level edge cases answered by the HTTP library before the pipeline (a request line Node's parser refuses, a method name
  outside Node's list) are not compared.
- The gzip branch over 1024 characters is proven by the Rust unit test `send_gzips_over_1024_utf16_units` only: no slice-0 route
  answers that much. The first large ported route (records list) should get a gzip step in its scenario.
- `cargo fmt --all --check` fails on main today on 38 diffs in `crates/solvarium-rcpsp` (not touched here), so the whole-workspace
  gate `test:engine-rs` fails at its fmt step until that crate is formatted. `test-run-tests.mjs` also fails on main:
  `test:ui-props` is not a runner suite. Both outside this slice.
- Name clash: the desktop app's Tauri sidecar is already called `solvarium-server` (a Node single executable of
  `deploy/serve.mjs`, RS-DESK.2, `crates/solvarium-desktop/binaries/solvarium-server-<triple>`). No file collision (the desktop
  crate is outside the workspace and builds into its own target dir), but two things share one name. Recommendation: keep the
  name for this crate and let the Rust API become that sidecar at cut-over; otherwise rename one (owner's call).

## Not checked

- Windows and Linux: built and run on macOS only. The dual-stack bind (`IPV6_V6ONLY` off) matters most on Windows, where it is
  on by default; CI (ubuntu) runs the gate.
- PostgreSQL: refused by design in slice 0; no `test:server-pg` parity yet.
- The Docker / VPS deploy is unchanged and does not build this crate; `api:rs` was run locally only (health 200).
- The workspace-wide `cargo test --workspace` and the wasm build were not run (see the rcpsp fmt failure above);
  `cargo metadata --locked` passes, so `--locked` builds see a complete Cargo.lock.

## Files

- Crate: `engine-rs/crates/solvarium-server/` (`src/`: config, db, guard, hardening, js, migrate, pipeline, routes, session, tenant,
  main; `tests/`: pipeline, migrate). Workspace member appended after `crates/solvarium-rcpsp`.
- Gate: `app/scripts/test-server-rs.mjs`, scenarios `app/scripts/server-rs/*.mjs`. Scripts: `test:server-rs`, `api:rs`
  (`app/package.json`), FAST entry in `app/scripts/ci-suites.mjs`, step in `.github/workflows/test.yml`.
- Run it: `cd engine-rs && cargo build --release -p solvarium-server`, then `cd app && npm run api:rs` (port 33034, `api.local.db`,
  `api.local.env` if present) or `node --no-warnings scripts/test-server-rs.mjs`. `KEEP=1` keeps the gate's temp folder.
