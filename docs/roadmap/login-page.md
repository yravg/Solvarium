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

## Open questions

- Should sign-up be open on the hosted site, or invite-only? (owner)
- Mail provider for email links on the VPS (`MAIL_PROVIDER`); without it the link option must hide. (owner)
