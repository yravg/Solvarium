# Desk sign-in: owner could not sign in (2026-12-09)

## Continue prompt

> Repo SchedMate_AIRLSchedulingEngine, branch `main`. Read `docs/handoff/desk-signin.md` first. Next step: only if the owner asks for it, add a no-mail password reset (a `solvarium-server set-password <email>` command that reads the new password from stdin), with a Rust test and a parity-gate note. Checks: `cargo test --release`, `cargo clippy --release --all-targets -- -D warnings` in `engine-rs/`.

## Status

| Item | State | Evidence |
|---|---|---|
| Find what serves the desk | done | caddy `com.yravg.solvarium.web` (:33033) -> Rust `solvarium-server` `com.yravg.solvarium.api` (:33034, SQLite `~/.local/share/solvarium/data/api.db`) + `deploy/serve.mjs` `com.yravg.solvarium.app` (:33035) |
| Owner account exists | done | `users` row for the owner e-mail, org 1 role owner, password set, last sign-in 2026-12-06 |
| API login | done, works | `POST /api/auth/login` 200 locally and over Tailscale; e-mail match ignores case and outer spaces |
| Browser flow | done, works | Playwright on the live `/login`: e-mail + password + Enter lands on `/#tab=home`, `/api/auth/me` 200; the page posts `{email,password}` |
| Code bug | none found | no code changed |

## Cause

Data, not code. The desk password was set by the 2026-12-06 session and is kept only in a private file on the desk Mac:
`~/.config/solvarium/desk-admin-2026-12-06.txt` (0600, never in git). The desk has no mail sender (`/api/auth/config` gives `mail:false`),
so the login page offers no code and no e-mailed reset. Login is limited to 10 tries per e-mail per 15 min (in-memory; restarting
`com.yravg.solvarium.api` clears it), so a few wrong guesses lock the e-mail for up to 15 min.

## How the owner gets in (chosen)

On the desk Mac: `cat ~/.config/solvarium/desk-admin-2026-12-06.txt`, sign in at https://solvarium.tail314bf8.ts.net/login, then change the password in the app.
No agent sets or reads out a password.

## Open, with a recommendation

- No-mail reset path (see continue prompt). Recommended only if the owner wants it.
- `~/.local/share/solvarium/logs/api.log` stores e-mailed sign-in codes and links in plain text (mail goes to the log). Recommend: log only "mail to <address>" without the body, in Node and Rust.
- After sign-in the browser shows 3 console errors: the signed-out `/api/auth/me` 401, 501 on `/api/agents/cli`, 404 on `/api/orgs/1/records/session/u.<id>`.

## Not checked

The owner's own browser and which password they typed.
