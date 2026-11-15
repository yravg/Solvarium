# Public site (site/): what it claims and the evidence behind each claim

Built 2026-11-15. The page sells Solvarium to Indonesian and top-tier EPCI project-controls teams, led by privacy and data security. Every claim on it was checked against the repo on main @45898758; this file is that check, so later edits keep the page honest. How to run, check and deploy: `site/README.md`. Pricing and the 200k ARR math: `docs/plans/landing-gtm-2026-11.md`.

## Claims on the page and their evidence

| Claim on the page | Evidence | Confidence |
|---|---|---|
| CPM with FS/SS/FF/SF, lags, calendars; deterministic | `app/src/engine/engine.js`, `test:engine` | proven |
| 46 ms for 2,880 activities | HANDOFF 2026-11-09 timings (Node, median of 3, real file) | measured |
| AIRL hits the proven optimum on 436 of 480 PSPLIB j30 at 1,500 evaluations | `docs/references/engine-benchmark.md` | measured |
| Never hands back a longer schedule | optimiser keeps the best order, replay equals `airl()` (CLAUDE.md invariant) | proven |
| j12051_2: Solvarium 227 d; P6 312 d and Spider 249 d are **PlanLab's published figures**; best known 220 | CLAUDE.md invariants, PSPLIB | 227 proven; others labelled third-party |
| XER, P6 XML, MS Project XML in and out | `app/src/io/xer.js`, `p6xml.js`, `mspxml.js` | code + tests |
| 52 / 52 real P6 projects round-tripped exact; import 276 s to 56 s | `test:xer-roundtrip-real` (owner files, skips in CI) | proven on the owner's library only (page says so) |
| Spider CPM 131 / 131, max 0.0006 h; RSC 11 / 11 within 0.5 h | Spider golden gates | proven |
| DCMA 14, PAM 200.1 thresholds, editable; N/A without baseline; Fuse 204 / 204 | `app/src/analysis/quality/dcma14.js`, `test:dcma-strict` | proven |
| Seeded Monte Carlo: same result hash on 1, 4 or 8 workers | `app/src/analysis/risk/mcPool.js`, `app/scripts/test-pl3-risk.mjs:100` | proven |
| TIA with fragnets, windows, collapsed as-built, EOT | `app/src/analysis/forensics/` | code + tests |
| AI has one tool (propose), only Accept applies it; off by default; local Ollama / LM Studio or own key | `app/src/agent/CLAUDE.md`, `app/src/agent/models.js` | code |
| No telemetry; crash report off, copy-only | `workspace/logic/about.js`, test-ws-c10 | proven |
| Self-hosted: read-only containers, cap_drop ALL, no published app port, Postgres on 127.0.0.1, TLS 1.3 config | `deploy/docker-compose*.yml` | code (TLS 1.3 not run here) |
| OIDC SSO (Entra ID, Google), magic link, invite-only; roles server-enforced | `server/auth.mjs`, `server/sso.mjs`, `test:roles` | proven |
| Audit log refuses UPDATE / DELETE | `server/db/migrations/011-audit-log.sql`, `test:server-audit` | proven |
| Backups daily, AES-256-GCM, 30 days, weekly restore test | `server/backup.mjs` | proven |
| AI keys sealed AES-256-GCM on the server; model calls only to allowed hosts, metadata / link-local refused | `server/ai.mjs`, `app/netguard.mjs`, `test:security` | proven |
| Offline single file, lighter edition | `docs/RELEASE.md` §6 | partial (page says "some windows stay closed") |
| Desktop app pre-release, not code-signed, engine on 127.0.0.1 | `engine-rs/crates/solvarium-desktop` | code (page says pre-release) |
| English and Bahasa Indonesia | `app/src/i18n/index.js` (en, id marked reviewed) | code |

## What the page says it does not have

No ISO 27001 / SOC 2. The app does not encrypt its own database or browser storage. Review signatures are recorded approvals bound to a SHA-256 hash, not certified e-signatures. SSO is OIDC; SAML not built.

## Never add without new evidence

Customers, logos, testimonials, case studies. "PDP compliant", TKDN status, data residency or SLA. "Encrypted at rest". "Office add-in" or "inside Excel" (the Excel host is drawn inside Solvarium). Signed installers, macOS auto-update, tested PITR recovery, kernel-sandboxed AI. NSGA-II or DFPA. "CI-verified" (GitHub Actions disabled since 4 Nov). The hosted demo is never part of the privacy pitch.

## Design and process record

- Impeccable direction roll seed:600b875c66a3c85e; assigned candidate 3 of 7, lock-out / tag-out. Contract in `site/.impeccable/surfaces/index-html.md`; product record `site/PRODUCT.md`.
- Built code-led (no image generation). Mascot Skedy (`site/public/assets/skedy.svg`, sheet `docs/brand/skedy-sheet.html`) matches the in-app assistant name.
- Market and regulation research (UU PDP, PP 33/2026, PP 71/2019, Permen ESDM 7/2019, TKDN, competitor price anchors) is summarised in `docs/plans/landing-gtm-2026-11.md` with the caveats.
