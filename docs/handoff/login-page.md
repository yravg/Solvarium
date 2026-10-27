# Login page at the root (handoff)

Roadmap: [docs/roadmap/login-page.md](../roadmap/login-page.md). Updated 2026-10-27 (step 5).

| Step | State | Evidence |
|---|---|---|
| 1 Login page `/login`, signed-out `/` redirects there | done | `app/src/landing/LoginPage.jsx`, `login.css`, `main.jsx`; browser check on localhost: `/` -> `/login`, sign-up lands in app, wrong password shows the server error, right password lands in app, `/login` while signed in -> `/`, 375 px no side scroll |
| 2 Local API (`npm run api`, Vite proxy, start/stop.bat) | done (SQLite checked) | `app/vite.config.js` proxies the server `/api/*` prefixes to `SOLV_API_URL` (default `127.0.0.1:33034`); `app/api.local.env.example`; `npm run db:up` for Docker Desktop PostgreSQL. Docker Desktop is not installed on the owner's machine (2026-10-27), so the PostgreSQL route is not run yet |
| 3 Deploy: `api` service + Caddy `forward_auth` gate | done (not deployed; no Docker here, so image build and caddy validate are unrun) | `AUTH_MODE=accounts`: `deploy/docker-compose.accounts.yml` (api = Dockerfile target `api`), `deploy/caddy/Caddyfile.accounts`, `GET /api/auth/gate` (server/index.mjs, x-solv-admin from `SCHEDMATE_ADMIN_EMAILS`), serve.mjs model-setup writes need x-solv-admin=1, deploy.sh layers the file and warns on missing admins / mail; tests in test:server-auth, test:security, test:deploy |
| 3b Invite-only sign-up | done (not deployed) | `SCHEDMATE_SIGNUP=invite` default in docker-compose.accounts.yml; server/auth.mjs refuses sign-up and new link accounts unless invited or admin; test:server-auth |
| 4 Live switch on the VPS | open (owner) | - |
| 5 Per-account project access (grant by project owner / admin) | done (not deployed) | migration `033-project-access.sql` (`project_access`: owner / grantee per project and user); `server/records.mjs` cuts hidden projects out of the project index, answers 404 on their versions / scenarios, keeps hidden rows on an index write, records the writer as owner of a new row; `GET/PUT/DELETE /api/orgs/:org/projects/:id/access[/:user]`; Share dialog on a project card in organisation storage (`app/src/projects/ProjectAccess.jsx`); test:roles (two accounts, one org: 404 and not listed, grant opens, revoke hides, demo open for both, no re-share); browser check on localhost: grant and revoke from the Share dialog |

Design: Refero references, primary Paper (paper.design: parchment canvas, hairline borders, 4 px inputs, dark filled CTA),
borrowed Operate's plotted-data panel (as an ink-green Gantt on a 24 px grid), split layout as Runway login. Strings reuse
`auth.*` and `landing.*` (no new keys). The panel hides under 900 px.

Known limits
- Without the API (state `none`) the app opens without sign-in, as before. On the live site the browser popup stays until step 4 (switch `AUTH_MODE=accounts`).
- Under `AUTH_MODE=accounts` /view/* (published web viewer) and /mcp stay behind sign-in, same as under basic auth.
- Every gated request costs one `/api/auth/gate` call; it counts toward the API's 600/min per-address ceiling.
- The email-link button shows even where no mail provider is set (server answers an error then).
- `/` waits for one `/api/auth/me` call before the app renders.

Open questions: mail provider on the VPS (owner). Step 5 grant model decided 2026-10-27: per user, no re-share, ownerless projects open to org owners + admins, grant follows the org role.

Step 5 known limits
- MCP (`server/mcp.mjs`, `?version=`) and the v1 API (`server/publicApi.mjs`: `/schedules` lists only granted projects, `/schedules/:id` and its alerts 404) apply the same check through `projectAccess` (records.mjs); tests in test:mcp and test:pl3-io-server.
- Still outside the grant: organisation webhooks (`schedule.saved`, `alert.raised` carry the project code and alerts of any project; owner-configured), the audit-based v1 `/change-sets` and `/reports`, `server/operator.mjs` (operator read, audited), `server/scripts.mjs` (settings only).
- The collab stream (`publish`) tells every member of the organisation the kind and id of a saved record, also for hidden projects (ids only, no data).
- A grantee with the editor role can delete the owner's project from the index (the grant follows the org role).
- Grants and revokes are not written to the audit trail.
- "Demo" on the server = index rows of kind `demo` (or `catalog`); a tutorial clone of kind `my` is owned like any project.
- Localhost: the Vite proxy (`API_PREFIXES` in `app/vite.config.js`) does not forward `/api/invites`, so accepting an invite through the dev server answers 404 (call the API port directly). Sign-up decided: invite-only for now.
Known limit: the login page still shows "No account? Start trial"; under invite-only the server answers the invitation sentence.

Next step: step 4 (owner, on the VPS). In `/opt/schedmate/main/.env` set `AUTH_MODE=accounts`, `SCHEDMATE_ADMIN_EMAILS=<owner e-mail>`,
`APP_URL=https://solvarium.yraveragehub.io`, keep `POSTGRES_PASSWORD` (accounts go to the bundled PostgreSQL), optionally `MAIL_PROVIDER`
/ `MAIL_API_KEY` / `MAIL_FROM`; run `deploy.sh main`. First check on the VPS (or any Docker host): `docker compose ... build api`, then
`caddy validate --config deploy/caddy/Caddyfile.accounts` and `npm run test:deploy` with a Docker daemon. Then open `/` signed out: it must
redirect to `/login`; sign up, land in the app; model setup save works only for the admin e-mail. Rollback: `AUTH_MODE=on` + `deploy.sh main`.
