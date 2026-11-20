# Deploying SchedMate to the VPS, and running it locally

Goal: a chosen commit can be put on your Hostinger VPS, behind a password, and you can see which commit you are
looking at. A push to `main` goes live within minutes: a timer on the VPS runs the fast gate, then deploys (no GitHub
Actions, owner 2026-11-20). Other branches deploy only by hand. The same kit runs on your own
computer with one command.

What you get:

| | |
|---|---|
| `main` instance | production, built from the `main` branch, ports 80 and 443 (free HTTPS when you give it a domain) |
| `preview` instance | the branch you are working on (default `claude/determined-lamport-360cmn`), port 8081, own password, own data |
| GitHub Actions | manual only (Actions > Run workflow); no workflow starts on a push, pull request or schedule, so no minutes are used. |
| Deploy | `schedmate-autodeploy.timer` on the VPS (section 3a): new `main` commit -> `npm test` -> `deploy.sh`. A red gate never deploys. Anything else: `deploy.sh` on the VPS. |
| Password | HTTP basic auth in front of everything. The app can store model API keys and has no login of its own, so this stays on. |
| Rollback | one command; the last 3 releases are kept |
| Footer | the bottom line of the app reads `SchedMate 1.1.0 · commit 3ea6d32`: that is the deployed commit |

All the files are in `deploy/` at the repository root (plus `.github/workflows/deploy.yml`). Nothing secret is in the
repository: the password hash and the model API keys live only on the VPS.

Words used below: the **VPS** is your Hostinger server; the **deploy user** is a normal Linux user called `deploy` that
owns everything under `/opt/schedmate`; an **instance** is one running copy (`main` or `preview`).

---

## 1. One-time VPS bootstrap

You need: the VPS IP address, a way to log in as root (Hostinger panel > VPS > "SSH access"), and a Ubuntu 22.04 or
24.04 image. Ports 80 and 443 open (Hostinger's firewall in the panel, if you use it).

On **your computer**, in the repository folder:

```bash
# 1. A key that only GitHub Actions will use to reach the VPS (no passphrase). Keep the private file secret.
ssh-keygen -t ed25519 -N "" -C github-actions -f schedmate-ci
# creates schedmate-ci (private, goes into a GitHub secret) and schedmate-ci.pub (public, goes to the VPS)

# 2. Copy the deploy kit to the VPS
scp -r deploy root@YOUR_VPS_IP:/root/schedmate-deploy

# 3. Log in and run the one-time setup, giving it the PUBLIC key
ssh root@YOUR_VPS_IP
DEPLOY_PUBKEY='ssh-ed25519 AAAA...paste the one line from schedmate-ci.pub... github-actions' bash /root/schedmate-deploy/bootstrap.sh
```

(Windows: `ssh-keygen`, `scp` and `ssh` work the same in PowerShell. Open `schedmate-ci.pub` in Notepad and paste its
single line between the quotes in step 3.)

What `bootstrap.sh` does, all of it safe to run again:

1. installs Docker and the compose plugin (Docker's official install script), git, ufw;
2. creates the `deploy` user (member of the `docker` group, so it can run containers; treat that user as root-level);
3. makes an SSH key for the VPS to read the GitHub repository, and prints its public half;
4. installs the `schedmate-ci` public key for `deploy` in **restricted** form: that key can only run
   `/opt/schedmate/deploy.sh main|preview <ref>` or `... --rollback`. It cannot open a shell or read files (`ssh-gate.sh`);
5. creates `/opt/schedmate` with `deploy.sh`, `set-auth.sh` and the settings template;
6. turns on the firewall for SSH, 80 and 443 (and the preview port 8081).

It ends by printing your next steps, including the **deploy key** line. Do this now:

GitHub > this repository > **Settings > Deploy keys > Add deploy key**, title `vps`, paste the printed line, leave
"Allow write access" off. (If the repository were public you could skip this.)

A note on the firewall: Docker publishes container ports around `ufw`, so what is reachable from the internet is decided
by `HTTP_PORT` / `HTTP_BIND` in each instance's settings file, not by `ufw` rules. To keep an instance private set
`HTTP_BIND=127.0.0.1` and use an SSH tunnel (section 4).

## 2. GitHub secrets (optional: only for a manual Actions deploy)

GitHub > this repository > **Settings > Secrets and variables > Actions**. Use **repository** secrets (not
environment secrets, the workflow checks them before it picks an environment).

| Secret | Value |
|---|---|
| `VPS_HOST` | the VPS IP address or its host name |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | the whole content of the private file `schedmate-ci`, including the `-----BEGIN` and `-----END` lines |
| `VPS_PORT` | optional, only if SSH is not on 22 |
| `VPS_KNOWN_HOSTS` | optional but recommended: output of `ssh-keyscan YOUR_VPS_IP`. It pins the server's identity. Without it the workflow trusts the key it sees (and prints a warning). |

On the **Variables** tab you can add `PREVIEW_BRANCH` to change which branch feeds the preview instance. Default:
`claude/determined-lamport-360cmn`.

The workflow is manual only (Actions > **deploy** > Run workflow). When it runs and `VPS_HOST`, `VPS_USER` and `VPS_SSH_KEY` are not all
set, the run ends **green** with a notice "Deploy skipped ..." and deploys nothing. Delete `schedmate-ci` and
`schedmate-ci.pub` from your computer once the secret is saved.

## 3. First deploy

On the VPS, as the deploy user (log in with `ssh root@YOUR_VPS_IP`, then `su - deploy`):

```bash
# set the login for production: asks for a user name and a password (12+ characters)
/opt/schedmate/set-auth.sh main

# build and start it (first build takes a few minutes)
/opt/schedmate/deploy.sh main main
```

It prints the URL and the commit when done. Open it, the browser asks for the user and password, and the bottom line of
the app shows `SchedMate <version> · commit <short>`.

That is also what a later deploy does, by hand: `/opt/schedmate/deploy.sh main main`.

## 3a. Auto-deploy of main from the VPS (no GitHub Actions)

`deploy/autodeploy.sh` runs as the deploy user every 5 minutes (`schedmate-autodeploy.timer`). When `origin/main`
has a commit that is not live, it checks it out in `/opt/schedmate/main/gate` (its own clone, never the deploy repo),
runs `npm ci` when the lock file changed, then the fast gate `npm test`. Green: `deploy.sh main <commit>` (health check
and automatic rollback as usual). Red: nothing is deployed, the commit goes to `/opt/schedmate/main/autodeploy.red` and is
skipped until `main` moves. A busy run is never started twice.

One-time install (bootstrap.sh does this on a new VPS), as a sudo user from a checkout of this repository:

```bash
sudo install -m 755 -o deploy -g deploy deploy/autodeploy.sh /opt/schedmate/autodeploy.sh
sudo install -m 644 deploy/schedmate-autodeploy.service deploy/schedmate-autodeploy.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now schedmate-autodeploy.timer
```

| | |
|---|---|
| What happened | `tail -20 /opt/schedmate/main/autodeploy.log` or `journalctl -u schedmate-autodeploy -n 50` |
| Why a commit is red | `/opt/schedmate/main/autodeploy.gate.log` |
| Pause / resume | `sudo -u deploy touch /opt/schedmate/main/hold-autodeploy` / `sudo -u deploy rm /opt/schedmate/main/hold-autodeploy` |
| Run now | `sudo systemctl start schedmate-autodeploy` |
| Next run | `systemctl list-timers schedmate-autodeploy.timer` |

Optional, in `/opt/schedmate/main/.env` (edit with `nano`, then run the deploy command again):

* Intended public name: `solvarium.yraveragehub.io`. The DNS **A record** is not created in hpanel yet, so leave
  `DOMAIN` empty until that name points at this VPS. Setting it earlier makes Caddy fail to get a certificate. When
  the record exists: `DOMAIN=solvarium.yraveragehub.io`, `HTTP_PORT=80`, `HTTPS_PORT=443`. Without a domain the app is
  plain HTTP on the VPS address, and the password travels unencrypted: use the domain, or `HTTP_BIND=127.0.0.1` plus
  a tunnel, for anything real.
* `LIBRARY_DIR=/srv/schedmate-files` to list client schedules from a VPS folder on the Projects tab. Off by default: the
  container sees no host folder and the library API answers 404 unless you set this. Only that folder, read-only.
* `AUTH_MODE=off` removes the password. `deploy.sh` refuses it unless `HTTP_BIND=127.0.0.1` (or you also set
  `ALLOW_PUBLIC_NOAUTH=yes`). Not for a public address.

Every variable is documented in `deploy/.env.example`.

## 4. See a branch preview

The `preview` instance runs whichever branch is named in `PREVIEW_BRANCH`, next to production, with its own password,
containers, volumes and port.

```bash
/opt/schedmate/set-auth.sh preview
/opt/schedmate/deploy.sh preview claude/determined-lamport-360cmn
```

Open `http://YOUR_VPS_IP:8081`. A later push to that branch does not update it. Deploy again the same way: Actions >
**deploy** > Run workflow (instance `preview`), or `/opt/schedmate/deploy.sh preview <branch>`.

To deploy any other branch, tag or commit by hand: GitHub > Actions > **deploy** > Run workflow > pick `preview` and type
the branch (the workflow file must exist on your default branch for the button to appear), or on the VPS:
`/opt/schedmate/deploy.sh preview some-branch`.

The preview speaks plain HTTP (a domain's certificate needs ports 80 and 443, which production owns). For a private
preview, set `HTTP_BIND=127.0.0.1` in `/opt/schedmate/preview/.env`, deploy again, and open it through a tunnel:

```bash
ssh -L 8081:127.0.0.1:8081 root@YOUR_VPS_IP     # then browse http://localhost:8081
```

## 5. Rollback

```bash
/opt/schedmate/deploy.sh main --rollback
```

Goes back one release (run it again to go back one more; the last 3 releases keep their image). The data volume, so your
saved model keys, is untouched. A release that fails its health check after a deploy is rolled back automatically, and the
run ends red so you see it. See what is running:

```bash
/opt/schedmate/deploy.sh main --status
```

To go forward again, deploy the commit you want: `/opt/schedmate/deploy.sh main main`.

## 6. Logs

```bash
/opt/schedmate/deploy.sh main --logs          # app and proxy, live (Ctrl+C to leave)
/opt/schedmate/deploy.sh main --logs app      # only the app
/opt/schedmate/deploy.sh main --logs caddy    # only the proxy: requests, logins, certificates
docker ps                                     # containers (healthy / unhealthy)
```

Wrong password attempts show up as status 401 in the `caddy` log. If a deploy fails, the error is in the GitHub Actions
log (the VPS output is streamed there) and the last 40 app log lines are printed with it.

## 7. Updating

* **The app:** push. `main` goes to production, the preview branch to preview. Nothing to do on the VPS.
* **The deploy scripts:** `deploy.sh` replaces itself with the copy from the commit it deploys. When `bootstrap.sh`,
  `set-auth.sh` or `ssh-gate.sh` change, copy the folder again and re-run bootstrap (it is safe to repeat):
  `scp -r deploy root@YOUR_VPS_IP:/root/schedmate-deploy` then `bash /root/schedmate-deploy/bootstrap.sh`.
* **Change the password:** `/opt/schedmate/set-auth.sh main`, then `/opt/schedmate/deploy.sh main main`.
* **Base images and the server:** every deploy re-pulls the Node and Caddy images. Run `apt-get update && apt-get upgrade`
  on the VPS now and then and reboot when asked; the containers restart by themselves.
* **Backups:** the model keys are in the volume `schedmate-main_data`. Copy it out with
  `docker run --rm -v schedmate-main_data:/data -v "$PWD":/out alpine tar czf /out/schedmate-data.tgz -C /data .`
  and keep the certificates volume (`schedmate-main_caddy_data`) if you use a domain. Project data in the app is stored in
  each browser (local-first), not on the VPS. With the PostgreSQL container (section 8) the database has its own
  schedule: `pg_dump` every night and a weekly restore test, see `docs/ops/restore.md`.

## 8. PostgreSQL (the database, decision D1)

The optional API in `server/` (accounts, organisations, records, plan limits, billing, audit, usage) keeps its data in a database. On the VPS that is **PostgreSQL 16**. Locally, in the single-file build and in CI it stays **SQLite** (no install, nothing to configure). The API chooses by `DATABASE_URL`: a `postgres://` URL means PostgreSQL, anything else means the SQLite file. The tables are identical; the migrations (`server/db/migrations`, one list, one set of ids) run on both, with a `.pg.sql` twin where PostgreSQL needs different SQL.

Today the web container serves the built app only; the API is started with `node server/index.mjs` (or wired into the container later). The Postgres container below is the database it will use.

**One subdomain per organisation (WS-001).** Set `SCHEDMATE_BASE_DOMAIN=<your domain>` for the API. An owner then gives the organisation an address with `PUT /api/orgs/:org/subdomain` (`{ "subdomain": "acme" }`), and a request that comes in on `acme.<your domain>` reaches that organisation only; `GET /api/tenant` tells the sign-in page which organisation the host belongs to. Without the variable nothing changes. Still the operator's part, not done by the kit: a wildcard DNS record `*.<your domain>` to the VPS, a wildcard certificate (Caddy needs the DNS challenge of your DNS provider for that), and a Caddy site for `*.<your domain>` that proxies to the API and keeps the `Host` header (the default of `reverse_proxy`).

**Switch it on for an instance** (as the deploy user, on the VPS):

```bash
nano /opt/schedmate/main/.env
#   POSTGRES_PASSWORD=<paste the output of:  openssl rand -hex 24 >
#   POSTGRES_PORT=5432          (preview: 5433, so the two instances do not clash)
/opt/schedmate/deploy.sh main main
```

`deploy.sh` sees `POSTGRES_PASSWORD`, adds `deploy/docker-compose.postgres.yml` and starts the `postgres` container next to the app:

| | |
|---|---|
| Image | `postgres:16-alpine` (`POSTGRES_IMAGE` to pin another tag) |
| Data | named volume `schedmate-<instance>_pgdata`: kept across restarts, new images and rollbacks |
| Health check | `pg_isready`; the app waits for a healthy database |
| Reachable from | the `app` container as `postgres:5432`, and the host as `127.0.0.1:${POSTGRES_PORT}` (for migrations, backups, `psql`). Never on the public address. |
| Credentials | `POSTGRES_USER` (`schedmate`), `POSTGRES_DB` (`schedmate`) and `POSTGRES_PASSWORD`, all in the instance `.env` (mode 600, outside git). The repository holds no password. |
| `DATABASE_URL` | the app container gets `postgres://schedmate:<password>@postgres:5432/schedmate` automatically. A `DATABASE_URL` line in the `.env` wins (use it for an external PostgreSQL, for example `...?sslmode=require`). |

`deploy.sh` refuses a `POSTGRES_PASSWORD` shorter than 16 characters or with characters other than letters, digits, `-` and `_` (it is used inside a URL). Do not change the password after the first start: the database keeps the one it was created with (change it with `ALTER ROLE` and then edit the `.env`).

**Run the API against it** from the host (needs Node 22+ and `npm ci` in `app/`):

```bash
cd /srv/schedmate/app/app && npm ci
DATABASE_URL=postgres://schedmate:<password>@127.0.0.1:5432/schedmate node --no-warnings ../server/index.mjs
```

The API runs the migrations itself when it opens the database. To run them alone: `DATABASE_URL=... node --no-warnings server/db/migrate.mjs` (prints what it applied). Several processes can start at once: an advisory lock makes each migration run once.

**Concurrency.** Every plan action (import, archive, downgrade, billing webhook) takes the account's row lock (`SELECT ... FOR UPDATE` on its `accounts` row), so two imports racing for the last free slot create one project, and other accounts are not slowed down. On SQLite the same actions use `BEGIN IMMEDIATE`. `npm run test:server-pg` runs 24 parallel imports against the free limit to check it.

**Backups** use `pg_dump` and are tested by restoring into a scratch database every week: see `docs/ops/restore.md` (schedule, status check, restore after data loss, the drill log). Install the client tools on the host: `apt-get install postgresql-client-16`.

**Test it before you rely on it** (any machine with PostgreSQL 16): `cd app && DATABASE_URL=postgres://user:password@127.0.0.1:5432/scratchdb npm run test:server-pg`. The suites create private schemas and drop them; the role needs `CREATE SCHEMA` and `CREATE DATABASE` rights. Without `DATABASE_URL` the command says it skipped and exits 0. CI runs it in the `server-postgres` job of `.github/workflows/test.yml` against a `postgres:16` service container.

## 9. Payments (Xendit and Paddle, decision D3)

The API server (`server/`, not the static preview container) takes payments through two providers, picked **per
checkout by the buyer's billing country**: Indonesia (`ID`) pays in **IDR** through **Xendit**, every other country pays in
**USD** through **Paddle** (merchant of record, it handles VAT). A provider that has no keys is not used: its buyers get the
**sandbox** (no card, no money moves). With no variables set at all, everything is sandbox. Live mode exists only when you
set the keys below in the environment of the API process; they never go in the repository or in a file under git.

| Variable | Needed for | Meaning |
|---|---|---|
| `XENDIT_SECRET_KEY` | Xendit | Secret API key (`xnd_development_...` is test mode, `xnd_production_...` is live) |
| `XENDIT_WEBHOOK_TOKEN` | Xendit | The callback verification token from the Xendit dashboard (sent as `x-callback-token`) |
| `XENDIT_FLOW` | optional | `recurring` (default, a monthly recurring plan) or `invoice` (one invoice link; does not renew by itself) |
| `PADDLE_API_KEY` | Paddle | Paddle Billing API key |
| `PADDLE_WEBHOOK_SECRET` | Paddle | The notification destination's endpoint secret key (`Paddle-Signature` is checked with it) |
| `PADDLE_PRICE_ID_PRO` | Paddle | ID (`pri_...`) of the monthly Pro price in USD, created in the Paddle catalogue |
| `PADDLE_PRICE_ID_PLUS` | Paddle | ID (`pri_...`) of the monthly Plus price in USD (draft USD 11); without it a Plus checkout answers a provider error |
| `PADDLE_ENV` | optional | `sandbox` (default) or `production`; picks `sandbox-api.paddle.com` or `api.paddle.com` |
| `BILLING_SANDBOX_SECRET` | optional | Signing secret of the sandbox webhook endpoint; unset = that endpoint answers 404 |

### Mail (sign-in links)

The sign-in code and link are mailed through an HTTP mail API chosen by the environment of the API process. The login page asks for an email and sends a 6-digit code (the same mail also carries the link). Unset, nothing is sent (the log shows recipient and subject only, never the code or the link), so set it before inviting anyone.

| Variable | Meaning |
|---|---|
| `MAIL_PROVIDER` | `resend` or `postmark`; `console` prints whole messages (development only); unset = no mail |
| `MAIL_API_KEY` | The provider's API key (Resend key, or Postmark server token) |
| `MAIL_FROM` | Verified sender address, for example `Solvarium <no-reply@YOUR_DOMAIN>` |
| `GOOGLE_CLIENT_ID` | OAuth 2.0 Web client id from Google Cloud Console (optional; the Google button hides without it) |
| `GOOGLE_CLIENT_SECRET` | The matching client secret |

Resend without a verified domain: `MAIL_FROM=Solvarium <onboarding@resend.dev>` delivers only to the address that owns the Resend account, which is enough to sign the instance owner in. Verify the domain (SPF, DKIM records) before inviting members.

Google sign-in: create an **OAuth 2.0 Client ID (Web application)** in Google Cloud Console, add `<APP_URL>/api/auth/google/callback` (and `http://localhost:33033/api/auth/google/callback` for local checks) as an authorized redirect URI, then put the id and secret in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. The login page asks `GET /api/auth/config` and hides the button while they are empty.

Both providers need a provider account first (merchant approval takes days to weeks). Set these webhook URLs in the dashboards:

* Xendit: `https://YOUR_DOMAIN/api/webhooks/billing/xendit` (recurring and invoice callbacks)
* Paddle: `https://YOUR_DOMAIN/api/webhooks/billing/paddle`, events `subscription.created`, `.activated`, `.updated`,
  `.canceled`, `.past_due`, `transaction.completed`, `transaction.payment_failed`

The Paddle price and the default payment link (Paddle > Checkout settings) must exist, or checkout answers 502. Prices are
DRAFT recommendations (USD 29 and IDR 399,000 a month) until decision D4 is closed; they live in `app/src/billing/plans.js`.
The webhook endpoints answer 401 for a bad token or signature, 400 for a malformed body and 200 otherwise, and a repeated
or out-of-order delivery is harmless (idempotent on the event ID; an older event never rolls a subscription back).

## 10. Release feed for the desktop app (RS-SVC.1)

The desktop app and its launcher ask the API which version to install: `GET /v1/apps/release_info` (public, read-only, no sign-in, `Cache-Control: public, max-age=300`). The answer is the file `releases.json` in `SCHEDMATE_DATA_DIR` (on the VPS the `/data` volume), checked entry by entry. No data dir, no file or an unreadable file answers `{ "apps": [] }` with 200.

**Who writes it:** the release job, after it has uploaded the installers, writes the whole file at once (write a temporary file next to it, then rename, so the API never reads half a file). Nobody edits it by hand on a live instance.

```json
{ "apps": [
  { "id": "solvarium", "name": "Solvarium", "version": "1.2.3", "published_at": "2026-10-17T08:00:00Z",
    "release_notes_url": "https://example.com/releases/1.2.3",
    "platforms": { "windows-x86_64": { "url": "https://example.com/Solvarium_1.2.3_x64-setup.exe", "sha256": "<64 hex>", "size": 48213504, "sig": "<base64>" } } }
] }
```

Rules the API applies (an entry that breaks one is dropped and logged, the rest are served): `id` lower-case letters, digits and `-`; `version` `x.y.z` with an optional `-pre` / `+build`; `published_at` a date `Date.parse` reads (served as ISO UTC); `platforms` keys `windows|macos|linux` + `-x86_64|-aarch64`, each with an `https` URL, a SHA-256 in hex and a size in bytes, and optionally `sig` (base64 of a 64-byte Ed25519 signature; a malformed one drops the platform); `release_notes_url` optional, `https` only; an app needs at least one valid platform; a repeated `id` keeps the first; other fields are never passed on; a file over 1 MB is refused. The response never contains the file path or a parse error. Test: `npm run test:server-releases`.

**Who reads it:** the desktop app built with `SOLVARIUM_UPDATE_FEED` set to this URL (RS-DESK.3, `engine-rs/README.md`). It installs the `windows-x86_64` entry of app `solvarium` when its `version` is newer than its own, so the release job must list the NSIS `.exe` (or the `.msi`) there with its exact size, SHA-256 and `sig` (RS-DESK.4): `desktop.yml` prints that entry as `release-entry-windows-x86_64.json`, or run `node engine-rs/crates/solvarium-desktop/sidecar/release-sign.mjs entry --version <v> --platform windows-x86_64 --url <https url> <installer>` with the key in `SOLVARIUM_RELEASE_KEY`. An entry without a valid signature is not offered; a download that does not match is deleted and never run. The installer URL must be public (a private GitHub release is not).

---

## Run it on your own computer

Pick the line that fits. The development server and the single file need no Docker.

| You want | Command | Where |
|---|---|---|
| Development with hot reload | `cd app && npm install && npm run dev` (Windows: `start.bat`) | http://localhost:33033 |
| The built app, exactly as the VPS serves it | `deploy/local.sh` (Windows: `start-preview.bat`) | http://localhost:33033 |
| The built app without Docker | `deploy/local.sh --no-docker`, or `cd app && npm ci && npm run build && npm run preview` | http://localhost:33033 |
| No install at all | double-click `airl-engine-singlefile.html` | file in your browser |

`deploy/local.sh` uses Docker when it is running (same image and compose file as the VPS, bound to 127.0.0.1, no password
because only your computer can reach it) and falls back to the Node route when it is not. `deploy/local.sh stop` removes the
Docker copy. `PORT=34000 deploy/local.sh` uses another port. The footer shows the commit in all of these (`dev` when the
folder is not a git checkout).

`airl-engine-singlefile.html` is a build output. It has no folder library and no model-key store (those need the server
above), and it is only as new as the last time it was regenerated: after `cd app && npm run build`, run
`node scripts/build-singlefile.mjs ../airl-engine-singlefile.html` and commit the file (docs/RELEASE.md, step 5).

---

## How it works (for the curious or the next developer)

1. **Image** (`deploy/Dockerfile`): a `wasm` stage builds the Rust engine (pinned Rust image and wasm-bindgen, the
   tarball checked by sha256) into `app/src/engine/wasm/pkg`, and the build stops if `dist/` has no `.wasm` (RS-WASM.3). Stage one runs `npm ci` and `npm run build` with the commit passed as a build argument
   (`.git` is not in the build context, so `app/buildinfo.mjs` could not ask git; the footer would say `dev`), then
   precompresses the output with brotli and gzip. Stage two copies only `dist/`, the two API modules and what they import,
   and `deploy/serve.mjs`. It runs as the `node` user, with a health check, on a read-only filesystem. The build fails if the
   commit stamp is missing from the output.
2. **Why `deploy/serve.mjs` and not `vite preview`:** preview is a development tool. It needs Vite and every dev dependency
   in the runtime image (about 230 MB more), sends no compression, no long cache for the hashed files and no security
   headers, and always mounts the folder library. `serve.mjs` uses only Node's own modules, serves brotli/gzip, caches
   `/assets/*` for a year (the names contain a hash) and everything else with revalidation, and **loads the same two API
   modules** the dev and preview servers load (`app/modelsetup.mjs`, `app/library.mjs`), so what runs in production is the
   tested code. The folder library is only mounted when `SCHEDMATE_LIBRARY_DIR` names a folder.
3. **Keys:** the model-setup API writes `model-setup.local.json` into `/data` (the `SCHEDMATE_DATA_DIR`), a docker volume.
   The page only ever sees whether a key is set and its first and last characters. A new image or a rollback keeps the volume.
4. **Front door** (`deploy/caddy/`): Caddy terminates HTTPS (automatic certificates when `DOMAIN` is set), asks for the
   user and password (`Caddyfile.on`, the default) and proxies to the app. The app container publishes no port, so nothing
   reaches it without passing the password. While a release swaps the app, Caddy waits up to 20 seconds for the new one
   instead of answering with an error (a short pause, not an outage).
5. **Release** (`deploy/deploy.sh <instance> <ref>`): clone or update `/opt/schedmate/<instance>/repo`, refuse a dirty
   tree, check out the ref, check the settings (a missing or malformed password hash stops the deploy), build the image
   `schedmate-<instance>:<short commit>`, start it, wait for healthy, record the release, delete images older than the last 3.
   One deploy per instance at a time (a lock on the VPS and a concurrency group on GitHub).
6. **Two instances:** compose project names `schedmate-main` and `schedmate-preview`, so containers, networks and volumes
   do not clash; ports come from `HTTP_PORT`. Settings live in `/opt/schedmate/<instance>/.env` (mode 600, outside the git
   checkout).
7. **GitHub** (`.github/workflows/deploy.yml`): `plan` decides instance and commit and skips with a notice when secrets are
   missing; `gate` runs `npm ci`, the build, `test:workspace`, `test:engine`, `test:shell` and `test:deploy`; `deploy` runs
   `ssh deploy@VPS "/opt/schedmate/deploy.sh <instance> <commit>"`. The key is written to a private temporary file, never
   printed, and the VPS accepts nothing else from it.

Tests: `cd app && npm run test:deploy` checks the whole kit statically, runs `serve.mjs` in-process, and, when Docker works,
builds the image, starts the container and checks `/`, `/api/model-setup`, the commit stamp in the served JavaScript, the keys
surviving a restart and a container replacement, and that no `*.local.json`, `.git` or client file is in the image. Without a Docker
daemon it says SKIP for that part. `DEPLOY_TEST_DOCKER=0` skips it on purpose.

## If something goes wrong

| You see | Do |
|---|---|
| Actions run is green but says "Deploy skipped" | the three required secrets are missing, see section 2 |
| `ssh: ... Permission denied` in Actions | `VPS_SSH_KEY` is not the private half of the key you gave `bootstrap.sh`, or `VPS_USER` is not `deploy` |
| `refused: this key may only run ...` | the workflow and `ssh-gate.sh` are out of step; re-run bootstrap with the latest `deploy/` folder |
| `BASIC_AUTH_HASH ... not a bcrypt hash` | run `/opt/schedmate/set-auth.sh <instance>` |
| `the working tree ... has local changes` | someone edited files under `/opt/schedmate/<instance>/repo`; undo with the command the message prints |
| `Repository not found` / `Permission denied (publickey)` while cloning | add the printed deploy key to the repository (section 1), or check `REPO_URL` in the instance `.env` |
| The browser shows a certificate error | the DNS A record does not point at the VPS yet, or ports 80/443 are closed; `deploy.sh main --logs caddy` shows the reason |
| Nothing answers, `docker ps` shows `unhealthy` | `deploy.sh <instance> --logs app`; a bad release has already been rolled back automatically if there was an earlier one |
| `no space left on device` | `docker system prune -af` (it removes unused images; running ones stay) |
