# Plan: SchedMate phases 0-3 (Hub board milestones M1-M16)

Written 29 Sep 2026 by the `plan-0-3` agent. No code was changed for this plan.

**Sources:**
- The yraverage Hub board for project `schedmate-airlschedulingengine`: cards T-01-01 to T-16-04, read with `hub.mjs call board_get_card`.
- `CLAUDE.md` and `HANDOFF.md` ("Analysis suite (2026-09-29)").
- `docs/references/acumen-timecost.md` sections 3, 7 and 8. Section 8 wins where it conflicts.
- `docs/references/f40-i18n-free-tier.md` section 5.

**Where the phases sit on the board:**

| Phase | Board milestones | Theme | State on 29 Sep 2026 |
|---|---|---|---|
| 0 | M1-M6 | The product as it stands: engine, views, data and DCMA, agent, import/export, Projects | All 30 cards done |
| 1 | M7 Close gaps, M8 App shell and e2e, M9 Developer docs | Offline ZIP, XER date constraints, folder picker, engine regression, App.jsx split, Playwright e2e, anonymised fixtures, docs | T-07-01 is waiting for push approval. The rest is in development. |
| 2 | M10 Accounts, M11 Hosting, M12 Security and AI access | Accounts, hosting, AI proxy, upload guard, roles, audit log | Not started. No server exists yet beyond the Vite dev plugins (`app/library.mjs`, `app/modelsetup.mjs`). |
| 3 | M13 Pricing and billing, M14 Free plan (F46), M15 Landing and onboarding, M16 Help and support | Billing, landing, help, release notes, F46 enforcement with an upgrade path | F46 runs on the local store (`createStore({ plan: 'free' })`, `Limits.jsx`). T-14-01, -03, -08, -10 and -11 are waiting for push approval. `CHANGELOG.md` exists. |

The analysis suite F01-F46 (board Phases 4-9) is built and is not repeated here.

**Rules for every step.**
- Work on `main` in the main checkout. Stage files by path. Do not change `engine.js`.
- Before each commit, run the suites that cover the change plus `npm run test:engine`.
- At the end of each phase, run every `npm run test:*` suite and `npm run build`.
- Commit bodies end with the card code (`PRD: T-07-02`), or with `PRD: F46` for free-plan work.
- Client names, client file names and rates never go into tracked files.

---

## Phase 0: Baseline (M1-M6, done)

Nothing to build. Two steps make the baseline trustworthy before Phase 1 changes anything.

### 0.1 Reconcile the board with the repo
- **Cards:** every M1-M16 card whose code already exists. From this survey:
  - T-07-01: `test-engine.mjs` is in CI.
  - T-07-03: `xer.js` maps primary and secondary constraints, per commit d39d7b4.
  - T-07-05: `models.js` already has a browser localStorage mode.
  - T-14-01/03/08/10/11 and T-16-04: partly built on the local store.
- **Files:** none. This step only moves Hub cards.
- **Acceptance:** each card on the board links a commit, or has a note saying what is still missing. No card shows "in development" when its criteria already pass.
- **Tests:** n/a.
- **Risk:** a card gets marked done because code exists, even though its criterion fails. Check each criterion in the running app on :33033, not in the code.

### 0.2 CI runs every suite
- **Files:** `.github/workflows/test.yml`. Add `test:analysis`, `test:parity` and `test:xml`; CI runs 11 of the 14 suites today.
- **Acceptance:** the Actions log for a push to `main` shows all 14 `test:*` suites and `npm run build` passing.
- **Tests:** run each suite locally first. Push once, when everything is green.
- **Risk:** `test:parity` needs fixtures, so it must skip cleanly when `AIRL_P6_DIR` points nowhere.

---

## Phase 1: Offline, maintainability and docs (M7, M8, M9)

The order matters. The engine baseline and the e2e flows come before the App.jsx split, so the split is proven to change nothing.

### 1.1 Engine regression baseline (T-07-01, waiting for push approval)
- **Files:** `app/scripts/test-engine.mjs`, `.github/workflows/test.yml` (both exist).
- **Acceptance:** on the Validation tab, the self-tests, the PSPLIB figures (j30 optimum 43) and the j12051_2 replay (227 d) show the same values before and after every Phase 1 step.
- **Tests:** `npm run test:engine`.
- **Risk:** none. Enrico approves the push.

### 1.2 XER date constraints (T-07-03)
- **Files:** `app/src/io/xer.js`: finish `buildImportSummary`, and write constraints back on XER export. Add cases to `app/scripts/test-xer.mjs`.
- **Acceptance:**
  - Importing a P6 file with Start On, Start On or After, Finish On or Before and similar constraints lists them as "applied" in the import summary, never "ignored".
  - The constrained activities start no earlier than their constraint dates in the Gantt.
  - Exporting to XER and importing the result again gives the same constraints.
- **Tests:** `npm run test:xer`, `npm run test:progress`, `npm run test:engine`.
- **Risk:** hard and soft constraints follow section 2.5 of the spec: On-or-After is soft. The mapping must agree with the parity module (F01/F02) so the two CPMs do not drift apart.

### 1.3 Self-contained offline ZIP (T-07-02)
- **Files:**
  - `app/src/App.jsx` `onExportZip`: stop fetching `/`.
  - `app/scripts/build-singlefile.mjs`: `npm run build` also writes the inlined single-file HTML into `dist/` as a static asset.
  - The ZIP puts that HTML in as `index.html`, with the project embedded through `window.__AIRL_EMBED__`.
  - The dev server has no built asset, so there the menu item says "build first" instead of writing a stub page.
- **Acceptance:** with the network turned off, unzipping an exported ZIP and opening `index.html` shows the exported project's Gantt and KPI tiles. The browser network panel shows no failed requests, and no stub page appears.
- **Tests:** `npm run build`, then `node scripts/test-io-ui.mjs` with a new ZIP case: unzip it and open it with Playwright offline. Also `npm run test:engine`.
- **Risk:** the single file grows with the analysis suite and the i18n tables, so size could become a limit. Measure it, and cap it with a check in the test.

### 1.4 Folder picker fallback (T-07-04)
- **Files:** `app/src/projects/ProjectsTab.jsx`. Use `showDirectoryPicker()` where the browser supports it, and `<input type="file" webkitdirectory>` everywhere else. No new dependency.
- **Acceptance:** in the static build and in the single-file HTML, the Project folders shelf offers "Pick a folder". It lists the P6, Excel, Spider and PSPLIB files grouped as on the dev server, and opens them.
- **Tests:** `npm run test:projects`, and `node scripts/test-projects-ui.mjs` against `npm run preview`.
- **Risk:** Firefox and Safari have no directory handle, so the folder has to be picked again after a reload. Say so on screen.

### 1.5 Saved model keys in static builds (T-07-05)
- **Files:** `app/src/views/ModelSetupTab.jsx` gets a label saying where keys are stored ("this browser" or "dev server"). `app/src/agent/models.js` already falls back to localStorage.
- **Acceptance:** in the static build, a key saved on the Model setup screen is still there after a page reload, and the screen says it is stored in this browser.
- **Tests:** `npm run test:agent`.
- **Risk:** a key in localStorage can be read by any script on the page. This is acceptable only for the offline and single-file builds. The hosted build uses the Phase 2 proxy (2.7) instead.

### 1.6 Playwright e2e in CI (T-08-02, T-08-05)
- **Files:**
  - `.github/workflows/test.yml`: a job that runs `vite preview`, then `test-projects-ui.mjs`, `test-io-ui.mjs` and `test-shell-ui.mjs`, and uploads screenshots when a step fails.
  - New flows: `app/scripts/test-e2e-{import,agent,versions,export}.mjs`, which reuse the existing UI-script pattern.
  - `playwright` is already a dependency.
- **Acceptance:**
  - A pull request shows an "e2e" check.
  - Breaking the import panel on purpose turns the check red and attaches a screenshot.
- **Tests:** run the four new flows locally against `npm run preview`.
- **Risk:**
  - Actions minutes are limited. Run e2e on pull requests and pushes to `main` only.
  - Flaky waits: wait on selectors, never on timers.

### 1.7 Test fixtures in CI (T-08-03, T-08-04)
- **Files:**
  - `app/scripts/anonymise-fixtures.mjs` renames projects, activities, resources, WBS and calendars, and replaces costs and rates.
  - The output goes to `app/test/fixtures/client/`.
  - `app/scripts/fixtures.mjs` defaults to that folder. `AIRL_P6_DIR` stays as an override.
  - CI drops `AIRL_P6_DIR=/nonexistent`.
- **Acceptance:**
  - In the CI log, `test:xer`, `test:xlsx` and `test:parity` run fixture cases instead of skipping them.
  - Searching the committed fixtures for any client or project name from `fixtures.local.json` finds nothing.
- **Tests:** `npm run test:xer`, `test:xlsx`, `test:parity`, `test:engine`. The anonymiser also needs its own check: it fails when a known name survives.
- **Risk (high):** this conflicts with the standing rule that client schedules never enter the repo. The repo history was rewritten once already to remove client names. Needs Enrico's decision (D6).

### 1.8 App.jsx split (T-08-01)
- **Files:** `app/src/App.jsx` (3,593 lines) moves into `app/src/state/`:
  - `project.js`: load, custom project, calendars.
  - `schedule.js`: CPM, level, optimize, drag.
  - `io.js`: import and export actions, including `onExportZip`.
  - `persist.js`: scenarios and updates feed.

  App keeps `renderVals()` and the views stay dumb. Move one module per commit.
- **Acceptance:** every tab behaves as before. The e2e flows from 1.6, the UI scripts and the engine baseline from 1.1 all pass after each move.
- **Tests:** every `test:*` suite, the UI scripts and the e2e flows, after each module move.
- **Risk:** the React 18 batching bug class. Chained setStates must stay in functional form, and a move can silently turn one into the object form. Grep for `setState({` in every moved block.

### 1.9 Developer documentation (T-09-01 to T-09-05)
- **Files:**
  - `README.md` and `app/README.md` list 14 suites, not 11.
  - New `docs/ARCHITECTURE.md`: engine, agent, io, store, analysis, i18n and the dev-only plugins.
  - New `docs/TESTS.md`: every suite, UI script, e2e flow and fixture rule.
  - New `docs/RELEASE.md`: web and single-file build checklist, and the offline check from 1.3.
  - Links to all three from the root README.
- **Acceptance:** a developer who follows `docs/RELEASE.md` alone, without asking anyone, produces both builds and passes the offline check.
- **Tests:** n/a for code. Every command in the docs is run once, and every command must succeed.
- **Risk:** the docs go stale. Write them last in the phase, after 1.8.

**Phase 1 exit:** all suites, the UI scripts, the e2e job and `npm run build` pass. The offline ZIP opens with the network off.

---

## Phase 2: Accounts, hosting and security (M10, M11, M12)

Everything in this phase depends on decisions D1 (hosting) and D2 (auth). The steps assume the recommended defaults below; if Enrico picks differently, the steps change.

The server is new: one Node API next to the Vite build, in `server/` at the repo root. It reuses the request shapes of `library.mjs` and `modelsetup.mjs`.

The audit log comes before the powers, the same rule the Hub follows.

### 2.1 Server skeleton and database
- **Cards:** part of T-10-01 and T-11-02.
- **Files:**
  - `server/index.mjs`: HTTP, `/health`, the version.
  - `server/db/schema.sql` and a migrations runner.
  - Every table is keyed by `org_id`.
- **Acceptance:** `/health` returns the version shown in the app footer. A fresh database migrates with a single command.
- **Tests:** a new `npm run test:server` that runs against a throwaway database.
- **Risk:**
  - F46 needs row locking (2.9, 3.4). SQLite serialises writes but has no row locks; Postgres has them. Needs decision D1.
  - The Vite dev plugins must keep working for local use.

### 2.2 Audit log (T-12-05)
- **Files:**
  - `server/audit.mjs`: append-only, with no update or delete path.
  - `app/src/views/AuditLogView.jsx` with CSV export.
  - Written on every accepted proposal and every plan decision.
- **Acceptance:** accepting a proposal adds a row with the user, the time, the project and the change. The CSV export contains that row. The API has no way to edit or delete a row.
- **Tests:** `test:server` audit cases, and `npm run test:agent`.
- **Risk:** the local store already writes an audit list (`store.js`, last 200 rows). Use one row shape in both places so F46 audit rows move across unchanged.

### 2.3 Accounts and organisations (T-10-01, T-10-02)
- **Files:**
  - `server/auth.mjs` for register, sign-in, sign-out, invite and roles. The provider depends on D2.
  - `app/src/views/` gets the sign-in screen, the account menu and the organisation switcher in `Header.jsx`.
- **Acceptance:**
  - A new user signs in, creates an organisation and invites a second email.
  - The invited user joins and sees the same organisation.
  - Signing out returns to the sign-in screen.
- **Tests:** `test:server` auth cases, and an e2e `test-e2e-auth.mjs`.
- **Risk:** the Header island is dense, so the account menu must fit the existing chrome.

### 2.4 Remote store and tenant isolation (T-10-03, T-10-04)
- **Files:**
  - `app/src/projects/store.js` gets a second backend with the same interface as the localStorage one. It covers projects, versions, scenarios, the updates feed, chat sessions and lessons.
  - `server/routes/*.mjs` checks the organisation on every read and write.
- **Acceptance:**
  - Projects saved while signed in appear on a second browser signed in to the same organisation.
  - A user in organisation B who requests organisation A's project by ID gets "not found".
- **Tests:**
  - `npm run test:projects` runs against both backends.
  - A new isolation test in `test:server` tries every route across tenants.
- **Risk:**
  - `sessions.js`, `brain.js` and the scenario keys read localStorage directly today. Route them through the store first.
  - The concurrent-writers lesson from the Hub applies here too: use transactions, not whole-file JSON writes.

### 2.5 Local mode and upload of local projects (T-10-05, T-10-06)
- **Files:**
  - `ProjectsTab.jsx` gets "Upload local projects" and an upload summary.
  - The backend is chosen at startup: signed out, or running as the single file, means localStorage.
- **Acceptance:**
  - The single-file HTML works with no account and no network.
  - After signing in, "Upload local projects" copies this browser's projects and lists what was copied and what was skipped.
- **Tests:** a Playwright script for signed-out mode, and `test:projects`.
- **Risk:** an upload could use up the F46 slots. The upload summary names the projects that did not fit.

### 2.6 Upload guard (T-12-03)
- **Files:**
  - `app/src/io/uploadGuard.js` checks size, extension and file signature (XER text header, xlsx zip magic, JSON, `.sm`).
  - It is called from `ImportPanel.jsx` and from the server upload endpoint.
- **Acceptance:** a renamed `.exe`, a file over the limit, or an empty file is refused with a message naming the reason. Valid P6, Excel, Spider and PSPLIB files still import.
- **Tests:** a new unit case in `test:shell` or `test:xer`, plus the server endpoint case.
- **Risk:** the size limit must allow the largest local P6 fixture. Measure it; do not guess.

### 2.7 AI proxy (T-12-01, T-12-02)
- **Files:**
  - `server/ai.mjs` is `/api/ai`, with keys encrypted at rest and per-tenant rate limits.
  - `app/src/agent/models.js` calls it when signed in.
  - `ModelSetupTab.jsx` shows a masked key and a usage-against-limit panel.
  - The `modelsetup.mjs` API shape (`keySet`, `keyHint`) carries over.
- **Acceptance:**
  - In the hosted app, the browser network panel never shows a provider key.
  - After the rate limit, chat shows a "limit reached" message, and the rule-based agent still answers.
- **Tests:** `npm run test:agent` (the model-setup server cases), and `test:server` proxy cases.
- **Risk:** who pays for model calls: the tenant's own key or the operator's. Needs decision D7.

### 2.8 Roles (T-12-04)
- **Files:** `server/roles.mjs`, a Members panel, and role checks on Accept in `AgentTab.jsx` and on Save in `DataTab.jsx`.
- **Acceptance:** a Viewer sees the schedule but finds Accept and Save disabled, with a tooltip. The server refuses the same actions sent directly.
- **Tests:** `test:server` role cases, and an e2e role flow.
- **Risk:** the role set is not fixed yet. Default to Owner, Editor and Viewer.

### 2.9 Hosting, backups and monitoring (T-11-01 to T-11-05)
- **Files:**
  - Deploy config for the D1 target.
  - `.github/workflows/deploy.yml` with staging, promote and rollback.
  - `docs/ops/restore.md`, a backup job, and a weekly restore test.
  - Error tracking with PII scrubbing.
  - A usage recorder and an operator page.
- **Acceptance:**
  - A merge reaches staging.
  - Promote puts that same build on production.
  - Rollback returns to the previous build within minutes.
  - The weekly restore test posts a pass.
  - An error thrown on purpose appears in error tracking with no email or file name in it.
- **Tests:** a deploy dry run against staging, and a restore drill recorded in `docs/ops/restore.md`.
- **Risk:**
  - Cost and operator load for one owner.
  - Actions minutes: deploy only on merge, never on every push.

### 2.10 Data export and deletion (T-12-06)
- **Files:** `server/account.mjs` and an Account settings screen.
- **Acceptance:**
  - A user downloads a ZIP of all their organisation's data.
  - After an admin deletion, signing in as that user fails.
  - The audit log keeps the deletion event, with no project content.
- **Tests:** `test:server` account cases.
- **Risk:** keeping the audit log after a deletion versus a deletion request. Keep the event and drop the content.

**Phase 2 exit:**
- All suites and the new `test:server` pass.
- The isolation test passes.
- Staging serves the app over HTTPS with sign-in.
- The single file still works offline without an account.

---

## Phase 3: Plans, F46, landing and help (M13, M14, M15, M16)

**Owner decision (section 7 of the spec):** no feature is paid-only.
- The free plan is every feature on up to two active projects.
- The paid plan lifts the project cap.

The board's T-13-01 ("gate Pro and Team features") contradicts this. It is re-scoped below to gate project slots only. Enrico confirms the re-scope under D4.

### 3.1 Entitlements (T-13-01, re-scoped)
- **Files:** `app/src/billing/plans.js` with plans `free` (`activeLimit: 2, archivesPerWeek: 2`) and `paid` (limit set by D4). It reuses `FREE_PLAN` and `decide()` from `app/src/projects/store.js` rather than a second copy.
- **Acceptance:** a free account shows "2 active projects". A paid account shows the paid limit. No screen or menu item is hidden by plan.
- **Tests:** `npm run test:projects`.
- **Risk:** if the Team plan (shared knowledge network, seats) goes ahead, it adds a seats dimension. Needs decision D4.

### 3.2 F46 on the server (T-14-06, -07, -08, -09, -10, -11)
- **Files:**
  - `server/db` gets plan tables, project identity (short name plus source database, per section 8: link on a SchedMate project ID plus activity ID), archive events and the plan audit.
  - `server/plans.mjs` runs the limit check at import and at un-archive in one transaction with row locking.
  - Archives are capped at 2 per calendar week, resetting Monday 00:00. The time zone needs decision D8.
  - Downgrade makes projects beyond the limit read-only and never deletes them.
- **Acceptance** (from spec F46):
  - With two active projects, importing a third schedule is refused, and the message offers archive or upgrade.
  - Importing a new revision of an existing project succeeds with two active projects.
  - After two archives in one week, a third is refused until Monday 00:00, and the screen shows when the allowance resets.
  - Two imports sent at the same moment with one free slot give exactly one new project.
  - Every allow and refuse decision appears in the audit log with the user and the time.
- **Tests:** `test:server` F46 cases, including a real parallel-import race against the database. The local store keeps its `test:projects` cases.
- **Risk:**
  - Identity drift: `proj_short_name` changes every month (section 8), so matching on it alone would take a new slot for every monthly update. Match on the SchedMate project ID, and propose the parent by activity-ID overlap.

### 3.3 F46 screens wired to the API (T-14-01 to -05, T-14-12)
- **Files:**
  - The existing `app/src/views/analysis/projects/Limits.jsx` and the Projects tab slot counter, refusal dialog, Archived shelf and read-only banner, all switched from mock and local data to the API.
  - The single-file build hides all plan UI (T-14-05).
- **Acceptance:**
  - The counter shows "2 of 2 active" and the number of archives left this week.
  - The refusal dialog's Archive action frees a slot, and Retry then imports.
  - A downgraded project shows a read-only banner, and its Save and Accept are disabled.
  - The single file shows no plan UI at all.
- **Tests:** `test:projects`, an e2e `test-e2e-plan.mjs`, and `npm run test:analysis` (runs the Limits report checks).
- **Risk:** the local build must stay unlimited. `createStore` without `plan` already does this; keep that as the default.

### 3.4 Payments and the upgrade path (T-13-02, T-13-03, T-13-05)
- **Files:**
  - `app/src/views/PricingTab.jsx` and `BillingTab.jsx`, using hosted checkout and the customer portal of the D3 provider.
  - `server/billing.mjs` handles webhooks: plan status, renewal and invoices. It is idempotent on the event ID.
  - Terms, Privacy and Licence pages, with versioned acceptance at checkout.
- **Acceptance:**
  - From the refusal dialog, Upgrade opens checkout.
  - After payment, the third import succeeds without a reload.
  - Cancelling at period end returns the account to free, and extra projects become read-only.
  - The Billing screen lists the invoice.
- **Tests:** `test:server` webhook cases with recorded provider payloads, including a duplicate event and an out-of-order event. Plus one live run in the provider's sandbox.
- **Risk:**
  - Stripe is not generally available to Indonesian businesses (verify when choosing). A merchant of record (Paddle or Lemon Squeezy) or a local gateway (Xendit, Midtrans) changes tax handling and the webhook shape. Needs decision D3.
  - The legal texts need Enrico's review; an agent does not publish them.

### 3.5 Team plan (T-13-04)
- **Files:** `app/src/views/TeamTab.jsx`, seats, and a shared knowledge network (`brain.js` lessons scoped to the organisation).
- **Acceptance:**
  - An owner invites members up to the seat limit, and a further invite is refused with a message.
  - A lesson accepted by one member appears as "Earlier on this scope" for another member.
- **Tests:** `npm run test:agent-sessions`, and `test:server` seat cases.
- **Risk:** this only applies if D4 keeps a Team plan. Otherwise retire the card.

### 3.6 Landing page and onboarding (T-15-01 to T-15-05)
- **Files:**
  - A landing page with the live Riverside Depot demo, AIRL against the CPM bound, reusing the engine read-only.
  - Sign-up.
  - A trial banner and a trial-expired read-only screen, if D5 keeps a trial.
  - An onboarding checklist, stored per user, ticked by the import, level, optimize and first-agent-question events.
- **Acceptance:**
  - A visitor, not signed in, sees the demo level and the finish date move against the CPM bound.
  - After sign-up, the checklist ticks each step as the user imports, levels, optimizes and asks the agent a question.
- **Tests:** an e2e `test-e2e-onboarding.mjs`, and `npm run test:engine`.
- **Risk:**
  - A "trial" contradicts "free plan, every feature". With F46, a trial may be unnecessary. Needs decision D5.
  - The landing page must run the engine without the dev server.

### 3.7 Help, support and release notes (T-16-01 to T-16-04)
- **Files:**
  - Markdown guides in `app/src/help/` with `HelpTab.jsx` and search.
  - "?" links in `ImportPanel.jsx`, the Search popover and `ValidationTab.jsx`.
  - `SupportForm.jsx` with severity targets, an opt-in diagnostics preview, and an email fallback when offline.
  - A "What's new" notice driven by `CHANGELOG.md` and the `package.json` version (the changelog already exists).
  - Guides use the i18n keys (F40) from day one.
- **Acceptance:**
  - The "?" next to Import opens the import guide at the right section.
  - The support form shows exactly what diagnostics will be sent before sending.
  - After a version bump, the first load shows "What's new" once.
- **Tests:** `npm run test:shell`, and `npm run test:analysis` (includes the i18n key check).
- **Risk:** the support email address and the response targets are commitments. Needs decision D9.

**Phase 3 exit:**
- All suites, `test:server` and the e2e flows pass.
- The F46 race test gives exactly one project.
- A sandbox payment upgrades an account end to end.
- The single file shows no plan UI.

---

## Decisions for Enrico

| # | Decision | Needed before | Recommended default |
|---|---|---|---|
| D1 | Hosting target: Hostinger VPS (as for the Hub), or managed (static host plus managed API and Postgres, as T-11-01 assumes) | 2.1 | The VPS with Node and Postgres. One operator, known box. Revisit if uptime needs grow. |
| D2 | Auth provider: Google sign-in only (as for the Hub), email and password, or a hosted auth service | 2.3 | Google sign-in plus email magic link. Planners often have no Google account at work. |
| D3 | Payment provider: Stripe is not generally available to Indonesian businesses; Paddle or Lemon Squeezy (merchant of record, handles VAT); Xendit or Midtrans (local) | 3.4 | Paddle or Lemon Squeezy, for international B2B buyers with tax handled. |
| D4 | Pricing: the paid plan's price and project limit (unlimited or N); whether Pro and Team plans remain; confirm the re-scope of T-13-01 | 3.1 | One paid plan per user, unlimited active projects. Team plan later. |
| D5 | Trial: keep the T-15 trial, or drop it because the free plan already has every feature | 3.6 | Drop the trial. The free plan is the trial. |
| D6 | Anonymised client fixtures committed to the repo (T-08-03/04), against the "fixtures never enter the repo" rule | 1.7 | Keep fixtures out of the repo. Run the fixture suites on the laptop, and give CI synthetic XER and xlsx files generated by a script. |
| D7 | Who pays for AI calls in the hosted app: the tenant's own key through the proxy, or an operator key with quotas | 2.7 | The tenant's own key. The operator key comes later, as a paid add-on. |
| D8 | Time zone for the Monday 00:00 archive reset: per account, or UTC | 3.2 | Per account, with UTC as the fallback. |
| D9 | Support email address and response-time targets per severity | 3.7 | None proposed. This is Enrico's commitment. |
| D10 | Legal texts (Terms, Privacy, Licence): who writes them, and the governing law | 3.4 | Enrico supplies or approves them. Agents only wire up the pages. |

## Cross-cutting risks

- **One operator.** Phase 2 turns a local tool into a service that Enrico runs. Backups, alerts and restore drills (2.9) are not optional.
- **Actions budget.** Verify on the laptop and push once when green. E2e and deploy run on pull requests and merges only.
- **Engine stays verbatim.** No step in these phases changes `engine.js`. Any step that shifts an engine baseline figure (1.1) is reverted.
- **Offline first-class.** Every phase ends with the single-file build working with no network and no account.
