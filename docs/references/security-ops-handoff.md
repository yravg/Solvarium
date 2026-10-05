# Security and operations handoff (SEC-001, SEC-006, SEC-007, ENG-004, HCK-007)

What the repo now does, and exactly what the owner or ops must do outside it. Nothing in this repo is a certification, an SLA or a running host. The posture page (`GET /api/ops/security`, operators only) lists each control as **configured** (this process reads it), **attested** (an operator says so with an environment variable; the code cannot check it) or **verified** (this process tested it for this request).

## SEC-001 Encryption at rest (AES-256) and in transit (TLS 1.3)

Built in the repo:
- Model API keys are AES-256-GCM sealed in the database when `SCHEDMATE_AI_SECRET` is set (`server/ai.mjs`, existing).
- Backup files are AES-256-GCM (`server/backupCrypt.mjs`) when `SCHEDMATE_BACKUP_KEY` is set; the restore test decrypts them (`test:security-ops`).
- `deploy/caddy/Caddyfile.on.tls13` + `deploy/docker-compose.tls13.yml`: Caddy accepts TLS 1.3 only and sends HSTS. The API sends HSTS and a `Secure` cookie in production, plus nosniff, frame-deny, no-referrer.

Owner / ops must do:
1. Put the database volume and the backup folder on an encrypted disk (LUKS on the VPS, or the cloud provider's volume encryption). The application cannot encrypt PostgreSQL's data files; this is the at-rest control for the live database. Then set `SCHEDMATE_DISK_ENCRYPTED=yes` on the app.
2. Choose a domain, point DNS at the VPS and set `DOMAIN` so Caddy gets a real certificate; layer `docker-compose.tls.yml` and `docker-compose.tls13.yml`. Check on the live host: `openssl s_client -connect DOMAIN:443 -tls1_2` must fail and `-tls1_3` must connect. Then set `SCHEDMATE_TLS13_ONLY=yes`.
3. Set `SCHEDMATE_AI_SECRET` and `SCHEDMATE_BACKUP_KEY` (long random values, kept in a password manager and in an offline copy; a lost key means unreadable data). Set `SCHEDMATE_TRUST_PROXY=yes` (the older `TRUST_PROXY=1` is read too) only when Caddy is in front (rate limits then read the right-most `X-Forwarded-For` entry, the address Caddy saw).
4. Not done and not claimable from code: a third-party attestation (SOC 2, ISO 27001, Cyber Essentials Plus: SEC-009 is a separate row, still missing). A customer asking "is it encrypted at rest" gets the honest answer: secrets and backups are encrypted by the app; the database volume depends on the host disk.

## SEC-006 Backups with point-in-time recovery; multi-AZ

Built in the repo:
- Daily snapshots, 30-day retention, weekly restore test (existing), now optionally encrypted.
- PITR: `deploy/docker-compose.pitr.yml` (WAL archiving into a volume), `node server/backup.mjs pitr-basebackup <dir>`, `pitr-status <dir>` (base backups, WAL segments, age of the newest; `archiving` false after 24 h), recovery steps in `docs/ops/restore.md` section 7.

Owner / ops must do:
1. Layer the PITR compose file, create the cron for `pitr-basebackup` weekly, watch `pitr-status` (alert when `archiving` is false), set `SCHEDMATE_PITR=yes`.
2. Copy the backup folder, the PITR folder and the WAL archive off the host (object storage with its own credentials). A copy on the same disk is not a backup.
3. Rehearse a recovery to a chosen minute once and write it in the drill log of `restore.md`. The PITR path has been tested here only as far as file counting; it has not been recovered from (no PostgreSQL server was used in this track).
4. Multi-AZ is a hosting product, not code: a managed PostgreSQL with a standby in a second zone, or a replica you operate. The current single Hostinger VPS is single-AZ. Decide the hosting; the app needs only a different `DATABASE_URL`.

## SEC-007 Agent sandbox: kernel-level network block

Built in the repo:
- `deploy/sandbox/Dockerfile`, `deploy/docker-compose.sandbox.yml` (`network_mode: none`, read-only root, no capabilities, `no-new-privileges`, pids / memory / cpu limits, no ports, no docker socket), `deploy/sandbox/seccomp-sandbox.json` generated from `make-seccomp.mjs` (default deny; `socket()` only for AF_UNIX so AF_INET / AF_INET6 / netlink fail; ptrace, mount, bpf, keyctl, unshare, setns, reboot, module loading denied). The existing JavaScript layer (`sandboxRunner.mjs`) stays as the inner layer.
- `node deploy/sandbox/verify.mjs`: builds the image and runs TCP / UDP / DNS / fetch probes inside it against listeners on the host. It prints SKIP without Docker.

What was checked here: the profile and compose file are tested statically (`test:security-ops`). The Docker daemon on this laptop was not running, so **the kernel-level block has not been run**. The seccomp allow list is written from knowledge of what Node needs; a Node build may need one more syscall, which `verify.mjs` would show as a failure.

Owner / ops must do:
1. On a Linux Docker host run `node deploy/sandbox/verify.mjs`. It must print PASS. Fix the allow list by name in `make-seccomp.mjs` if it does not, regenerate, re-run.
2. Write the small host-side runner that starts one sandbox container per job and talks to it over stdin / stdout. It is deliberately not in the repo: it needs docker access, which the app container must never have. Until it exists no server route runs agent code, and the suite fails if one imports the sandbox.
3. Set `SCHEDMATE_SANDBOX_EGRESS_BLOCKED=yes` only after step 1 passed on the production host.

## ENG-004 Triggers: email in, schedule update, cadence

Built in the repo: `server/triggers.mjs`, table `trigger_events` (migration 020; the approver role is 021), routes `POST /api/triggers/cadence|schedule-update|email` (host, `x-trigger-secret`), `GET /api/orgs/:org/triggers`, `POST .../triggers/take`. A saved schedule version and an inbound alert mail add their event by themselves. F86 has "Run waiting triggers": it runs the matching routines through `runRt`, so each routine still stops at its approval tier; a trigger carries no data and applies no change. Cadence events are hourly; a weekly routine runs only when due.

Routines run in the browser app (they use the planner's tools and tiers), so a trigger event waits until a member has the app open and presses the button (or the app polls; auto-polling was not added). That is the honest limit: there is no server-side routine runner.

Owner / ops must do:
1. Set `SCHEDMATE_TRIGGER_SECRET` (a long random value; `node -e "import('./server/hardening.mjs').then(m=>console.log(m.newSecret()))"`).
2. A host that is awake: a cron on the VPS (`0 * * * * curl -fsS -X POST -H "x-trigger-secret: $SECRET" https://DOMAIN/api/triggers/cadence`) or a hosted scheduler. Basic auth on Caddy sits in front of the API: give the cron the basic-auth user too, or exempt `/api/triggers/*` and `/api/alerts/inbound` in the Caddyfile (they have their own secrets).
3. Inbound mail: a provider account (Postmark / Resend / Mailgun inbound), a domain with MX records, `SCHEDMATE_INBOUND_SECRET` and `SCHEDMATE_INBOUND_DOMAIN`, the provider's webhook pointing at `/api/alerts/inbound`.

## HCK-007 Assurance report with a tenant template; share with notification

Built in the repo: `POST /api/orgs/:org/reports/share` (members only, summary as plain text, audit row, editor role), `collabClient.shareReport`, F85 "Share with members". The answer says `delivered: false` when the server's mailer is not a real provider, and the screen then says nothing was sent.

Owner / ops must do: set `MAIL_PROVIDER` (`resend` or `postmark`), `MAIL_API_KEY`, `MAIL_FROM` on a verified sending domain (SPF, DKIM). Not built: a per-tenant report template (logo, headings, wording). That needs the owner's decision on what a template contains; the existing Word / PDF export uses the fixed layout.

## Rate limits

`server/hardening.mjs`: sign-in / sign-up / link 10 a minute per address, inbound mail 120, triggers 60, AI chat 30, report routes 20, every other API route 600. In memory, per API process: with more than one API process the limit is per process; put Caddy's rate-limit module or a shared store in front. 429 with `Retry-After`. Static files are served by `deploy/serve.mjs` and are not limited.

## Not done in this track

- SEC-009 certifications, SEC-005 data residency, SAML (SEC-002).
- Auto-poll of trigger events in the browser, a server-side routine runner.
- The sandbox host runner, a recovery drill, the kernel check on a Linux host.
