# Owner queue (pre-mortem B1)

Everything only the owner can unblock, in one place. Built 2026-11-30 from STATE.md ("Still open for the owner",
"Owner questions open", "Open: owner secrets", launch blockers, "Roadmap and owner decisions"), the pre-mortem
(`docs/roadmap/premortem-2026-11.md`) and `docs/handoff/*.md`.

Rules
- At most 10 open items. Anything else goes under "Parked" with its date and is not worked until a slot frees up.
- An item older than 30 days: the owner decides "do this week" or "drop" (a drop moves its feature to `park` in the tracker). Rows marked OLD below are over 30 days on 2026-11-30.
- Weekly 30-minute owner slot: fill the last column for every row, then delete rows that are done or dropped.
- Date added = the oldest date this item appears in `STATE.md` history (`git log -S`) or the document that raised it. Dates are not guessed; "Age" is days to 2026-11-30.
- Ranked by what blocks the wedge (P6 XER in -> AIRL schedule -> P6 out), then by launch.

| # | Item | Why only the owner | Added | Age | What it unblocks | Do this week / drop |
|---|------|--------------------|-------|-----|------------------|---------------------|
| 1 | Choose the wedge and write it in one sentence in `STATE.md` (candidate: open a P6 XER, resource-feasible AIRL schedule, export back to P6 with zero diffs) | Product decision; the pre-mortem says the owner decides | 2026-11-30 | 0 | Scope freeze, tracker triage (wedge / keep-hidden / park), the 14 Dec checkpoint, everything below | |
| 2 | Open one levelled XER exported by Solvarium in real P6 and confirm zero diffs (dates, WBS names, order) | Needs the owner's licensed P6 and real files; the gate `test:xer-roundtrip-real` only proves our side (52 files exact) | 2026-11-09 | 21 | Wedge proof (step 3, 28 Feb), partner trust A4 | |
| 3 | Name 5 candidate planners and book 30-minute screen shares; run one real (sanitised) schedule through the wedge | Relationships are the owner's; no partner is named anywhere in `docs/` | 2026-11-30 | 0 | Design partners by 31 Jan (A1, A6), terms of use, `docs/handoff/design-partners.md` | |
| 4 | Real-data answers: where `AIRL_SPIDER_DIR` lives on this machine; F01 engine-gated fields (were due 6 Nov); the 12 `sharedKey` features; real Spider legend colours (G-03); a real Spider export for the RSC Duration Adjustment pair | Only the owner has the originals; each is an `ASSUMED` rule until then | 2026-10-12 | 49 OLD | Accuracy proof for the rules on the wedge path (C5), Spider RSC parity | |
| 5 | Run `node scripts/test-no-client-codes.mjs --history` and approve the force push that rewrites the 30 commit messages that still carry client data | A force push to the shared remote is the owner's call (`git push --force` needs the owner) | 2026-10-18 | 43 OLD | Sharing the repo or letting any outside user near it (D2) | |
| 6 | Name clearance and domain: trademark attorney opinion for the name (classes 9 and 42), then decide the name and buy the domain (the earlier filing's office-action date, 2026-11-13, has passed) | Money, legal and branding choice | 2026-11-14 | 16 | Public site (`site/`), billing site review, desktop update feed URL | |
| 7 | Payments: Paddle seller approval (apply in December, takes weeks), then Xendit; one live checkout and webhook test (`PADDLE_API_KEY` etc. as names only) | Needs the owner's legal identity, bank and accounts | 2026-11-14 | 16 | First paid user (A5), billing checkpoint 31 Mar | |
| 8 | Release and signing secrets: pick a Windows cloud signing service (no exportable .pfx since 2023); generate `SOLVARIUM_RELEASE_KEY` / `SOLVARIUM_UPDATE_PUBKEY`; Apple certificates; set `SOLVARIUM_DOWNLOAD_BASE`, `SOLVARIUM_UPDATE_FEED`; run `desktop.yml` and `image.yml` once | Certificates, money and private keys | 2026-10-17 | 44 OLD | Signed desktop installers and the update feed (RS-DESK.4, RS-DESK.5) | |
| 9 | Human review of the machine-drafted locales (A-03), sign-off on A-01 / A-02 and one real screen-reader pass | Needs native speakers and a real assistive-technology session | 2026-10-14 | 47 OLD | Honest claim of 10 languages and accessibility (C7) | |
| 10 | Real outside services: FTP / SFTP server (I-05, E-06), mail contract (E-06), vendor key issuing (E-02), hosted server (I-06), a real IFC model (I-09), CSP for OCR on the VPS | Accounts, contracts and files only the owner holds; today tested on fakes | 2026-10-14 | 47 OLD | Parked features turn from "built" to "proven"; decide per feature: do or drop | |

## Parked (over the 10 limit)

| Item | Why only the owner | Added | What it unblocks |
|------|--------------------|-------|------------------|
| DNS A record for `solvarium.yraveragehub.io` in hpanel (`docs/ops/DEPLOY.md`, `deploy.yml`) | Owner's DNS account | 2026-10-03 | Public name for the preview and production instance |
| Netlify preview redeploy (STATE.md "Owner questions open") | Owner's Netlify account | 2026-10-03 | A current public preview |
| Backward / ALAP as the default scheduling direction (SCH-012, MC-002; ASSUMED) | Behaviour change of default output | 2026-10-12 | Spider-style default scheduling |
| Community sync data source for Rust server (`docs/handoff/rust-server.md` "Open decisions") and the sidecar cut-over after the VPS cut-over | Architecture call | 2026-11-28 | Rust server replaces the Node reference backend |
| Agent document skills decisions D1-D4 (`docs/requirements/agent-doc-skills.prd.md`) | Product choices | 2026-11-21 | ADS build |
| Home Open-Design Skills decisions D1-D4 (HOD-013) | Product choices | 2026-11-28 | Home skills screen |
| Landing site direction: pick one of 22 directions on the design canvas, publish, domain | Taste and publishing | 2026-11-15 | Public landing page (needs row 6 first) |
| Design-board codes in the Excel add-in samples: check for client data; Excel add-in CSP | Only the owner knows if codes are client data | 2026-10-24 | Safe public samples |
| Levelled-search question: Optimize searches projects with no resource demand for nothing (STATE.md, "owner") | Product behaviour | 2026-11-09 | Faster Optimize |

Not owner items (do not list here): code work, test fixes, bundle size, worktree cleanup.
