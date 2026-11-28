# Handoff: the Node API in Rust (RS-SVC, live state)

## Continue prompt

```
Repo: SchedMate_AIRLSchedulingEngine (Solvarium). Branch: yravg/rust-server (slice 0 = 1152f31f, slice 1 = 7a28b528; merge
to main first, or branch from main once merged).
Read first: CLAUDE.md, server/CLAUDE.md, docs/roadmap/rust-server.md, this file, .claude/skills/rust-dev/SKILL.md,
engine-rs/crates/solvarium-server/src/pipeline.rs, src/handlers.rs, src/auth.rs, src/routes.rs, app/scripts/test-server-rs.mjs,
app/scripts/server-rs/01-auth.mjs.
Next step: slice 2 (card: the next free RS-SVC.<n>, RS-SVC.4 unless taken): records + folders (server/records.mjs,
server/folders.mjs), the 13 routes listed for slice 2 in the roadmap. Give each a Port in routes.rs and an arm in
handlers::answer, add app/scripts/server-rs/02-records.mjs (success, every refusal, another organisation's 404, one gzip step
over 1024 characters), and port the records publish hook (collab change event) only as far as a route needs it.
Checks that must pass: from engine-rs/: cargo fmt -p solvarium-server --check, cargo clippy -p solvarium-server
--all-targets -- -D warnings, cargo test -p solvarium-server, RUSTDOCFLAGS="-D warnings" cargo doc -p solvarium-server --no-deps;
from app/: node scripts/test-server-rs.mjs (0 FAIL, no GAP on the slice's routes, "not ported" down by 13 to 167 of 204),
node scripts/test-ci-suites.mjs, node scripts/test-server.mjs.
```

Plain-tool note: every step above is shell / cargo / node; nothing needs a Claude-only tool.

## Status

| Slice | State | Commit | Evidence |
|---|---|---|---|
| 0 foundation (RS-SVC.2): pipeline, db layer, shared migrations, GET /health, GET /api/auth/config, parity gate, api:rs | done, on branch yravg/rust-server, not pushed | 1152f31f | test:server-rs 55 PASS / 0 FAIL / 5 GAP (3 runs); cargo test 30 passed; clippy and doc clean |
| 1 auth, sessions, orgs, members, invites, signoff (RS-SVC.3): 22 routes on a port of auth.mjs, passwordRule, mail (console / unset), audit systemAdd, usage.track, demoUsers | done, on branch yravg/rust-server, not pushed | 7a28b528 | test:server-rs 190 of 190 compared equal, 0 GAP, 0 FAIL, also with SERVER_RS_STRICT=1; not ported 180 of 204; cross check both ways 4 PASS; cargo test 37 passed; clippy, fmt, doc clean; test-ci-suites and test-server passed |
| 2 to 14 | open | | docs/roadmap/rust-server.md |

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
