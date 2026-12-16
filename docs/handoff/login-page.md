# Login page at the root (handoff)

Roadmap: [docs/roadmap/login-page.md](../roadmap/login-page.md). Updated 2026-10-31 (step 6).

| Step | State | Evidence |
|---|---|---|
| 1 Login page `/login`, signed-out `/` redirects there | done | `app/src/landing/LoginPage.jsx`, `login.css`, `main.jsx`; browser check on localhost: `/` -> `/login`, sign-up lands in app, wrong password shows the server error, right password lands in app, `/login` while signed in -> `/`, 375 px no side scroll |
| 2 Local API (`npm run api`, Vite proxy, start/stop.bat) | done (SQLite checked) | `app/vite.config.js` proxies the server `/api/*` prefixes to `SOLV_API_URL` (default `127.0.0.1:33034`); `app/api.local.env.example`; `npm run db:up` for Docker Desktop PostgreSQL. Docker Desktop is not installed on the owner's machine (2026-10-27), so the PostgreSQL route is not run yet |
| 3 Deploy: `api` service + Caddy `forward_auth` gate | done, live 2026-10-28 (040f4fceb) | `AUTH_MODE=accounts`: `deploy/docker-compose.accounts.yml` (api = Dockerfile target `api`), `deploy/caddy/Caddyfile.accounts`, `GET /api/auth/gate` (server/index.mjs, x-solv-admin from `SCHEDMATE_ADMIN_EMAILS`), serve.mjs model-setup writes need x-solv-admin=1, deploy.sh layers the file and warns on missing admins / mail; tests in test:server-auth, test:security, test:deploy |
| 3b Invite-only sign-up | done, live (stranger sign-up answers the invitation sentence on the live site) | `SCHEDMATE_SIGNUP=invite` default in docker-compose.accounts.yml; server/auth.mjs refuses sign-up and new link accounts unless invited or admin; test:server-auth |
| 4 Live switch on the VPS | done 2026-10-28 | `/opt/schedmate/main/.env`: `AUTH_MODE=accounts`, admin e-mail, `SCHEDMATE_SIGNUP=invite`, `APP_URL`, `MAIL_PROVIDER=console` (backup `.env.bak-20261027`); `deploy.sh` and `set-auth.sh` reinstalled from the repo (old copies `*.bak-20261027`). Live probe: `/` and any page 302 to `/login`, `/login` 200, `/api/auth/gate` and `/mcp` 401. The API runs on SQLite (`apidata` volume): POSTGRES_PASSWORD is empty on this instance |
| 5 Per-account project access (grant by project owner / admin) | done, live (96408081e) | migration `033-project-access.sql` (`project_access`: owner / grantee per project and user); `server/records.mjs` cuts hidden projects out of the project index, answers 404 on their versions / scenarios, keeps hidden rows on an index write, records the writer as owner of a new row; `GET/PUT/DELETE /api/orgs/:org/projects/:id/access[/:user]`; Share dialog on a project card in organisation storage (`app/src/projects/ProjectAccess.jsx`); test:roles (two accounts, one org: 404 and not listed, grant opens, revoke hides, demo open for both, no re-share); browser check on localhost: grant and revoke from the Share dialog |
| 6 6-digit code by e-mail is the default sign-in | done, live 2026-10-31 (d7ee345) | migration `034-login-codes.sql` (`login_codes`: one row per e-mail, SHA-256, 15 min, 5 wrong tries burn it, used once); `auth.signInWithCode` + `POST /api/auth/code` (tests in test:server-auth: wrong try counted, expiry, burn after use, reuse refused); `requestLink` mails the code and the link in one message; the login page is email -> Send code -> code (no password field), with "Sign in with a password" and "Start a free trial" kept as links; test:server-mail checks both parts and that the link follows `APP_URL`; browser run on localhost (real API, real dev server) and on the live site: Send code, code from the log, lands in the app, `/api/auth/me` 200 |
| 6b Real mail sender (Resend) | live 2026-10-31 | `/opt/schedmate/main/.env`: `MAIL_PROVIDER=resend`, `MAIL_API_KEY` (Resend key, never in the repo), `MAIL_FROM=Solvarium <onboarding@resend.dev>`; the deployed container sent a test mail and a live login code, no mail error in the log. `yraveragehub.io` in Resend is `partially_verified`: DKIM and the `send` CNAME are green, the `rsend` CNAME is pending; until it is added Resend refuses a `@yraveragehub.io` sender, so the interim sender reaches the Resend account's own address only |
| 7 The e-mailed link signs in | done 2026-10-31 | the mail links to `${APP_URL}/login?signin=…` (it was `/?signin=…`, and the Caddy gate answered `redir * /login 302`, which drops the query, so every link landed on a plain login page); `Caddyfile.accounts` now redirects to `/login{query}`, test:deploy checks it; `/login?signin=` signs in on arrival (`useEffect` on the page, no second click) and test:server-mail checks the path. Browser check on localhost: `/login?signin=<token>` lands in the app |
| 8 Open sign-up, a visible sign out, the reference UI | done 2026-10-31 | `SCHEDMATE_SIGNUP=open` on the instance (anyone may start the 14-day trial; `invite` stays the compose default); the header shows a **Sign out** button beside the avatar (`signout-top`), the account menu keeps its own; the login page uses `app/src/components/ui/button.tsx` from the yravg-ui registry and a local 6-box `CodeField` (the registry's `otp-input` lost a digit when typing faster than ~150 ms/char, so it was not used) |
| 9 Google sign-in and password reset | done 2026-10-31, Google waiting on the client id | `GET /api/auth/config` (button on/off), `/api/auth/google/start` (state cookie + consent URL), `/api/auth/google/callback` (token exchange, `aud`/`exp`/`email_verified` checked, session cookie, back to `/`); `password_resets` (`035`, hashed, 60 min, one use), `POST /api/auth/password/reset` and `/password/set` (the new password replaces the old, other sessions end, the caller is signed in); login page: "Continue with Google" when configured, "Forgot your password?" under the password form, `?reset=` opens the new-password screen. Tests in test:server-auth; browser check on localhost: reset request, reset link, new password, sign-in, Google button when configured |

Design: Refero references, primary Paper (paper.design: parchment canvas, hairline borders, 4 px inputs, dark filled CTA),
borrowed Operate's plotted-data panel (as an ink-green Gantt on a 24 px grid), split layout as Runway login. Strings reuse
`auth.*` and `landing.*` (no new keys). The panel hides under 900 px.

Known limits
- Without the API (state `none`) the app opens without sign-in, as before (localhost only).
- Under `AUTH_MODE=accounts` /view/* (published web viewer) and /mcp stay behind sign-in, same as under basic auth.
- Every gated request costs one `/api/auth/gate` call; it counts toward the API's 600/min per-address ceiling.
- The Send code button shows even where no mail provider is set; the answer is still "sent" either way (an unknown address must not be told apart).
- The code and the link travel in the same mail. Without a real `MAIL_PROVIDER` they land in `docker logs schedmate-main-api-1` and nowhere else; the VPS now uses Resend (step 6b).
- The API entry now passes `APP_URL` to `createApp` (d7ee345): before that, every mailed link pointed at `http://localhost:33033` while the code was fine.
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

First live deploy found two things, both fixed:
- `deploy.sh` failed silently on `git fetch` in the VPS clone: three tags moved by the 2026-10-18 history rewrite ("would clobber existing tag"). The three local tags were deleted in `/opt/schedmate/main/repo`.
- Caddy read `redir /login 302` inside `handle_response` as matcher `/login`, target `302`: signed-out page visits got the app shell (data APIs still 401). Fixed to `redir * /login 302` (040f4fceb), test:deploy checks it.

Next step (owner): finish the domain in Resend. hPanel -> DNS -> add **CNAME `rsend` -> `rsend-apne1.forge.rmta.net`** (TTL 3600), then press Verify in Resend; once `yraveragehub.io` reads `verified`, change `MAIL_FROM` to `Solvarium <no-reply@yraveragehub.io>` (one `.env` edit + deploy) so codes and invites reach any address, not only the Resend account's own Gmail. Then sign in at https://solvarium.yraveragehub.io/login with the configured admin e-mail (`SCHEDMATE_ADMIN_EMAILS`) and the mailed code, and invite the team. Rollback:
`AUTH_MODE=on` in `.env` + `deploy.sh main main`. The GitHub repo moved to `yravg/yravgSolvarium`; `REPO_URL` on the VPS still uses the old path (redirect works).
