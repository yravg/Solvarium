# Solvarium sync live

Edit locally. Publish `main` when that commit should be the production instance at https://solvarium.yraveragehub.io. This repo deploys through GitHub Actions (`.github/workflows/deploy.yml`), which runs `/opt/schedmate/deploy.sh` on the VPS. It does not use Coolify or `publish-live.mjs`.

Owner directive of 20 December 2026 (valid until 27 December 2026): agents always commit and push finished work directly once its gates pass, with no waiting for an invocation; from 28 December again only an explicit request (e.g. `/solvarium-sync-push`) starts a push. Do not force-push. Do not change git config. Do not commit `deploy/local.env`, `.env`, or a key. Do not print `VPS_SSH_KEY` or passwords.

## Daily auto-push (00:00 UTC)

Unless told otherwise, local `main` that is **ahead** of `origin/main` is pushed once a day at **00:00 UTC** by `tools/daily-push-main.sh` (systemd user timer `solvarium-daily-push-main.timer`). It never force-pushes and never pushes if local is behind.

**Hold (skip that day / until removed):** create `.checkpoints/hold-push-main` (any content), or set `HOLD_PUSH_MAIN=1` for a one-shot run. Log: `.checkpoints/daily-push-main.log`.

## 1. Work locally

Stay on `main` when the change is for production. Any other ref is deployed only when the deploy workflow is started by hand for that ref.

Start the desk with `start.bat`. It serves http://localhost:33033.

## 2. Gate

From `app/`, run the same checks as the deploy workflow's fast gate:

```bash
node scripts/synth-fixtures.mjs
npm run build
npm run test:workspace
npm run test:engine
npm run test:shell
npm run test:deploy
```

Fix every failure before the commit.

## 3. Publish

Commit the intended files on `main`. Push:

```bash
git push origin main
```

A push does not start a runner. Start the production deploy for that commit:

```bash
gh workflow run deploy.yml --ref main -f instance=main -f ref=<full sha>
```

Do not run `deploy.sh` from this laptop unless the user asks for a deploy by hand.

The VPS name is `DOMAIN=solvarium.yraveragehub.io` in `/opt/schedmate/main/.env`. Leave it empty until the DNS A record for that name points at the VPS. Setting it earlier makes Caddy fail to get a certificate.

## 4. Wait

Watch the `deploy` workflow for this SHA.

```bash
gh run list --workflow deploy.yml --commit <sha> --json databaseId,conclusion,status,url
```

Wait until the run completes. Read the job log. Both of these must be true:

- The `deploy to main` job succeeded.
- The log does not say `Deploy skipped`.

A green run that skipped the deploy is not live. The usual cause is missing `VPS_HOST`, `VPS_USER`, or `VPS_SSH_KEY`. Say that, and do not claim the site moved.

## 5. Prove

Open https://solvarium.yraveragehub.io. The app footer shows `SchedMate` and the short commit. If the name does not resolve, the A record is not in hpanel yet. Do not claim the site moved.

Report that SHA. If the workflow failed, the previous release is still up. Fix `main` and push again.
