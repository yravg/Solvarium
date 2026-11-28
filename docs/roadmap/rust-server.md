# Roadmap: the Node API in Rust (RS-SVC)

Owner rule (server/CLAUDE.md, 2026-11-28): new server and data logic goes in Rust under `engine-rs/`. The Node modules in `server/`
stay the reference backend; a route moves to Rust only with a parity gate that proves the same answers. Live state and the
continue prompt: `docs/handoff/rust-server.md`.

## How a slice works

- Crate `engine-rs/crates/solvarium-server` (lib + bin `solvarium-server`). Same command line and env as `node server/index.mjs`.
- `src/routes.rs` holds every Node route (method, JS pattern, signed in) in Node's order with a `Port` per ported route. A route
  Node has and Rust does not answers 501 `Not ported to Rust yet.` after the whole pipeline ran, so the parity gate shows the gap.
- Gate: `node scripts/test-server-rs.mjs` from `app/` (`npm run test:server-rs`). It starts Node and Rust side by side on SQLite,
  sends each step of `app/scripts/server-rs/*.mjs` to both, compares status, headers, Set-Cookie attributes and body, checks the
  route table against Node's `handler.routes`, prints `not ported: N of M routes`, and proves the shared database both ways.
  A Rust 501 is a GAP line, not a failure; `SERVER_RS_STRICT=1` turns GAPs into failures (the cut-over bar).
- A slice = its routes get a `Port` and a handler, a scenario file `app/scripts/server-rs/<NN>-<group>.mjs` covers every route of
  the group (success, each refusal sentence, the 401 / 403 / 404 of another organisation), Rust unit tests for the pure helpers,
  one CHANGELOG line (next `RS-SVC.<n>`).
- Acceptance of every slice: its scenario file green with no GAP on its own routes, the earlier scenario files still green, and
  the `not ported` count drops by exactly the routes of the slice (the counts below, measured on 2026-11-28 by matching each
  route handler to its source file). A Node route added later lands in `routes.rs` in the same commit (the gate fails otherwise).
- A fix to a route not yet ported lands in Node (server/CLAUDE.md). A fix to a ported route lands in both until cut-over.

## Slices

| # | Card | Group (Node modules) | Routes | Not ported after | Notes |
|---|---|---|---|---|---|
| 0 | RS-SVC.2 | foundation: pipeline of index.mjs, db layer, shared migrations, GET /health, GET /api/auth/config | 2 | 202 of 204 | done (see handoff) |
| 1 | RS-SVC.3 | auth, sessions, orgs, members, invites, signoff (index.mjs, auth.mjs, passwordRule, mail, audit systemAdd, usage track, demoUsers) | 22 | 180 | done (see handoff); `signin-ticket.mjs` is not mounted by index.mjs (none of the 204 routes): its ticket format is ported when a route mounts it |
| 1b | RS-SVC.3b | outbound HTTPS (outbound.rs), Google token exchange, resend / postmark mail | 0 | 180 | done (see handoff) |
| 2 | RS-SVC.6 | records + folders (records.mjs, folders.mjs) | 13 | 167 | the records publish hook (collab change event) and the ENG-004 trigger; done (see handoff) |
| 3 | RS-SVC.4 | account + usage + audit (account.mjs, usage.mjs, audit.mjs) | 8 | 159 | `usage.track` after every route; audit append-only; done (see handoff) |
| 4 | | plans + billing (plans.mjs, billing/) | 12 | 147 | webhook signatures over the raw body |
| 5 | RS-SVC.5 | operator + releases + licence + ops (operator.mjs, releases.mjs, licence.mjs, GET /api/ops/security) | 7 | 140 | HTML operations page reply, `posture`; done (see handoff) |
| 6 | | sso + inbound + connectors + triggers + webhooks (sso.mjs, inbound.mjs, connectors.mjs, triggers.mjs, publicApi.mjs) | 26 | 114 | `webhooks.around` wraps every route from here on |
| 7 | | collab + community + challenge (collab.mjs, community.mjs, challenge.mjs) | 38 | 76 | server-sent event streams |
| 8 | | share + clientLink + extensions + publicStore + tenantHost (GET /api/tenant, PUT subdomain) | 38 | 38 | the tenant guard is already in the pipeline |
| 9 | | ai + chat + recreate (ai.mjs, chat/, linkSnap.mjs, /api/ai/*, /api/recreate/link) | 16 | 22 | outbound fetch guard (`publicUrlGuard`, pinned fetch), streamed replies |
| 10 | | pdf (pdf.mjs) | 1 | 21 | headless Chromium; 501 when none, as Node |
| 11 | | scripts + sandbox (scripts.mjs, sandbox*.mjs) | 6 | 15 | the sandbox stays a separate process |
| 12 | | mcp + engine + spiderDispatch + spiderManager + transport + cli local routes | 15 | 0 | engine calls go to the Rust engine crates |
| 13 | | PostgreSQL backend (db/postgres.mjs, the `.pg.sql` twins, advisory lock) | 0 | 0 | second `Backend` in `db.rs`; gate `test:server-pg` parity (both servers on one PostgreSQL schema each) |
| 14 | | bridge/ (server/bridge) | 0 | 0 | last |

The route counts add up to the 202 routes not ported after slice 0.

## Cut-over

`npm run api:rs` replaces `npm run api` in the VPS deploy only when every route is ported (`not ported: 0 of M`),
`SERVER_RS_STRICT=1 npm run test:server-rs` is green, and `test:server-pg` parity on PostgreSQL is green. The owner approves the
deploy; nothing is switched by an agent. Until then the VPS runs the Node API. After cut-over the Node modules stay one release as
the fallback, then the Node routes are deleted module by module with the owner's OK.

Naming: the desktop app's Tauri sidecar is also called `solvarium-server` today (a Node single executable of `deploy/serve.mjs`,
RS-DESK.2). Different files (the desktop crate is outside the workspace), same name; at cut-over the sidecar can become this binary,
or one of the two gets a new name (owner's call, see the handoff).
