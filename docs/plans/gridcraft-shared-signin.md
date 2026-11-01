# GridCraft: one sign-in for Solvarium and Milestone (design)

Roadmap `docs/roadmap/gridcraft-link.md` steps 6 and 7. Status: design plus the Solvarium side (`server/signin-ticket.mjs`).
The Milestone side is described here and not built: its login work is uncommitted in the Milestone main checkout.

## What the code shows

- Milestone does not get a second accounts system. Its login roadmap (`docs/roadmap/login-page.md` in the Milestone repo) runs a
  second container of this API (`server/index.mjs`) on the same database, with its own `APP_URL`. One person is one row in `users`.
  `tools/serve.mjs` in Milestone forwards `/api/auth/*`, `/api/orgs*` and `/api/invites*` to `ACCOUNTS_URL`.
- A session is a random token in the cookie `sm_session`, stored hashed in `sessions` (`server/auth.mjs`). The cookie is host-only
  (`HttpOnly; SameSite=Lax`, no `Domain`). So the account is shared, but a session is not: signing in on one host leaves the visitor
  signed out on the other.
- Project access is decided in `server/records.mjs` `projectAccess()`: a member opens demo projects, projects they own and projects
  granted to them (`project_access`). The same function is the only access check this design uses.

## Options

| Option | Verdict |
|---|---|
| Shared cookie (`Domain=.yraveragehub.io`) | Rejected. Every sub-domain, including customer tenant hosts (`server/tenantHost.mjs`) and any future product, would receive the session. It also changes the cookie of every deployed instance and breaks `localhost` development. |
| OIDC between the two apps | Rejected for now. Both apps already share one user table and one API, so a second identity provider adds a login screen and a client registry for no gain. |
| Short-lived signed one-time ticket over HTTPS | Chosen. Narrow: one user, one organisation, one project, one audience, one use, 60 seconds. Nothing changes for a visitor who never uses the hand-off. |

## Design

1. The visitor is signed in on Solvarium and opens a workbook in F182. The button "Open in Milestone" is shown only when
   `GET /api/auth/ticket/available` answers `available: true`.
2. `POST /api/auth/ticket` (signed in) with `{ org, project, audience, workbook? }`. The server issues a ticket only when
   the caller is a member of `org`, `projectAccess` lets that member open `project`, and `audience` is on the allow list.
   `workbook` is `{ name, sha256, size }`: the hand-off of step 7; its bytes never reach the server.
3. The ticket is `v1.<payload>.<signature>`, both base64url. The payload is JSON: `jti` (random, 144 bits), `sub` (user id),
   `org`, `prj`, `aud` (the Milestone origin), `iss` (the Solvarium origin), `iat`, `exp` (iat + 60 s), and `wb` when a workbook is bound.
   The signature is HMAC-SHA-256 under a key derived (HKDF) from `SCHEDMATE_TICKET_SECRET`.
4. The browser opens `<audience>/#/crafts?p=<project>&t=<ticket>`. The ticket is in the fragment, so it reaches no server log, no
   proxy and no `Referer`.
5. Milestone's page reads the fragment, removes it at once with `history.replaceState`, and sends `POST /api/auth/ticket/redeem { ticket }`
   to its own origin (the proxy forwards it to the accounts API).
6. `redeem` checks, in this order: signature (constant time), `aud` equals this server's own origin, not expired, then marks the
   `jti` used in the shared database (`signin_tickets`, primary key `jti`; the second use inserts nothing and is refused). The
   mark comes before the access check, so a ticket that fails the check is burnt too. Then it reloads the user, the membership and
   `projectAccess` (access may have been revoked in the 60 seconds), opens a session and sets `sm_session` for the Milestone host.
   The answer is `{ user, orgs, org, project, issuer, workbook }`. Every refusal is the same 401 text, so nothing tells an attacker which check failed.
7. Workbook hand-off (step 7): Milestone sends `{ type: 'milestone:ready', jti }` to `window.opener` with `targetOrigin = issuer`.
   Solvarium accepts it only from the window it opened, from the audience origin, with that `jti`, and answers once with
   `{ type: 'solvarium:workbook', jti, name, bytes }` (a transferred copy, `targetOrigin = audience`). Milestone accepts it only
   when `event.source === window.opener`, `event.origin === issuer`, the `jti` matches and `sha256(bytes)` and `size` equal what the
   signed ticket bound. A workbook the ticket did not name cannot be sent, and no ticket is issued without the access check.

## Configuration (environment only, never a file in git)

| Variable | Where | Meaning |
|---|---|---|
| `SCHEDMATE_TICKET_SECRET` | both containers, same value | 32 characters or more. Missing or short: the feature is off (`available: false`, routes answer 404). Generated per environment; this change rotates nothing. |
| `SCHEDMATE_TICKET_AUDIENCES` | the Solvarium container | Comma list of origins a ticket may be issued for, for example `https://milestone.yraveragehub.io`. Empty: nobody may issue. |
| `APP_URL` | each container | The container's own origin; `redeem` accepts only tickets whose `aud` equals it. |

Rotating the secret ends every unredeemed ticket (60 s at most). No migration of users is involved.

## Threat model

| Threat | Answer |
|---|---|
| Ticket stolen from a log, a history entry or a `Referer` | In the fragment only; removed on load; 60 s; single use. A used or expired ticket does nothing. |
| Replay | `signin_tickets` insert is the lock; the shared database makes the two containers agree. |
| Forged or changed ticket | HMAC, compared with `timingSafeEqual`; any changed byte fails. |
| Ticket for another site | `aud` must equal the redeeming server's origin; issue refuses an origin that is not on the allow list. |
| Ticket used for another project or organisation | Bound in the signed payload; the redeem answer names them and Milestone opens only that project. Access is re-checked at redeem time. |
| A user without access to the project asks for a ticket | 404 (the same text as a project that does not exist). Accounts open only demo projects and their own or granted ones. |
| Login CSRF: an attacker mints a ticket for their own account and lures a victim into opening it | Residual. Mitigated by the 60 s life and one use; Milestone must not silently replace an existing session: if a different user is already signed in it asks first (Milestone change 4). |
| Open redirect | The target is built by the server from a fixed template and a project id that matches `^[\w.-]{1,64}$`; the client sends no redirect. |
| Workbook swapped on the way | The bytes travel by `postMessage` between the two windows only, with origin and source checks on both sides, and are verified against the signed SHA-256 and size. Size is capped at the upload limit (50 MB). |
| Secret in the repository | Environment only; the module reads `env`, tests build their own random secret. |
| AUTH-MODE | Stays internal-only. With `AUTH_MODE=off` there is no signed-in user, so no ticket can be issued. With the secret or the allow list unset the feature is off. Nothing here opens a project that `projectAccess` hides. |
| Brute force of the signature | 256-bit HMAC; each wrong guess costs one request. Residual: unauthenticated `redeem` is a cheap request. Add the per-address rule in `server/hardening.mjs` when the route is wired (see below). |

## Solvarium side (built here)

- `server/signin-ticket.mjs`: `createSigninTicket({ db, auth, now, env, admins, appUrl })` gives `available()`, `issue()`, `redeem()`;
  `signinTicketRoutes(svc, { cookie })` gives the three routes. Migration `036-signin-tickets.sql` adds `signin_tickets`.
- `app/src/workspace/logic/milestoneHandoff.js` and a button in F182, hidden unless the availability route says yes.
- Test suite `npm run test:signin-ticket` (in CI). `server/auth.mjs` is not touched.

### Wiring still to do (not done: `server/index.mjs` is edited by several sessions, claim it first)

`server/auth.mjs` needs nothing. In `server/index.mjs` add the import and one route line next to `ssoRoutes`:

```js
import { createSigninTicket, signinTicketRoutes } from './signin-ticket.mjs';
...
    ...signinTicketRoutes(createSigninTicket({ db, auth, now, env, admins, appUrl: siteUrl }), { cookie: cookieOf }), // GC-6 / GC-7: one-time ticket sign-in for the Milestone hand-off
```

Until then the three routes answer 404 and F182 hides the button, so merging the module is safe. Later cleanup: the module opens
its session with the same row `auth.mjs` writes (`sessions`: sha-256 of a 32-byte token, 30 days); when `auth.mjs` is free, replace
that insert with an exported `auth.openSession(userId)`.

## Milestone side (not built; exact change for the Milestone session)

1. Deploy: second API container gets the same `SCHEDMATE_TICKET_SECRET` and its own `APP_URL` (the Milestone origin). Nothing else.
2. `tools/serve.mjs`: no change. `POST /api/auth/ticket/redeem` already matches the `/api/(auth|orgs|invites)` proxy rule; the
   Caddy rule that lets `/api/auth/*` writes through (login roadmap step 4) covers it.
3. `app/src/lib/account.js`: add `redeemTicket(ticket)`: `POST /api/auth/ticket/redeem` with `credentials: 'same-origin'`; on 200 store the user as the
   signed-in account, on 401 show "This sign-in link has expired. Open it again from Solvarium."
4. `app/src/main.jsx` gate, before the signed-out redirect to `/login`: if `location.hash` has a `t=` parameter, take it, call
   `history.replaceState(null, '', location.pathname + '#/crafts?p=' + p)` first, then `redeemTicket`. If an account is already signed in and
   differs from the ticket's user, ask "Switch to <email>?" before redeeming. On success go to `#/crafts?p=<project>` from the answer, not from the URL.
5. Workbook: when the answer has `workbook` and `window.opener` exists, post `{ type: 'milestone:ready', jti }` to `window.opener` with
   `targetOrigin = issuer`, then accept one `solvarium:workbook` message under the rules in design point 7, and hand the bytes to the
   crafts frame (`gridcraft:open`). Show the file name and "from Solvarium".
6. Tests in `tools/app-login.test.mjs`: fragment removed before the request; wrong origin, wrong source, wrong `jti` and wrong SHA-256 are ignored; a 401 shows the expiry text.

## Acceptance (roadmap step 6)

One login opens both: a person signed in on Solvarium presses "Open in Milestone" and lands signed in on `#/crafts?p=<id>` with the
workbook open, without typing a code. Proven here: ticket rules (`test:signin-ticket`) and the Solvarium client half. Not proven until the
Milestone change lands: the end-to-end run.
