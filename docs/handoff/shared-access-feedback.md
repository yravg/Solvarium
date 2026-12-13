# Shared People & Access and Feedback inbox (EXT-009), 2026-12-13

## Continue prompt

> Repo yravg/yravgSolvarium (SchedMate_AIRLSchedulingEngine), branch `main`. Read `AGENTS.md`, then this file
> (`docs/handoff/shared-access-feedback.md`). The shared parts come from github.com/yravg/yravg-extensions pinned at
> `885266652a9901a04b71f3938ae684901c7d7268` (guide `docs/adopt-access-and-feedback.md` there). Next step: the open items
> below, in order (security scan before any public link; then per-member AI and log CSV as People & Access extra tabs).
> Checks that must pass, from `app/`: `node scripts/test-shared-access.mjs`, `node --no-warnings scripts/test-server-rs.mjs`
> (0 failed, 0 GAP), `node scripts/test-feedback-server.mjs`, `node scripts/test-design-tokens.mjs`, `npx vite build`; from
> `engine-rs/`: `cargo test --release`, `cargo clippy --release --all-targets -- -D warnings`. Browser proof: "Browser proof" below.

## Owner decisions (13-Dec-2026, option A)

- The accounts database stays the only sign-in; the owner's org-1 owner account and password are untouched.
- The Rust server answers the shared route shapes; owner -> admin, editor / approver -> top, viewer -> member.
- New passcode = a server-made, passcode-shaped password set on the account, shown once, never logged or answered again.
  The password rule skips only that server-made passcode (a client never sends a passcode in; typed ones still meet the rule).
- Projects = the organisation's projects; hidden parts are stored per member.
- Feedback rules and states from yravg-feedback-core; stored open / triaged / done / wontfix map to open / in_progress / fixed / wont_fix.
- F204 (Feedback inbox) and F205 (People & Access) are replaced by the shared panels through an adapter; same numbers, floating window, star, `r=` link.
- Left out: the opt-in admin passcode copy (credentials route). Not built, no hook for it.
- No fork of the shared code: changes it needs go to the Clausarium bot (list below).

## Status

| Item | State | Evidence |
|---|---|---|
| Pin `@yravg/extensions` (npm) and `yravg-access-core` + `yravg-feedback-core` (cargo git rev) | done | `app/package.json`, `engine-rs/crates/solvarium-server/Cargo.toml`; `engine-rs/.cargo/config.toml` fetches with the git CLI (private repo) |
| Server routes `GET/POST /api/admin/users`, `PATCH/DELETE /api/admin/users/:id`, `POST /api/admin/users/:id/reset`, `GET /api/admin/log`, `GET /api/admin/parts` (all `?org=`) | done | `server/sharedAccess.mjs` (Node reference) + `engine-rs/crates/solvarium-server/src/shared_access.rs`; parity `app/scripts/server-rs/16-shared-access.mjs` (42 steps) |
| Feedback: shared states through the API, note / commit / by on PATCH, old names still accepted, stored values unchanged | done | `server/feedback.mjs`, `src/feedback.rs`, migration `server/db/migrations/049-shared-access.sql` (adds columns + `member_hidden`, changes no row) |
| 99 shared cases on both sides | done | JS: `app/scripts/test-shared-access.mjs` (99/99); Rust: `engine-rs/crates/solvarium-server/tests/shared_cases.rs` (99/99, reads the npm copy of the same pin) |
| F205 / F204 windows mount the shared panels | done | `app/src/workspace/windows/F205Window.jsx`, `F204Window.jsx`, adapter `app/src/workspace/logic/sharedAccessAdapter.js`, tokens `windows/shared-access.css` |
| Browser proof (real API, 1440x900) | done | `app/scripts/test-shared-access-ui.mjs` (also `npm run test:people-access-ui`) |
| Security scan (critical / high) before any public link | open | not run in this work; the desk is Tailscale-only |

## Commits (main)

- `edfd222b8` fix(mail): console mailer no longer logs sign-in codes and links (earlier worker)
- `c549d4264` server routes + feedback states + pins + parity cases
- `075d6e397` F205 / F204 mount the shared panels; tests; What's new
- `d5e1c7bd4` adapter comments inline (comment-line ratchet)
- `78754a19c` test: `/api/auth/config` answers `mail` (stale since 828c69aab, not from this work)
- `849c6f2df` adapter failures through `bestEffort` (empty-catch ratchet)
- this docs commit

## Gates run (2026-12-13)

| Gate | Result |
|---|---|
| `cargo test --release` (engine-rs workspace) | 257 passed, 0 failed (after `78754a19c`) |
| `cargo clippy --release --all-targets -- -D warnings`, `cargo fmt --all --check` | clean |
| Parity `node --no-warnings scripts/test-server-rs.mjs` | 1494 steps, 0 failed, 0 GAP (16-shared-access.mjs 42 steps, 13-feedback.mjs +4) |
| 99 shared cases | JS 99/99 (`test-shared-access.mjs`), Rust 99/99 (`tests/shared_cases.rs`) |
| `test:design-tokens`, `test:rules` (26089 <= 26091), `typecheck`, `vite build` | pass (build warnings are the old evalset / chunk-size ones) |
| `test:fast` (704 suites) | 16 red on the branch run; the same 14 are red on untouched `origin/main` 078962000 (analysis-i18n, pl3-tia, engine-rs, ws-c11-server, bridge-rs, ws-c07, run-tests, pl2-reports, plg-schema, p6-dates, ws-w2, shell-map, key-storage, surface); `safe` was mine and is fixed (`849c6f2df`); `ws-c01` passed on rerun (flaky) |
| Security scan | semgrep p/default + p/secrets on the changed files: 0 critical / high (2 WARNING regex-builder hits on constant input, pre-existing lines); gitleaks on the branch commits: no leaks; `test-security.mjs` pass; passcode answers `cache-control: no-store`; cross-site POST refused (400) |
| Browser proof `test-shared-access-ui.mjs` (real Rust API, 1440x900) | 27 ok, 0 failed, 0 page errors, 0 unexpected console errors, no overflow (1440 <= 1442), list and Right pane do not overlap |

## How the pieces fit

- Browser: `solvariumAdapter({ me, org })` builds the shared adapter. `orgFetch` adds `?org=` to every `/api/admin` and `/api/feedback`
  call. `idMapped` maps the id the shared panel makes for a new person (a slug) to the server's account id, so Save / New passcode /
  Remove right after Add reach the right person. `offlineCredentials` answers Copy selected / Copy all with names and e-mails only
  (no route, no passcode). `feedbackApiFor` turns the stored rows into the shared inbox's items + counts and Markdown;
  `localFeedbackApi` does the same for the notes saved on this device when there is no server. Session: owner -> `admin`
  (edit buttons), anything else -> `top` / `member` (one line, no buttons; the panel makes no admin call).
- Server: who = the organisation owner or a server admin (403 `{error, detail}` for anyone else, 404 for non-members).
  The passcode is `yravg_access_core::crypto::new_passcode` over ring HMAC + OS random (`ServerCrypto`, shared `self_check` before use),
  hashed with the account scrypt, sessions of that person deleted; the log row says `server passcode`, never the value.
- Member projects are project grants (`project_access` grantee rows); `*` grants every project of the organisation's index.
  Top / admin show `*` and saving them leaves grants alone (in Solvarium an editor still opens only the projects they own or were granted).
- `tools/feedback.sh` gets `claim <id> "<agent>"` and `fixed <id> <commit> "<note>"` (the shared agent prompt names them).

## Browser proof (how to rerun)

```sh
cd engine-rs && cargo build --release -p solvarium-server && cd ..
D=$(mktemp -d); env -u DATABASE_URL -u NODE_ENV -u MAIL_PROVIDER PORT=34134 SCHEDMATE_SIGNUP=open APP_URL=http://localhost:34133 \
  ./engine-rs/target/release/solvarium-server "$D/proof.db" &
cd app && npx vite build && SOLV_API_URL=http://127.0.0.1:34134 npx vite preview --port 34133 --strictPort &
curl -s -X POST -H 'content-type: application/json' -H 'origin: http://localhost:34133' http://localhost:34133/api/auth/signup \
  -d '{"email":"owner@proof.test","password":"<a test password>","orgName":"Proof Org","name":"Owner"}'
sqlite3 "$D/proof.db" "INSERT INTO records (account_id, kind, id, data, updated_by, updated_at) SELECT 1, 'project', 'index', \
  '{\"projects\":[{\"id\":\"p-1\",\"name\":\"Plant A\"},{\"id\":\"p-2\",\"name\":\"Plant B\"}]}', id, '2026-12-13T00:00:00.000Z' FROM users"
UI_URL=http://localhost:34133 OWNER_PASSWORD='<a test password>' node scripts/test-shared-access-ui.mjs
```

Port 33033 is the live desk's caddy on this Mac, so the proof uses 34133 / 34134. Screenshots go to `$SHOTS` (default the OS temp folder).

## Open, with a recommendation

| Gap | Recommendation |
|---|---|
| Security scan before any public link (Tailscale Funnel or tunnel) | Run the repo's scan (`/security-review` or `test:security-ops` with Docker); fix every critical / high first. |
| Per-member AI providers and the access-log CSV export had UI in the old F205; the shared panel has neither (`ai: null`) | Add them as People & Access `extraTabs` in the adapter (the routes `PUT /api/admin/people/:id/ai` and `/api/admin/access-log/export` still work). |
| Hidden parts are stored, not yet applied (nothing hides) | Read `member_hidden` in the session payload and hide the parts in the shell; then gate the server routes of each part. |
| A server admin who is not the organisation's owner sees "only the admin" in F205 (the session is built from the org role) | Add `admin: true` to `/api/auth/me` for server admins and map it to `admin` in `sessionFor`. |
| CI: both repos are private, so `npm ci` / cargo in GitHub Actions cannot fetch the pin without a token | Owner: add a read token or deploy key for yravg-extensions to Solvarium's Actions; locally and on the desk it works (npm falls back to https, cargo uses the git CLI). |
| Log lines written in the same millisecond have no fixed order (random ids) | Fine for the panel; the parity step filters to one event per request. |

## Changes needed in yravg-extensions (for the Clausarium bot; not forked here)

1. `js/ui/people-access.js` `save()`: after Add, use the answer's `d.id` (the server's id) for `setPass`, `setSel` and the form,
   not the id the panel made. Apps whose ids are not slugs (Solvarium: account UUIDs) otherwise 404 on Save right after Add.
   Solvarium works around it in its adapter (`idMapped`).
2. `js/feedback/rules.js` `agentPrompt`: the `curl <apiBase>/api/feedback/<id>/md` line should come from the template (or be
   left out when the app has no `/md` route). Solvarium has no `/md` route; its CLI line (`bash tools/feedback.sh show`) is right.
3. `js/ui/people-access.js`: Copy selected / Copy all always call `credentials`; an app without the credentials route has to stub it
   (Solvarium: `offlineCredentials`). Suggest: hide the two buttons when `adapter.adminApi.credentials` is absent.

## Known failures (not from this work)

- `test:surface`: `header-lang-toggle rb-overflow rb-overflow-pop` are mapped but no longer in `src` (main, header commit `69b51b4a1`).
- `test:run-tests`: `test:licences`, `test:ui-props` are single-file scripts that are not runner suites (main).
- Console errors after any sign-in that this work did not add: `/api/agents/cli` (503/501 without the local CLI service) and
  `/api/orgs/<n>/records/session/u.<id>` (404 for a fresh account) — see `docs/handoff/desk-signin.md`.

## Not checked

PostgreSQL (migration 049 ran on SQLite only); 390 px width; Windows; a sign-in by a listed person from outside the desk's network.

Owner view only (behind Claude sign-in): none. Everything above is in the repo.
