# Login page at the root (handoff)

Roadmap: [docs/roadmap/login-page.md](../roadmap/login-page.md). Updated 2026-10-27 (step 3).

| Step | State | Evidence |
|---|---|---|
| 1 Login page `/login`, signed-out `/` redirects there | done | `app/src/landing/LoginPage.jsx`, `login.css`, `main.jsx`; browser check on localhost: `/` -> `/login`, sign-up lands in app, wrong password shows the server error, right password lands in app, `/login` while signed in -> `/`, 375 px no side scroll |
| 2 Local API (`npm run api`, Vite proxy, start/stop.bat) | done (SQLite checked) | `app/vite.config.js` proxies the server `/api/*` prefixes to `SOLV_API_URL` (default `127.0.0.1:33034`); `app/api.local.env.example`; `npm run db:up` for Docker Desktop PostgreSQL. Docker Desktop is not installed on the owner's machine (2026-10-27), so the PostgreSQL route is not run yet |
| 3 Deploy: `api` service + Caddy `forward_auth` gate | done (not deployed; no Docker here, so image build and caddy validate are unrun) | `AUTH_MODE=accounts`: `deploy/docker-compose.accounts.yml` (api = Dockerfile target `api`), `deploy/caddy/Caddyfile.accounts`, `GET /api/auth/gate` (server/index.mjs, x-solv-admin from `SCHEDMATE_ADMIN_EMAILS`), serve.mjs model-setup writes need x-solv-admin=1, deploy.sh layers the file and warns on missing admins / mail; tests in test:server-auth, test:security, test:deploy |
| 3b Invite-only sign-up | done (not deployed) | `SCHEDMATE_SIGNUP=invite` default in docker-compose.accounts.yml; server/auth.mjs refuses sign-up and new link accounts unless invited or admin; test:server-auth |
| 4 Live switch on the VPS | open (owner) | - |
| 5 Per-account project access (grant by project owner / admin) | open | roadmap step 5; records are per organisation today |

Design: Refero references, primary Paper (paper.design: parchment canvas, hairline borders, 4 px inputs, dark filled CTA),
borrowed Operate's plotted-data panel (as an ink-green Gantt on a 24 px grid), split layout as Runway login. Strings reuse
`auth.*` and `landing.*` (no new keys). The panel hides under 900 px.

Known limits
- Without the API (state `none`) the app opens without sign-in, as before. On the live site the browser popup stays until step 4 (switch `AUTH_MODE=accounts`).
- Under `AUTH_MODE=accounts` /view/* (published web viewer) and /mcp stay behind sign-in, same as under basic auth.
- Every gated request costs one `/api/auth/gate` call; it counts toward the API's 600/min per-address ceiling.
- The email-link button shows even where no mail provider is set (server answers an error then).
- `/` waits for one `/api/auth/me` call before the app renders.

Open questions: mail provider on the VPS; step 5 grant model (per user only? re-share?) (both owner). Sign-up decided: invite-only for now.
Known limit: the login page still shows "No account? Start trial"; under invite-only the server answers the invitation sentence.

Next step: step 4 (owner, on the VPS). In `/opt/schedmate/main/.env` set `AUTH_MODE=accounts`, `SCHEDMATE_ADMIN_EMAILS=<owner e-mail>`,
`APP_URL=https://solvarium.yraveragehub.io`, keep `POSTGRES_PASSWORD` (accounts go to the bundled PostgreSQL), optionally `MAIL_PROVIDER`
/ `MAIL_API_KEY` / `MAIL_FROM`; run `deploy.sh main`. First check on the VPS (or any Docker host): `docker compose ... build api`, then
`caddy validate --config deploy/caddy/Caddyfile.accounts` and `npm run test:deploy` with a Docker daemon. Then open `/` signed out: it must
redirect to `/login`; sign up, land in the app; model setup save works only for the admin e-mail. Rollback: `AUTH_MODE=on` + `deploy.sh main`.
