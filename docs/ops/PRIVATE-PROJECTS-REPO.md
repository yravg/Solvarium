# Private Real-Project Isolation (`Solvarium-project`)

Solvarium separates **public application source code** (`yravg/yravgSolvarium`) from **private real-world schedules and live tenant data** (`yravg/Solvarium-project`), matching the `Clausarium` + `Clausarium-projects` two-repository model.

## 1. Two-Repository Split

| Repository | Visibility | Contents |
| --- | --- | --- |
| `yravg/yravgSolvarium` | Public (after history scrub) | Engine, UI, server code, synthetic demos (`Riverside`, `PSPLIB`, `1km road`, synthetic samples), and tests. Zero real client schedules, zero plaintext owner e-mails. |
| `yravg/Solvarium-project` | **Private** (strict allowlist) | Real `.xer` / `.sprj` / `.xlsx` / `.ifc` project schedules, client review packs, and hourly secret-scanned store snapshots. |

## 2. Bootstrapping `Solvarium-project`

Run the bootstrap script from `yravgSolvarium`:

```bash
bash tools/init-solvarium-project.sh ../Solvarium-project --create-remote yravg/Solvarium-project
```

This creates `../Solvarium-project` with:

- `.gitattributes` tracking binary and large schedule formats (`.xer`, `.sprj`, `.mpp`, `.p6xml`, `.xlsx`, `.xlsm`, `.ifc`, `.pdf`, `.zip`, `.db`, `.sqlite`) via Git LFS.
- `.gitignore` excluding `.env*`, `*.pem`, `*.key`, `model-setup.local.json`, `*credentials*.json`, and `*connections.json`.
- `tools/store-backup.sh` for unattended `launchd` / `cron` snapshots that scan staged diffs for secrets before committing.

Grant GitHub repository access **only** to owner, Aside, or bot/service accounts:

```bash
gh api -X PUT repos/yravg/Solvarium-project/collaborators/<bot-or-aside-username> -f permission=push
```

## 3. Runtime Isolation Layers (How Real Projects Stay Hidden from Public Visitors)

Even when `Solvarium-project/projects` is mounted on the server via `SCHEDMATE_LIBRARY_DIR`, four server-enforced layers ensure public visitors and ordinary signed-in users see **only Demo / Catalog projects**:

1. **Folder Library Gate (`/api/library`, `/api/library/file`)**:
   - In both `deploy/serve.mjs` / `app/library.mjs` and Rust `solvarium-server` (`local_planner.rs`), `/api/library*` requires privileged planner access (`plannerAllowed` / `model_setup_write_allowed` forced to write-check):
     - Under `AUTH_MODE=accounts`: requires `x-solv-admin: 1` or `x-solv-library: 1` from `/api/auth/gate`, issued **only** to accounts in `SCHEDMATE_ADMIN_EMAILS` or `SCHEDMATE_PRIVILEGED_EMAILS` (owner, Aside, and bot agent accounts). Everyone else receives `404`.
     - For headless bot/CLI automation: `x-schedmate-admin-token` matching `SCHEDMATE_ADMIN_TOKEN`.
     - Desktop / local loopback (`127.0.0.1` without `X-Forwarded-For`): allowed on the local machine only.
2. **Per-Project Database Isolation (`records.mjs` / `routes/records.rs` `projectAccess`)**:
   - Inside an organisation, non-demo projects (`kind !== 'demo'` and `kind !== 'catalog'`) are invisible in `records/project/index` and return `404` on `version/*` and `scenario/*` unless the signed-in user is the project creator, is explicitly ticked in **People & Access (`F205`)**, or is in `SCHEDMATE_ADMIN_EMAILS` / `SCHEDMATE_PRIVILEGED_EMAILS`.
3. **Scoped Organisation Export (`GET /api/orgs/:org/export`)**:
   - Export ZIPs filter `records/project/index`, `records/version/*`, `records/scenario/*`, and `plan-projects.json` through the caller's `projectAccess` scope (so ungranted real projects never leak via ZIP export) and return `403` when `export` is ticked under `member_hidden` in `F205`.
4. **Feature & Part Hiding (`F205` `member_hidden`)**:
   - Owners and admins can hide `ai`, `export`, `reports`, `resources`, and `risk` globally or per-project (`part@project`) for any viewer/member, enforced in both the React workspace shell and server API routes.

## 4. Production Environment Variables (`/opt/schedmate/main/.env` & Local Desk)

On the Docker Compose VPS (`/opt/schedmate/main/.env`), `deploy.sh` reads `LIBRARY_DIR` and automatically layers `deploy/docker-compose.library.yml` (mounting `${LIBRARY_DIR}:/library:ro` and setting `SCHEDMATE_LIBRARY_DIR=/library` inside `app`), while `deploy/docker-compose.accounts.yml` forwards `SCHEDMATE_ADMIN_EMAILS` and `SCHEDMATE_PRIVILEGED_EMAILS` into `api`:

```ini
REPO_URL='https://github.com/yravg/yravgSolvarium.git'
AUTH_MODE='accounts'
SCHEDMATE_SIGNUP='invite'
SCHEDMATE_ADMIN_EMAILS='owner@yourdomain.com'
SCHEDMATE_PRIVILEGED_EMAILS='aside-bot@yourdomain.com,agent-bot@yourdomain.com'
LIBRARY_DIR='/opt/schedmate/Solvarium-project/projects'
```

For a bare-metal / Tailscale desk process (`solvarium-server` + `deploy/serve.mjs` without Docker), pass `SCHEDMATE_LIBRARY_DIR=/Users/<user>/Developer/github/yravg/Solvarium-project/projects` directly in the `launchd` environment alongside `SCHEDMATE_ADMIN_EMAILS` and `SCHEDMATE_PRIVILEGED_EMAILS`.

## 5. Syncing Missing Private Fixtures to macOS (`tools/sync-mac-fixtures.sh`)

To pull private `.xer`, `.sprj`, `.afw`, `.riskoutputs`, and `fixtures.local.json` corpora from the Tailscale VPS node (`100.108.253.30`) into `../Solvarium-project/fixtures/` and wire gitignored `app/scripts/fixtures.local.json` locally on macOS:

```bash
bash tools/sync-mac-fixtures.sh --run-gates --push
```

`AIRL_ACUMEN_MAP` (matching `AIRL_SPIDER_MAP`) can also point directly at `../Solvarium-project/fixtures/fixtures.local.json`.

## 6. Pre-Flight Checklist Before Making `yravg/yravgSolvarium` Public

1. Make `yravg/yravg-extensions` public first (or vendor the pinned tarball) so `npm ci` works for external clones without private GitHub credentials.
2. Run `node app/scripts/test-no-client-codes.mjs --history` and scrub the 30 historical commit messages containing legacy client project codes via `git filter-repo` before flipping `yravg/yravgSolvarium` to public.
3. Run `gitleaks detect --source .` to verify zero secrets in git history.
