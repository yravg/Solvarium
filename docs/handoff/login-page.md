# Login page at the root (handoff)

Roadmap: [docs/roadmap/login-page.md](../roadmap/login-page.md). Updated 2026-10-27.

| Step | State | Evidence |
|---|---|---|
| 1 Login page `/login`, signed-out `/` redirects there | done | `app/src/landing/LoginPage.jsx`, `login.css`, `main.jsx`; browser check on localhost: `/` -> `/login`, sign-up lands in app, wrong password shows the server error, right password lands in app, `/login` while signed in -> `/`, 375 px no side scroll |
| 2 Local API (`npm run api`, Vite proxy, start/stop.bat) | done (SQLite checked) | `app/vite.config.js` proxies the server `/api/*` prefixes to `SOLV_API_URL` (default `127.0.0.1:33034`); `app/api.local.env.example`; `npm run db:up` for Docker Desktop PostgreSQL. Docker Desktop is not installed on the owner's machine (2026-10-27), so the PostgreSQL route is not run yet |
| 3 Deploy: `api` service + Caddy `forward_auth` gate | open | - |
| 4 Live switch on the VPS | open (owner) | - |

Design: Refero references, primary Paper (paper.design: parchment canvas, hairline borders, 4 px inputs, dark filled CTA),
borrowed Operate's plotted-data panel (as an ink-green Gantt on a 24 px grid), split layout as Runway login. Strings reuse
`auth.*` and `landing.*` (no new keys). The panel hides under 900 px.

Known limits
- Without the API (state `none`) the app opens without sign-in, as before. On the live site the browser popup stays until step 3.
- The email-link button shows even where no mail provider is set (server answers an error then).
- `/` waits for one `/api/auth/me` call before the app renders.

Open questions: open sign-up on the hosted site or invite-only; mail provider on the VPS (both owner).

Next step: step 3. Add an `api` service to `deploy/docker-compose.yml` (needs `server/` and `app/node_modules` incl. `pg` in the image),
a `Caddyfile.accounts` with `forward_auth api:33034 { uri /api/auth/me }` and `handle_errors 401 -> redir /login`, open paths
`/login`, `/assets/*`, `/api/auth/*`, `/healthz`, `/favicon*`; make `serve.mjs` model-setup writes trust that gate; extend `test:deploy`.
