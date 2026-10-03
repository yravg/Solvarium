# STATE — read first, update before you stop

The one short page every session starts from. Long memory: `HANDOFF.md` (newest section at the bottom). Rules: `CLAUDE.md`.
Keep this file under 40 lines. Replace the facts, do not append history (history goes to `HANDOFF.md`).

Updated: 2026-10-03 (canvas alignment integrated and merged to `main`; owner continues locally)

## Where things are
- Repo `yraveragework/yraverageSchedMate`, default branch `main`. Everything is merged: PR 4 (W1 + c01-c09), PR 6 (wave 2, via the alignment PR), PRs 7-10 (decisions, Gantt layers, PostgreSQL, billing), and the canvas alignment (branches `ws-align/*`).
- Programme: 87 screens (F01-F75 + U01-U12) of the canvas "SchedMate Spider Feature Screens". Contract: `docs/WORKSPACE.md`. Alignment register: `docs/plans/canvas-alignment/README.md` (fixed vs not added, with reasons).
- Single file: budget raised 1.95 -> 2.05 MB (about 2.0 MB used; ceiling 2 MiB). Owner to audit.
- Server: SQLite by default, PostgreSQL via `DATABASE_URL`; migrations 001-013 (`013-api-tokens` for F30 tokens, with a `.pg.sql` twin).

## Owner decisions (recorded in `docs/plans/decisions-2026-10-03.md`)
- Hosting Hostinger VPS + PostgreSQL; payments Xendit (ID, IDR) + Paddle (international, USD); support mail `nriico103@gmail.com`; legal texts = agent drafts `0.2-draft`.
- Navigation default stays the flat tab row. Defaults taken for D2 D4 D5 D6 D7 D8 D9: audit them all.

## Open
- w3b (U08 multi-project tabs, U09 role presets / focus mode, U12 shortcut overlay / empty states): branch `ws-align/w3b` if pushed; otherwise carried to the next PR.
- Not added on purpose (engine-level or product decisions): see the register's NOT-ADDED list (F18 priority model / previous version, F19 backward / ALAP, F57, F11 minimise parallel, F66 per-field distributions, F51 crew agent, F45 IFC 4D, F37 academic tier, F67 FTP, U10 grouped default).
- Billing: Pricing UI to server checkout; cancel / resume through Xendit / Paddle APIs; real mail sender (D2); server upload guard (plan 2.6); refresh `docs/plans/prd-audit-2026-10-03.md`.
- Owner-only: VPS, domain, deploy key; Xendit and Paddle accounts; operator legal name + counsel review; mail provider.
- Known limits: `test-ws-c04-ui` 3 failures and `test-ws-c03-ui` timeout (base-level), `test-io-ui` rewrites a tracked screenshot under `app/hermes/` (do not commit it), `test:ws-*-ui` are not in CI.

## Rules that bit us
- Merge with keep-both in `package.json`, `test.yml`, `App.jsx` mixins, `ganttView.js`; regenerate `ciSuites.json` (`node scripts/gen-ci-suites.mjs`); run suites, build and `test:singlefile-size` before every push.
- A pull from another branch can bring sync `db.prepare` code: the server layer is async (`db.get/all/run/tx`).
- No `pkill -f` (kills the shell). Never commit another agent's WIP.
- Merging to `main` triggers `deploy.yml`; it deploys only when the VPS secrets exist.

## Next
1. Run `/design-sync` against the canvas to re-check; finish w3b; wire Pricing to checkout.
2. Owner audit of defaults; domain, Paddle approval, Xendit verification, counsel review, launch.
