# Login page at the root (roadmap)

Goal: opening `http://localhost:33033/` or `https://solvarium.yraveragehub.io/` directly shows a designed Solvarium
login page (product accounts: email + password, email link, sign-up) instead of the browser's Basic-auth popup.
Owner decisions (2026-10-27): replace the Caddy popup with the app's own accounts; localhost logs in for real
(PostgreSQL in Docker Desktop, or the VPS PostgreSQL when online).

## Gap (as found 2026-10-27)

- Live: Caddy `basic_auth` (deploy/caddy/Caddyfile.on) answers 401 before anything; the browser popup cannot be styled.
- The accounts API (`server/index.mjs`, `/api/auth/*`, `/api/orgs/*`) is not in the deployed stack: the container runs
  `deploy/serve.mjs` only (static app + model setup). DEPLOY.md section 8 says the API is started by hand.
- Localhost: Vite dev has no `/api/auth`, so `readAccount` answers `none` and the app shows no sign-in at all.
- The sign-in UI is only a header dialog (`views/AccountMenu.jsx`).

## Steps

1. Login page in the app (`/login`, `landing/LoginPage.jsx`): sign in with password, email link, sign-up, finish
   an email link. `main.jsx` sends a signed-out visitor of `/` to `/login` (keeps `?signin=` / `?signup`). Without an
   API (`state: none`: single-file build, offline, static host) the app opens as before.
   Acceptance: with the API up and no session, `/` lands on `/login`; signing in lands back on `/`.
2. Local API: Vite proxies the server's `/api/*` prefixes to `SOLV_API_URL` (default `http://127.0.0.1:33034`);
   `npm run api` starts `server/index.mjs` with `app/api.local.env` (gitignored, holds `DATABASE_URL`);
   `start.bat` starts it beside the dev server. Database: SQLite without `DATABASE_URL`; Docker Desktop PostgreSQL
   (`npm run db:up`) or the VPS PostgreSQL through an SSH tunnel.
   Acceptance: `start.bat`, sign up, sign out, sign in again on localhost.
3. Deploy: an `api` service in `deploy/docker-compose.yml` (server/index.mjs, DATABASE_URL from the postgres add-on),
   Caddy routes the server prefixes to it and gates every other path with `forward_auth` to `/api/auth/me`
   (401 -> redirect to `/login`); `/login`, `/assets/*`, `/api/auth/*`, `/healthz` stay open. `AUTH_MODE=accounts`
   becomes the new default; `on` (basic auth) stays as fallback. Model setup writes (`SCHEDMATE_FRONT_AUTH`) must
   then trust the gate, not the popup. Acceptance: `test:deploy` green; live `/` shows the login page; no route
   other than the open list answers without a session.
4. Live switch on the VPS (owner only): set POSTGRES_PASSWORD, `AUTH_MODE=accounts`, create the first account, deploy.
5. Per-account project access (owner decision 2026-10-27). Each account opens only the demo project and the projects it
   uploaded or works on; another account opens a project only after the project's owner or an admin grants it.
   Today records are scoped per organisation (`server/records.mjs`): every member of an organisation sees every project
   in it. Needs a project-level grant (owner of a project file, grants per user, admin override), enforced in
   `records.mjs` list/get/put and in the Projects screen. Acceptance: two accounts in one organisation, A uploads a
   project, B does not see it in the list and gets 404 on it; after A grants B, B opens it; the demo project opens for both.
6. Code by e-mail, no password (owner request 2026-10-31, the pattern of his Oyenza app): `/login` asks an email and sends
   a 6-digit code; the code screen names the address, says it works once for 15 minutes, offers "Send a new code" and
   "Use a different email"; "Sign in with a password" and "Start a free trial" stay as links under it. Server:
   `login_codes` (one row per e-mail, hashed, 15 min, 5 wrong tries burn it, one use), `POST /api/auth/code`, per-e-mail
   and per-address limits; the same mail also carries the old sign-in link. Acceptance: the code from the inbox lands in
   the app; a wrong, expired, reused or 5-times-failed code is refused in text; a stranger's address gets no mail and the
   same answer. Delivering the mail still needs a real `MAIL_PROVIDER` (owner: Resend key).

## Open questions

- Sign-up: decided 2026-10-27, internal for now. `SCHEDMATE_SIGNUP=invite` (the `AUTH_MODE=accounts` default): new accounts
  only for an invited e-mail or an instance admin (`SCHEDMATE_ADMIN_EMAILS`). `SCHEDMATE_SIGNUP=open` turns public sign-up on later.
- Step 5: decided 2026-10-27. Grants per user only; a grantee cannot re-share (only the project owner or an instance admin grants);
  projects with no owner yet (written before step 5) are open to the organisation's owners and admins; a grant follows the member's
  organisation role (an editor writes, a viewer reads).
- Mail provider for the sign-in code and link on the VPS (`MAIL_PROVIDER`, Resend recommended); until it is set both land in
  the API container log. (owner)
